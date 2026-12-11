from __future__ import annotations

import logging
import shutil
import uuid
from collections.abc import Sequence
from pathlib import Path

import requests
from constance import config as site_config
from django.conf import settings
from django.db import transaction

from api.jobs.queue import enqueue_task
from api.models import LongRunningJob, Photo, PhotoNatureEmbedding, User
from api.models.long_running_job import JobCancelledError
from api.models.photo_nature_embedding import NATURE_MODEL
from api.nature.gate import nature_photos
from api.nature.vectors import DIMENSION, to_bytes
from api.runtime import sidecars
from api.runtime.features import feature_enabled
from api.runtime.http_timeouts import NATURE_EMBED
from api.runtime.ml_models import ML_MODELS, MlTypes, nature_model_exists
from api.runtime.supervisor import start_service
from api.search.embedding_jobs import photos_with_existing_thumbnail
from api.smart_tags.apply import apply_smart_tags, has_automatic_smart_tags
from librephotos.env import data_models_root

logger = logging.getLogger(__name__)

BATCH = 16


class NatureEmbeddingError(RuntimeError):
    pass


def pack_ready() -> bool:
    return feature_enabled("NATURE_PACK") and nature_model_exists()


def photos_to_embed(user: User) -> list[uuid.UUID]:
    return list(
        nature_photos(user)
        .filter(nature__isnull=True)
        .order_by("pk")
        .values_list("pk", flat=True)
    )


def _embeddings(paths: list[str]) -> list[list[float] | None]:
    try:
        body = sidecars.post(
            "nature", "/embed", json={"imgs": paths}, timeout=NATURE_EMBED
        ).json()
    except (requests.RequestException, ValueError) as error:
        raise NatureEmbeddingError(sidecars.error_detail(error)) from error
    vectors = body.get("imgs_emb") if isinstance(body, dict) else None
    if not isinstance(vectors, list) or len(vectors) != len(paths):
        raise NatureEmbeddingError(f"the nature model answered {body!r}")
    return vectors


def embed_photos(photo_ids: Sequence[uuid.UUID]) -> int:
    photos = photos_with_existing_thumbnail(
        Photo.objects.filter(pk__in=photo_ids).select_related("thumbnail")
    )
    if not photos:
        return 0
    vectors = _embeddings([photo.thumbnail.thumbnail_big.path for photo in photos])
    rows = [
        PhotoNatureEmbedding(
            photo=photo, model=NATURE_MODEL, embedding=to_bytes(vector)
        )
        for photo, vector in zip(photos, vectors, strict=True)
        if vector is not None and len(vector) == DIMENSION
    ]
    PhotoNatureEmbedding.objects.bulk_create(rows, ignore_conflicts=True)
    return len(rows)


def embed_nature_photos(user: User, job_id: str | None = None) -> None:
    if not pack_ready():
        return
    job = LongRunningJob.claim(user, LongRunningJob.JOB_EMBED_NATURE_PHOTOS, job_id)
    if job is None:
        return
    photo_ids = photos_to_embed(user)
    total = len(photo_ids)
    job.update_progress(0, total)
    embedded = 0
    try:
        if total and not start_service("nature"):
            raise NatureEmbeddingError("the nature model did not start")
        for start in range(0, total, BATCH):
            embedded += embed_photos(photo_ids[start : start + BATCH])
            job.update_progress(min(start + BATCH, total), total)
            job.stop_if_cancelled()
    except JobCancelledError:
        logger.info("job %s was cancelled", job.job_id)
        return
    except Exception as error:
        logger.exception("job %s: could not embed nature photos", job.job_id)
        job.fail(error=error)
        return
    job.complete(result={"status": "completed", "embedded": embedded, "photos": total})
    if has_automatic_smart_tags(user):
        enqueue_task(apply_smart_tags, user)


def embed_nature_photos_for_everyone() -> None:
    for user in User.objects.filter(is_active=True):
        enqueue_task(embed_nature_photos, user)


def _model_folders() -> list[str]:
    return sorted(
        {
            model["target-dir"].split("/")[0]
            for model in ML_MODELS
            if model["type"] == MlTypes.NATURE
        }
    )


def remove_nature_pack() -> int:
    with transaction.atomic():
        site_config.NATURE_PACK_ENABLED = False
        for job in LongRunningJob.objects.filter(
            job_type=LongRunningJob.JOB_EMBED_NATURE_PHOTOS, finished=False
        ):
            job.cancel()
        removed, _ = PhotoNatureEmbedding.objects.all().delete()
    root = Path(data_models_root(settings.MEDIA_ROOT))
    for folder in _model_folders():
        shutil.rmtree(root / folder, ignore_errors=True)
    return removed
