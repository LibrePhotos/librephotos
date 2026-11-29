from __future__ import annotations

import logging
import uuid
from collections.abc import Collection
from datetime import datetime, timedelta
from typing import TYPE_CHECKING

from django.db import transaction
from django.db.models import (
    Case,
    DateTimeField,
    DurationField,
    ExpressionWrapper,
    F,
    PositiveIntegerField,
    Q,
    Value,
    When,
)
from django.db.models.expressions import Combinable
from django.db.models.functions import Now

from api.metadata.reader import sidecar_for_write
from api.metadata.writer import write_timeout
from api.models.photo_metadata import PhotoMetadata

if TYPE_CHECKING:
    from api.models.photo import Photo

logger = logging.getLogger(__name__)

RATING_WRITE_MARGIN = timedelta(minutes=2)
RATING_WRITE_MAX_FAILURES = 5


def rating_write_lease(photo: Photo, use_sidecar: bool) -> timedelta:
    main_file = photo.main_file
    if main_file is None:
        return RATING_WRITE_MARGIN
    target = sidecar_for_write(main_file.path) if use_sidecar else main_file.path
    return timedelta(seconds=write_timeout(target)) + RATING_WRITE_MARGIN


def _lease_end(photo: Photo, use_sidecar: bool) -> ExpressionWrapper:
    lease = Value(rating_write_lease(photo, use_sidecar), output_field=DurationField())
    return ExpressionWrapper(Now() + lease, output_field=DateTimeField())


def rating_write_free() -> Q:
    return Q(rating_writer__isnull=True) | Q(rating_writer_until__lt=Now())


def rating_written_unless_claimed(written: Combinable) -> Case:
    return Case(
        When(rating_write_free(), then=written),
        default=F("rating_edits_written"),
        output_field=PositiveIntegerField(),
    )


def claim_rating_write(photo: Photo, claim: uuid.UUID, use_sidecar: bool) -> bool:
    return bool(
        type(photo)
        .objects.filter(rating_write_free(), pk=photo.pk)
        .update(rating_writer=claim, rating_writer_until=_lease_end(photo, use_sidecar))
    )


def renew_rating_write(photo: Photo, claim: uuid.UUID, use_sidecar: bool) -> bool:
    return bool(
        type(photo)
        .objects.filter(pk=photo.pk, rating_writer=claim)
        .update(rating_writer_until=_lease_end(photo, use_sidecar))
    )


def holds_rating_write(photo: Photo, claim: uuid.UUID) -> bool:
    return type(photo).objects.filter(pk=photo.pk, rating_writer=claim).exists()


def release_rating_write(photo: Photo, claim: uuid.UUID) -> None:
    type(photo).objects.filter(pk=photo.pk, rating_writer=claim).update(
        rating_writer=None, rating_writer_until=None
    )


def rating_write_claim_ends(photo: Photo) -> datetime | None:
    return (
        type(photo)
        .objects.filter(pk=photo.pk)
        .values_list("rating_writer_until", flat=True)
        .first()
    )


def rating_edits_of(photo: Photo) -> int:
    return (
        type(photo)
        .objects.filter(pk=photo.pk)
        .values_list("rating_edits", flat=True)
        .get()
    )


def rating_write_pending(photo: Photo) -> bool:
    return (
        type(photo)
        .objects.filter(pk=photo.pk)
        .exclude(rating_edits=F("rating_edits_written"))
        .exists()
    )


def mark_rating_pending(photo: Photo) -> None:
    type(photo).objects.filter(
        pk=photo.pk, rating_edits=F("rating_edits_written")
    ).update(rating_edits=F("rating_edits") + 1)


def forget_unwritten_file_ratings(photo_ids: Collection[uuid.UUID]) -> None:
    from api.models.photo import Photo

    unwritten = (
        Photo.objects.filter(rating_write_free(), id__in=photo_ids)
        .exclude(rating_edits=F("rating_edits_written"))
        .values("id")
    )
    PhotoMetadata.objects.filter(photo_id__in=unwritten).update(file_rating=None)


def end_rating_write_unwritten(photo_ids: Collection[uuid.UUID]) -> None:
    from api.models.photo import Photo

    pending = (
        Photo.objects.filter(id__in=photo_ids)
        .exclude(rating_edits=F("rating_edits_written"))
        .values_list("id", "rating_edits")
    )
    for photo_id, rating_edits in list(pending):
        with transaction.atomic():
            ended = Photo.objects.filter(
                rating_write_free(), id=photo_id, rating_edits=rating_edits
            ).update(rating_edits_written=rating_edits, rating_write_failures=0)
            if ended:
                PhotoMetadata.objects.filter(photo_id=photo_id).update(file_rating=None)


def mark_rating_unwritten(photo: Photo) -> None:
    type(photo).objects.filter(pk=photo.pk).update(rating_edits=F("rating_edits") + 1)


def count_rating_write_failure(photo: Photo) -> None:
    rows = type(photo).objects.filter(pk=photo.pk)
    rows.update(rating_write_failures=F("rating_write_failures") + 1)
    failures = rows.values_list("rating_write_failures", flat=True).first()
    if failures == RATING_WRITE_MAX_FAILURES:
        logger.warning(
            "The rating of photo %s failed to write %s times; it is retried "
            "again only after the next rating edit",
            photo.image_hash,
            failures,
        )


def save_restored_rating(
    photo: Photo,
    file_rating: int | None,
    edits_read: int,
    claim: uuid.UUID | None,
) -> bool:
    rows = type(photo).objects.filter(pk=photo.pk, rating_edits=edits_read)
    next_edit = F("rating_edits") + 1
    rating = file_rating or 0
    with transaction.atomic():
        ended = claim is not None and bool(
            rows.filter(rating_writer=claim).update(
                rating=rating,
                rating_edits=next_edit,
                rating_edits_written=next_edit,
                rating_write_failures=0,
            )
        )
        restored = ended or bool(rows.update(rating=rating, rating_edits=next_edit))
        if restored:
            PhotoMetadata.objects.filter(photo_id=photo.pk).update(
                file_rating=file_rating
            )
    return ended
