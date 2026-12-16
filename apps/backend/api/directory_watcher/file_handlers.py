"""
File and Photo creation handlers.

This module contains functions for creating File records and grouping
them into Photo objects.
"""

import contextlib
import datetime
import logging
import os
import tempfile
from collections.abc import Callable, Collection, Sequence
from functools import partial
from typing import NamedTuple
from uuid import UUID

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from api.accounts.library_lock import share_library_folders
from api.directory_watcher.file_grouping import (
    FILE_TYPE_PRIORITY,
    find_matching_image_for_video,
    find_matching_jpeg_photo,
    get_file_grouping_key,
    get_sidecar_grouping_keys,
    select_main_file,
)
from api.directory_watcher.generated_content import discard_generated_content
from api.directory_watcher.live_photos import (
    is_joined,
    moves_with,
    release_from_sibling,
    settle,
    split_group,
)
from api.directory_watcher.other_drives import swapped_meanwhile
from api.directory_watcher.utils import (
    count_left_library,
    is_job_cancelled,
    item_key,
    update_scan_counter,
)
from api.duplicates.perceptual_hash import (
    are_duplicates,
    calculate_hash_from_thumbnail,
    calculate_perceptual_hash,
)
from api.editing import renditions
from api.editing.thumbnail_source import shows_edit
from api.faces.people import lock_people_and_faces
from api.metadata import edits, photo_reader, takeout
from api.metadata.datetime_rules import CaptureTime
from api.metadata.photo_datetime import dated_by_file_time, extract_date_time
from api.metadata.reader import MetadataReadError
from api.models import File, LongRunningJob, Person, Photo, Thumbnail, User
from api.models.file import (
    content_hash,
    hash_for_owner,
    hash_owner_part,
)
from api.models.person import recount_people
from api.models.photo import CategorySource, PhotoQuerySet
from api.models.photo_search import PhotoSearch
from api.photos import indexed_mtimes
from api.photos.file_removal import remove_file, remove_files_named_after
from api.photos.media_files import (
    calculate_hash,
    detect_file_type,
    get_or_create_file,
    is_metadata,
    is_raw,
    is_valid_media,
    is_video,
    looks_like_media,
)
from api.photos.paths import library_of
from api.photos.row_locks import lock_edits_and_photos
from api.places.membership import refresh_photo_places
from api.runtime.features import feature_enabled
from api.stacks.live_photo import (
    extract_embedded_motion_video,
    has_embedded_motion_video,
)
from api.thumbnails import render
from api.thumbnails.render import render_big_thumbnail_to
from api.thumbnails.unreadable import undecodable
from api.video import color, transcode_cache

logger = logging.getLogger(__name__)


def _content_changed(stored_hash: str, disk_hash: str) -> bool:
    """Do these two hashes mean "same path, different bytes"?

    Only the content part may be compared: a File has no owner and
    ``calculate_hash`` appends the user id, so the same bytes hash differently
    per user and a second user scanning a path the first one already indexed
    would otherwise look like an endless replacement.
    """
    return content_hash(stored_hash) != content_hash(disk_hash)


# What a byte change costs the photos holding the file.
SAME_PICTURE = "same_picture"  # bookkeeping only
SIMILAR_PICTURE = "similar_picture"  # re-encoded or retouched: as UNCOMPARABLE
NEW_PICTURE = "new_picture"  # everything derived from the old one goes
UNCOMPARABLE = "uncomparable"  # rebuild what is cheap, keep what was labelled

# The verdicts that rebuild the thumbnails in place and keep everything else.
_REBUILD_ONLY = (SIMILAR_PICTURE, UNCOMPARABLE)

# How many of the 64 bits of the rendered perceptual hash may differ for the
# picture to count as the one indexed (#2051). Re-saving a JPEG at any quality
# changes none, a light exposure edit up to 4, a 5 % crop 4 to 14; two different
# photos differ in 18 or more.
SIMILAR_PICTURE_DISTANCE = 4


def _rendered_perceptual_hash(
    path: str,
    local_orientation: int,
    legacy: bool = False,
    height: int | None = None,
) -> str | None:
    """The perceptual hash of ``path`` as ``_process_photo`` would record it.

    ``Photo.perceptual_hash`` is taken from the big thumbnail rather than the
    original, so the candidate has to go through the same resize to be
    comparable: ``height`` is that of the indexed big thumbnail, which
    BIG_THUMBNAIL_HEIGHT may no longer match. ``legacy`` renders it as older
    releases did. Returns None when no comparison is possible.
    """
    if is_video(path):
        return None
    try:
        with tempfile.TemporaryDirectory() as tmp:
            rendered = os.path.join(tmp, "candidate.webp")
            render_big_thumbnail_to(
                path, rendered, local_orientation, legacy, height=height
            )
            return calculate_perceptual_hash(rendered)
    except Exception as error:
        if undecodable(error):
            logger.warning(
                "could not render %s to compare it with the index: %s", path, error
            )
        else:
            logger.exception("could not render %s to compare it with the index", path)
        return None


def _picture_verdict(photo: Photo | None, path: str) -> str:
    """Did the picture change with the bytes, stay the same, or can't we tell?

    Rewriting a rating or a face region into the original changes the bytes
    while leaving the picture alone, and so does any other tool that edits the
    metadata in place. Those must not cost the photo its faces and its place in
    the timeline, so the stored perceptual hash decides.

    Videos have no cheap perceptual hash here, a photo that never got one has
    nothing to compare against, and a photo that still carries a LibrePhotos
    rotation in ``local_orientation`` cannot be compared either: whether the
    file's own EXIF carries that rotation too depends on the format and on when
    it was rotated, so rendering it again may apply the rotation twice and the
    two sides would disagree about orientation rather than about the picture.
    Guessing either way is wrong in those cases, so the two halves of the
    decision are split: what is cheap to rebuild is rebuilt, and what a person
    may have corrected by hand is kept.

    A MEDIA_FILE rotate of a format that renders its EXIF orientation moves the
    rotation into the file and resets ``local_orientation`` to 1
    (``api.metadata.photo_writer._fold_rotation_into_file``), so those photos do take the
    comparison.
    """
    if photo is None or not photo.perceptual_hash or photo.local_orientation != 1:
        return UNCOMPARABLE
    stored = photo.perceptual_hash
    indexed = render.big_thumbnail_size(photo.image_hash)
    candidate = _rendered_perceptual_hash(
        path, photo.local_orientation, height=indexed[1] if indexed else None
    )
    if candidate == stored:
        return SAME_PICTURE
    # The photo may have been indexed before thumbnails were rendered the way
    # they are now, and a hash taken from that render flips a few bits.
    legacy = _rendered_perceptual_hash(path, photo.local_orientation, legacy=True)
    return _compare_renders(stored, candidate, legacy)


