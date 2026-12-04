"""Background write-back of a user's edits: ratings, capture dates, captions,
locations and tags.

An edit is written to the photo's XMP sidecar or media file when its owner
has ``save_metadata_to_disk`` on. The edit service (``api.metadata.edits``)
queues the write, and the job writes each photo's value as it is when the
job runs, so the files stay off the request and a later edit of the same
photo is never overwritten by an earlier one.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Callable, Collection
from itertools import batched, islice
from typing import TYPE_CHECKING

from django.db import transaction
from django.db.models import F, Q, QuerySet

from api.jobs.queue import enqueue_task, has_open_tasks

if TYPE_CHECKING:
    from api.models import Photo, User

logger = logging.getLogger(__name__)


def queue_rating_write(user: User, photo_ids: list[uuid.UUID]) -> None:
    """Queue the rating write for these photos.

    Follows the owner's ``save_metadata_to_disk`` setting (``write_target``):
    nothing when it is off, the XMP sidecar or the media file otherwise. A
    failure to queue is logged and swallowed; the database change it follows
    has already been made and is what the request reports.
    """
    from api.metadata.photo_writer import write_target

    use_sidecar = write_target(user)
    if not photo_ids or use_sidecar is None:
        return
    try:
        enqueue_task(write_photo_ratings, list(photo_ids), use_sidecar)
    except Exception:
        logger.exception(
            "Could not queue the rating write for %s photos of user %s",
            len(photo_ids),
            user.id,
        )


def queue_field_write(user: User, photo_ids: list[uuid.UUID], field: str) -> None:
    """Queue the write of ``field`` (a ``FIELD_WRITERS`` key) for these photos.

    Like ``queue_rating_write``, and queued once the edit commits: a
    rolled-back edit writes nothing, and the job never reads the value from
    before the edit.
    """
    from api.metadata.photo_writer import FIELD_WRITERS, write_target

    if field not in FIELD_WRITERS:
        raise ValueError(f"{field} is not written to files")
    use_sidecar = write_target(user)
    if not photo_ids or use_sidecar is None:
        return
    ids = list(photo_ids)

    def queue() -> None:
        try:
            enqueue_task(write_photo_fields, ids, field, use_sidecar)
        except Exception:
            logger.exception(
                "Could not queue the %s write for %s photos of user %s",
                field,
                len(ids),
                user.id,
            )

    transaction.on_commit(queue)


def queue_keyword_write(
    user: User, photo_ids: list[uuid.UUID], names: Collection[str]
) -> None:
    """Queue the write of the tags ``names`` of these photos as file keywords.

    One job for the whole edit, queued once it commits, like
    ``queue_field_write``. The job writes whether each photo has each tag
    when it runs (``photo_writer.write_keywords``).
    """
    from api.metadata.photo_writer import write_target

    use_sidecar = write_target(user)
    if not photo_ids or not names or use_sidecar is None:
        return
    ids = list(photo_ids)
    tag_names = sorted(set(names))

    def queue() -> None:
        try:
            enqueue_task(write_photo_keywords, ids, tag_names, use_sidecar)
        except Exception:
            logger.exception(
                "Could not queue the keyword write for %s photos of user %s",
                len(ids),
                user.id,
            )

    transaction.on_commit(queue)


def write_photo_ratings(photo_ids: list[uuid.UUID], use_sidecar: bool) -> int:
    """Write each photo's current rating to its file or sidecar; return the failures."""
    from api.metadata.photo_writer import FIELD_WRITERS
    from api.metadata.rating_claim import end_rating_write_unwritten

    return _write_where_owners_write(
        photo_ids, "rating", FIELD_WRITERS["rating"], end_rating_write_unwritten
    )


def retry_rating_writes(photo_ids: list[uuid.UUID]) -> int:
    from api.metadata.photo_writer import write_pending_rating
    from api.metadata.rating_claim import end_rating_write_unwritten

    return _write_where_owners_write(
        photo_ids, "rating", write_pending_rating, end_rating_write_unwritten
    )


def retry_keyword_writes(photo_ids: list[uuid.UUID]) -> int:
    from api.metadata.keyword_pending import end_keyword_write_unwritten
    from api.metadata.photo_writer import write_unwritten_keywords

    return _write_where_owners_write(
        photo_ids, "keywords", write_unwritten_keywords, end_keyword_write_unwritten
    )


