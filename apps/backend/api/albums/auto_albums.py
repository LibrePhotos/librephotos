import logging
import uuid
from collections.abc import Callable, Iterable
from datetime import datetime, timedelta
from typing import TYPE_CHECKING

from django.core.exceptions import ObjectNotUpdated
from django.db import DatabaseError, transaction
from django.db.models import Q, QuerySet
from django.db.models.functions import Length
from django.utils import timezone

from api.directory_watcher.mount_watch import MountWatch
from api.directory_watcher.utils import record_held_back
from api.lazy_import import LazyModule
from api.models import (
    AlbumAuto,
    AlbumThing,
    File,
    LongRunningJob,
    Photo,
    User,
)
from api.models.file import MD5_HEX_LENGTH
from api.models.long_running_job import JobCancelledError
from api.models.tag import refresh_tag_photo_counts, tag_ids_for_photos
from api.photos.files import on_disk, stand_in_for_gone_main_files
from api.photos.paths import library_roots

if TYPE_CHECKING:
    import numpy as np
else:
    np = LazyModule("numpy")

logger = logging.getLogger(__name__)

# Batch size for delete_missing_photos. The function snapshots a list of
# affected AlbumThing ids per batch and then bulk-deletes the batch, so a
# bound on batch size bounds peak memory regardless of how many missing
# photos a single sweep has to process.
_DELETE_MISSING_BATCH_SIZE = 200


def _taken_at(photo: Photo) -> datetime:
    """The photo's capture time. Every photo handed here has one (see the query)."""
    assert photo.exif_timestamp is not None
    return photo.exif_timestamp


def _group_photos(
    photos: Iterable[Photo], dt: timedelta = timedelta(hours=6)
) -> list[list[Photo]]:
    photos_with_timestamp = sorted(photos, key=_taken_at)
    groups: list[list[Photo]] = []
    for photo in photos_with_timestamp:
        if len(groups) == 0:
            groups.append([])
            groups[-1].append(photo)
        # Photos are sorted by timestamp, so we can just check the last photo of the last group
        # to see if it is within the time delta
        elif _taken_at(photo) - _taken_at(groups[-1][-1]) < dt:
            groups[-1].append(photo)
        # If the photo is not within the time delta, we create a new group
        else:
            groups.append([])
            groups[-1].append(photo)
    return groups


def regenerate_event_titles(user: User, job_id: uuid.UUID | str) -> int:
    lrj = LongRunningJob.claim(
        user, LongRunningJob.JOB_GENERATE_AUTO_ALBUM_TITLES, job_id
    )
    if lrj is None:
        return 0
    try:
        aus = AlbumAuto.objects.filter(owner=user).prefetch_related("photos")
        target_count = len(aus)
        for idx, au in enumerate(aus):
            lrj.stop_if_cancelled()
            logger.debug("job %s: %s", job_id, idx)
            _unless_deleted(au, au._generate_title, job_id)
            lrj.update_progress(current=idx + 1, target=target_count)

        lrj.complete()
        logger.info("job %s: updated lrj entry to db", job_id)

    except JobCancelledError:
        logger.info("job %s: regenerating event titles was cancelled", job_id)
    except Exception as e:
        logger.exception("An error occurred")
        lrj.fail(error=e)

    return 1


def _unless_deleted(
    album: AlbumAuto, work: Callable[[], None], job_id: uuid.UUID | str
) -> None:
    try:
        with transaction.atomic():
            work()
    except DatabaseError, ObjectNotUpdated:
        if AlbumAuto.objects.filter(pk=album.pk).exists():
            raise
        logger.info("job %s: event %s was deleted meanwhile", job_id, album.pk)


def _generate_event(
    user: User, group: list[Photo], key: datetime, job_id: uuid.UUID | str
) -> None:
    album, changed = _event_album(user, group, key, job_id)
    _update_event_album(album, group, key, changed=changed)


def _with_one_retry(work: Callable[[], None], job_id: uuid.UUID | str) -> None:
    try:
        with transaction.atomic():
            work()
        return
    except DatabaseError, ObjectNotUpdated, AlbumAuto.DoesNotExist:
        logger.info("job %s: an event changed meanwhile; its group runs again", job_id)
    with transaction.atomic():
        work()