def _compare_renders(stored: str, candidate: str | None, legacy: str | None) -> str:
    """The verdict once the current render's hash did not match exactly.

    A few bits apart is the same picture saved again, by another tool or with
    a light edit (#2051): its faces and what was found in it still apply, but
    its thumbnails may no longer show it, so they are rebuilt.
    """
    if legacy == stored:
        return SAME_PICTURE
    if any(
        are_duplicates(stored, rendered, SIMILAR_PICTURE_DISTANCE)
        for rendered in (candidate, legacy)
    ):
        return SIMILAR_PICTURE
    if candidate is None or legacy is None:
        return UNCOMPARABLE
    return NEW_PICTURE


def _shown_from(file: File, holders: Collection[UUID]) -> PhotoQuerySet:
    rendered_from = Q(thumbnail__rendered_from=file.hash)
    unknown = Q(thumbnail=None) | Q(thumbnail__rendered_from="")
    keyed = Q(image_hash__startswith=content_hash(file.hash), main_file=file)
    return Photo.objects.filter(rendered_from | (unknown & keyed), pk__in=holders)


def _shown_from_nothing_else(file: File, holders: Collection[UUID]) -> set[UUID]:
    photos = Photo.objects.filter(pk__in=holders, main_file=file)
    unshown = photos.exclude(pk__in=_shown_from(file, holders).values("pk"))
    return {
        photo.pk
        for photo in unshown.select_related("thumbnail")
        if not _shown_from_another_file(photo, file)
    }


def _shown_from_another_file(photo: Photo, file: File) -> bool:
    others = set(photo.files.exclude(pk=file.pk).values_list("hash", flat=True))
    thumbnail: Thumbnail | None = getattr(photo, "thumbnail", None)
    if thumbnail is not None and thumbnail.rendered_from:
        return thumbnail.rendered_from in others
    return content_hash(photo.image_hash) in {content_hash(other) for other in others}


def _photo_to_compare(user: User, file: File) -> Photo | None:
    keyed = _shown_from(file, _holders(file))
    scanned = keyed.owned_by(user).first()
    if scanned and scanned.perceptual_hash:
        return scanned
    return (
        keyed.exclude(perceptual_hash__isnull=True).exclude(perceptual_hash="").first()
        or scanned
    )


def _discard_embedded_media(file: File) -> None:
    """Drop the motion videos extracted from a file that is about to change.

    ``_attach_embedded_motion_video`` only runs when a Photo is created, so a
    replaced Live Photo would otherwise keep serving the motion video of the
    picture that is gone and never extract the new one.
    """
    for embedded in list(file.embedded_media.all()):
        file.embedded_media.remove(embedded)
        for photo in Photo.objects.filter(files=embedded):
            photo.files.remove(embedded)
        embedded_path = embedded.path
        embedded.delete()
        remove_file(embedded_path)


def _discard_faces(photo: Photo) -> None:
    """Delete the face crops of a replaced picture and repair the people they fed.

    The crops are named after the image hash and are served by parsing it back
    out of the file name, so they cannot survive the hash moving. Deleting the
    rows leaves the people counts and covers describing faces that no longer
    exist, so both are recomputed here. The new picture's faces are found by
    the next incremental Scan Faces, which covers photos not scanned (#2199).
    """
    people, _ = lock_people_and_faces([photo.pk])
    covered = Person.objects.filter(pk__in=people, cover_photo=photo)
    lost_covers = set(covered.values_list("pk", flat=True))
    photo.faces.all().delete()
    photo.faces_scanned_at = None
    Photo.objects.filter(pk=photo.pk).update(faces_scanned_at=None)

    recount_people(people, lost_covers)


def _discard_cheap_derived_content(photo: Photo, old_hash: str) -> None:
    """Drop what the new bytes certainly invalidate and nothing else.

    The cached transcode is named after the image hash, and the dominant colour
    and the ThumbHash were sampled from the picture; all are cheap to rebuild
    and wrong to keep.
    """
    transcode_cache.discard(old_hash)

    thumbnail = getattr(photo, "thumbnail", None)
    if thumbnail:
        thumbnail.dominant_color = None
        thumbnail.thumbhash = None
        thumbnail.save(update_fields=["dominant_color", "thumbhash"])
        render.request_thumbnails(photo, thumbnail.pk)


def _discard_derived_content(photo: Photo, old_hash: str) -> None:
    """Throw away everything that still describes the picture that was replaced.

    The thumbnails are named after the old image hash, so they go with it. The
    things, generated caption, search embedding and text go too (#2041): their
    jobs select photos that have none, so the next runs make them again.
    """
    _discard_cheap_derived_content(photo, old_hash)
    _discard_faces(photo)
    discard_generated_content(photo)
    Thumbnail.objects.filter(pk=photo.pk).update(thumbnail_big="", square_thumbnail="")
    remove_files_named_after(old_hash)


def _regenerate_thumbnails(photo: Photo) -> None:
    """Rebuild a photo's thumbnails, and with them its perceptual hash.

    Every photo holding the changed file needs this, not just the scanning
    user's: the File row is shared between users who scan the same directory,
    and the other user's photo would otherwise keep showing the old picture.
    """
    try:
        if photo.video:
            # The stored colour fields describe the bytes that were replaced;
            # the poster frame and the animated thumbnails decide whether to
            # tonemap from them, so the new bytes are asked first.
            color.record(photo)
        thumbnail, _ = Thumbnail.objects.get_or_create(photo=photo)
        render.regenerate_thumbnails(thumbnail)
    except Exception:
        logger.warning(
            "could not regenerate thumbnails for photo %s (%s)",
            photo.pk,
            photo.image_hash,
            exc_info=True,
        )


