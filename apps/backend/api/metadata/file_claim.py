from __future__ import annotations

import uuid
from collections.abc import Callable, Iterable
from datetime import datetime, timedelta
from typing import TYPE_CHECKING

from django.db.models import DateTimeField, DurationField, ExpressionWrapper, Q, Value
from django.db.models.functions import Now
from django.utils import timezone

from api.metadata.reader import sidecar_for_write
from api.metadata.writer import write_timeout

if TYPE_CHECKING:
    from api.models.photo import Photo

FILE_WRITE_MARGIN = timedelta(minutes=2)
FILE_READ_LEASE = timedelta(minutes=1)
FILE_RETRY_DELAY = timedelta(seconds=1)
WRITTEN_COLUMNS = (
    "rating",
    "timestamp",
    "exif_timestamp_offset",
    "exif_gps_lat",
    "exif_gps_lon",
    "color_label",
    "pick",
)


def file_write_lease(photo: Photo, use_sidecar: bool) -> timedelta:
    main_file = photo.main_file
    if main_file is None:
        return FILE_WRITE_MARGIN
    target = sidecar_for_write(main_file.path) if use_sidecar else main_file.path
    return timedelta(seconds=write_timeout(target)) + FILE_WRITE_MARGIN


def _lease_end(lease: timedelta) -> ExpressionWrapper:
    duration = Value(lease, output_field=DurationField())
    return ExpressionWrapper(Now() + duration, output_field=DateTimeField())


def file_free() -> Q:
    return Q(file_writer__isnull=True) | Q(file_writer_until__lt=Now())


def claim_file(
    photo: Photo, claim: uuid.UUID, lease: timedelta, columns: Iterable[str] = ()
) -> bool:
    claimed = bool(
        type(photo)
        .objects.filter(file_free(), pk=photo.pk)
        .update(file_writer=claim, file_writer_until=_lease_end(lease))
    )
    if claimed:
        photo.refresh_from_db(fields=["main_file", *columns])
    return claimed


def take_over_file(
    photo: Photo, holder: uuid.UUID, claim: uuid.UUID, lease: timedelta
) -> bool:
    return bool(
        type(photo)
        .objects.filter(file_free() | Q(file_writer=holder), pk=photo.pk)
        .update(file_writer=claim, file_writer_until=_lease_end(lease))
    )


def renew_file(photo: Photo, claim: uuid.UUID, lease: timedelta) -> bool:
    return bool(
        type(photo)
        .objects.filter(pk=photo.pk, file_writer=claim)
        .update(file_writer_until=_lease_end(lease))
    )


def holds_file(photo: Photo, claim: uuid.UUID) -> bool:
    return type(photo).objects.filter(pk=photo.pk, file_writer=claim).exists()


def fence_file(photo: Photo, claim: uuid.UUID) -> bool:
    return bool(
        type(photo)
        .objects.filter(pk=photo.pk, file_writer=claim)
        .update(file_writer=claim)
    )


def release_file(photo: Photo, claim: uuid.UUID) -> bool:
    return bool(
        type(photo)
        .objects.filter(pk=photo.pk, file_writer=claim)
        .update(file_writer=None, file_writer_until=None)
    )


def retry_time(at: datetime | None = None) -> datetime:
    soonest = timezone.now() + FILE_RETRY_DELAY
    return soonest if at is None or at < soonest else at


def file_claim_ends(photo: Photo) -> datetime:
    until = (
        type(photo)
        .objects.filter(pk=photo.pk)
        .values_list("file_writer_until", flat=True)
        .first()
    )
    return retry_time(until)


def file_write_key(kind: str, photo_id: uuid.UUID, at: datetime) -> str:
    return f"{kind}:{photo_id}:{at.isoformat()}"


def file_write_key_photo(kind: str, key: str) -> str:
    return key.removeprefix(f"{kind}:").split(":", 1)[0]


def write_holding_file(
    photo: Photo,
    use_sidecar: bool,
    write: Callable[[], object],
    retry: Callable[[datetime], None],
) -> None:
    claim = uuid.uuid4()
    lease = file_write_lease(photo, use_sidecar)
    if not claim_file(photo, claim, lease, WRITTEN_COLUMNS):
        retry(file_claim_ends(photo))
        return
    try:
        write()
    finally:
        held = release_file(photo, claim)
    if not held:
        retry(retry_time())
