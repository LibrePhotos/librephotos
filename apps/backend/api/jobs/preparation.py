from __future__ import annotations

from typing import Literal, TypedDict

from django.db.models import F
from rest_framework.response import Response

from api.directory_watcher.missing_guard import library_root_problem
from api.directory_watcher.scan_jobs import recognition_steps, tag_steps
from api.jobs.start import start_jobs
from api.models import LongRunningJob, Photo, User
from api.models.long_running_job import LongRunningJobQuerySet
from api.runtime.ml_models import (
    do_all_models_exist,
    download_progress,
    missing_models_prerequisites,
    model_download_running,
    search_model_exists,
)

ScanState = Literal["idle", "waiting", "running", "failed"]
RecognitionState = Literal["ready", "waiting", "running", "models_missing"]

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


class LibraryPreparation(TypedDict):
    scan: ScanPreparation
    folder_missing: bool
    recognition: RecognitionPreparation
    download: ModelDownload | None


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


def _recognition(user: User, downloading: bool) -> RecognitionPreparation:
    job = _first_open(
        LongRunningJob.objects.owned_by(user).filter(job_type__in=RECOGNITION_JOB_TYPES)
    )
    if job is not None and job.started_at is not None:
        return {
            "state": "running",
            "current": job.progress_current,
            "target": job.progress_target,
        }
    state: RecognitionState = "ready"
    if job is not None:
        state = "waiting"
    elif not search_model_exists():
        state = "waiting" if downloading else "models_missing"
    return {"state": state, "current": 0, "target": 0}


def _folder_missing(user: User) -> bool:
    if not user.scan_directory or Photo.objects.owned_by(user).exists():
        return False
    return library_root_problem(user, user.scan_directory) is not None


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
        "folder_missing": _folder_missing(user),
        "recognition": _recognition(user, downloading),
        "download": _download() if downloading else None,
    }


def start_recognition(user: User) -> Response:
    return start_jobs(
        user,
        recognition_steps(user, tag_steps(user)),
        "recognising the photos",
        prerequisites=missing_models_prerequisites(user),
    )