class Reindexed(NamedTuple):
    """What ``rekey_replaced_file`` made of a changed file."""

    #: SAME_PICTURE, SIMILAR_PICTURE, NEW_PICTURE or UNCOMPARABLE.
    verdict: str
    #: The scanning user's photo the file is the main file of, if any.
    photo: Photo | None


def reindex_replaced_file(user: User, path: str, hash_value: str) -> Photo | None:
    """``rekey_replaced_file``, for the scan: the photo the file is the main file of."""
    reindexed = rekey_replaced_file(user, path, hash_value)
    return reindexed.photo if reindexed else None


def rekey_replaced_file(user: User, path: str, hash_value: str) -> Reindexed | None:
    """Re-point the rows of ``path`` at its new content after an in-place change.

    ``get_or_create_file`` matches on path alone, so a file whose bytes changed under
    the same name keeps its old hash forever. Every derived artefact is keyed
    on ``Photo.image_hash`` - thumbnails are only generated when no file named
    after it exists yet - so the library would keep showing the picture that is
    no longer there.

    Bytes changing and the picture changing are two different things. When the
    perceptual hash says the picture is the same (a metadata write, ours or
    anyone else's), this is pure bookkeeping: the File row moves onto the new
    hash and nothing else is touched. Only a picture that really changed costs
    the photo its derived content. When the two cannot be compared at all, or
    the picture was only saved again with a few bits of its hash flipped, the
    thumbnails and the cached transcode are rebuilt but the faces stay.

    The Photo rows survive with their ids, albums and shares in every case.
    Except for a new picture, ``Photo.image_hash`` keeps naming the content the
    photo was indexed from (its thumbnails and face crops are named after it),
    so it can differ from the hash of its file afterwards; a lookup by content
    asks both (``PhotoQuerySet.holding_content``).

    Returns the verdict and the Photo the changed file is the main file of;
    None when nothing was re-keyed (no change, another user's file, or new
    contents that are indexed already).
    """
    existing = File.objects.filter(path=path).first()
    if existing is None or not _content_changed(existing.hash, hash_value):
        return None

    if hash_owner_part(existing.hash) != hash_owner_part(hash_value):
        logger.info(
            "%s is indexed under another user's hash, leaving it to their scan", path
        )
        return None

    if File.objects.filter(hash=hash_value).exists():
        logger.error(
            "changed file %s matches an already indexed file, not re-indexing", path
        )
        return None

    verdict = _picture_verdict(_photo_to_compare(user, existing), path)
    logger.info(
        "content of %s changed (%s), re-keying as %s", path, verdict, hash_value
    )

    rekeyed = _rekey(user, existing, hash_value, verdict)
    if rekeyed is None:
        return None

    for photo in Photo.objects.filter(pk__in=rekeyed.rebuild):
        if not renditions.render_again(photo):
            _regenerate_thumbnails(photo)

    if verdict == NEW_PICTURE and rekeyed.main_photo:
        _attach_embedded_motion_video(user, rekeyed.main_photo, rekeyed.file)

    return Reindexed(verdict, rekeyed.main_photo)


class _Rekeyed(NamedTuple):
    file: File
    main_photo: Photo | None
    rebuild: list[UUID]


class HoldersMovedError(Exception):
    pass


HOLDER_LOOKUP_ATTEMPTS = 3


def _holders(file: File) -> set[UUID]:
    through = Photo.files.through.objects.filter(file_id=file.pk)
    attached = set(through.values_list("photo_id", flat=True))
    photos = Photo.objects.filter(main_file__isnull=False)
    as_main = set(photos.filter(main_file=file).values_list("pk", flat=True))
    keyed = set(photos.filter(image_hash=file.hash).values_list("pk", flat=True))
    present = Photo.objects.filter(pk__in=attached | as_main | keyed, removed=False)
    return set(present.values_list("pk", flat=True))


def _rekey(
    user: User, existing: File, hash_value: str, verdict: str
) -> _Rekeyed | None:
    for _ in range(HOLDER_LOOKUP_ATTEMPTS):
        seen = _holders(existing)
        with contextlib.suppress(HoldersMovedError), transaction.atomic():
            holders = _lock_holders(existing, seen)
            if holders is None:
                return None
            return _rekey_holders(user, existing, hash_value, verdict, holders)
    raise HoldersMovedError(
        f"the photos of file {existing.hash} changed {HOLDER_LOOKUP_ATTEMPTS} times"
    )


def _lock_holders(file: File, seen: set[UUID]) -> set[UUID] | None:
    lock_edits_and_photos(seen)
    if not File.objects.select_for_update().filter(pk=file.pk):
        return None
    holders = _holders(file)
    if holders - seen:
        raise HoldersMovedError
    return holders


def _rekey_holders(
    user: User, existing: File, hash_value: str, verdict: str, holders: set[UUID]
) -> _Rekeyed:
    shown_from = set(_shown_from(existing, holders).values_list("pk", flat=True))
    followers = _shown_from_nothing_else(existing, holders)
    main_photo_ids = set(
        Photo.objects.filter(main_file=existing).values_list("pk", flat=True)
    )
    main_photo: Photo | None = None
    rebuild: list[UUID] = []
    if verdict == NEW_PICTURE:
        _discard_embedded_media(existing)
    new_file = existing.rekey(hash_value, detect_file_type(existing.path))
    indexed_mtimes.forget_read(holders)
    Thumbnail.objects.filter(pk__in=shown_from).update(rendered_from=new_file.hash)
    for photo in Photo.objects.filter(pk__in=holders):
        if photo.pk in main_photo_ids and photo.owner_id == user.id:
            main_photo = photo
        if photo.pk in followers or (
            photo.pk in shown_from and verdict in _REBUILD_ONLY
        ):
            _discard_cheap_derived_content(photo, photo.image_hash)
        elif photo.pk in shown_from and verdict == NEW_PICTURE:
            _become_new_picture(photo, hash_value)
        else:
            continue
        rebuild.append(photo.pk)
    return _Rekeyed(new_file, main_photo, rebuild)


def _become_new_picture(photo: Photo, hash_value: str) -> None:
    old_hash = photo.image_hash
    _discard_derived_content(photo, old_hash)
    renditions.forget_edit(photo)
    photo.image_hash = hash_for_owner(hash_value, photo.owner_id)
    photo.added_on = timezone.now()
    photo.save(update_fields=["image_hash", "added_on", "last_modified"])


