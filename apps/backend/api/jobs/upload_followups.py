"""The library-level work after uploads: one debounced, leased run per user (#2735).

An upload gets its thumbnails, tags, place and faces per photo, in its own
chain (``api.views.upload``). What a scan's follow-ups do for the whole
library never ran for uploads: the similarity index was not rebuilt, photos
got no search embedding when tagging was off, and faces from XMP regions got
no encoding; nor was OCR queued for them (#2736). This module runs those
steps, once per burst of uploads.

- ``request_upload_followups(user)``: something added photos for ``user``. It
  marks ``photos_added`` and, unless a run holds the lease (which then loops
  once more, ``dirty``), schedules ``run_upload_followups(user.id)`` at most
  ``DEBOUNCE`` ahead. 50 uploads in a row give one run.
- ``run_upload_followups(user_id)``: takes the user's lease, runs
  ``FOLLOWUP_STEPS`` in order (renewing the lease after each step and inside
  the long ones), and releases it; a request that came in meanwhile makes it
  go round once more.
- ``schedule_upload_followups(user, at)``: (re-)arm the run for ``at`` or
  sooner, for a step that has to wait (``cluster_new_faces``' quiet periods).
- ``backfill_upload_followups()``: once per instance, at startup, a staggered
  request for every user with photos, for the uploads made before this ran.

Seam for the rest of #2191: an upload import job (#2737) calls
``request_upload_followups`` when it finishes, instead of the upload chain's
last task; a new step is a function taking a ``FollowupRun``, appended to
``FOLLOWUP_STEPS`` (as #2738's ``cluster_new_faces`` and #2736's
``extract_text``). Each step decides itself whether it has work and must be
safe to repeat.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Literal, TypedDict

from constance import config as site_config
from django.db.models import F, Q
from django.utils import timezone

from api.directory_watcher.processing_jobs import (
    generate_face_embeddings,
    ocr_has_work,
    queue_ocr_followup,
)
from api.directory_watcher.repair_jobs import repair_live_photos
from api.faces.classify import cluster_all_faces
from api.faces.clustering_gate import clustering_allowed_at, enough_new_faces
from api.faces.name_matching import match_after_new_faces
from api.jobs.queue import enqueue_followup, next_scheduled_run, schedule_once_by
from api.models import LongRunningJob, Photo, UploadFollowupState, User
from api.models.long_running_job import JobSupersededError
from api.models.upload_followup_state import UploadFollowupStateQuerySet
from api.runtime.features import feature_enabled
from api.search.embedding_jobs import (
    batch_calculate_clip_embedding,
    photos_missing_clip_embeddings,
)
from api.search.similarity import build_image_similarity_index
from api.stacks.new_bursts import stack_new_bursts

logger = logging.getLogger(__name__)

# How long after a request the run starts at the latest: uploads within this
# window share one run.
DEBOUNCE = timedelta(minutes=2)
# A lease not renewed for this long is free again: its holder died. Renewed
# after every step and every batch of a step, so it measures liveness, not
# how long a run takes.
LEASE = timedelta(minutes=15)
# When Extract Text is still busy, look again this much later.
OCR_RETRY = timedelta(minutes=10)
# The backfill spreads its requests this far apart, one user after another.
BACKFILL_SPACING = timedelta(minutes=1)
# A scheduled run due within this is the follow-up of uploads just made
# (``followup_status``). A later one waits for a quiet period
# (``cluster_new_faces``), and one overdue by more than ``OVERDUE`` has no
# scheduler picking it up: neither is "pending" work a client should wait for.
PENDING_WITHIN = DEBOUNCE + timedelta(minutes=1)
OVERDUE = timedelta(minutes=5)

RUN_FUNC = "api.jobs.upload_followups.run_upload_followups"


def _states(user: User) -> UploadFollowupStateQuerySet:
    """The user's state row, created on first use."""
    UploadFollowupState.objects.get_or_create(user=user)
    return UploadFollowupState.objects.owned_by(user)


def _schedule_name(user: User) -> str:
    return f"upload-followups-{user.id}"


