"""
Repair jobs for fixing ungrouped file variants.

This module contains jobs that repair data inconsistencies, such as
RAW files that weren't properly grouped with their JPEG counterparts
due to race conditions in previous scans.
"""

import logging
import os
from collections.abc import Callable
from itertools import batched
from uuid import UUID

from django.db import transaction
from django.db.models import Q, QuerySet

from api.directory_watcher.file_grouping import (
    find_matching_jpeg_photo,
    stills_beside,
)
from api.directory_watcher.file_handlers import GroupWork, handle_photo_files
from api.directory_watcher.live_photos import are_siblings, moves_with, settle
from api.mime import LIVE_PHOTO_VIDEO_EXTENSIONS
from api.models import (
    Duplicate,
    File,
    FileCopy,
    LongRunningJob,
    Person,
    Photo,
    PhotoCaption,
    PhotoEdit,
    PhotoMetadata,
    PhotoShare,
    PhotoStack,
    User,
)
from api.models.long_running_job import JobCancelledError
from api.models.pending_move import PendingMove
from api.models.photo import HEAVY_PHOTO_COLUMNS, CategorySource, LocationSource
from api.models.photo_labels import UNSET
from api.models.stack_locks import lock_stacks
from api.photos.files import dissolve_groups, free_for_main
from api.photos.right_drive import on_wrong_drive

logger = logging.getLogger(__name__)


def _promote_image_main_file(raw_photo: Photo) -> bool:
    image_file = free_for_main(
        raw_photo, raw_photo.files.filter(type=File.IMAGE)
    ).first()
    if not image_file:
        return False

    raw_photo.main_file = image_file
    raw_photo.video = False
    raw_photo.save(update_fields=["main_file", "video"])
    return True


STATES = ("in_trashcan", "removed", "hidden", "archived", "public")
CATEGORY = ("category_source", "is_document", "is_screenshot")
POSITION = ("location_source", "exif_gps_lat", "exif_gps_lon")
LABELS = ("color_label", "pick")


def _user_caption(photo: Photo) -> str | None:
    captions = PhotoCaption.objects.filter(photo=photo).values_list(
        "captions_json", flat=True
    )
    return (captions.first() or {}).get("user_caption")


def _differ(raw_photo: Photo, jpeg_photo: Photo, fields: tuple[str, ...]) -> bool:
    return any(getattr(raw_photo, f) != getattr(jpeg_photo, f) for f in fields)


def _labels_the_jpeg_lacks(raw_photo: Photo, jpeg_photo: Photo) -> bool:
    return any(
        getattr(raw_photo, field) not in (UNSET, getattr(jpeg_photo, field))
        for field in LABELS
    )


def _has_fields_the_jpeg_lacks(raw_photo: Photo, jpeg_photo: Photo) -> bool:
    by_user = {
        CATEGORY: raw_photo.category_source == CategorySource.USER,
        POSITION: raw_photo.location_source == LocationSource.USER,
    }
    return (
        _differ(raw_photo, jpeg_photo, STATES)
        or any(
            by_user[fields] and _differ(raw_photo, jpeg_photo, fields)
            for fields in by_user
        )
        or raw_photo.rating not in (0, jpeg_photo.rating)
        or _labels_the_jpeg_lacks(raw_photo, jpeg_photo)
        or _user_caption(raw_photo) not in (None, "", _user_caption(jpeg_photo))
        or raw_photo.local_orientation != 1
        or raw_photo.unwritten_keywords is not None
    )