def create_file_record(user: User, path: str) -> File | None:
    """
    Phase 1: Create a File record for a path without creating/grouping Photos.

    This is the first phase of the two-phase scan architecture:
    - Phase 1: Create File records for all discovered files (this function)
    - Phase 2: Group files into Photos by (directory, basename)

    This separation eliminates race conditions where concurrent processing
    of RAW and JPEG files could create separate Photos instead of grouping them.

    Args:
        user: The owner of the file
        path: The file path

    Returns:
        File object if created/found, None if invalid media
    """
    if not is_valid_media(path=path, user=user):
        return None

    hash_value = calculate_hash(user, path)

    # Skip if this is embedded media (already attached to another file)
    if File.embedded_media.through.objects.filter(Q(to_file_id=hash_value)).exists():
        logger.warning("embedded content file found %s", path)
        return None

    reindex_replaced_file(user, path, hash_value)

    # Create the File record (File.create handles race conditions via unique path constraint)
    file = get_or_create_file(path, user, hash_value)
    return file


def _attach_embedded_motion_video(user: User, photo: Photo, file: File) -> File | None:
    """Extract a Google/Samsung Live Photo motion video and attach it as a variant."""
    if not (
        has_embedded_motion_video(file.path)
        and settings.FEATURE_PROCESS_EMBEDDED_MEDIA
        and feature_enabled("VIDEO")
    ):
        return None

    em_path = extract_embedded_motion_video(file.path, file.hash)
    if not em_path:
        return None

    em_file = get_or_create_file(em_path, user)
    file.embedded_media.add(em_file)
    photo.files.add(em_file)
    return em_file


def _adopt_files_into_photo(
    photo: Photo, files: list[File], main_file: File, job_id: UUID | str
) -> bool:
    """Attach missing files to an existing Photo and upgrade its main_file."""
    for f in files:
        if not photo.files.filter(hash=f.hash).exists():
            photo.files.add(f)
            logger.info(
                "job %s: Attached file %s to existing Photo %s",
                job_id,
                f.path,
                photo.image_hash,
            )

    if not photo.main_file:
        if not photo.removed:
            _set_main_file(photo, main_file)
        return False

    current_priority = FILE_TYPE_PRIORITY.get(photo.main_file.type, 999)
    if FILE_TYPE_PRIORITY.get(main_file.type, 999) < current_priority:
        _set_main_file(photo, main_file)
        return True
    return False


def _set_main_file(photo: Photo, main_file: File) -> None:
    photo.main_file = main_file
    photo.video = main_file.type == File.VIDEO
    photo.save(update_fields=["main_file", "video"])


def _lock_photo_row(photo: Photo) -> None:
    list(
        Photo.objects.select_for_update(no_key=True)
        .filter(pk=photo.pk)
        .values_list("pk", flat=True)
    )


def _lock_file_row(file: File) -> None:
    list(
        File.objects.select_for_update(no_key=True)
        .filter(pk=file.pk)
        .values_list("pk", flat=True)
    )


def _insert_photo(
    user: User, image_hash: str, main_file: File, files: list[File], video: bool
) -> Photo:
    photo = Photo(
        owner=user,
        image_hash=image_hash,
        added_on=timezone.now(),
        geolocation_json={},
        video=video,
        main_file=main_file,
    )
    photo.save()
    photo.files.add(*files)
    return photo


class LeftLibraryError(Exception):
    pass


class WalkedLibrary(NamedTuple):
    version: str
    paths: Sequence[str]


def left_library(user: User, walked: WalkedLibrary) -> list[str]:
    library = library_of(user)
    if library.version() == walked.version:
        return []
    return [path for path in walked.paths if not library.contains(path)]


def _require_library(user: User, walked: WalkedLibrary) -> None:
    share_library_folders()
    current = (
        User.objects.filter(pk=user.pk)
        .only("scan_directory", "upload_directory", "excluded_folders")
        .first()
    )
    left = list(walked.paths) if current is None else left_library(current, walked)
    if left:
        raise LeftLibraryError(left)


class _Grouped(NamedTuple):
    photo: Photo
    created: bool
    main_file_changed: bool


def _first_photo(
    lookups: Sequence[PhotoQuerySet], order: Sequence[str]
) -> Photo | None:
    pks = [
        pk
        for lookup in lookups
        for pk in lookup.order_by(*order).values_list("pk", flat=True)[:1]
    ]
    if not pks:
        return None
    return Photo.objects.filter(pk__in=pks).order_by(*order).first()


def group_files_into_photo(
    user: User,
    files: list[File],
    job_id: UUID | str,
    walked: WalkedLibrary | None = None,
    apart: bool = False,
) -> Photo | None:
    """
    Phase 2: Group a list of related files into a single Photo.

    Creates a new Photo with the given files as variants, selecting the
    best file as main_file based on type priority (IMAGE > VIDEO > RAW > METADATA).

    This function should be called with all files that share the same
    (directory, basename) - e.g., IMG_001.jpg, IMG_001.CR2, IMG_001.xmp.

    Args:
        user: The owner of the photo
        files: List of File objects to group (must not be empty)
        job_id: Job ID for logging

    Returns:
        The created Photo, or None if no valid files
    """
    if not files:
        return None

    # Filter out metadata files for main photo creation - they're sidecars
    non_metadata_files = _media_files(files)

    if not non_metadata_files:
        # Only metadata files - no photo to create
        logger.warning("job %s: Only metadata files in group, skipping", job_id)
        return None

    # Select main file based on priority
    main_file = select_main_file(non_metadata_files)
    if not main_file:
        return None

    group = partial(_photo_for_group, user, files, main_file, job_id, walked)
    if apart:
        group = partial(_released_from_siblings, user, files, group)
    try:
        grouped = group()
    except IntegrityError:
        grouped = group()
    photo = grouped.photo
    if grouped.main_file_changed:
        renditions.follow_main_file(photo)
    if not grouped.created:
        return photo

    if _attach_embedded_motion_video(user, photo, main_file):
        photo.save(update_fields=["last_modified"])

    logger.info(
        "job %s: Created Photo %s with %s file(s)", job_id, photo.image_hash, len(files)
    )
    return photo


