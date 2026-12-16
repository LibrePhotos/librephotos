from __future__ import annotations

import logging
from collections.abc import Callable
from typing import TYPE_CHECKING

import PIL.Image
from django.db import transaction

from api.faces.geometry import box_in_picture, relative_size
from api.faces.photo_faces import box_of
from api.faces.picture import load_photo, lock_picture, picture_of
from api.faces.sharpness import sharpness_of
from api.models import Face, LongRunningJob, Photo, User
from api.models.face import FaceQuerySet
from api.models.long_running_job import JobCancelledError
from api.thumbnails.face_boxes import FACE_BOX_FIELDS

if TYPE_CHECKING:
    import uuid

logger = logging.getLogger(__name__)

Progress = Callable[[int, int], object]

PROGRESS_EVERY = 100


def measure_faces(faces: FaceQuerySet, progress: Progress | None = None) -> int:
    unmeasured = faces.unmeasured()
    photo_ids: list[uuid.UUID] = list(
        unmeasured.order_by("photo_id").values_list("photo_id", flat=True).distinct()
    )
    measured = 0
    if progress is not None:
        progress(0, len(photo_ids))
    for done, photo_id in enumerate(photo_ids, start=1):
        measured += _measure_faces_of(photo_id, unmeasured.filter(photo_id=photo_id))
        if progress is not None and (
            done % PROGRESS_EVERY == 0 or done == len(photo_ids)
        ):
            progress(done, len(photo_ids))
    if measured:
        logger.info("measured %d face(s)", measured)
    return measured


def _measure_faces_of(photo_id: uuid.UUID, faces: FaceQuerySet) -> int:
    photo = load_photo(photo_id)
    if photo is None or not hasattr(photo, "thumbnail"):
        return 0
    picture = picture_of(photo)
    if picture is None:
        return 0
    size = _big_thumbnail_size(photo)
    measures = [(face, _measures_of(face, size)) for face in faces.order_by("pk")]
    with transaction.atomic():
        if not lock_picture(picture):
            return 0
        return sum(
            _unchanged(face).update(**fields) for face, fields in measures if fields
        )


def _unchanged(face: Face) -> FaceQuerySet:
    return Face.objects.filter(
        pk=face.pk, image=face.image.name, **dict(zip(FACE_BOX_FIELDS, box_of(face)))
    )


def _big_thumbnail_size(photo: Photo) -> tuple[int, int] | None:
    thumbnail = photo.thumbnail
    if not thumbnail.thumbnail_big:
        return None
    try:
        with PIL.Image.open(thumbnail.thumbnail_big.path) as big_thumbnail:
            return big_thumbnail.size
    except OSError, PIL.Image.DecompressionBombError:
        logger.warning(
            "image %s: big thumbnail not read", photo.image_hash, exc_info=True
        )
        return None


def _measures_of(face: Face, size: tuple[int, int] | None) -> dict[str, float]:
    measures: dict[str, float] = {}
    if face.sharpness is None and face.image:
        sharpness = _crop_sharpness(face)
        if sharpness is not None:
            measures["sharpness"] = sharpness
    if face.relative_size is None and face.video_time is None and size is not None:
        box = box_in_picture(box_of(face), *size)
        if box is not None:
            measures["relative_size"] = relative_size(box, *size)
    return measures


def _crop_sharpness(face: Face) -> float | None:
    try:
        with open(face.image.path, "rb") as crop:
            sharpness = sharpness_of(crop.read())
    except FileNotFoundError:
        return None
    except OSError:
        sharpness = None
    if sharpness is None:
        logger.warning("face %s: crop not read", face.id)
    return sharpness


def measure_faces_job(user: User, job_id: uuid.UUID | str | None = None) -> None:
    job = LongRunningJob.claim(user, LongRunningJob.JOB_MEASURE_FACES, job_id)
    if job is None:
        return

    def report(done: int, total: int) -> None:
        job.update_progress(done, total)
        job.stop_if_cancelled()

    faces = Face.objects.all()
    try:
        measured = measure_faces(faces, progress=report)
        left = faces.unmeasured().count()
    except JobCancelledError:
        logger.info("job %s was cancelled", job.job_id)
        return
    except Exception as error:
        logger.exception("job %s: could not measure the faces", job.job_id)
        job.fail(error=error)
        return
    logger.info("job %s: %d face(s) measured, %d left", job.job_id, measured, left)
    job.complete(result={"status": "completed", "measured": measured, "left": left})