def _has_what_the_jpeg_lacks(raw_photo: Photo, jpeg_photo: Photo) -> bool:
    if _has_fields_the_jpeg_lacks(raw_photo, jpeg_photo):
        return True
    albums = raw_photo.album_user_links.exclude(
        albumuser__in=jpeg_photo.album_user_links.values("albumuser")
    )
    tags = raw_photo.tags.exclude(pk__in=jpeg_photo.tags.values("pk"))
    return any(
        own.exists()
        for own in (
            albums,
            tags,
            raw_photo.album_user.all(),
            raw_photo.album_auto_cover.all(),
            raw_photo.person.filter(kind=Person.KIND_USER),
            raw_photo.metadata_edits.all(),
            raw_photo.waiting_writes.all(),
            raw_photo.shared_to.all(),
            raw_photo.album_comments.all(),
            raw_photo.album_likes.all(),
            raw_photo.person_share_photos.all(),
            raw_photo.faces.filter(person__kind=Person.KIND_USER),
            raw_photo.stacks.filter(stack_type=PhotoStack.StackType.MANUAL),
            raw_photo.duplicates.exclude(review_status=Duplicate.ReviewStatus.PENDING),
            raw_photo.kept_in_duplicates.all(),
            Duplicate.objects.filter(trashed_photos=raw_photo),
            PhotoMetadata.objects.filter(
                photo=raw_photo, edited_keywords__isnull=False
            ),
            PhotoEdit.objects.filter(photo=raw_photo),
            PhotoShare.objects.filter(photo=raw_photo),
            PendingMove.objects.filter(photo=raw_photo),
        )
    )


def _merge_raw_into_jpeg_photo(raw_photo: Photo, user: User, job_id: UUID) -> bool:
    # Only called for photos picked by ``main_file__type=RAW_FILE``, which
    # requires a main file.
    assert raw_photo.main_file is not None
    found = find_matching_jpeg_photo(raw_photo.main_file.path, user)
    return found is not None and merge_into_still(raw_photo, found, job_id)


def merge_into_still(raw_photo: Photo, found: Photo, job_id: UUID | str) -> bool:
    if found.id == raw_photo.id:
        return False

    with transaction.atomic():
        pair = Photo.objects.filter(pk__in=[raw_photo.pk, found.pk])
        lock_stacks(PhotoStack.objects.filter(photos=raw_photo), pair, no_key=False)
        there = pair.in_bulk()
        if len(there) < 2:
            return False
        raw, jpeg_photo = there[raw_photo.pk], there[found.pk]
        if raw.main_file_id != raw_photo.main_file_id:
            return False
        if _has_what_the_jpeg_lacks(raw, jpeg_photo):
            return False
        for f in raw.files.all():
            if not jpeg_photo.files.filter(hash=f.hash).exists():
                jpeg_photo.files.add(f)

        jpeg_photo.save(update_fields=["last_modified"])
        dissolve_groups(raw)
        raw.delete()
    logger.info(
        "job %s: Merged a photo into its still's photo %s",
        job_id,
        jpeg_photo.image_hash,
    )
    return True


SIBLING_LOOKUP = 100


def repair_live_photos(
    user: User, job_id: UUID | str, beat: Callable[[], object]
) -> None:
    _show_hidden_videos(user, job_id, beat)
    _join_live_photos(user, job_id, beat)


def _show_hidden_videos(
    user: User, job_id: UUID | str, beat: Callable[[], object]
) -> None:
    held = (
        Photo.files.through.objects.filter(
            Photo.objects.owner_q(user, through="photo__"),
            photo__main_file__type__in=(File.IMAGE, File.RAW_FILE),
            file__type=File.VIDEO,
            file__missing=False,
            file__motion_checked=False,
        )
        .exclude(file__in=File.embedded_media.through.objects.values("to_file"))
        .values_list("file__path", "photo__main_file__path", "photo__main_file")
    )
    for video, main, main_file in list(held):
        still = _still_beside(video, main, main_file)
        if still is None or on_wrong_drive(user.pk, video):
            continue
        beat()
        moves = moves_with(video, still)
        if moves is None:
            continue
        if not moves:
            _show_video(user, video, job_id)
        settle({video: moves})


def _still_beside(video: str, main: str, main_file: str) -> str | None:
    if are_siblings(video, main):
        return main
    copies = FileCopy.objects.filter(file=main_file).values_list("path", flat=True)
    return next((path for path in copies if are_siblings(video, path)), None)