@transaction.atomic
def _released_from_siblings(
    user: User, files: list[File], group: Callable[[], _Grouped]
) -> _Grouped:
    holders = Photo.objects.owned_by(user).filter(
        Q(main_file__in=files) | Q(files__in=files)
    )
    rows = Photo.objects.filter(pk__in=holders.values("pk")).order_by("pk")
    list(rows.select_for_update().values_list("pk"))
    was_hidden = any([release_from_sibling(user, file) for file in files])
    grouped = group()
    if was_hidden:
        Photo.objects.filter(pk=grouped.photo.pk).update(hidden=True)
    return grouped


def _group_photo(
    user: User, non_metadata_files: list[File], main_file: File, image_hash: str
) -> Photo | None:
    owned = Photo.objects.owned_by(user)
    return (
        owned.filter(main_file=main_file).first()
        or _first_photo(
            [
                owned.filter(main_file__in=non_metadata_files),
                owned.filter(files__in=non_metadata_files),
            ],
            ["pk"],
        )
        or owned.filter(image_hash=image_hash, removed=False).first()
    )


class GroupLookupMovedError(Exception):
    pass


GROUP_LOOKUP_ATTEMPTS = 3


def _media_files(files: list[File]) -> list[File]:
    return [f for f in files if f.type != File.METADATA_FILE]


def _photo_for_group(
    user: User,
    files: list[File],
    main_file: File,
    job_id: UUID | str,
    walked: WalkedLibrary | None,
) -> _Grouped:
    non_metadata_files = _media_files(files)
    image_hash = hash_for_owner(main_file.hash, user.id)
    for _ in range(GROUP_LOOKUP_ATTEMPTS):
        seen = _group_photo(user, non_metadata_files, main_file, image_hash)
        with transaction.atomic():
            if walked is not None:
                _require_library(user, walked)
            if seen is not None:
                _lock_photo_row(seen)
            _lock_file_row(main_file)
            existing = _group_photo(user, non_metadata_files, main_file, image_hash)
            if _pk_of(existing) != _pk_of(seen):
                continue
            if existing is not None:
                changed = _adopt_files_into_photo(existing, files, main_file, job_id)
                return _Grouped(existing, created=False, main_file_changed=changed)
            video = main_file.type == File.VIDEO
            photo = _insert_photo(user, image_hash, main_file, files, video)
            return _Grouped(photo, created=True, main_file_changed=False)
    raise GroupLookupMovedError(
        f"the photo of file {main_file.hash} changed {GROUP_LOOKUP_ATTEMPTS} times"
    )


def _pk_of(photo: Photo | None) -> UUID | None:
    return None if photo is None else photo.pk


def _find_photo_for_sidecar(user: User, path: str) -> Photo | None:
    """The user's Photo holding the media file an XMP sidecar describes.

    Same directory and exactly the same stem, any extension - the scan's
    grouping rule - trying ``IMG_1.jpg.xmp`` as ``IMG_1.jpg.*`` before
    ``IMG_1.*``.
    """
    for key in get_sidecar_grouping_keys(path):
        directory, stem = key
        candidates = (
            Photo.objects.owned_by(user)
            .filter(files__path__istartswith=os.path.join(directory, stem) + ".")
            .order_by("files__path")
            .values_list("pk", "files__path")
        )
        for pk, file_path in candidates:
            if get_file_grouping_key(file_path) == key and not is_metadata(file_path):
                return Photo.objects.get(pk=pk)
    return None


def _attach_metadata_sidecar(user: User, path: str) -> None:
    """Attach an XMP sidecar to the Photo it describes, if one exists."""
    photo = _find_photo_for_sidecar(user, path)

    if not photo:
        logger.warning("no photo to metadata file found %s", path)
        return

    photo.files.add(get_or_create_file(path, user))
    photo.save(update_fields=["last_modified"])


def _attach_file_variant(
    user: User, path: str, photo: Photo, label: str, keep_image: bool = False
) -> Photo:
    """Attach a sibling file to an existing Photo as a variant."""
    if not photo.files.filter(path=path).exists():
        photo.files.add(get_or_create_file(path, user))
        if keep_image:
            photo.video = False
        photo.save(update_fields=["video", "last_modified"])
        logger.info(
            "Attached %s %s to existing Photo %s", label, path, photo.image_hash
        )
    return photo


def _adopt_as_variant(user: User, path: str) -> Photo | None:
    """
    Attach RAW files and Live Photo videos to the image Photo they belong to.

    Returns the adopting Photo, or None when the file stands on its own.
    """
    if is_raw(path):
        photo = find_matching_jpeg_photo(path, user)
        if photo:
            return _attach_file_variant(user, path, photo, "RAW file")

    if is_video(path):
        photo = find_matching_image_for_video(path, user)
        if photo and photo.main_file and moves_with(path, photo.main_file.path):
            return _attach_file_variant(
                user, path, photo, "Live Photo video", keep_image=True
            )

    return None


def _photo_of_path(user: User, path: str) -> Photo | None:
    """The user's Photo that already holds ``path``, the scan's matching rule.

    Matching on ``main_file`` as well as the files m2m, as
    ``group_files_into_photo`` does, finds a photo whose file went missing and
    came back, and attaches the file to it again. Without it a second call for an indexed path built a second
    Photo on the same File (#2257).
    """
    owned = Photo.objects.owned_by(user)
    photo = _first_photo(
        [owned.filter(main_file__path=path), owned.filter(files__path=path)],
        ["added_on", "pk"],
    )
    if photo is not None and not photo.files.filter(path=path).exists():
        # Back after it was flagged missing: get_or_create_file clears the
        # flag, and the photo holds the file again.
        photo.files.add(get_or_create_file(path, user))
    return photo