def schedule_upload_followups(user: User, at: datetime) -> None:
    """Make the user's follow-up run start at ``at`` or sooner."""
    schedule_once_by(_schedule_name(user), RUN_FUNC, user.id, at=at)


class FollowupStatus(TypedDict):
    """Where the user's follow-ups stand, for the upload UI (#2739)."""

    state: Literal["idle", "pending", "running"]
    next_run_at: datetime | None


def followup_status(user: User) -> FollowupStatus:
    """``running`` while a run holds the lease, ``pending`` while one is due soon.

    The lease and the schedule are the two signals #2790 named; a run's steps
    also write job rows of their own (Calculate Clip Embeddings, Generate Face
    Embeddings), which carry their progress.
    """
    now = timezone.now()
    next_run = next_scheduled_run(_schedule_name(user), RUN_FUNC)
    # Read only: a user who never uploaded has no row, and a status read
    # does not make one.
    states = UploadFollowupState.objects.owned_by(user)
    if states.filter(lease_expires_at__gt=now).exists():
        return {"state": "running", "next_run_at": next_run}
    if next_run is not None and now - OVERDUE <= next_run <= now + PENDING_WITHIN:
        return {"state": "pending", "next_run_at": next_run}
    return {"state": "idle", "next_run_at": next_run}


def request_upload_followups(user: User, delay: timedelta = DEBOUNCE) -> None:
    """Photos were added for ``user``: run the follow-ups within ``delay``."""
    _states(user).update(
        photos_added=True, photos_added_requests=F("photos_added_requests") + 1
    )
    if FollowupLease.mark_dirty(user):
        # The run holding the lease loops once more when it is done.
        return
    schedule_upload_followups(user, timezone.now() + delay)


class FollowupLeaseLostError(JobSupersededError):
    pass


class FollowupLease:
    """The user's lease, held under a token by one run at a time.

    Its states: free (no holder, no expiry), held (a holder and an expiry
    ahead), held and dirty, and expired (an expiry passed: free to take).
    Each transition is one conditional update; the model's constraints keep
    the fields to these states.
    """

    def __init__(self, user: User, token: str) -> None:
        self.user = user
        self.token = token

    @classmethod
    def acquire(cls, user: User) -> FollowupLease | None:
        """Take the lease when it is free or expired; ``None`` while it is held."""
        now = timezone.now()
        token = uuid.uuid4().hex
        taken = (
            _states(user)
            .filter(Q(lease_expires_at__isnull=True) | Q(lease_expires_at__lte=now))
            .update(lease_holder=token, lease_expires_at=now + LEASE, dirty=False)
        )
        return cls(user, token) if taken else None

    @staticmethod
    def mark_dirty(user: User) -> bool:
        """Held to held and dirty; ``False`` when no run holds the lease."""
        held = _states(user).filter(lease_expires_at__gt=timezone.now())
        return bool(held.update(dirty=True))

    @staticmethod
    def expiry(user: User) -> datetime | None:
        """When the lease runs out unless renewed; ``None`` while it is free."""
        return (
            UploadFollowupState.objects.owned_by(user)
            .values_list("lease_expires_at", flat=True)
            .first()
        )

    def _held(self) -> UploadFollowupStateQuerySet:
        return UploadFollowupState.objects.owned_by(self.user).filter(
            lease_holder=self.token, lease_expires_at__gt=timezone.now()
        )

    def renew(self) -> bool:
        """Extend the lease; ``False`` once it expired or someone else took it."""
        return bool(self._held().update(lease_expires_at=timezone.now() + LEASE))

    def beat(self) -> None:
        if not self.renew():
            raise FollowupLeaseLostError(
                f"upload follow-ups of user {self.user.id} lost their lease"
            )

    def release(self) -> bool:
        """Give the lease up unless a request came in; whether the run is done.

        ``False`` means ``dirty`` was set while the run worked: the flag is
        cleared and the run goes round once more, still holding the lease.
        """
        if self._free():
            return True
        if self._go_again():
            return False
        # Lost on the way: a request may have marked it dirty and left the
        # run to us. A scheduled run that finds the lease held looks again
        # when it expires.
        schedule_upload_followups(self.user, timezone.now())
        return True

    def _free(self) -> bool:
        """Held and clean to free."""
        clean = self._held().filter(dirty=False)
        return bool(clean.update(lease_holder="", lease_expires_at=None))

    def clear_photos_added(self, requests_seen: int) -> bool:
        return bool(
            self._held()
            .filter(photos_added_requests=requests_seen)
            .update(photos_added=False)
        )

    def _go_again(self) -> bool:
        """Held and dirty to held and clean, renewed for one more pass."""
        return bool(
            self._held().update(dirty=False, lease_expires_at=timezone.now() + LEASE)
        )