def _merge_album(
    album: AlbumAuto, duplicate: AlbumAuto, job_id: uuid.UUID | str
) -> None:
    """Fold ``duplicate`` into ``album`` and delete it."""
    logger.info("job %s: merging auto album %s into %s", job_id, duplicate.id, album.id)
    with transaction.atomic():
        album.photos.add(*duplicate.photos.all())
        rows = AlbumAuto.objects.filter(pk=album.pk)
        if duplicate.favorited:
            rows.update(favorited=True)
        if duplicate.cover_photo_id is not None:
            rows.filter(cover_photo__isnull=True).update(
                cover_photo=duplicate.cover_photo_id
            )
        album.shared_to.add(*duplicate.shared_to.all())
        duplicate.delete()
    album.refresh_from_db(fields=["favorited", "cover_photo"])


def _event_album(
    user: User, group: list[Photo], key: datetime, job_id: uuid.UUID | str
) -> tuple[AlbumAuto, bool]:
    """The auto album of the event ``group``, and whether finding it changed it.

    An auto album is identified by the photos it holds, not by its timestamp.
    The timestamp is only an anchor on the first photo of the group as it was
    when the album got created, and that photo may well be gone by the next
    run. Every photo taken between the first and the last photo of a group
    belongs to that group, so an album holding one of them is the album of this
    event (#462). An album that is anchored on this group but lost all of its
    photos is claimed as well, both to reuse it and because (timestamp, owner)
    is unique.

    The two excludes keep albums that reach outside this event out of the
    running. Photos are only ever added to an auto album, never removed, so
    correcting the date of a single photo leaves its old album listing a photo
    that now belongs to a different event. Such an album overlaps this group by
    that one stale entry only, and treating it as this group's album would move
    - and, once it looked like a duplicate, delete - an album of unrelated
    photos.
    """
    first, last = _taken_at(group[0]), _taken_at(group[-1])
    albums = list(
        AlbumAuto.objects.filter(owner=user)
        .filter(Q(photos__exif_timestamp__range=(first, last)) | Q(timestamp=key))
        .exclude(photos__exif_timestamp__lt=first)
        .exclude(photos__exif_timestamp__gt=last)
        .distinct()
        .order_by("created_on", "id")
    )
    if not albums:
        album = AlbumAuto(
            created_on=timezone.now(),
            owner=user,
            timestamp=key,
        )
        album.save()
        logger.info("job %s: generate auto album %s", job_id, album.id)
        return album, True
    album = albums[0]
    logger.info("job %s: update auto album %s", job_id, album.id)
    # Newly imported photos can bridge the gap between two events, which turns
    # them into a single group. Fold the albums of the former events into the
    # oldest one instead of leaving duplicates behind.
    for duplicate in albums[1:]:
        _merge_album(album, duplicate, job_id)
    return album, len(albums) > 1


def _update_event_album(
    album: AlbumAuto, group: list[Photo], key: datetime, changed: bool
) -> None:
    """Add the group's new photos to ``album`` and refresh its anchor, place and title."""
    # Read the membership once instead of once per photo, otherwise re-running
    # generation is quadratic in the album size (#836).
    known_photos = set(album.photos.values_list("pk", flat=True))
    new_items = [item for item in group if item.pk not in known_photos]
    if new_items:
        album.photos.add(*new_items)
        changed = True

    # Keep the anchor on the earliest photo the album actually holds, so that
    # the album is still recognized as the album of this event after its first
    # photo has been removed.
    columns: list[str] = []
    if album.timestamp != key:
        album.timestamp = key
        columns.append("timestamp")
        changed = True

    if changed:
        locs = [
            [item.exif_gps_lat, item.exif_gps_lon]
            for item in group
            if item.exif_gps_lat and item.exif_gps_lon
        ]
        if locs:
            album_location = np.mean(np.array(locs), 0)
            album.gps_lat = album_location[0]
            album.gps_lon = album_location[1]
            columns += ["gps_lat", "gps_lon"]

    if columns:
        album.save(update_fields=columns)
    album._generate_title()


def generate_event_albums(user: User, job_id: uuid.UUID | str) -> int:
    lrj = LongRunningJob.claim(user, LongRunningJob.JOB_GENERATE_AUTO_ALBUMS, job_id)
    if lrj is None:
        return 0

    try:
        photos = (
            Photo.objects.owned_by(user)
            .exclude(Q(exif_timestamp=None))
            .only("exif_timestamp", "exif_gps_lat", "exif_gps_lon")
        )

        # Group images that are on the same 1 day and 12 hours interval
        groups = _group_photos(photos, dt=timedelta(days=1, hours=12))
        target_count = len(groups)
        logger.info(
            "job %s: made %s groups out of %s images", job_id, target_count, len(photos)
        )

        date_format = "%Y:%m:%d %H:%M:%S"
        for idx, group in enumerate(groups):
            lrj.stop_if_cancelled()
            key = _taken_at(group[0]) - timedelta(hours=11, minutes=59)
            last_key = _taken_at(group[-1]) + timedelta(hours=11, minutes=59)
            logger.info(
                "job %s: processing auto album with date: %s to %s",
                job_id,
                key.strftime(date_format),
                last_key.strftime(date_format),
            )
            if len(group) >= 2:
                _with_one_retry(
                    lambda: _generate_event(user, group, key, job_id), job_id
                )

            lrj.update_progress(current=idx + 1, target=target_count)

        lrj.complete()

    except JobCancelledError:
        logger.info("job %s: generating event albums was cancelled", job_id)
    except Exception as e:
        logger.exception("An error occurred")
        lrj.fail(error=e)

    return 1