def _show_video(user: User, video: str, job_id: UUID | str) -> None:
    try:
        error = handle_photo_files(user, [video], job_id, GroupWork(apart=True))
    except Exception:
        logger.exception("job %s: could not show a hidden video", job_id)
        return
    if error is None:
        logger.info("job %s: a video hidden in a photo is shown again", job_id)


def _join_live_photos(
    user: User, job_id: UUID | str, beat: Callable[[], object]
) -> None:
    endings = Q()
    for ending in LIVE_PHOTO_VIDEO_EXTENSIONS:
        endings |= Q(main_file__path__iendswith=ending)
    videos = Photo.objects.owned_by(user).filter(
        endings,
        main_file__type=File.VIDEO,
        main_file__missing=False,
        main_file__motion_checked=False,
    )
    by_path = dict(videos.values_list("main_file__path", "pk"))
    for paths in batched(by_path, SIBLING_LOOKUP):
        beat()
        stills = stills_beside(paths, user)
        for path in paths:
            still = stills.get(os.path.splitext(path)[0])
            if still is not None and not on_wrong_drive(user.pk, path):
                _join_live_photo(user, by_path[path], path, still, job_id)


def _join_live_photo(
    user: User, video: UUID, path: str, still: Photo, job_id: UUID | str
) -> None:
    assert still.main_file is not None
    moves = moves_with(path, still.main_file.path)
    if moves is None:
        return
    photo = Photo.objects.owned_by(user).filter(pk=video).first()
    if photo is not None and moves:
        merge_into_still(photo, still, job_id)
    settle({path: moves})


RAW_CHUNK = 100


def _light_raw_photos(
    raw_only_photos: QuerySet[Photo], chunk: tuple[UUID, ...]
) -> QuerySet[Photo]:
    return (
        raw_only_photos.filter(pk__in=chunk)
        .select_related("owner", "main_file")
        .defer(*HEAVY_PHOTO_COLUMNS)
    )


def repair_ungrouped_file_variants(user: User, job_id: UUID) -> None:
    """
    Post-scan job to fix any ungrouped file variants.

    This handles:
    1. Race conditions from previous scans where RAW+JPEG weren't grouped
    2. Rescans where files were added incrementally
    3. Any orphaned RAW/metadata files that should be attached to existing Photos

    Strategy: Find Photos with RAW-only main_file, look for matching JPEG Photos,
    merge the RAW file into the JPEG Photo and delete the RAW-only Photo.

    Args:
        user: The user whose photos to repair
        job_id: Job ID for tracking progress
    """
    lrj = LongRunningJob.claim(user, LongRunningJob.JOB_REPAIR_FILE_VARIANTS, job_id)
    if lrj is None:
        return

    try:
        raw_only_photos = Photo.objects.owned_by(user).filter(
            main_file__type=File.RAW_FILE
        )
        pks = list(raw_only_photos.values_list("pk", flat=True))
        lrj.update_progress(current=0, target=len(pks))

        merged_count = 0
        fixed_main_file_count = 0
        done = 0

        for chunk in batched(pks, RAW_CHUNK):
            for raw_photo in _light_raw_photos(raw_only_photos, chunk):
                lrj.stop_if_cancelled()
                if _promote_image_main_file(raw_photo):
                    fixed_main_file_count += 1
                elif _merge_raw_into_jpeg_photo(raw_photo, user, job_id):
                    merged_count += 1
            done += len(chunk)
            lrj.update_progress(current=done)

        repair_live_photos(user, job_id, lrj.stop_if_cancelled)

        logger.info(
            "job %s: Repaired %s ungrouped file variants, "
            "fixed %s main_file priorities",
            job_id,
            merged_count,
            fixed_main_file_count,
        )
        lrj.complete()

    except JobCancelledError:
        logger.info("job %s: repairing file variants was cancelled", job_id)
    except Exception as e:
        logger.exception("job %s: Error repairing file variants: %s", job_id, e)
        lrj.fail(error=e)
