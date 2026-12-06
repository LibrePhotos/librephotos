from __future__ import annotations

import logging
import uuid
from collections.abc import Collection
from typing import TYPE_CHECKING

from django.db import transaction
from django.db.models import F

from api.metadata.file_claim import file_free

if TYPE_CHECKING:
    from api.models.photo import Photo

logger = logging.getLogger(__name__)

KEYWORD_WRITE_MAX_FAILURES = 5


def mark_keywords_unwritten(photo: Photo, names: Collection[str]) -> None:
    rows = type(photo).objects.filter(pk=photo.pk)
    with transaction.atomic():
        current = (
            rows.select_for_update(no_key=True)
            .values_list("unwritten_keywords", flat=True)
            .first()
        )
        pending = set(current or []) | set(names)
        rows.update(
            unwritten_keywords=sorted(pending),
            keyword_edits=F("keyword_edits") + 1,
        )


def unwritten_keywords_of(photo: Photo) -> tuple[list[str], int]:
    row = (
        type(photo)
        .objects.filter(pk=photo.pk)
        .values_list("unwritten_keywords", "keyword_edits")
        .first()
    )
    if row is None:
        return [], 0
    names, edits = row
    return sorted(names or []), edits


def keyword_write_pending(photo: Photo) -> bool:
    return (
        type(photo)
        .objects.filter(pk=photo.pk, unwritten_keywords__isnull=False)
        .exists()
    )


def record_keyword_write(photo: Photo, edits: int, claim: uuid.UUID) -> bool:
    return bool(
        type(photo)
        .objects.filter(pk=photo.pk, keyword_edits=edits, file_writer=claim)
        .update(unwritten_keywords=None, keyword_write_failures=0)
    )


def end_keyword_write_unwritten(photo_ids: Collection[uuid.UUID]) -> None:
    from api.models.photo import Photo

    Photo.objects.filter(
        file_free(), id__in=photo_ids, unwritten_keywords__isnull=False
    ).update(unwritten_keywords=None, keyword_write_failures=0)


def count_keyword_write_failure(photo: Photo) -> None:
    rows = type(photo).objects.filter(pk=photo.pk)
    rows.update(keyword_write_failures=F("keyword_write_failures") + 1)
    failures = rows.values_list("keyword_write_failures", flat=True).first()
    if failures == KEYWORD_WRITE_MAX_FAILURES:
        logger.warning(
            "The keywords of photo %s failed to write %s times; they are retried "
            "again only after the next tag edit",
            photo.image_hash,
            failures,
        )
