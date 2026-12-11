from __future__ import annotations

from api.models import SmartTag, Tag
from api.models.photo_nature_embedding import NATURE_MODEL
from api.runtime.ml_models import nature_model_exists
from api.search.semantic import OPENCLIP
from api.smart_tags import examples

NATURE_SHARE = 0.8


def model_for(tag: Tag, smart: SmartTag) -> str:
    photos = examples.positive_photos(tag, smart)
    total = photos.count()
    if total == 0 or not nature_model_exists():
        return OPENCLIP
    nature = photos.filter(nature__model=NATURE_MODEL).count()
    return NATURE_MODEL if nature >= NATURE_SHARE * total else OPENCLIP