def _lock_still_missing(user: User, pks: list[uuid.UUID]) -> QuerySet[Photo]:
    locked = list(
        Photo.objects.select_for_update()
        .filter(pk__in=pks)
        .order_by("pk")
        .values_list("pk", flat=True)
    )
    still_missing = list(
        Photo.objects.owned_by(user)
        .filter(pk__in=locked)
        .missing()
        .values_list("pk", flat=True)
    )
    return Photo.objects.filter(pk__in=still_missing)


def _back_on_disk(photo: Photo) -> bool | None:
    main = photo.main_file
    if main is None or not main.missing:
        return False
    paths = [main.path, *main.copies.values_list("path", flat=True)]
    states = [on_disk(path) for path in paths if path]
    if any(states):
        return True
    return None if None in states else False


def _gone_from_disk(
    user: User, pks: list[uuid.UUID], watch: MountWatch
) -> list[uuid.UUID]:
    candidates = (
        Photo.objects.owned_by(user)
        .filter(pk__in=pks)
        .missing()
        .select_related("main_file")
    )
    gone: list[Photo] = []
    for photo in candidates:
        state = _back_on_disk(photo)
        if state is None and photo.main_file is not None:
            watch.saw_unreadable(photo.main_file.path)
        elif state is False:
            gone.append(photo)
    paths = {
        photo.pk: photo.main_file.path if photo.main_file else "" for photo in gone
    }
    watch.check(path for path in paths.values() if path)
    return [pk for pk, path in paths.items() if not path or watch.holder(path) is None]


def _refresh_counts(album_thing_ids: set[int], tag_ids: set[int]) -> None:
    for album_thing in AlbumThing.objects.filter(id__in=album_thing_ids):
        album_thing.photo_count = album_thing.photos.filter(hidden=False).count()
        album_thing.save(update_fields=["photo_count"])
        album_thing.update_default_cover_photo()
    refresh_tag_photo_counts(tag_ids)


# To-Do: This does not belong here
def delete_missing_photos(user: User, job_id: uuid.UUID | str) -> int:
    lrj = LongRunningJob.claim(user, LongRunningJob.JOB_DELETE_MISSING_PHOTOS, job_id)
    if lrj is None:
        return 0
    try:
        stand_in_for_gone_main_files(Photo.objects.owned_by(user))
        watch = MountWatch(user, library_roots(user))

        missing_pks = list(
            Photo.objects.owned_by(user).missing().values_list("pk", flat=True)
        )
        target = len(missing_pks)
        lrj.update_progress(current=0, target=target)

        affected_album_thing_ids: set[int] = set()
        affected_tag_ids: set[int] = set()
        try:
            for start in range(0, target, _DELETE_MISSING_BATCH_SIZE):
                batch_pks = missing_pks[start : start + _DELETE_MISSING_BATCH_SIZE]
                gone = _gone_from_disk(user, batch_pks, watch)
                with transaction.atomic():
                    batch_qs = _lock_still_missing(user, gone)
                    affected_album_thing_ids.update(
                        AlbumThing.objects.filter(photos__in=batch_qs).values_list(
                            "id", flat=True
                        )
                    )
                    affected_tag_ids.update(tag_ids_for_photos(batch_qs))
                    batch_qs.delete()
                lrj.update_progress(current=start + len(batch_pks), target=target)
        finally:
            _refresh_counts(affected_album_thing_ids, affected_tag_ids)
        record_held_back(job_id, watch.notices("removed"))

        # File.hash is composed as `md5 + str(user.id)` (see api/models/file.py),
        # so the user-owned subset of missing files is identified by that suffix.
        owner_part = str(user.id)
        File.objects.annotate(hash_length=Length("hash")).filter(
            hash__endswith=owner_part,
            hash_length=MD5_HEX_LENGTH + len(owner_part),
            missing=True,
            main_photo__isnull=True,
        ).delete()

        lrj.complete()
    except Exception as e:
        logger.exception("An error occurred")
        lrj.fail(error=e)
    return 1
