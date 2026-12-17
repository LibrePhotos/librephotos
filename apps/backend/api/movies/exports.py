from __future__ import annotations

import datetime
import json
import logging
import os
import shutil
import uuid
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Final
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.core.exceptions import SuspiciousFileOperation
from django.core.files.uploadedfile import UploadedFile
from django.db import transaction
from django.utils import timezone
from django.utils.text import get_valid_filename

from api.directory_watcher import create_new_image
from api.jobs import worker
from api.jobs.queue import enqueue_job, enqueue_task, remove_queued_tasks
from api.jobs.upload_import import attach_upload, import_uploaded_photo
from api.mime import MOVIE_EXTENSION, MOVIE_TITLE_EXTENSION
from api.models.long_running_job import JobCancelledError, LongRunningJob
from api.models.movie import Movie
from api.models.photo import Photo
from api.models.user import User
from api.movies import files
from api.movies.document import (
    Document,
    DocumentError,
    document_to_json,
    parse_document,
)
from api.movies.media import is_available
from api.movies.probe import cached_probe
from api.movies.processes import RenderError
from api.movies.renderer import ClipInput, Job, Plan, StillInput, VideoInput, render
from api.movies.stills import still_loader
from api.movies.timeline import Timeline, checked_timeline
from api.movies.titles import checked_titles
from api.photos.media_files import calculate_hash
from api.photos.missing_library import missing_library
from api.photos.no_replace import discard, stage_beside
from api.photos.upload_copies import (
    UPLOAD_DEVICE,
    candidate_names,
    discard_unheld,
    hold_uploads,
    publish,
)
from api.video import ffmpeg_budget

logger = logging.getLogger(__name__)

JOB_TYPE: Final = LongRunningJob.JOB_EXPORT_MOVIE
DOCUMENT_NAME: Final = "document.json"
MUSIC_NAME: Final = "music.m4a"
RENDERED_NAME: Final = f"movie{MOVIE_EXTENSION}"
PARTIAL_SUFFIX: Final = ".part"
STAGING_PREFIX: Final = ".staging-"
VIDEO_BYTES_PER_SECOND: Final = 2_000_000
SPARE_BYTES: Final = 256 * 1024 * 1024
MAX_FILE_NAME: Final = 100


def title_file_name(title_id: str) -> str:
    return f"title-{title_id}{MOVIE_TITLE_EXTENSION}"


class ExportRefusedError(Exception):
    def __init__(
        self, code: str, message: str, field: str = "non_field_errors"
    ) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.field = field


class ExportMovedOnError(Exception):
    def __init__(self, version: int) -> None:
        super().__init__(f"the movie is at version {version}")
        self.version = version


class ExportRunningError(Exception):
    pass


class ClipsMissingError(Exception):
    def __init__(self, clip_ids: list[str]) -> None:
        super().__init__(", ".join(clip_ids))
        self.clip_ids = clip_ids


@dataclass(frozen=True)
class ExportState:
    state: str
    progress: int
    photo_id: str | None
    image_hash: str | None
    error: str | None
    job_id: str | None
    version: int | None


def jobs_of(movies: Iterable[Movie]) -> dict[str, LongRunningJob]:
    ids = [movie.export_job_id for movie in movies if movie.export_job_id]
    if not ids:
        return {}
    return {job.job_id: job for job in LongRunningJob.objects.filter(job_id__in=ids)}


