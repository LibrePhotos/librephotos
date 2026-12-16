from __future__ import annotations

import logging
import uuid
from dataclasses import dataclass

from django.db import transaction

from api.metadata import edits
from api.models import Photo, SmartTag, SmartTagPhoto, Tag, User
from api.models.smart_tag import automatic_changes
from api.smart_tags import examples
from api.smart_tags.classifier import Scorer
from api.smart_tags.suggestions import (
    RankingUnavailableError,
    lock_smart_tag,
    photo_ids_by_hash,
    ranked_hashes,
)
from api.smart_tags.training import current_scorer

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Applied:
    added: int
    removed: int


NOTHING = Applied(added=0, removed=0)
FIRST_PAGE = 1000
PAGE_GROWTH = 4


def _matching_ids(tag: Tag, threshold: float) -> set[uuid.UUID] | None:
    scorer = current_scorer(tag)
    if scorer is None or not scorer.calibrated:
        return None
    rows = _ranked_above(tag.owner, scorer, scorer.cosine_floor(threshold))
    return photo_ids_by_hash(tag.owner, [image_hash for image_hash, _ in rows])


def _ranked_above(user: User, scorer: Scorer, floor: float) -> list[tuple[str, float]]:
    count = FIRST_PAGE
    while True:
        rows = ranked_hashes(user, scorer, count, floor)
        if len(rows) < count:
            return rows
        count *= PAGE_GROWTH


def _verdict_ids(smart: SmartTag, verdict: str) -> set[uuid.UUID]:
    return set(
        SmartTagPhoto.objects.filter(smart_tag=smart, verdict=verdict).values_list(
            "photo_id", flat=True
        )
    )


def apply_smart_tag(tag: Tag) -> Applied:
    smart = SmartTag.objects.filter(tag=tag, auto_apply=True).first()
    if smart is None or not examples.rejected_photos(tag, smart).exists():
        return NOTHING
    matching = _matching_ids(tag, smart.threshold)
    if matching is None:
        return NOTHING
    with transaction.atomic():
        threshold = smart.threshold
        smart = lock_smart_tag(tag)
        if not smart.auto_apply or smart.threshold != threshold:
            return NOTHING
        automatic = _verdict_ids(smart, SmartTagPhoto.AUTO)
        rejected = _verdict_ids(smart, SmartTagPhoto.REJECTED)
        tagged = set(tag.photos.values_list("pk", flat=True))
        wanted = matching - rejected - (tagged - automatic)
        added = sorted(wanted - automatic)
        removed = sorted(automatic - wanted)
        SmartTagPhoto.objects.filter(smart_tag=smart, photo_id__in=removed).delete()
        with automatic_changes():
            tag.photos.remove(*Photo.objects.filter(pk__in=removed))
            tag.photos.add(*Photo.objects.filter(pk__in=added))
        SmartTagPhoto.objects.bulk_create(
            SmartTagPhoto(smart_tag=smart, photo_id=pk, verdict=SmartTagPhoto.AUTO)
            for pk in added
        )
    edits.tags_changed(tag.owner, added + removed, [tag.name])
    return Applied(added=len(added), removed=len(removed))


def apply_smart_tags(user: User) -> None:
    for tag in Tag.objects.owned_by(user).filter(smart__auto_apply=True):
        try:
            applied = apply_smart_tag(tag)
        except RankingUnavailableError as error:
            logger.warning("smart tag %s not applied: %s", tag.pk, error)
            continue
        logger.info(
            "smart tag %s: %s photos added, %s removed",
            tag.pk,
            applied.added,
            applied.removed,
        )


def has_automatic_smart_tags(user: User) -> bool:
    return Tag.objects.owned_by(user).filter(smart__auto_apply=True).exists()
