from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from typing import TYPE_CHECKING

from django.db.models import F, Q
from django.utils import timezone

from api.metadata.reader import sidecar_for_write
from api.metadata.writer import write_timeout

if TYPE_CHECKING:
    from api.models.photo import Photo

RATING_WRITE_MARGIN = timedelta(minutes=2)


def rating_write_lease(photo: Photo, use_sidecar: bool) -> timedelta:
    main_file = photo.main_file
    if main_file is None:
        return RATING_WRITE_MARGIN
    target = sidecar_for_write(main_file.path) if use_sidecar else main_file.path
    return timedelta(seconds=write_timeout(target)) + RATING_WRITE_MARGIN


def rating_write_free(now: datetime) -> Q:
    return Q(rating_writer__isnull=True) | Q(rating_writer_until__lt=now)


def claim_rating_write(photo: Photo, claim: uuid.UUID, use_sidecar: bool) -> bool:
    now = timezone.now()
    until = now + rating_write_lease(photo, use_sidecar)
    return bool(
        type(photo)
        .objects.filter(rating_write_free(now), pk=photo.pk)
        .update(rating_writer=claim, rating_writer_until=until)
    )


def renew_rating_write(photo: Photo, claim: uuid.UUID, use_sidecar: bool) -> bool:
    until = timezone.now() + rating_write_lease(photo, use_sidecar)
    return bool(
        type(photo)
        .objects.filter(pk=photo.pk, rating_writer=claim)
        .update(rating_writer_until=until)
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


def rating_write_pending(photo: Photo) -> bool:
    return (
        type(photo)
        .objects.filter(pk=photo.pk)
        .exclude(rating_edits=F("rating_edits_written"))
        .exists()
    )


def mark_rating_unwritten(photo: Photo) -> None:
    type(photo).objects.filter(pk=photo.pk).update(rating_edits=F("rating_edits") + 1)


def end_restored_rating(photo: Photo, claim: uuid.UUID | None) -> bool:
    rows = type(photo).objects.filter(pk=photo.pk)
    next_edit = F("rating_edits") + 1
    if claim is not None and rows.filter(rating_writer=claim).update(
        rating_edits=next_edit, rating_edits_written=next_edit
    ):
        return True
    rows.update(rating_edits=next_edit)
    return False