def retry_waiting_writes(photo_ids: list[uuid.UUID], field: str) -> int:
    from functools import partial

    from api.metadata.photo_writer import FACE_TAGS, face_tags_target, write_target
    from api.metadata.waiting_writes import end_waiting_unwritten

    return _write_where_owners_write(
        photo_ids,
        field,
        partial(_write_waiting, field=field),
        partial(end_waiting_unwritten, field=field),
        face_tags_target if field == FACE_TAGS else write_target,
    )


def _write_waiting(photo: Photo, use_sidecar: bool, field: str) -> None:
    from api.metadata.photo_writer import FIELD_WRITERS, repeatable
    from api.metadata.waiting_writes import (
        AfterTheWriteError,
        DriveNotConnectedError,
        count_waiting_failure,
        end_waiting,
        wait_again,
        waiting_write,
    )

    waiting = waiting_write(photo, field)
    if waiting is None:
        return
    once = not repeatable(field, use_sidecar)
    if once:
        end_waiting(photo, field, waiting.edit)
    try:
        FIELD_WRITERS[field](photo, use_sidecar)
    except DriveNotConnectedError, AfterTheWriteError:
        raise
    except Exception:
        if once:
            wait_again(waiting)
        count_waiting_failure(photo, field, waiting.edit)
        raise
    if not once:
        end_waiting(photo, field, waiting.edit)


def _write_where_owners_write(
    photo_ids: list[uuid.UUID],
    field: str,
    write: Callable[[Photo, bool], None],
    end_unwritten: Callable[[list[uuid.UUID]], None],
    target_of: Callable[[User], bool | None] | None = None,
) -> int:
    from api.metadata.photo_writer import write_target
    from api.models import Photo

    targets: dict[bool | None, list[uuid.UUID]] = {}
    for photo in Photo.objects.filter(id__in=photo_ids).select_related("owner"):
        target = (target_of or write_target)(photo.owner)
        targets.setdefault(target, []).append(photo.id)
    failures = 0
    for use_sidecar, ids in targets.items():
        if use_sidecar is None:
            end_unwritten(ids)
        else:
            failures += _write_each(ids, field, write, use_sidecar)
    return failures


PENDING_RATINGS_FUNC = "api.metadata.jobs.write_pending_ratings"
PENDING_KEYWORDS_FUNC = "api.metadata.jobs.write_pending_keywords"
WAITING_WRITES_FUNC = "api.metadata.jobs.write_waiting_edits"
PENDING_WRITES_PER_RUN = 5000
PENDING_WRITES_PER_TASK = 500


def write_pending_ratings() -> int:
    from api.metadata.photo_writer import RATING_WRITE_KEY_PREFIX
    from api.metadata.rating_claim import RATING_WRITE_MAX_FAILURES
    from api.models import Photo

    if has_open_tasks(write_photo_ratings) or has_open_tasks(retry_rating_writes):
        return 0
    pending = Photo.objects.exclude(rating_edits=F("rating_edits_written")).filter(
        _retried("rating_write_failures", RATING_WRITE_MAX_FAILURES)
    )
    return _queue_pending(pending, RATING_WRITE_KEY_PREFIX, retry_rating_writes)


def write_pending_keywords() -> int:
    from api.metadata.keyword_pending import KEYWORD_WRITE_MAX_FAILURES
    from api.metadata.photo_writer import KEYWORD_WRITE_KEY_PREFIX
    from api.models import Photo

    if has_open_tasks(write_photo_keywords) or has_open_tasks(retry_keyword_writes):
        return 0
    pending = Photo.objects.filter(
        _retried("keyword_write_failures", KEYWORD_WRITE_MAX_FAILURES),
        unwritten_keywords__isnull=False,
    )
    return _queue_pending(pending, KEYWORD_WRITE_KEY_PREFIX, retry_keyword_writes)


