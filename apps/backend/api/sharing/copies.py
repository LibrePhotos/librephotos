"""Full-size copies without metadata, for a library shared without originals.

An original file carries its GPS position, camera serial, keywords and the
rest inside it, whatever the owner's Location switch says. When the owner of
a library does not share original files (#2731), the recipient downloads and
plays this copy instead: a still re-encoded as a JPEG at its full size with
only its colour profile kept (as the thumbnails are), a video remuxed without
its container metadata (the recorded location lives there), its streams
copied as they are.

Copies are made on the first request and kept under
``MEDIA_ROOT/library_copies/<owner id>/``, named by ``image_hash`` like the
thumbnails, so every recipient reuses one. They go when the thumbnails of
that hash go (``api.photos.file_cleanup``) and, all of an owner's, when the
owner's last library share ends (``forget_owner_copies``).

Making one costs a decode and an encode (or a remux), so it is bounded: one
request makes a given copy (a lock file beside it) and the others are told to
come back (503 with ``Retry-After``), and each recipient makes at most
``COPIES_PER_HOUR`` new copies of one library an hour, counted on the share
row. An owner's copies go when their last share is deleted, by the API or by
a cascade (``register``).
"""

from __future__ import annotations

import datetime
import glob
import logging
import os
import shutil
import uuid
import zlib
from collections.abc import Callable, Iterator
from contextlib import contextmanager

from django.conf import settings
from django.db.models import F, Q
from django.db.models.signals import post_delete
from django.utils import timezone

from api.jobs.queue import enqueue_task_at
from api.mime import JPEG_EXTENSION, MP4_EXTENSION, extension
from api.models import CopyBudget, LibraryShare, Photo, User
from api.runtime import binaries
from api.video.no_metadata import NO_METADATA
from librephotos.instance_lock import try_lock

logger = logging.getLogger(__name__)

COPIES_DIR = "library_copies"
COPY_LOCKS_DIR = "library_copy_locks"
JPEG_QUALITY = 92
# Remuxing copies the streams, so it runs at disk speed; a video still being
# remuxed after this is stuck on the file.
REMUX_TIMEOUT = 600
# Without the container's metadata, and per stream too (a phone writes its
# handler and creation time there, a camera sometimes more).
VIDEO_NO_METADATA = (*NO_METADATA, "-map_metadata:s:v", "-1", "-map_metadata:s:a", "-1")
# New copies one recipient may have made in an hour; a copy already made is
# served without counting.
COPIES_PER_HOUR = 300
LOCK_SUFFIX = ".lock"
COPY_LOCK_STRIPES = 1024


class CopyUnavailableError(Exception):
    """No copy now: being made too slowly, or the recipient made too many."""


def copies_root() -> str:
    return os.path.join(settings.MEDIA_ROOT, COPIES_DIR)


def owner_copies_dir(owner_id: int | None) -> str:
    return os.path.join(copies_root(), str(owner_id))


def copy_lock_path(owner_id: int | None, name: str) -> str:
    stripe = zlib.crc32(f"{owner_id}/{name}".encode()) % COPY_LOCK_STRIPES
    return os.path.join(settings.MEDIA_ROOT, COPY_LOCKS_DIR, f"{stripe}{LOCK_SUFFIX}")


def copy_name(photo: Photo, original: str, tag: str = "") -> str:
    """The copy's file name: the hash, ``.jpg`` for a still, a video's own
    extension (its container is kept).

    ``tag`` names which picture of an edited photo it is a copy of
    (``api.editing.renditions.EditedPicture``), so a copy made from another
    version, even one finished after the copies were cleared, is never served.
    """
    stem = f"{photo.image_hash}.{tag}" if tag else photo.image_hash
    if photo.video:
        return stem + (extension(original) or MP4_EXTENSION)
    return stem + JPEG_EXTENSION


def _part_path(final: str) -> str:
    """A unique file beside ``final`` with the same extension, so ffmpeg and
    libvips pick the format from it and two writers never share one."""
    stem, suffix = os.path.splitext(final)
    return f"{stem}.{uuid.uuid4().hex}.part{suffix}"


def _write_still(source: str, part: str) -> None:
    from api.thumbnails import decoding

    image = decoding.full_size(source)
    image.write_to_file(part, Q=JPEG_QUALITY, keep="icc")


def _write_video(source: str, part: str) -> None:
    binaries.run_tool(
        "ffmpeg",
        [
            "-nostdin",
            "-loglevel",
            "error",
            "-y",
            "-i",
            source,
            "-map",
            "0:v",
            "-map",
            "0:a?",
            "-dn",
            "-sn",
            "-c",
            "copy",
            *VIDEO_NO_METADATA,
            part,
        ],
        timeout=REMUX_TIMEOUT,
    )


@contextmanager
def _copy_lock(lock: str) -> Iterator[bool]:
    os.makedirs(os.path.dirname(lock), exist_ok=True)
    with open(lock, "a+b") as handle:
        yield try_lock(handle)


def _hour() -> datetime.datetime:
    return timezone.now().replace(minute=0, second=0, microsecond=0)