def create_new_image(user: User, path: str) -> Photo | None:
    """
    Creates a new Photo object based on user input and file path.

    This is the legacy single-file creation function, kept for backwards
    compatibility with upload handling. For scan operations, use the
    two-phase approach (create_file_record + group_files_into_photo).

    Args:
        user: The owner of the photo.
        path: The file path of the image.

    Returns:
        The created Photo object if successful, otherwise returns None.

    Note:
        This function implements file variant grouping (PhotoPrism-like):
        - RAW files are attached to existing JPEG Photos as file variants
        - Live Photo videos (.mov) are attached to existing image Photos as file variants
        - A path the user already has a Photo for returns that Photo
        - Other files create new Photo entities
    """
    if not is_valid_media(path=path, user=user):
        return None
    hash_value = calculate_hash(user, path)
    if File.embedded_media.through.objects.filter(Q(to_file_id=hash_value)).exists():
        logger.warning("embedded content file found %s", path)
        return None

    if is_metadata(path):
        _attach_metadata_sidecar(user, path)
        return None

    replaced_photo = reindex_replaced_file(user, path, hash_value)
    if replaced_photo:
        return replaced_photo

    existing_photo = _photo_of_path(user, path) or _adopt_as_variant(user, path)
    if existing_photo:
        return existing_photo

    file = get_or_create_file(path, user)
    try:
        photo, created = _photo_for_file(user, hash_value, file, is_video(path))
    except IntegrityError:
        photo, created = _photo_for_file(user, hash_value, file, is_video(path))
    if created and _attach_embedded_motion_video(user, photo, file):
        photo.save(update_fields=["last_modified"])
    return photo


def _photo_for_file(
    user: User, image_hash: str, file: File, video: bool
) -> tuple[Photo, bool]:
    with transaction.atomic():
        _lock_file_row(file)
        existing = Photo.objects.owned_by(user).filter(main_file=file).first()
        if existing is not None:
            return existing, False
        return _insert_photo(user, image_hash, file, [file], video), True


def apply_device_timestamp_fallback(
    photo: Photo | None,
    device_time: CaptureTime | None,
) -> Photo | None:
    """Fallback timestamp for EXIF-less uploads (doc 04 §5, issue #614).

    Mobile clients know when a photo was taken even when the file carries no
    EXIF date (screenshots, images stripped by messengers, some formats). The
    upload endpoint forwards the device's time (``device_capture_time``); if
    the normal EXIF extraction found no date, adopt it as the photo's timestamp.

    ``device_time.local_time`` is the local wall clock labelled UTC, like every
    stored capture time (``api.views.upload.parse_device_timestamp``). Runs after ``handle_new_image`` so it can see the extraction
    result; feeding the value through ``timestamp`` makes it the photo's date
    and builds the date album, exactly as a manual correction would.
    """
    if photo is None or device_time is None:
        return photo
    try:
        photo.refresh_from_db()
    except Photo.DoesNotExist:
        return photo
    # Only fill a gap; never override a date the file actually carried.
    if photo.exif_timestamp is not None and not dated_by_file_time(photo):
        return photo
    photo.timestamp = device_time.local_time
    # The UTC offset the device stated with it (#2768), kept with the date.
    photo.exif_timestamp_offset = device_time.utc_offset
    photo.save(update_fields=["timestamp", "exif_timestamp_offset", "last_modified"])
    extract_date_time(photo, commit=True)
    return photo


def _observe_media(paths: list[str]) -> dict[str, indexed_mtimes.Observed]:
    """What is on disk now for the media files among ``paths``, before they are read.

    Taken before the read, so an edit made while the photo is processed
    leaves a record older than the file and the next scan reads it again.
    """
    return {
        path: indexed_mtimes.observe(path) for path in paths if not is_metadata(path)
    }


def _record_read(observed: dict[str, indexed_mtimes.Observed]) -> None:
    """Record ``observed`` as what the scan read of these files (#2296)."""
    for path, seen in observed.items():
        indexed_mtimes.record(path, seen)


def handle_new_image(
    user: User, path: str, job_id: UUID | str, photo: Photo | None = None
) -> None:
    """
    Handles the creation and all the processing of the photo needed for it to be displayed.

    Args:
        user: The owner of the photo.
        path: The file path of the image.
        job_id: The long-running job id, which gets updated when the task runs
        photo: An optional parameter, where you can input a photo instead of creating a new one. Used for uploading.

    Note:
        This function is used when uploading a picture, because rescanning does not perform machine learning tasks.
    """
    error = None
    try:
        if is_job_cancelled(job_id):
            logger.info("job %s was cancelled, skipping %s", job_id, path)
            return
        start = datetime.datetime.now()
        observed = _observe_media([path])
        if photo is None:
            photo = create_new_image(user, path)
            elapsed = (datetime.datetime.now() - start).total_seconds()
            logger.info("job %s: save image: %s, elapsed: %s", job_id, path, elapsed)
        if photo:
            _process_photo(photo, path, job_id, start)
            _record_read(observed)

    except Exception as e:
        error = _describe_failure(path, e)
        try:
            if not _gone_during_scan(job_id, [path], e):
                render.log_media_failure(
                    logger,
                    e,
                    "job %s: could not load image %s. reason: %s",
                    job_id,
                    path,
                    str(e),
                )
        except Exception:
            logger.exception("job %s: could not load image %s", job_id, path)
    finally:
        update_scan_counter(
            job_id,
            failed=error is not None,
            error=error,
            item=item_key("file", path),
        )


def process_uploaded_photo(photo: Photo, path: str, job_id: UUID | str) -> None:
    """``handle_new_image``'s work on an uploaded photo, without counting it.

    The upload import task (``api.jobs.upload_import``) counts the photo on
    its job once every step after this one ran too. Raises what the work
    raised.
    """
    observed = _observe_media([path])
    _process_photo(photo, path, job_id, datetime.datetime.now())
    _record_read(observed)


def _collect_file_records(user: User, file_paths: list[str]) -> list[File]:
    """Create File records for every valid path in a group."""
    files: list[File] = []
    for path in file_paths:
        file = create_file_record(user, path)
        if file:
            files.append(file)
    return files


def _only_copies(file_paths: list[str], files: list[File]) -> bool:
    """True when every file of the group is a row kept at another path.

    ``get_or_create_file`` hands an exact copy the row of the file it copies,
    which keeps its own path, so none of the group's paths is a row's path.
    """
    return not {file.path for file in files} & set(file_paths)


def _describe_failure(path: str, error: Exception) -> str:
    # The path is part of the text because update_scan_counter de-duplicates
    # the errors list by exact string, and one dropped mount reports the same
    # errno for every file it swallowed.
    return f"{path}: {error}"


def _gone_during_scan(
    job_id: UUID | str, file_paths: list[str], error: Exception
) -> bool:
    if not isinstance(error, (OSError, MetadataReadError)):
        return False
    if all(os.path.lexists(path) for path in file_paths):
        return False
    logger.warning(
        "job %s: a file moved or was deleted while the scan read it: %s",
        job_id,
        type(error).__name__,
    )
    logger.debug("job %s: files of the group: %s", job_id, file_paths)
    return True