def _progress(job: LongRunningJob) -> int:
    if job.progress_target <= 0:
        return 0
    return max(0, min(100, 100 * job.progress_current // job.progress_target))


def _job_state(movie: Movie, job: LongRunningJob) -> tuple[str, str | None]:
    error = movie.export_error or None
    if job.cancelled:
        return "cancelled", None
    if job.failed:
        result = job.result if isinstance(job.result, dict) else {}
        return "failed", error or str(result.get("error") or "The export failed.")
    if job.finished:
        if movie.export_photo_id is None and not movie.export_path:
            return "failed", error or "The export failed."
        return "done", None
    return ("running" if job.started_at else "queued"), None


def export_state(movie: Movie, job: LongRunningJob | None) -> ExportState:
    photo = movie.export_photo
    done = ExportState(
        state="done",
        progress=100,
        photo_id=str(photo.pk) if photo else None,
        image_hash=photo.image_hash if photo else None,
        error=None,
        job_id=movie.export_job_id or None,
        version=movie.export_version,
    )
    if not movie.export_job_id:
        return ExportState("none", 0, None, None, None, None, None)
    if movie.export_photo_id is not None:
        return done
    if job is None:
        return ExportState(
            "failed",
            0,
            None,
            None,
            movie.export_error or "The export was lost.",
            movie.export_job_id,
            movie.export_version,
        )
    state, error = _job_state(movie, job)
    if state == "done":
        return done
    return ExportState(
        state=state,
        progress=_progress(job),
        photo_id=None,
        image_hash=None,
        error=error,
        job_id=movie.export_job_id,
        version=movie.export_version,
    )


def _running_job(movie: Movie) -> LongRunningJob | None:
    if not movie.export_job_id:
        return None
    return LongRunningJob.objects.running().filter(job_id=movie.export_job_id).first()


def cancel_running(movie: Movie) -> bool:
    job = _running_job(movie)
    if job is None or movie.export_photo_id is not None:
        return False
    cancelled = job.cancel()
    if remove_queued_tasks(job.job_id):
        files.remove_after_commit(files.export_dir(movie.pk, job.job_id))
    return cancelled


def cancel_export(user: User, movie_id: uuid.UUID) -> Movie:
    with transaction.atomic():
        movie = Movie.objects.owned_by(user).select_for_update().get(pk=movie_id)
        cancel_running(movie)
    return movie


def library_problem(user: User) -> ExportRefusedError | None:
    problem = missing_library(user, for_admin=user.is_staff)
    if problem is None:
        return None
    return ExportRefusedError(problem.code, problem.message)


def _owned_photos(user: User, document: Document) -> dict[str, Photo]:
    photos = Photo.objects.owned_by(user).filter(pk__in=document.photo_ids())
    return {
        str(photo.pk): photo
        for photo in photos.select_related("main_file", "thumbnail", "metadata")
    }


def missing_clips(user: User, document: Document) -> list[str]:
    photos = _owned_photos(user, document)
    missing = []
    for clip in document.clips:
        photo = photos.get(clip.photo_id)
        if (
            photo is None
            or not is_available(photo)
            or photo.video != (clip.kind == "video")
        ):
            missing.append(clip.id)
    return missing


def _stage(movie: Movie, document: Document, titles: Mapping[str, bytes]) -> str:
    folder = os.path.join(
        files.movie_dir(movie.pk), "exports", f"{STAGING_PREFIX}{uuid.uuid4().hex}"
    )
    os.makedirs(folder)
    try:
        with open(
            os.path.join(folder, DOCUMENT_NAME), "w", encoding="utf-8", newline=""
        ) as out:
            json.dump(document_to_json(document), out)
        for title_id, data in titles.items():
            with open(os.path.join(folder, title_file_name(title_id)), "wb") as out:
                out.write(data)
        music = files.music_path(movie.pk, movie.music_file)
        if document.music is not None and music is not None and os.path.isfile(music):
            _link_or_copy(music, os.path.join(folder, MUSIC_NAME))
    except BaseException:
        files.remove_path(folder)
        raise
    return folder


def _link_or_copy(source: str, target: str) -> None:
    try:
        os.link(source, target)
    except OSError:
        shutil.copyfile(source, target)


def start_export(
    user: User,
    movie_id: uuid.UUID,
    base_version: int,
    uploads: Mapping[str, UploadedFile],
) -> Movie:
    refused = library_problem(user)
    if refused is not None:
        raise refused
    movie = Movie.objects.owned_by(user).get(pk=movie_id)
    if movie.version != base_version:
        raise ExportMovedOnError(movie.version)
    document = parse_document(movie.document)
    if not document.clips:
        raise ExportRefusedError("empty_movie", "The movie has no clips.")
    timeline = checked_timeline(document)
    titles = checked_titles(document, timeline, uploads)
    staging = _stage(movie, document, titles)
    try:
        return _queue(user, movie_id, base_version, document, staging)
    finally:
        files.remove_path(staging)


def _queue(
    user: User, movie_id: uuid.UUID, base_version: int, document: Document, staging: str
) -> Movie:
    with transaction.atomic():
        movie = Movie.objects.owned_by(user).select_for_update().get(pk=movie_id)
        if movie.version != base_version:
            raise ExportMovedOnError(movie.version)
        if _running_job(movie) is not None:
            raise ExportRunningError()
        missing = missing_clips(user, document)
        if missing:
            raise ClipsMissingError(missing)
        job = enqueue_job(
            user, JOB_TYPE, export_movie, str(movie.pk), base_version, exclusive=False
        )
        folder = files.export_dir(movie.pk, job.job_id)
        os.replace(staging, folder)
        try:
            if movie.export_job_id:
                files.remove_after_commit(
                    files.export_dir(movie.pk, movie.export_job_id)
                )
            movie.export_job_id = job.job_id
            movie.export_version = base_version
            movie.export_photo = None
            movie.export_path = ""
            movie.export_error = ""
            movie.save(
                update_fields=[
                    "export_job_id",
                    "export_version",
                    "export_photo",
                    "export_path",
                    "export_error",
                ]
            )
        except BaseException:
            files.remove_path(folder)
            raise
    return movie


def _check(job: LongRunningJob) -> None:
    worker.checkpoint()
    job.stop_if_cancelled()


class _Progress:
    def __init__(self, job: LongRunningJob) -> None:
        self.job = job
        self.last = -1

    def __call__(self, percent: int) -> None:
        if percent != self.last:
            self.last = percent
            self.job.update_progress(current=percent, target=100)


def _free_bytes(folder: str) -> int:
    try:
        return shutil.disk_usage(folder).free
    except OSError:
        return 0


def _check_space(timeline: Timeline, work: str, library: str) -> None:
    video = int(timeline.total * VIDEO_BYTES_PER_SECOND)
    sound = timeline.sample_count * 2 * 4
    if _free_bytes(work) < video + sound + SPARE_BYTES:
        raise RenderError("There is not enough free space to render the movie.")
    if _free_bytes(library) < video + SPARE_BYTES // 4:
        raise RenderError(
            "There is not enough free space in the folder with your photos."
        )


def _inputs(user: User, document: Document) -> tuple[ClipInput, ...]:
    photos = _owned_photos(user, document)
    inputs: list[ClipInput] = []
    for clip in document.clips:
        photo = photos.get(clip.photo_id)
        if photo is None or not is_available(photo) or photo.main_file is None:
            raise RenderError(f"The clip {clip.id} is not in the library any more.")
        if clip.kind == "video":
            probed = cached_probe(photo.main_file.path, photo.main_file.hash)
            inputs.append(
                VideoInput(
                    photo.main_file.path,
                    photo.video_color_transfer,
                    bool(probed and probed.has_audio),
                )
            )
        else:
            inputs.append(
                StillInput(still_loader(photo, document.frame_size, clip.fit))
            )
    return tuple(inputs)


def _plan(user: User, folder: str) -> Plan:
    with open(os.path.join(folder, DOCUMENT_NAME), encoding="utf-8") as handle:
        document = parse_document(json.load(handle))
    timeline = checked_timeline(document)
    titles = {
        span.title_id: os.path.join(folder, title_file_name(span.title_id))
        for span in timeline.titles
    }
    music = os.path.join(folder, MUSIC_NAME)
    return Plan(
        document=document,
        timeline=timeline,
        inputs=_inputs(user, document),
        titles=titles,
        music=music if os.path.isfile(music) else None,
    )


def _library_folder(user: User) -> str:
    return os.path.join(user.upload_root(), UPLOAD_DEVICE)


def _creation_time() -> str:
    return timezone.now().astimezone(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%S.000000Z")


def _render(user: User, folder: str, job: LongRunningJob) -> str:
    rendered = os.path.join(folder, RENDERED_NAME)
    if os.path.isfile(rendered):
        return rendered
    refused = library_problem(user)
    if refused is not None:
        raise RenderError(refused.message)
    plan = _plan(user, folder)
    library = _library_folder(user)
    os.makedirs(library, exist_ok=True)
    _check_space(plan.timeline, folder, library)
    partial = rendered + PARTIAL_SUFFIX
    work = os.path.join(folder, "work")
    try:
        render(
            plan,
            Job(
                folder=work,
                output=partial,
                threads=ffmpeg_budget.cpu_share(2),
                creation_time=_creation_time(),
                progress=_Progress(job),
                check=lambda: _check(job),
            ),
        )
        os.replace(partial, rendered)
    finally:
        files.remove_path(partial)
        files.remove_path(work)
    return rendered


def file_name(title: str) -> str:
    try:
        stem = get_valid_filename(title.strip())[:MAX_FILE_NAME].strip("._")
    except SuspiciousFileOperation:
        stem = ""
    return f"{stem or 'movie'}{MOVIE_EXTENSION}"


def _device_time(user: User) -> tuple[datetime.datetime, int]:
    try:
        zone: datetime.tzinfo = ZoneInfo(user.default_timezone)
    except ZoneInfoNotFoundError, ValueError:
        zone = datetime.UTC
    local = timezone.now().astimezone(zone)
    offset = local.utcoffset() or datetime.timedelta()
    return local.replace(tzinfo=datetime.UTC), int(offset.total_seconds()) // 60


def _import(movie: Movie, job_id: str, rendered: str) -> Photo | None:
    user = movie.owner
    library = _library_folder(user)
    os.makedirs(library, exist_ok=True)
    image_hash = calculate_hash(user, rendered)
    temporary = stage_beside(rendered, library)
    try:
        with transaction.atomic():
            hold_uploads(library)
            locked = (
                Movie.objects.select_for_update()
                .filter(pk=movie.pk, export_job_id=job_id)
                .first()
            )
            still_open = LongRunningJob.objects.filter(
                job_id=job_id, finished=False, cancelled=False
            ).exists()
            if locked is None or not still_open:
                return None
            photo = Photo.objects.owned_by(user).holding_content(image_hash).first()
            path = photo.main_file.path if photo and photo.main_file else ""
            if photo is None:
                names = candidate_names(library, file_name(movie.title), image_hash)
                copy = publish(user, temporary, names, image_hash)
                try:
                    photo = create_new_image(user, copy.path)
                    if photo is None:
                        raise RenderError(
                            "The movie could not be added to the library."
                        )
                    upload_job = attach_upload(user)
                    enqueue_task(
                        import_uploaded_photo,
                        str(photo.pk),
                        copy.path,
                        upload_job.job_id,
                        device_time=_device_time(user),
                    )
                except BaseException:
                    discard_unheld(copy)
                    raise
                path = copy.path
            locked.export_photo = photo
            locked.export_path = path
            locked.export_error = ""
            locked.save(update_fields=["export_photo", "export_path", "export_error"])
            return photo
    finally:
        discard(temporary)


def _record_error(movie_id: uuid.UUID, job_id: str, error: str) -> None:
    Movie.objects.filter(pk=movie_id, export_job_id=job_id).update(
        export_error=error[:2000]
    )


def _finish(movie: Movie, job_id: str, job: LongRunningJob) -> None:
    folder = files.export_dir(movie.pk, job_id)
    if movie.export_photo_id is not None:
        job.complete()
        files.remove_path(folder)
        return
    if not os.path.isdir(folder):
        raise RenderError("The files of this export are gone.")
    job.update_progress(current=0, target=100, step="render")
    rendered = _render(movie.owner, folder, job)
    _check(job)
    job.update_progress(current=99, target=100, step="import")
    photo = _import(movie, job_id, rendered)
    if photo is None:
        job.cancel()
    else:
        job.complete(result={"photo_id": str(photo.pk), "image_hash": photo.image_hash})
    files.remove_path(folder)


def export_movie(movie_id: str, version: int, job_id: str) -> None:
    movie = (
        Movie.objects.filter(pk=movie_id, export_job_id=job_id, export_version=version)
        .select_related("owner", "export_photo")
        .first()
    )
    if movie is None:
        orphan = LongRunningJob.objects.filter(job_id=job_id, finished=False).first()
        if orphan is not None:
            orphan.cancel()
        return
    job = LongRunningJob.claim(movie.owner, JOB_TYPE, job_id)
    if job is None:
        if LongRunningJob.objects.filter(job_id=job_id, finished=True).exists():
            files.remove_path(files.export_dir(movie.pk, job_id))
        return
    try:
        _finish(movie, job_id, job)
    except JobCancelledError:
        logger.info("export %s of movie %s was cancelled", job_id, movie_id)
        files.remove_path(files.export_dir(movie.pk, job_id))
    except (RenderError, DocumentError, OSError) as error:
        logger.warning("export %s of movie %s failed: %s", job_id, movie_id, error)
        _record_error(movie.pk, job_id, str(error))
        job.fail(error=str(error))
        files.remove_path(files.export_dir(movie.pk, job_id))
    except Exception as error:
        logger.exception("export %s of movie %s failed", job_id, movie_id)
        _record_error(movie.pk, job_id, "The export failed.")
        job.fail(error=error)
        files.remove_path(files.export_dir(movie.pk, job_id))
