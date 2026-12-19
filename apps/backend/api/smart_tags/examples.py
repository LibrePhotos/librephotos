from __future__ import annotations

import uuid
from collections.abc import Iterable

from django.db.models import QuerySet

from api.models import Photo, SmartTag, SmartTagPhoto, Tag, User
from api.models.photo_nature_embedding import NATURE_MODEL
from api.nature.vectors import from_bytes
from api.search.semantic import OPENCLIP, produced_by_openclip

MAX_EXAMPLES = 500
MAX_REJECTIONS = 1000
LIBRARY_SAMPLE = 1000
SAMPLE_NAMESPACE = uuid.UUID("5b0d7a3e-2c43-4d36-9f0e-7c1a3b6d2e10")

type Vector = list[float]


def embedded_photos(user: User, model: str = OPENCLIP) -> QuerySet[Photo]:
    photos = Photo.visible.owned_by(user)
    if model == NATURE_MODEL:
        return photos.filter(nature__model=NATURE_MODEL)
    return photos.filter(produced_by_openclip())


def _loaded(photos: QuerySet[Photo], model: str) -> QuerySet[Photo]:
    if model == NATURE_MODEL:
        return photos.select_related("nature").only("nature__embedding")
    return photos.only("clip_embeddings")


def _vector(photo: Photo, model: str) -> Vector | None:
    if model == NATURE_MODEL:
        return from_bytes(photo.nature.embedding).tolist()
    return photo.get_clip_embeddings()


def _embeddings(photos: Iterable[Photo], model: str) -> list[Vector]:
    vectors = [_vector(photo, model) for photo in photos]
    return [vector for vector in vectors if vector]


def _with_embeddings(photos: QuerySet[Photo], model: str, limit: int) -> list[Vector]:
    return _embeddings(_loaded(photos, model).order_by("-pk")[:limit], model)


def verdict_photo_ids(
    smart: SmartTag, verdict: str
) -> QuerySet[SmartTagPhoto, uuid.UUID]:
    return SmartTagPhoto.objects.filter(smart_tag=smart, verdict=verdict).values_list(
        "photo_id", flat=True
    )


def positive_photos(
    tag: Tag, smart: SmartTag, model: str = OPENCLIP
) -> QuerySet[Photo]:
    return (
        embedded_photos(tag.owner, model)
        .filter(tags=tag)
        .exclude(pk__in=verdict_photo_ids(smart, SmartTagPhoto.AUTO))
    )


def rejected_photos(
    tag: Tag, smart: SmartTag, model: str = OPENCLIP
) -> QuerySet[Photo]:
    return embedded_photos(tag.owner, model).filter(
        pk__in=verdict_photo_ids(smart, SmartTagPhoto.REJECTED)
    )


def positives(tag: Tag, smart: SmartTag, model: str = OPENCLIP) -> list[Vector]:
    return _with_embeddings(positive_photos(tag, smart, model), model, MAX_EXAMPLES)


def rejections(tag: Tag, smart: SmartTag, model: str = OPENCLIP) -> list[Vector]:
    return _with_embeddings(rejected_photos(tag, smart, model), model, MAX_REJECTIONS)


def library_sample(
    tag: Tag, smart: SmartTag, model: str = OPENCLIP, size: int = LIBRARY_SAMPLE
) -> list[Vector]:
    candidates = _loaded(
        embedded_photos(tag.owner, model)
        .exclude(tags=tag)
        .exclude(pk__in=verdict_photo_ids(smart, SmartTagPhoto.REJECTED)),
        model,
    ).order_by("pk")
    pivot = uuid.uuid5(SAMPLE_NAMESPACE, str(tag.pk))
    sample = list(candidates.filter(pk__gte=pivot)[:size])
    if len(sample) < size:
        sample += list(candidates.filter(pk__lt=pivot)[: size - len(sample)])
    return _embeddings(sample, model)
