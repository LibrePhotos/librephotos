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
import time
import uuid
import zlib
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from functools import partial
from itertools import batched

from django.conf import settings
from django.core.exceptions import ObjectDoesNotExist
from django.db.models import F, Model, Q, QuerySet
from django.db.models.signals import post_delete
from django.utils import timezone

from api.editing.files import picture_on_disk
from api.editing.thumbnail_source import served_cut
from api.jobs.queue import enqueue_task_at
from api.mime import JPEG_EXTENSION, MP4_EXTENSION, extension
from api.models import CopyBudget, LibraryShare, Photo, PhotoEdit, User
from api.models.file import content_hash
from api.photos.right_drive import on_wrong_drive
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
ABANDONED_AFTER_SECONDS = 60 * 60
PHOTOS_A_QUERY = 500


class CopyUnavailableError(Exception):
    """No copy now: being made too slowly, or the recipient made too many."""


def copies_root() -> str:
    return os.path.join(settings.MEDIA_ROOT, COPIES_DIR)


def owner_copies_dir(owner_id: int | None) -> str:
    return os.path.join(copies_root(), str(owner_id))


def copy_lock_path(owner_id: int | None, image_hash: str) -> str:
    stripe = zlib.crc32(f"{owner_id}/{image_hash}".encode()) % COPY_LOCK_STRIPES
    return os.path.join(settings.MEDIA_ROOT, COPY_LOCKS_DIR, f"{stripe}{LOCK_SUFFIX}")


def copy_tag(main_file_id: str | None, image_hash: str, orientation: int | None) -> str:
    tag = content_hash(main_file_id or image_hash)
    if orientation in (None, 1):
        return tag
    return f"{tag}-o{orientation}"


def cut_tag(version: int) -> str:
    return f"trim{version}"


def content_tag(photo: Photo) -> str:
    try:
        orientation = photo.metadata.orientation
    except ObjectDoesNotExist:
        orientation = None
    return copy_tag(photo.main_file_id, photo.image_hash, orientation)


def copy_name(photo: Photo, original: str, tag: str) -> str:
    stem = f"{photo.image_hash}.{tag}"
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


def _count_copy[M: Model](rows: QuerySet[M], hour_column: str, made: str) -> bool:
    hour = _hour()
    this_hour = rows.filter(
        **{f"{hour_column}__gte": hour, f"{made}__lt": COPIES_PER_HOUR}
    )
    one_more = {made: F(made) + 1}
    if this_hour.update(**one_more):
        return True
    if COPIES_PER_HOUR < 1:
        return False
    before = Q(**{f"{hour_column}__isnull": True}) | Q(**{f"{hour_column}__lt": hour})
    if rows.filter(before).update(**{hour_column: hour, made: 1}):
        return True
    return bool(this_hour.update(**one_more))


def _allow_new_copy(owner_id: int | None, requester_id: int) -> bool:
    """Count one new copy of ``owner_id``'s photos for ``requester_id``; False
    past ``COPIES_PER_HOUR`` this hour.
    """
    share = LibraryShare.objects.filter(
        owner_id=owner_id,  # owner-scope: the library the copy is of
        recipient_id=requester_id,
    )
    return _count_copy(share, "copies_hour", "copies_made")


def allow_album_copy(requester_id: int) -> bool:
    """Count one new copy for a reader through an album or a shared person
    (#464, #668); False past ``COPIES_PER_HOUR`` this hour.
    """
    CopyBudget.objects.bulk_create(
        [CopyBudget(user_id=requester_id)], ignore_conflicts=True
    )
    return _count_copy(CopyBudget.objects.filter(user_id=requester_id), "hour", "made")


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
    folder = owner_copies_dir(photo.owner_id)
    final = os.path.join(folder, copy_name(photo, original, tag or content_tag(photo)))
    if os.path.exists(final):
        return final
    try:
        os.makedirs(folder, exist_ok=True)
        with _copy_lock(copy_lock_path(photo.owner_id, photo.image_hash)) as held:
            if not held:
                raise CopyUnavailableError(photo.image_hash)
            if os.path.exists(final):
                return final
            if not os.path.exists(original) or on_wrong_drive(photo.owner_id, original):
                return None
            made = _make_counted(
                photo,
                original,
                final,
                allow_new or partial(_allow_new_copy, photo.owner_id, requester_id),
            )
            if made is None or allow_new is not None or _shared(photo.owner):
                return made
            _remove(made)
            return None
    except OSError:
        logger.warning(
            "No folder for the copy without metadata of %s", photo.image_hash
        )
        return None