def _allow_new_copy(owner_id: int | None, requester_id: int) -> bool:
    """Count one new copy of ``owner_id``'s photos for ``requester_id``; False
    past ``COPIES_PER_HOUR`` this hour.

    The count lives on the share row, so every worker process sees the same
    one. Two conditional updates, no read: one counts within the current
    hour, the other starts a new hour at one.
    """
    share = LibraryShare.objects.filter(
        owner_id=owner_id,  # owner-scope: the library the copy is of
        recipient_id=requester_id,
    )
    hour = _hour()
    counted = share.filter(copies_hour=hour, copies_made__lt=COPIES_PER_HOUR).update(
        copies_made=F("copies_made") + 1
    )
    if counted:
        return True
    if COPIES_PER_HOUR < 1:
        return False
    started = share.filter(
        Q(copies_hour__isnull=True) | Q(copies_hour__lt=hour)
    ).update(copies_hour=hour, copies_made=1)
    return bool(started)


def allow_album_copy(requester_id: int) -> bool:
    """Count one new copy for a reader through an album or a shared person
    (#464, #668); False past ``COPIES_PER_HOUR`` this hour.

    They have no library share row to count on, so the count is on their
    ``CopyBudget`` row, with the same two conditional updates as
    ``_allow_new_copy``: every worker process sees one count.
    """
    CopyBudget.objects.bulk_create(
        [CopyBudget(user_id=requester_id)], ignore_conflicts=True
    )
    budget = CopyBudget.objects.filter(user_id=requester_id)
    hour = _hour()
    counted = budget.filter(hour=hour, made__lt=COPIES_PER_HOUR).update(
        made=F("made") + 1
    )
    if counted:
        return True
    if COPIES_PER_HOUR < 1:
        return False
    started = budget.filter(Q(hour__isnull=True) | Q(hour__lt=hour)).update(
        hour=hour, made=1
    )
    return bool(started)


def _make(photo: Photo, original: str, final: str) -> str | None:
    import pyvips
    from PIL import UnidentifiedImageError

    part = _part_path(final)
    try:
        if photo.video:
            _write_video(original, part)
        else:
            _write_still(original, part)
        os.replace(part, final)
    except (
        binaries.ToolError,
        pyvips.Error,
        OSError,
        ValueError,
        UnidentifiedImageError,
    ):
        logger.warning("Could not make a copy without metadata of %s", photo.image_hash)
        _remove(part)
        return None
    return final


def ensure_copy(
    photo: Photo,
    original: str,
    requester_id: int,
    allow_new: Callable[[], bool] | None = None,
    tag: str = "",
) -> str | None:
    """The path of ``photo``'s copy without metadata, made now if missing.

    None when it cannot be made (an unreadable file, a codec the container
    cannot carry): the caller refuses rather than handing out the original.
    Raises ``CopyUnavailableError`` while another request is making it, or
    when ``requester_id`` made too many this hour: the view answers 503 with
    ``Retry-After`` at once instead of holding a worker. ``allow_new`` counts
    a new copy; by default on the library share of ``photo``'s owner.
    ``tag`` as in ``copy_name``.
    """
    final = os.path.join(
        owner_copies_dir(photo.owner_id), copy_name(photo, original, tag)
    )
    if os.path.exists(final):
        return final
    os.makedirs(os.path.dirname(final), exist_ok=True)
    with _copy_lock(copy_lock_path(photo.owner_id, os.path.basename(final))) as held:
        if not held:
            raise CopyUnavailableError(photo.image_hash)
        if os.path.exists(final):
            return final
        allowed = (
            allow_new()
            if allow_new is not None
            else _allow_new_copy(photo.owner_id, requester_id)
        )
        if not allowed:
            raise CopyUnavailableError(photo.image_hash)
        made = _make(photo, original, final)
    if made is not None and allow_new is None and not _shared(photo.owner):
        _remove(made)
        return None
    return made


def _shared(owner: User | None) -> bool:
    return owner is not None and LibraryShare.objects.owned_by(owner).exists()


def _remove(path: str) -> None:
    try:
        os.remove(path)
    except OSError:
        pass


def delete_copies(image_hash: str) -> None:
    """Remove the copies of ``image_hash``, of every tag (when its thumbnails go,
    and when its edit changes)."""
    pattern = os.path.join(
        glob.escape(copies_root()), "*", glob.escape(image_hash) + ".*"
    )
    for path in glob.glob(pattern):
        _remove(path)


def forget_owner_copies(owner_id: int) -> None:
    if _shared(User.objects.filter(pk=owner_id).first()):
        return
    shutil.rmtree(owner_copies_dir(owner_id), ignore_errors=True)


def forget_copies_after_last_share(
    sender: type[LibraryShare], instance: LibraryShare, using: str, **kwargs: object
) -> None:
    owner_id = instance.owner_id
    list(
        User.objects.using(using)
        .select_for_update(no_key=True)
        .filter(pk=owner_id)
        .values_list("pk", flat=True)
    )
    remaining = LibraryShare.objects.using(using).filter(
        owner_id=owner_id  # owner-scope: the deleted share's owner
    )
    if not remaining.exists():
        enqueue_task_at(forget_owner_copies, owner_id, at=timezone.now())


def register() -> None:
    post_delete.connect(
        forget_copies_after_last_share,
        sender=LibraryShare,
        dispatch_uid="api.sharing.copies.forget_copies_after_last_share",
    )
