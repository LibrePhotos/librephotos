from __future__ import annotations

import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass

import numpy as np
import requests
from django.db import transaction

from api.metadata import edits
from api.models import (
    Photo,
    PhotoNatureEmbedding,
    SmartTag,
    SmartTagPhoto,
    Tag,
    User,
)
from api.models.photo import HEAVY_PHOTO_COLUMNS
from api.models.photo_nature_embedding import NATURE_MODEL
from api.models.smart_tag import bump_revision
from api.nature.vectors import from_bytes
from api.runtime import sidecars
from api.runtime.http_timeouts import SIMILARITY
from api.smart_tags import examples
from api.smart_tags.classifier import Scorer, unit_rows
from api.smart_tags.training import current_scorer, smart_tag_of

ANY_COSINE = -1.0
MAX_SUGGESTIONS = 200
HASH_BATCH = 2000


class RankingUnavailableError(RuntimeError):
    pass


@dataclass(frozen=True)
class Suggestion:
    photo: Photo
    score: float


@dataclass(frozen=True)
class Suggestions:
    calibrated: bool
    items: list[Suggestion]


def _nature_ranked(
    user: User, scorer: Scorer, count: int, floor: float
) -> list[tuple[str, float]]:
    rows = list(
        PhotoNatureEmbedding.objects.filter(
            photo__in=examples.embedded_photos(user, NATURE_MODEL)
        ).values_list("photo__image_hash", "embedding")
    )
    if not rows:
        return []
    matrix = unit_rows(np.vstack([from_bytes(embedding) for _, embedding in rows]))
    cosines = matrix @ np.asarray(scorer.direction, dtype=np.float64)
    best: dict[str, float] = {}
    for (image_hash, _), cosine in zip(rows, cosines.tolist(), strict=True):
        if cosine >= floor and cosine > best.get(image_hash, ANY_COSINE - 1.0):
            best[image_hash] = cosine
    ranked = sorted(best.items(), key=lambda item: (-item[1], item[0]))
    return ranked[: max(count, 1)]


def ranked_hashes(
    user: User, scorer: Scorer, count: int, floor: float
) -> list[tuple[str, float]]:
    if scorer.model == NATURE_MODEL:
        return _nature_ranked(user, scorer, count, floor)
    try:
        body = sidecars.post(
            "image_similarity",
            "/search/",
            json={
                "user_id": user.id,
                "image_embedding": scorer.direction,
                "n": max(count, 1),
                "threshold": floor,
                "metric": "cosine",
                "with_scores": True,
            },
            timeout=SIMILARITY,
        ).json()
    except (requests.RequestException, ValueError) as error:
        raise RankingUnavailableError(sidecars.error_detail(error)) from error
    if not isinstance(body, dict) or body.get("status") is not True:
        raise RankingUnavailableError(f"the similarity index refused: {body!r}")
    return list(zip(body["result"], body.get("scores", []), strict=True))


def _score(scorer: Scorer, cosine: float) -> float:
    return scorer.probability(cosine) if scorer.calibrated else cosine


def _excluded_hashes(tag: Tag, smart: SmartTag) -> set[str]:
    tagged = tag.photos.values_list("image_hash", flat=True)
    rejected = Photo.objects.filter(
        pk__in=examples.verdict_photo_ids(smart, SmartTagPhoto.REJECTED)
    ).values_list("image_hash", flat=True)
    return set(tagged) | set(rejected)


def photos_by_hash(user: User, hashes: Sequence[str]) -> dict[str, Photo]:
    found: dict[str, Photo] = {}
    for start in range(0, len(hashes), HASH_BATCH):
        batch = hashes[start : start + HASH_BATCH]
        photos = examples.embedded_photos(user).filter(image_hash__in=batch)
        for photo in photos.defer(*HEAVY_PHOTO_COLUMNS):
            found.setdefault(photo.image_hash, photo)
    return found


def photo_ids_by_hash(user: User, hashes: Sequence[str]) -> set[uuid.UUID]:
    found: set[uuid.UUID] = set()
    for start in range(0, len(hashes), HASH_BATCH):
        photos = examples.embedded_photos(user).filter(
            image_hash__in=hashes[start : start + HASH_BATCH]
        )
        found.update(photos.values_list("pk", flat=True))
    return found


def suggest(tag: Tag, count: int) -> Suggestions:
    scorer = current_scorer(tag)
    if scorer is None:
        return Suggestions(calibrated=False, items=[])
    excluded = _excluded_hashes(tag, smart_tag_of(tag))
    rows = [
        (image_hash, cosine)
        for image_hash, cosine in ranked_hashes(
            tag.owner, scorer, count + len(excluded), ANY_COSINE
        )
        if image_hash not in excluded
    ][: count * 2]
    photos = photos_by_hash(tag.owner, [image_hash for image_hash, _ in rows])
    items = [
        Suggestion(photo=photos[image_hash], score=_score(scorer, cosine))
        for image_hash, cosine in rows
        if image_hash in photos
    ]
    return Suggestions(calibrated=scorer.calibrated, items=items[:count])


def lock_smart_tag(tag: Tag) -> SmartTag:
    Tag.objects.select_for_update().filter(pk=tag.pk).get()
    return smart_tag_of(tag)


def _ids(photos: Iterable[Photo]) -> list[uuid.UUID]:
    return [photo.pk for photo in photos]


def review(
    tag: Tag, user: User, confirmed: Sequence[Photo], rejected: Sequence[Photo]
) -> None:
    confirmed_ids = _ids(confirmed)
    rejected_ids = [pk for pk in _ids(rejected) if pk not in set(confirmed_ids)]
    with transaction.atomic():
        smart = lock_smart_tag(tag)
        SmartTagPhoto.objects.filter(
            smart_tag=smart, photo_id__in=confirmed_ids + rejected_ids
        ).delete()
        tag.photos.add(*confirmed)
        tag.photos.remove(*[photo for photo in rejected if photo.pk in rejected_ids])
        SmartTagPhoto.objects.bulk_create(
            SmartTagPhoto(smart_tag=smart, photo_id=pk, verdict=SmartTagPhoto.REJECTED)
            for pk in rejected_ids
        )
        bump_revision([tag.pk])
    edits.tags_changed(user, confirmed_ids + rejected_ids, [tag.name])


def forget_verdicts(tag: Tag, photo_ids: Sequence[uuid.UUID]) -> None:
    SmartTagPhoto.objects.filter(smart_tag__tag=tag, photo_id__in=photo_ids).delete()
    bump_revision([tag.pk])


def reject(tag: Tag, photo_ids: Sequence[uuid.UUID]) -> None:
    smart = SmartTag.objects.filter(tag=tag).first()
    if smart is None:
        return
    SmartTagPhoto.objects.filter(smart_tag=smart, photo_id__in=photo_ids).delete()
    SmartTagPhoto.objects.bulk_create(
        SmartTagPhoto(smart_tag=smart, photo_id=pk, verdict=SmartTagPhoto.REJECTED)
        for pk in photo_ids
    )
    bump_revision([tag.pk])