def _log_file_group_failure(
    job_id: UUID | str, file_paths: list[str], error: Exception
) -> None:
    if _gone_during_scan(job_id, file_paths, error):
        return
    try:
        render.log_media_failure(
            logger,
            error,
            "job %s: could not process file group %s. reason: %s",
            job_id,
            file_paths,
            str(error),
        )
    except Exception:
        logger.exception("job %s: could not process file group", job_id)


def handle_file_group(
    user: User,
    file_paths: list[str],
    job_id: UUID | str,
    rebuild_thumbnails: bool = False,
    library: str = "",
) -> None:
    """
    Phase 2 handler: Process a group of related files into a single Photo.

    This is called after Phase 1 has created File records for all paths.
    Files are grouped by (directory, basename) so RAW+JPEG pairs are processed together.

    A Google Takeout JSON among ``file_paths`` (Phase 1 matched it against the
    whole directory, #2270) is read for the photo and is not one of its files.
    No other one is looked for, so the directory is not listed again.

    Args:
        user: The owner of the files
        file_paths: List of file paths that share the same (directory, basename)
        job_id: Job ID for logging and progress tracking
        rebuild_thumbnails: Render the photo's thumbnails again, also the
            ones that exist (a rescan of chosen photos, #2214)
    """
    takeout_names = [
        os.path.basename(path)
        for path in file_paths
        if takeout.is_takeout_candidate(path)
    ]
    media_paths = [
        path for path in file_paths if not takeout.is_takeout_candidate(path)
    ]
    if swapped_meanwhile(user, media_paths):
        error = f"{media_paths[0]}: another drive took the place of your photo drive"
        _count_group(job_id, media_paths, error, left=False)
        return
    known = {os.path.dirname(path): takeout_names for path in media_paths}
    walked = WalkedLibrary(library, media_paths) if library else None
    with takeout.directory_listings(known):
        _handle_media_group(user, media_paths, job_id, rebuild_thumbnails, walked)


def _handle_media_group(
    user: User,
    file_paths: list[str],
    job_id: UUID | str,
    rebuild_thumbnails: bool = False,
    walked: WalkedLibrary | None = None,
) -> None:
    """``handle_file_group`` for the group's media files and XMP sidecars."""
    error = None
    left = False
    try:
        if is_job_cancelled(job_id):
            logger.info("job %s was cancelled, skipping a file group", job_id)
            return
        left = walked is not None and bool(left_library(user, walked))
        if left:
            return
        split = split_group(file_paths, partial(is_joined, user))
        work = GroupWork(rebuild_thumbnails, walked, apart=len(split.groups) > 1)
        for paths in split.groups:
            try:
                failed = handle_photo_files(user, paths, job_id, work)
            except LeftLibraryError:
                left = True
                return
            error = error or failed
        settle(split.verdicts)

    except Exception as e:
        _log_file_group_failure(job_id, file_paths, e)
        error = _describe_failure(", ".join(file_paths), e)
    finally:
        _count_group(job_id, file_paths, error, left)


class GroupWork(NamedTuple):
    rebuild_thumbnails: bool = False
    walked: WalkedLibrary | None = None
    apart: bool = False


def handle_photo_files(
    user: User,
    paths: list[str],
    job_id: UUID | str,
    work: GroupWork,
) -> str | None:
    start = datetime.datetime.now()
    observed = _observe_media(paths)
    files = _collect_file_records(user, paths)
    if not files:
        return _no_files_error(job_id, paths)
    photo = group_files_into_photo(user, files, job_id, work.walked, work.apart)
    if not photo:
        error = f"Could not create photo for files: {paths}"
        logger.warning("job %s: %s", job_id, error)
        return error

    elapsed = (datetime.datetime.now() - start).total_seconds()
    logger.info(
        "job %s: created photo with %s files, elapsed: %s", job_id, len(files), elapsed
    )
    if _only_copies(paths, files) and photo.metadata_read_at is not None:
        logger.info(
            "job %s: only copies of photo %s, not re-processing",
            job_id,
            photo.image_hash,
        )
        return None
    if photo.main_file:
        _process_photo(
            photo, photo.main_file.path, job_id, start, work.rebuild_thumbnails
        )
        _record_read(observed)
    return None


def _no_files_error(job_id: UUID | str, file_paths: list[str]) -> str | None:
    if not any(looks_like_media(path) for path in file_paths):
        logger.info("job %s: ignoring non-media files: %s", job_id, file_paths)
        return None
    error = f"No valid files in group: {file_paths}"
    logger.warning("job %s: %s", job_id, error)
    return error


def _count_group(
    job_id: UUID | str, file_paths: list[str], error: str | None, left: bool
) -> None:
    item = item_key("group", *file_paths)
    if not left:
        update_scan_counter(job_id, failed=error is not None, error=error, item=item)
        return
    logger.info(
        "job %s: skipping files no longer in the library: %s", job_id, file_paths
    )
    media = [path for path in file_paths if not is_metadata(path)]
    count_left_library(job_id, len(media), item)


def _probe_videos_unfinished(user: User) -> bool:
    """Whether a Probe Videos job of ``user``'s is running, or was killed."""
    return LongRunningJob.objects.filter(
        started_by=user, job_type=LongRunningJob.JOB_PROBE_VIDEOS, finished=False
    ).exists()


def _rebuild_made_before_probe(
    photo: Photo,
    thumbnail: Thumbnail,
    fields: list[str],
    job_id: UUID | str,
    path: str,
) -> None:
    # The row get_or_create found would load its photo afresh, without them.
    thumbnail.photo = photo
    transcode_cache.discard(photo.image_hash)
    try:
        render.regenerate_thumbnails(thumbnail, new_colors=True)
    except Exception:
        logger.warning(
            "job %s: could not rebuild the thumbnails of %s",
            job_id,
            path,
            exc_info=True,
        )
    photo.save(update_fields=fields)


def _set_metadata_read_at(photo: Photo, value: datetime.datetime | None) -> None:
    photo.metadata_read_at = value
    Photo.objects.filter(pk=photo.pk).update(metadata_read_at=value)