def _make_counted(
    photo: Photo, original: str, final: str, allow_new: Callable[[], bool]
) -> str | None:
    source = _source(photo)
    if source is None or source[0] != photo.main_file_id or not allow_new():
        raise CopyUnavailableError(photo.image_hash)
    made = _make(photo, original, final)
    if made is None:
        return None
    _remove_copies(photo.image_hash, str(photo.owner_id), but=os.path.basename(made))
    now = _source(photo)
    if now == source:
        return made
    _remove(made)
    if now is None:
        return None
    raise CopyUnavailableError(photo.image_hash)


def _source(photo: Photo) -> tuple[str | None, int | None] | None:
    row = Photo.objects.filter(pk=photo.pk, image_hash=photo.image_hash)
    return row.values_list("main_file_id", "metadata__orientation").first()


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
    _remove_copies(image_hash, "*")


def _remove_copies(image_hash: str, owner: str, but: str | None = None) -> None:
    pattern = os.path.join(
        glob.escape(copies_root()), owner, glob.escape(image_hash) + ".*"
    )
    for path in glob.glob(pattern):
        if os.path.basename(path) != but:
            _remove(path)


def remove_orphaned_copies(now: float | None = None) -> None:
    cutoff = (time.time() if now is None else now) - ABANDONED_AFTER_SECONDS
    for paths in batched(_copies_older_than(cutoff), PHOTOS_A_QUERY, strict=False):
        current = _current_tags({_copy_of(path)[1] for path in paths})
        for path in paths:
            if _is_part(path) or _is_untagged(path):
                _remove(path)
            elif current.get(_copy_of(path)) != _tag_of(path):
                _remove(path)


def _current_tags(hashes: set[str]) -> dict[tuple[str, str], str | None]:
    rows = list(
        Photo.objects.filter(image_hash__in=hashes).values_list(
            "pk",
            "owner_id",
            "image_hash",
            "main_file_id",
            "metadata__orientation",
            "video",
        )
    )
    edits = {
        edit.pk: edit
        for edit in PhotoEdit.objects.filter(pk__in=[row[0] for row in rows])
        if edit.shown
    }
    current: dict[tuple[str, str], str | None] = {}
    for pk, owner_id, image_hash, main_file_id, orientation, video in rows:
        edit = edits.get(pk)
        if video and edit is not None and edit.trimmed:
            cut = served_cut(image_hash, edit, owner=False)
            current[(str(owner_id), image_hash)] = cut_tag(cut[0]) if cut else None
            continue
        if video:
            edit = None
        if edit is None:
            tag: str | None = copy_tag(main_file_id, image_hash, orientation)
        else:
            found = picture_on_disk(
                image_hash, edit.version, edit.rendition == PhotoEdit.Rendition.READY
            )
            tag = found[1] if found else None
        current[(str(owner_id), image_hash)] = tag
    return current


def _tag_of(path: str) -> str:
    return os.path.splitext(os.path.basename(path).split(".", 1)[1])[0]


def _copies_older_than(cutoff: float) -> Iterator[str]:
    for path in glob.iglob(os.path.join(glob.escape(copies_root()), "*", "*")):
        try:
            if os.stat(path).st_mtime < cutoff:
                yield path
        except OSError:
            continue


def _copy_of(path: str) -> tuple[str, str]:
    folder, name = os.path.split(path)
    return os.path.basename(folder), name.split(".", 1)[0]


def _is_part(path: str) -> bool:
    return os.path.splitext(path)[0].endswith(".part")


def _is_untagged(path: str) -> bool:
    return os.path.basename(path).count(".") == 1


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