@dataclass
class FollowupRun:
    """What the steps of one pass share."""

    user: User
    # Whether photos were added since the last pass took the flag.
    photos_added: bool
    # Renews the lease; for the steps' own loops.
    heartbeat: Callable[[], object]
    # Whether a step rebuilt the similarity index already.
    index_rebuilt: bool = False
    # The steps that raised, by name.
    failed: list[str] = field(default_factory=list)


def _photos_to_embed(user: User) -> bool:
    """Whether a photo with a big thumbnail lacks its search embedding."""
    return (
        photos_missing_clip_embeddings(user)
        .filter(thumbnail__thumbnail_big__isnull=False)
        .exclude(thumbnail__thumbnail_big="")
        .exists()
    )


def embed_missing_photos(run: FollowupRun) -> None:
    """Embed the photos without a search embedding; that rebuilds the index."""
    if not _photos_to_embed(run.user):
        return
    run.index_rebuilt = True
    batch_calculate_clip_embedding(run.user, heartbeat=run.heartbeat)


def join_live_photos(run: FollowupRun) -> None:
    if run.photos_added:
        repair_live_photos(run.user, "upload follow-ups", run.heartbeat)


def stack_bursts(run: FollowupRun) -> None:
    stack_new_bursts(run.user, run.heartbeat)


def rebuild_similarity_index(run: FollowupRun) -> None:
    """Take new photos into the index when no step rebuilt it.

    With tagging on, the per-photo tagger stores the embeddings, so nothing
    is left to embed, but the index still lacks the new photos.
    """
    if run.index_rebuilt or not run.photos_added:
        return
    run.index_rebuilt = True
    build_image_similarity_index(run.user, heartbeat=run.heartbeat)


def encode_faces(run: FollowupRun) -> None:
    """Encode the faces that have none, such as those read from XMP regions."""
    if not feature_enabled("FACE_DETECTION"):
        return
    generate_face_embeddings(run.user, heartbeat=run.heartbeat)


def match_names_of_others(run: FollowupRun) -> None:
    if run.photos_added:
        match_after_new_faces(run.user)


def _clusters_faces() -> bool:
    return feature_enabled("FACE_DETECTION") and feature_enabled("FACE_CLUSTER")


def cluster_new_faces(run: FollowupRun) -> None:
    """Queue Find Similar Faces once enough new faces came in (#2738).

    The gates are in ``api.faces.clustering_gate``. When there are enough new
    faces but it is too soon (the last clustering, an upload or a labelling
    was recent, or a face job is running), the run is re-armed for the
    earliest time it may cluster; a sooner pending run wins and looks again.
    """
    if not _clusters_faces():
        return
    state = _states(run.user).get()
    if not enough_new_faces(run.user, state):
        return
    now = timezone.now()
    allowed_at = clustering_allowed_at(run.user, state, now)
    if allowed_at > now:
        schedule_upload_followups(run.user, allowed_at)
        return
    enqueue_followup(
        run.user, LongRunningJob.JOB_CLUSTER_ALL_FACES, cluster_all_faces, run.user
    )


