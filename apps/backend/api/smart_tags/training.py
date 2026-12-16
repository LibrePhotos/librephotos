from __future__ import annotations

import dataclasses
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
from api.smart_tags.model_choice import model_for

logger = logging.getLogger(__name__)


def smart_tag_of(tag: Tag) -> SmartTag:
    return SmartTag.objects.get_or_create(tag=tag)[0]


def is_current(smart: SmartTag, model: str = OPENCLIP) -> bool:
    return (
        smart.direction is not None
        and smart.embedding_model == model
        and smart.trained_revision == smart.revision
    )


def stored_scorer(smart: SmartTag, model: str = OPENCLIP) -> Scorer | None:
    if smart.direction is None or smart.embedding_model != model:
        return None
    return Scorer(
        direction=list(smart.direction),
        scale=smart.scale,
        bias=smart.bias,
        calibrated=smart.calibrated,
        model=model,
    )


def current_scorer(tag: Tag) -> Scorer | None:
    smart = smart_tag_of(tag)
    model = model_for(tag, smart)
    if is_current(smart, model):
        return stored_scorer(smart, model)
    return train(tag, smart, model)


def _text_embedding(name: str) -> Sequence[float] | None:
    try:
        embedding, _ = calculate_query_embeddings(name)
    except (requests.RequestException, KeyError, ValueError) as error:
        logger.warning("smart tag %r trains without its name: %s", name, error)
        return None
    return embedding


def _name_embedding(name: str, model: str) -> Sequence[float] | None:
    return _text_embedding(name) if model == OPENCLIP else None


def _fit(tag: Tag, smart: SmartTag, model: str) -> tuple[Scorer | None, int, int]:
    positives = examples.positives(tag, smart, model)
    if not positives:
        return None, 0, 0
    if len(positives) < MIN_CLASSIFIER_EXAMPLES:
        text = _name_embedding(tag.name, model)
        return prototype(positives, text), len(positives), 0
    rejected = examples.rejections(tag, smart, model)
    sample = examples.library_sample(tag, smart, model)
    text = _name_embedding(tag.name, model)
    if not rejected and not sample:
        return prototype(positives, text), len(positives), 0
    return learned(positives, rejected, sample, text), len(positives), len(rejected)


def train(tag: Tag, smart: SmartTag, model: str = OPENCLIP) -> Scorer | None:
    revision = SmartTag.objects.values_list("revision", flat=True).get(pk=smart.pk)
    fitted, positives, rejected = _fit(tag, smart, model)
    scorer = None if fitted is None else dataclasses.replace(fitted, model=model)
    fields: dict[str, object] = {
        "embedding_model": model,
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
        Q(trained_revision__lt=revision) | ~Q(embedding_model=model)
    ).update(**fields)
    return scorer