def _save_screenshot_flag(photo: Photo, is_screenshot: bool) -> None:
    photo.is_screenshot = is_screenshot
    written = (
        Photo.objects.filter(pk=photo.pk)
        .exclude(category_source=CategorySource.USER)
        .update(is_screenshot=is_screenshot)
    )
    if not written:
        photo.refresh_from_db(
            fields=["is_screenshot", "is_document", "category_source"]
        )


def _read_metadata(
    photo: Photo, path: str, job_id: UUID | str, start: datetime.datetime
) -> None:
    """Read the file's EXIF and date into the photo; raises ``MetadataReadError``."""
    position = (photo.exif_gps_lat, photo.exif_gps_lon)
    photo_reader.extract_exif_data(photo, commit=True)
    if (photo.exif_gps_lat, photo.exif_gps_lon) != position:
        # A new, moved or removed position: into the owner's place there (#1365)
        refresh_photo_places([photo])
    elapsed = (datetime.datetime.now() - start).total_seconds()
    logger.debug("job %s: extract exif data: %s, elapsed: %s", job_id, path, elapsed)

    # Categorise the photo (screenshot/document) from the freshly extracted
    # metadata. A manual correction (USER) is never overwritten by a rescan.
    if photo.category_source != CategorySource.USER:
        from api.classification.screenshots import classify

        _save_screenshot_flag(photo, classify(photo))

    extract_date_time(photo, True)
    elapsed = (datetime.datetime.now() - start).total_seconds()
    logger.debug("job %s: extract date time: %s, elapsed: %s", job_id, path, elapsed)


def _render_thumbnails(photo: Photo, thumbnail: Thumbnail, rebuild: bool) -> None:
    """Render the photo's missing thumbnails, or with ``rebuild`` all of them.

    A rebuild keeps the old thumbnails when rendering fails, and drops a
    video's cached playable copy, so a rescan of chosen photos (#2214) fixes
    a wrong thumbnail or copy whose file did not change.
    """
    if not rebuild:
        render.generate_thumbnail(thumbnail)
        return
    thumbnail.photo = photo
    if photo.video:
        transcode_cache.discard(photo.image_hash)
    render.regenerate_thumbnails(thumbnail, new_colors=True)


def _process_photo(
    photo: Photo,
    path: str,
    job_id: UUID | str,
    start: datetime.datetime,
    rebuild_thumbnails: bool = False,
) -> None:
    """
    Process a photo: generate thumbnails, extract EXIF, calculate hashes, etc.

    This is the common processing logic shared between handle_new_image and handle_file_group.

    Args:
        photo: The Photo object to process
        path: The main file path (for logging)
        job_id: Job ID for logging
        start: Start time for elapsed time calculation
        rebuild_thumbnails: Render every thumbnail again, not only the missing ones
    """
    logger.info("job %s: handling image %s", job_id, path)

    # Create or get thumbnail instance
    thumbnail, created = Thumbnail.objects.get_or_create(photo=photo)

    # Before the thumbnails, which read it: the poster frame and both animated
    # thumbnails need to know whether to tonemap. Every time, not only when the
    # fields are empty -- a rescanned video may be a new file under the old path.
    rebuild_fields = None
    if photo.video:
        # A video indexed before it was probed may have washed-out or
        # unplayable thumbnails and cached copy. Probe Videos repairs those
        # only for videos still unprobed, which this is about to settle --
        # on a full rescan, for every one of them -- so it is done here.
        made_before_probe = photo.video_color_transfer is None and not created
        if made_before_probe and _probe_videos_unfinished(photo.owner):
            fields = None
        else:
            fields = color.apply_probe(photo)
        if fields and made_before_probe and color.converted_wrongly_before(photo):
            rebuild_fields = fields
        elif fields:
            photo.save(update_fields=fields)
        elapsed = (datetime.datetime.now() - start).total_seconds()
        logger.debug("job %s: probe video: %s, elapsed: %s", job_id, path, elapsed)

    if rebuild_fields:
        _rebuild_made_before_probe(photo, thumbnail, rebuild_fields, job_id, path)
    else:
        _render_thumbnails(photo, thumbnail, rebuild_thumbnails and not created)
    elapsed = (datetime.datetime.now() - start).total_seconds()
    logger.debug("job %s: generate thumbnails: %s, elapsed: %s", job_id, path, elapsed)

    render.calculate_aspect_ratio(thumbnail)
    elapsed = (datetime.datetime.now() - start).total_seconds()
    logger.debug(
        "job %s: calculate aspect ratio: %s, elapsed: %s", job_id, path, elapsed
    )

    # Calculate perceptual hash for duplicate detection; an edited photo keeps
    # the hash of its original (``refresh_perceptual_hash``).
    if (
        thumbnail.thumbnail_big
        and os.path.exists(thumbnail.thumbnail_big.path)
        and not shows_edit(photo)
    ):
        phash = calculate_hash_from_thumbnail(thumbnail.thumbnail_big.path)
        if phash:
            photo.perceptual_hash = phash
            photo.save(update_fields=["perceptual_hash"])
            elapsed = (datetime.datetime.now() - start).total_seconds()
            logger.debug(
                "job %s: calculate perceptual hash: %s, elapsed: %s",
                job_id,
                path,
                elapsed,
            )

    first_read = photo.metadata_read_at is None
    try:
        _read_metadata(photo, path, job_id, start)
    except Exception:
        # Read again by the next incremental scan, although the file is known
        # and unchanged by then (#2271).
        _set_metadata_read_at(photo, None)
        raise
    _set_metadata_read_at(photo, timezone.now())
    if first_read:
        # The owner's default rights where the file states none (#425).
        edits.apply_rights_default_on_scan(photo)

    render.calculate_dominant_color(thumbnail)
    render.calculate_thumbhash(thumbnail)
    elapsed = (datetime.datetime.now() - start).total_seconds()
    logger.debug("job %s: get dominant color: %s, elapsed: %s", job_id, path, elapsed)

    search_instance, created = PhotoSearch.objects.get_or_create(photo=photo)
    search_instance.recreate_search_captions()
    search_instance.save()
    elapsed = (datetime.datetime.now() - start).total_seconds()
    logger.debug(
        "job %s: search caption recreated: %s, elapsed: %s", job_id, path, elapsed
    )