def extract_text(run: FollowupRun) -> None:
    """Queue Extract Text for the photos without text, while a model is selected.

    It fans out per photo, so it is queued rather than run here. When one is
    queued or running already, its selection may predate these uploads: the
    run is re-armed to look again later.
    """
    if not ocr_has_work(run.user):
        return
    if not queue_ocr_followup(run.user):
        schedule_upload_followups(run.user, timezone.now() + OCR_RETRY)


FollowupStep = Callable[[FollowupRun], None]

# In order: the index first, so uploads are searchable as soon as possible;
# the faces are encoded before they are counted for clustering.
FOLLOWUP_STEPS: tuple[FollowupStep, ...] = (
    join_live_photos,
    stack_bursts,
    embed_missing_photos,
    rebuild_similarity_index,
    encode_faces,
    match_names_of_others,
    cluster_new_faces,
    extract_text,
)


_INDEX_STEPS = frozenset(
    {embed_missing_photos.__name__, rebuild_similarity_index.__name__}
)


def _photos_added(user: User) -> tuple[bool, int]:
    added, requests = (
        UploadFollowupState.objects.owned_by(user)
        .values_list("photos_added", "photos_added_requests")
        .get()
    )
    return added, requests


def _run_pass(lease: FollowupLease) -> bool:
    """One pass over the steps; ``False`` when the lease was lost in between."""
    user = lease.user
    photos_added, requests_seen = _photos_added(user)
    run = FollowupRun(user=user, photos_added=photos_added, heartbeat=lease.beat)
    for step in FOLLOWUP_STEPS:
        try:
            step(run)
        except FollowupLeaseLostError:
            logger.warning("upload follow-ups of user %s lost their lease", user.id)
            return False
        except Exception:
            # One step failing (a sidecar down) must not cost the others.
            name = getattr(step, "__name__", repr(step))
            logger.exception("upload follow-ups of user %s: %s failed", user.id, name)
            run.failed.append(name)
        if not lease.renew():
            logger.warning("upload follow-ups of user %s lost their lease", user.id)
            return False
    if _INDEX_STEPS.isdisjoint(run.failed):
        lease.clear_photos_added(requests_seen)
    return True


def run_upload_followups(user_id: int) -> None:
    """The scheduled task: the user's follow-ups, for as long as requests come in."""
    user = User.objects.filter(pk=user_id).first()
    if user is None:
        return
    lease = FollowupLease.acquire(user)
    if lease is None:
        _look_again_when_the_lease_expires(user)
        return
    while True:
        if not _run_pass(lease):
            # Whoever holds it now, or the run scheduled when it was taken
            # from us, does the rest.
            schedule_upload_followups(user, timezone.now() + DEBOUNCE)
            return
        if lease.release():
            return


def _look_again_when_the_lease_expires(user: User) -> None:
    """Re-arm the run for when the holder's lease runs out.

    A worker that dies mid-run has its task handed out again
    (``api.jobs.broker.LEASE``) before this lease expires. Ending here would
    leave its pass, and a request that marked it dirty, to the next upload.
    A live holder renews its lease, and the run re-armed here finds it held
    again and waits once more.
    """
    expires = FollowupLease.expiry(user)
    logger.info("upload follow-ups of user %s are running already", user.id)
    if expires is not None:
        schedule_upload_followups(user, expires)


def backfill_upload_followups() -> int:
    """Request the follow-ups once for every user with photos; at startup.

    For the uploads made before the follow-ups existed. Runs once per
    instance (``UPLOAD_FOLLOWUPS_BACKFILL_DONE``), spreading the runs
    ``BACKFILL_SPACING`` apart. Returns how many users it requested them for.
    """
    if site_config.UPLOAD_FOLLOWUPS_BACKFILL_DONE:
        return 0
    owner_ids = Photo.objects.values_list("owner_id", flat=True).distinct()
    users = User.objects.filter(pk__in=owner_ids).order_by("pk")
    count = 0
    for count, user in enumerate(users, start=1):
        request_upload_followups(user, delay=DEBOUNCE + BACKFILL_SPACING * count)
    site_config.UPLOAD_FOLLOWUPS_BACKFILL_DONE = True
    return count
