"""
Repair jobs for fixing ungrouped file variants.

This module contains jobs that repair data inconsistencies, such as
RAW files that weren't properly grouped with their JPEG counterparts
due to race conditions in previous scans.
"""

import logging
from uuid import UUID

from django.db import transaction

from api.directory_watcher.file_grouping import find_matching_jpeg_photo
from api.models import (
    Duplicate,
    File,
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
from api.models.photo import CategorySource, LocationSource
from api.models.stack_locks import lock_stacks
from api.photos.files import dissolve_groups, free_for_main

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


def _user_caption(photo: Photo) -> str | None:
    captions = PhotoCaption.objects.filter(photo=photo).values_list(
        "captions_json", flat=True
    )
    return (captions.first() or {}).get("user_caption")


def _differ(raw_photo: Photo, jpeg_photo: Photo, fields: tuple[str, ...]) -> bool:
    return any(getattr(raw_photo, f) != getattr(jpeg_photo, f) for f in fields)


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
    if not found or found.id == raw_photo.id:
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
        "job %s: Merged RAW photo into JPEG photo %s", job_id, jpeg_photo.image_hash
    )
    return True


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
        # Find Photos where main_file is RAW (potential orphans)
        raw_only_photos = Photo.objects.owned_by(user).filter(
            main_file__type=File.RAW_FILE
        )

        lrj.update_progress(current=0, target=raw_only_photos.count())

        merged_count = 0
        fixed_main_file_count = 0

        for raw_photo in raw_only_photos:
            lrj.stop_if_cancelled()
            if _promote_image_main_file(raw_photo):
                fixed_main_file_count += 1
            elif _merge_raw_into_jpeg_photo(raw_photo, user, job_id):
                merged_count += 1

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