def write_waiting_edits(after: int = 0) -> int:
    from api.models.waiting_write import WaitingWrite
    from api.photos.right_drive import on_wrong_drive

    if not after and has_open_tasks(retry_waiting_writes):
        return 0
    waiting = (
        WaitingWrite.objects.filter(photo__main_file__isnull=False, pk__gt=after)
        .order_by("pk")
        .values_list(
            *("pk", "field", "photo_id", "photo__owner_id", "photo__main_file__path"),
            named=True,
        )
    )
    here = (
        row
        for row in waiting.iterator()
        if not on_wrong_drive(row.photo__owner_id, row.photo__main_file__path)
    )
    rows = list(islice(here, PENDING_WRITES_PER_RUN))
    by_field: dict[str, list[uuid.UUID]] = {}
    for row in rows:
        by_field.setdefault(row.field, []).append(row.photo_id)
    for field, photo_ids in by_field.items():
        for chunk in batched(photo_ids, PENDING_WRITES_PER_TASK):
            enqueue_task(retry_waiting_writes, list(chunk), field)
    if len(rows) == PENDING_WRITES_PER_RUN:
        enqueue_task(write_waiting_edits, rows[-1].pk)
    return len(rows)


def write_what_waited_for_the_drive() -> None:
    from api.photos.right_drive import forget_drives

    forget_drives()
    write_pending_ratings()
    write_pending_keywords()
    write_waiting_edits()


def _retried(failures: str, max_failures: int) -> Q:
    from api.metadata.photo_writer import WRITE_BACK_MODES

    return Q(**{f"{failures}__lt": max_failures}) | ~Q(
        owner__save_metadata_to_disk__in=WRITE_BACK_MODES
    )


def _queue_pending(
    pending: QuerySet[Photo],
    kind: str,
    retry: Callable[[list[uuid.UUID]], int],
) -> int:
    from api.jobs.queue import open_dedupe_keys
    from api.metadata.file_claim import file_free, file_write_key_photo
    from api.photos.right_drive import on_wrong_drive

    waiting = {file_write_key_photo(kind, key) for key in open_dedupe_keys(f"{kind}:")}
    photo_ids: list[uuid.UUID] = []
    for photo_id, owner_id, path in (
        pending.filter(file_free())
        .order_by("id")
        .values_list("id", "owner_id", "main_file__path")
        .iterator()
    ):
        if str(photo_id) in waiting or on_wrong_drive(owner_id, path or ""):
            continue
        photo_ids.append(photo_id)
        if len(photo_ids) == PENDING_WRITES_PER_RUN:
            break
    for start in range(0, len(photo_ids), PENDING_WRITES_PER_TASK):
        enqueue_task(retry, photo_ids[start : start + PENDING_WRITES_PER_TASK])
    return len(photo_ids)


def write_photo_keywords(
    photo_ids: list[uuid.UUID], names: list[str], use_sidecar: bool
) -> int:
    """Write the tags ``names`` of each photo as its file keywords; return the failures."""
    from api.metadata.photo_writer import write_keywords

    def write(photo: Photo, use_sidecar: bool) -> None:
        write_keywords(photo, use_sidecar, names)

    return _write_each(photo_ids, "keywords", write, use_sidecar)


def write_photo_fields(
    photo_ids: list[uuid.UUID], field: str, use_sidecar: bool
) -> int:
    """Write each photo's current ``field`` to its file or sidecar.

    One ExifTool process writes them all. A photo whose write fails is
    logged and skipped; returns how many failed.
    """
    from api.metadata.photo_writer import FIELD_WRITERS

    return _write_each(photo_ids, field, FIELD_WRITERS[field], use_sidecar)


def _write_each(
    photo_ids: list[uuid.UUID],
    field: str,
    write: Callable[[Photo, bool], None],
    use_sidecar: bool,
) -> int:
    """Run ``write`` for each photo in one ExifTool process; return the failures."""
    from api.metadata.writer import MetadataWriteError, one_exiftool_process
    from api.models import Photo

    photos = Photo.objects.filter(id__in=photo_ids).select_related("main_file", "owner")
    failures = 0
    with one_exiftool_process():
        for photo in photos.iterator():
            try:
                write(photo, use_sidecar)
            except MetadataWriteError as error:
                failures += 1
                logger.warning(
                    "The %s of photo %s was not written: %s",
                    field,
                    photo.image_hash,
                    error,
                )
            except Exception:
                failures += 1
                logger.exception(
                    "Failed to write the %s of photo %s", field, photo.image_hash
                )
    if failures:
        logger.warning("%s of %s %s writes failed", failures, len(photo_ids), field)
    return failures
