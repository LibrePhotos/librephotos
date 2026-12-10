from __future__ import annotations

import uuid
from collections.abc import Iterable

from django.db.models import QuerySet

from api.models import Photo, SmartTag, SmartTagPhoto, Tag, User
from api.search.semantic import produced_by_openclip

MAX_EXAMPLES = 500
MAX_REJECTIONS = 1000
LIBRARY_SAMPLE = 1000
SAMPLE_NAMESPACE = uuid.UUID("5b0d7a3e-2c43-4d36-9f0e-7c1a3b6d2e10")

type Vector = list[float]


def embedded_photos(user: User) -> QuerySet[Photo]:
    return Photo.visible.owned_by(user).filter(produced_by_openclip())


def _embeddings(photos: Iterable[Photo]) -> list[Vector]:
    vectors = [photo.get_clip_embeddings() for photo in photos]
    return [vector for vector in vectors if vector]


def _with_embeddings(photos: QuerySet[Photo], limit: int) -> list[Vector]:
    return _embeddings(photos.only("clip_embeddings").order_by("-pk")[:limit])


def verdict_photo_ids(
    smart: SmartTag, verdict: str
) -> QuerySet[SmartTagPhoto, uuid.UUID]:
    return SmartTagPhoto.objects.filter(smart_tag=smart, verdict=verdict).values_list(
        "photo_id", flat=True
    )


def positive_photos(tag: Tag, smart: SmartTag) -> QuerySet[Photo]:
    return (
        embedded_photos(tag.owner)
        .filter(tags=tag)
        .exclude(pk__in=verdict_photo_ids(smart, SmartTagPhoto.AUTO))
    )


def rejected_photos(tag: Tag, smart: SmartTag) -> QuerySet[Photo]:
    return embedded_photos(tag.owner).filter(
        pk__in=verdict_photo_ids(smart, SmartTagPhoto.REJECTED)
    )


def positives(tag: Tag, smart: SmartTag) -> list[Vector]:
    return _with_embeddings(positive_photos(tag, smart), MAX_EXAMPLES)


def rejections(tag: Tag, smart: SmartTag) -> list[Vector]:
    return _with_embeddings(rejected_photos(tag, smart), MAX_REJECTIONS)


def library_sample(
    tag: Tag, smart: SmartTag, size: int = LIBRARY_SAMPLE
) -> list[Vector]:
    candidates = (
        embedded_photos(tag.owner)
        .exclude(tags=tag)
        .exclude(pk__in=verdict_photo_ids(smart, SmartTagPhoto.REJECTED))
        .only("clip_embeddings")
        .order_by("pk")
    )
    pivot = uuid.uuid5(SAMPLE_NAMESPACE, str(tag.pk))
    sample = list(candidates.filter(pk__gte=pivot)[:size])
    if len(sample) < size:
        sample += list(candidates.filter(pk__lt=pivot)[: size - len(sample)])
    return _embeddings(sample)
