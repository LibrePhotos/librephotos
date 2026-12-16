from __future__ import annotations

from datetime import datetime
from typing import Literal, TypedDict

from constance import config as site_config
from django.db.models import F
from rest_framework.response import Response

from api.directory_watcher.event_places import Place
from api.directory_watcher.processing_jobs import MISSING_BIG_THUMBNAIL
from api.directory_watcher.scan_jobs import recognition_steps, tag_steps
from api.jobs.queue import enqueue_chain
from api.jobs.start import start_jobs
from api.models import LibraryLook, LongRunningJob, Photo, User
from api.models.long_running_job import LongRunningJobQuerySet
from api.photos.allowed_folders import FolderProblem
from api.photos.folder_answer import problem_without_waiting
from api.runtime.ml_models import (
    SEARCH_MODEL_MISSING,
    do_all_models_exist,
    download_progress,
    latest_model_download,
    missing_models_prerequisites,
    model_download_running,
    ocr_model_prerequisites,
    search_model_exists,
)
from api.search.embedding_jobs import photos_missing_clip_embeddings

ScanState = Literal["idle", "waiting", "running", "failed"]
RecognitionState = Literal[
    "ready", "waiting", "running", "models_missing", "download_failed"
]

RECOGNITION_JOB_TYPES = (
    LongRunningJob.JOB_GENERATE_TAGS,
    LongRunningJob.JOB_CALCULATE_CLIP_EMBEDDINGS,
)


class ScanPreparation(TypedDict):
    state: ScanState
    current: int
    target: int
    last_finished_job: str | None


class RecognitionPreparation(TypedDict):
    state: RecognitionState
    current: int
    target: int


class ModelDownload(TypedDict):
    received_bytes: int
    total_bytes: int


class WatchPreparation(TypedDict):
    on: bool
    network: bool
    limited: bool
    looked_at: datetime | None


class LibraryPreparation(TypedDict):
    scan: ScanPreparation
    folder_problem: FolderProblem | None
    recognition: RecognitionPreparation
    download: ModelDownload | None
    watch: WatchPreparation


def _first_open(jobs: LongRunningJobQuerySet) -> LongRunningJob | None:
    return (
        jobs.running()
        .order_by(F("started_at").asc(nulls_last=True), "queued_at", "pk")
        .first()
    )


def _scan(user: User) -> ScanPreparation:
    scans = LongRunningJob.objects.owned_by(user).filter(
        job_type=LongRunningJob.JOB_SCAN_PHOTOS
    )
    last = scans.filter(finished=True).order_by("-finished_at", "-pk").first()
    last_finished_job = str(last.job_id) if last is not None else None
    scan = _first_open(scans)
    if scan is not None:
        return {
            "state": "waiting" if scan.started_at is None else "running",
            "current": scan.progress_current,
            "target": scan.progress_target,
            "last_finished_job": last_finished_job,
        }
    return {
        "state": "failed" if last is not None and last.failed else "idle",
        "current": 0,
        "target": 0,
        "last_finished_job": last_finished_job,
    }


def _has_unrecognised_photos(user: User) -> bool:
    missing = photos_missing_clip_embeddings(user)
    return missing.exclude(MISSING_BIG_THUMBNAIL).exists()


def _without_search_model(downloading: bool) -> RecognitionState:
    if downloading:
        return "waiting"
    last = latest_model_download()
    return "download_failed" if last is not None and last.failed else "models_missing"


def _recognition(user: User, downloading: bool) -> RecognitionPreparation:
    job = _first_open(
        LongRunningJob.objects.owned_by(user).filter(job_type__in=RECOGNITION_JOB_TYPES)
    )
    state: RecognitionState = "ready"
    if job is not None and _has_unrecognised_photos(user):
        if job.started_at is not None:
            return {
                "state": "running",
                "current": job.progress_current,
                "target": job.progress_target,
            }
        state = "waiting"
    elif not search_model_exists():
        state = _without_search_model(downloading)
    return {"state": state, "current": 0, "target": 0}


def _folder_problem(user: User) -> FolderProblem | None:
    if not user.scan_directory or Photo.objects.owned_by(user).exists():
        return None
    return problem_without_waiting(user.scan_directory)


def _download() -> ModelDownload:
    progress = download_progress()
    return {
        "received_bytes": progress.received_bytes,
        "total_bytes": progress.total_bytes,
    }


def library_preparation(user: User) -> LibraryPreparation:
    downloading = not do_all_models_exist() and model_download_running()
    return {
        "scan": _scan(user),
        "folder_problem": _folder_problem(user),
        "recognition": _recognition(user, downloading),
        "download": _download() if downloading else None,
        "watch": _watch(user),
    }


def _watch(user: User) -> WatchPreparation:
    on = bool(site_config.LIBRARY_WATCH and user.scan_directory)
    look = (
        LibraryLook.objects.owned_by(user).values("looked_at", "places").first()
        if on
        else None
    )
    places = look["places"] if look and isinstance(look["places"], dict) else {}
    return {
        "on": on,
        "network": str(Place.NETWORK) in places.values(),
        "limited": str(Place.LIMITED) in places.values(),
        "looked_at": look["looked_at"] if look else None,
    }


def start_recognition(user: User) -> Response:
    steps = recognition_steps(user, tag_steps(user))
    downloads = missing_models_prerequisites(user)
    if any(step.job_type == LongRunningJob.JOB_GENERATE_OCR for step in steps):
        downloads = downloads or ocr_model_prerequisites(user)
    return start_jobs(user, steps, "recognising the photos", prerequisites=downloads)


def _stopped_without_search_model(user: User) -> bool:
    jobs = LongRunningJob.objects.owned_by(user)
    newest = [
        jobs.filter(job_type=job_type).order_by("-queued_at").first()
        for job_type in RECOGNITION_JOB_TYPES
    ]
    return any(
        job is not None
        and job.failed
        and (job.result or {}).get("error") == SEARCH_MODEL_MISSING
        for job in newest
    )


def resume_recognition() -> None:
    stopped = LongRunningJob.objects.filter(
        job_type__in=RECOGNITION_JOB_TYPES,
        failed=True,
        result__error=SEARCH_MODEL_MISSING,
    )
    for user in User.objects.filter(pk__in=stopped.values("started_by")):
        if _stopped_without_search_model(user):
            enqueue_chain(
                user,
                recognition_steps(user, tag_steps(user)),
                exclusive=False,
                continue_on_error=True,
            )
