from __future__ import annotations

import logging
from collections.abc import Sequence

import requests
from django.db.models import Q
from django.utils import timezone

from api.models import SmartTag, Tag
from api.search.semantic import OPENCLIP, calculate_query_embeddings
from api.smart_tags import examples
from api.smart_tags.classifier import (
    MIN_CLASSIFIER_EXAMPLES,
    Scorer,
    learned,
    prototype,
)

logger = logging.getLogger(__name__)


def smart_tag_of(tag: Tag) -> SmartTag:
    return SmartTag.objects.get_or_create(tag=tag)[0]


def is_current(smart: SmartTag) -> bool:
    return (
        smart.direction is not None
        and smart.embedding_model == OPENCLIP
        and smart.trained_revision == smart.revision
    )


def stored_scorer(smart: SmartTag) -> Scorer | None:
    if smart.direction is None or smart.embedding_model != OPENCLIP:
        return None
    return Scorer(
        direction=list(smart.direction),
        scale=smart.scale,
        bias=smart.bias,
        calibrated=smart.calibrated,
    )


def current_scorer(tag: Tag) -> Scorer | None:
    smart = smart_tag_of(tag)
    if is_current(smart):
        return stored_scorer(smart)
    return train(tag, smart)


def _text_embedding(name: str) -> Sequence[float] | None:
    try:
        embedding, _ = calculate_query_embeddings(name)
    except (requests.RequestException, KeyError, ValueError) as error:
        logger.warning("smart tag %r trains without its name: %s", name, error)
        return None
    return embedding


def _fit(tag: Tag, smart: SmartTag) -> tuple[Scorer | None, int, int]:
    positives = examples.positives(tag, smart)
    if not positives:
        return None, 0, 0
    if len(positives) < MIN_CLASSIFIER_EXAMPLES:
        return prototype(positives, _text_embedding(tag.name)), len(positives), 0
    rejected = examples.rejections(tag, smart)
    sample = examples.library_sample(tag, smart)
    text = _text_embedding(tag.name)
    if not rejected and not sample:
        return prototype(positives, text), len(positives), 0
    return learned(positives, rejected, sample, text), len(positives), len(rejected)


def train(tag: Tag, smart: SmartTag) -> Scorer | None:
    revision = SmartTag.objects.values_list("revision", flat=True).get(pk=smart.pk)
    scorer, positives, rejected = _fit(tag, smart)
    fields: dict[str, object] = {
        "embedding_model": OPENCLIP,
        "direction": None if scorer is None else scorer.direction,
        "scale": 1.0 if scorer is None else scorer.scale,
        "bias": 0.0 if scorer is None else scorer.bias,
        "calibrated": scorer is not None and scorer.calibrated,
        "trained_examples": positives,
        "trained_rejections": rejected,
        "trained_at": timezone.now(),
        "trained_revision": revision,
    }
    SmartTag.objects.filter(pk=smart.pk).filter(
        Q(trained_revision__lt=revision) | ~Q(embedding_model=OPENCLIP)
    ).update(**fields)
    return scorer
