"""
Photo processing jobs (tags, geolocation, faces).

These jobs run after the main scan to enrich photos with additional
metadata like location information, image tags, and face detection.
"""

import logging
import traceback
from collections.abc import Callable, Iterator, Sequence
from http import HTTPStatus
from typing import Any
from uuid import UUID

import requests
from django import db
from django.db import transaction
from django.db.models import F, Model, Q, QuerySet

from api.classification import captioning
from api.classification.documents import classify_document
from api.directory_watcher.utils import (
    CANCELLATION_CHECK_INTERVAL,
    is_job_cancelled,
    item_key,
    update_batch_counter,
    update_job_result,
    update_scan_counter,
)
from api.drf.exceptions import JobAlreadyRunning
from api.faces import photo_faces
from api.faces.classify import cluster_all_faces
from api.faces.photo_faces import extract_faces
from api.faces.recognition import FaceModelMissingError, face_model_name
from api.geocode.photo_location import (
    HAS_POSITION,
    geolocate_photo,
    needs_geocoding,
)
from api.jobs.payload import Queueable
from api.jobs.queue import (
    JobStep,
    Task,
    enqueue_group,
    enqueue_job,
    enqueue_pieces,
    enqueue_unique_followups,
)
from api.jobs.worker import LeaseLostError, WorkerStoppingError, checkpoint
from api.mime import CV2_DECODABLE_EXTENSIONS, extension
from api.models import CountedJobItem, Face, LongRunningJob, Photo, User
from api.models.album_thing import AlbumThing
from api.models.long_running_job import JobCancelledError, JobSupersededError
from api.models.photo import CategorySource
from api.models.photo_caption import PhotoCaption
from api.models.photo_ocr import PhotoOcr
from api.models.task_queue import HEAVY_QUEUE
from api.photos.loaded_picture import still_the_loaded_picture
from api.photos.paths import folder_path_q
from api.photos.right_drive import on_wrong_drive
from api.runtime import sidecars
from api.runtime.features import feature_enabled
from api.runtime.ml_models import (
    SEARCH_MODEL_MISSING,
    captioning_model_exists,
    ocr_model_exists,
    ocr_model_out_of_reach,
    ocr_model_prerequisites,
    search_model_exists,
)
from api.runtime.planner_stats import refresh_planner_stats
from api.search import semantic
from api.search.semantic import OPENCLIP, TAG_THING_TYPE
from api.thumbnails import render
from api.thumbnails.unreadable import undecodable
from api.video import color, transcode_cache

logger = logging.getLogger(__name__)


def _encode_face(face: Face, job_id: UUID | str) -> None:
    """Encode one face and count it: done, unmatched or failed.

    A box the face model finds no face in is not a failure (#2888): the face
    keeps no encoding, is marked unmatched and counts as ``unmatched`` in the
    job's result.
    """
    try:
        photo_faces.generate_face_encoding(face)
    except photo_faces.NoFaceInRegionError:
        logger.info("face %s: the face model found no face in its box", face.id)
        update_batch_counter(job_id, 1, {"unmatched": 1}, [])
        return
    except FaceModelMissingError:
        raise
    except Exception as err:
        logger.exception("Could not generate an encoding for face %s", face.id)
        error = f"Face {face.id}: {str(err)}\n{traceback.format_exc()}"
        update_scan_counter(job_id, True, error)
        return
    update_scan_counter(job_id)


def faces_missing_encoding(user: User) -> QuerySet[Face]:
    """The faces of ``user`` that Generate Face Embeddings encodes.

    ``Face.objects.needs_encoding``: not deleted, on a photo in the library,
    and not one the current face model already found no face in (#2888).
    """
    return Face.objects.owned_by(user).needs_encoding(face_model_name())


def unmatched_faces(user: User) -> QuerySet[Face]:
    """The faces of ``user`` the current face model found no face in (#2888).

    Generate Face Embeddings leaves them out; Try again on the processing
    status clears their mark (``Face.unmatched_by``).
    """
    return Face.objects.owned_by(user).unmatched(face_model_name())


def generate_face_embeddings(
    user: User,
    job_id: UUID | str | None = None,
    heartbeat: Callable[[], object] | None = None,
) -> None:
    """
    Generate face embeddings for faces that don't have them yet.

    Args:
        user: The user whose faces to process
        job_id: The job queued for this run; None when ``scan_faces`` or the
            upload follow-ups call it directly, and a row is written only
            when there is work
        heartbeat: Called after every face; the upload follow-ups renew
            their lease with it
    """
    if (
        not feature_enabled("FACE_DETECTION")
        or not faces_missing_encoding(user).exists()
    ):
        # Turned off while the job waited: its sidecar is stopped too.
        LongRunningJob.complete_unclaimed(job_id)
        return

    lrj = LongRunningJob.claim(
        user, LongRunningJob.JOB_GENERATE_FACE_EMBEDDINGS, job_id
    )
    if lrj is None:
        return
    queued = job_id is not None
    job_id = lrj.job_id

    try:
        faces = faces_missing_encoding(user)
        face_ids = list(faces.values_list("pk", flat=True))
        lrj.update_progress(current=0, target=len(face_ids))
        db.connections.close_all()

        for idx, face in enumerate(_listed(face_ids, faces, job_id)):
            cancelled = _scan_cancelled(
                idx, job_id, "Generate face embeddings job cancelled"
            )
            if cancelled or _face_detection_turned_off(idx, lrj):
                return
            _encode_face(face, job_id)
            if heartbeat is not None:
                heartbeat()
            if idx + 1 < len(face_ids):
                checkpoint()

        lrj.complete()

    except JobSupersededError:
        lrj.cancel()
        raise
    except WorkerStoppingError, LeaseLostError:
        if not queued:
            lrj.cancel()
        raise
    except FaceModelMissingError as err:
        _stop_without_face_model(lrj, err)
    except Exception as err:
        logger.exception("An error occurred: ")
        lrj.fail(error=err)


def _stop_without_face_model(lrj: LongRunningJob, error: FaceModelMissingError) -> None:
    logger.warning("job %s stopped: %s", lrj.job_id, error)
    lrj.fail(error=error)


def _limit_to_photos_added_since_last_scan(
    existing_photos: QuerySet[Photo],
    user: User,
    job_type: int,
    full_scan: bool,
) -> QuerySet[Photo]:
    """Narrow ``existing_photos`` to the photos an incremental run should cover.

    Those added since the last run that went through all of its photos
    started; a cancelled or aborted run is not a baseline (#2212).
    """
    if full_scan:
        return existing_photos
    last_scan = LongRunningJob.baseline_for(user, job_type)
    if not last_scan:
        return existing_photos
    return existing_photos.filter(added_on__gt=last_scan.started_at)


# Rows a job that walks its list loads at a time.
LISTED_CHUNK = 500


def _begin_photo_scan(
    lrj: LongRunningJob, existing_photos: QuerySet[Photo]
) -> list[UUID]:
    """List the photos the job covers, once, and publish their number as its target.

    The job queues or walks exactly this list. Its selection is read once
    because other writers change it meanwhile (a photo gets its things, its
    faces, its probe): a second read used to disagree with the target, so the
    job either stayed running short of it until the stuck-job cleanup failed
    it, or finished, and queued its follow-ups, before its work was done.
    Empty when there is nothing to do; the job is then complete.
    """
    photo_ids = list(dict.fromkeys(existing_photos.values_list("pk", flat=True)))
    lrj.update_progress(current=0, target=len(photo_ids))
    if not photo_ids:
        lrj.complete()
        return []
    db.connections.close_all()
    return photo_ids


def _listed[M: Model](
    ids: Sequence[object], rows: QuerySet[M], job_id: UUID | str
) -> Iterator[M]:
    """The rows of ``ids`` still in ``rows``, loaded ``LISTED_CHUNK`` at a time.

    For a job that walks the list ``_begin_photo_scan`` made: a row deleted,
    or done by another writer, since then (no longer in ``rows``) is counted
    as done, so the job still reaches its target.
    """
    for start in range(0, len(ids), LISTED_CHUNK):
        chunk = ids[start : start + LISTED_CHUNK]
        loaded = rows.in_bulk(chunk)
        for pk in chunk:
            row = loaded.get(pk)
            if row is None:
                update_scan_counter(job_id)
            else:
                yield row


def _scan_cancelled(idx: int, job_id: UUID | str, message: str) -> bool:
    """Periodic cancellation check for the per-photo loops."""
    if idx % CANCELLATION_CHECK_INTERVAL == 0 and is_job_cancelled(job_id):
        logger.info(message)
        return True
    return False


def _queue_per_photo_tasks(
    task: Callable[..., object],
    photo_ids: list[UUID],
    job_id: UUID | str,
    cancelled_message: str,
    **task_kwargs: Queueable,
) -> None:
    """Queue ``task(photo_id, job_id, **task_kwargs)`` for each listed photo.

    The queue gets primary keys, not pickled ``Photo`` instances: the payload
    stays small and the worker works on the row as it is when the task runs.
    """
    queued = enqueue_pieces(
        job_id,
        (Task(task, (photo_id, job_id), task_kwargs) for photo_id in photo_ids),
    )
    if not queued:
        logger.info(cancelled_message)


def _photo_for_task(photo_id: UUID | Photo, job_id: UUID | str) -> Photo | None:
    """Load the photo a queued per-photo task is for, or ``None`` to skip it.

    Cancelling a job only stops more tasks from being queued, so a task still
    in the queue checks the flag itself and does nothing for a cancelled job.
    A photo deleted since it was queued still counts toward the job, so the
    job can reach its target and finish.
    """
    if is_job_cancelled(job_id):
        return None
    # Tasks queued before the switch to ids carry the Photo itself.
    if isinstance(photo_id, Photo):
        photo_id = photo_id.pk
    photo = Photo.objects.filter(pk=photo_id).first()
    if photo is None:
        logger.info("Photo %s is gone, nothing to do for job %s", photo_id, job_id)
        _count_photo(job_id, photo_id)
    return photo


def _count_photo(
    job_id: UUID | str, photo_id: UUID, failed: bool = False, error: str | None = None
) -> None:
    """Count the photo of a queued per-photo task, once however often it runs."""
    update_scan_counter(job_id, failed, error, item=item_key("photo", photo_id))


def _record_photo_error(photo: Photo, err: Exception) -> str:
    if undecodable(err):
        logger.warning(
            "photo %s: its picture cannot be read: %s", photo.image_hash, err
        )
    else:
        logger.exception("An error occurred: ")
    return f"Photo {photo.image_hash}: {str(err)}\n{traceback.format_exc()}"


# A photo without a big thumbnail (no Thumbnail row, or its file never made).
MISSING_BIG_THUMBNAIL = Q(thumbnail__isnull=True) | Q(thumbnail__thumbnail_big="")
# A photo whose thumbnails are not ready: no big one, or no aspect ratio,
# which keeps it out of every grid (``visible_photo_q``).
THUMBNAIL_NOT_READY = MISSING_BIG_THUMBNAIL | Q(thumbnail__aspect_ratio__isnull=True)


def needs_thumbnails() -> Q:
    """Photos with a file whose thumbnails are not ready; a read of their file makes them.

    The "thumbnails" stage of the processing status counts these, and an
    incremental scan reads their files again (``scan_jobs._known_paths``),
    so a render or aspect ratio that failed is tried by the next scan.
    """
    return Q(removed=False) & THUMBNAIL_NOT_READY


def needs_things() -> Q:
    """Photos that carry no OpenCLIP tags: what an incremental Things run reads.

    Over one-to-one relations only, so the library processing status can
    count it in one aggregate with the other stages (#2741).
    """
    return (
        Q(caption_instance__isnull=True)
        | Q(caption_instance__captions_json__isnull=True)
        | Q(**{f"caption_instance__captions_json__{OPENCLIP}__isnull": True})
    )


def _untagged_photos(user: User) -> QuerySet[Photo]:
    """Photos of ``user`` that carry no OpenCLIP tags."""
    return Photo.objects.owned_by(user).filter(needs_things())


def photos_to_tag(user: User, full_scan: bool) -> QuerySet[Photo]:
    """The photos of ``user`` the Things job covers (#2765).

    Without ``full_scan`` the photos without OpenCLIP tags; with it every
    photo with a big thumbnail (the tagger reads it), tagged or not.
    """
    if not full_scan:
        return _untagged_photos(user)
    return Photo.objects.owned_by(user).exclude(MISSING_BIG_THUMBNAIL)


def generate_tags(user: User, job_id: UUID, full_scan: bool = False) -> None:
    """
    Detect the things in the photos of ``user`` with OpenCLIP.

    The photos are selected by need, not by when they were added: a photo a
    cancelled or failed run did not reach is picked up by the next one
    (#2212), like the search embeddings job does. ``full_scan`` (Detect
    things again, #2765) tags every photo again, for a changed tag list or
    confidence; a cancelled full run is not resumed by the next plain one.

    Args:
        user: The user whose photos to process
        job_id: Job ID for tracking progress
        full_scan: Replace the things of photos that have them too
    """
    lrj = LongRunningJob.claim(user, LongRunningJob.JOB_GENERATE_TAGS, job_id)
    if lrj is None:
        return

    try:
        photos = photos_to_tag(user, full_scan)
        if not search_model_exists() and photos.exists():
            lrj.fail(error=SEARCH_MODEL_MISSING)
            return

        photo_ids = _begin_photo_scan(lrj, photos)
        if not photo_ids:
            return

        _queue_per_photo_tasks(
            generate_tag_job,
            photo_ids,
            job_id,
            "Generate tags job cancelled",
            force=full_scan,
        )

    except Exception as err:
        logger.exception("An error occurred: ")
        lrj.fail(error=err)


def generate_tag_job(photo_id: UUID | Photo, job_id: str, force: bool = False) -> None:
    """
    Worker task to generate tags for a single photo.

    Args:
        photo_id: Primary key of the photo to process
        job_id: Job ID for tracking progress
        force: Replace the photo's OpenCLIP tags if it has them
    """
    photo = _photo_for_task(photo_id, job_id)
    if photo is None:
        return
    failed = False
    error = None
    try:
        caption_instance, created = PhotoCaption.objects.get_or_create(photo=photo)
        semantic.generate_photo_tags(caption_instance, force=force)
    except Exception as err:
        logger.exception("An error occurred: %s", photo.image_hash)
        failed = True
        error_msg = f"Photo {photo.image_hash}: {str(err)}\n{traceback.format_exc()}"
        error = error_msg
    _count_photo(job_id, photo.pk, failed, error)


def photos_to_caption(user: User, full_scan: bool) -> QuerySet[Photo]:
    """The photos of ``user`` the caption job covers (#2211).

    Photos with a big thumbnail (the captioner reads it), no videos, nothing
    in the trash. Without ``full_scan`` only the ones without a generated
    caption; a caption the user wrote does not count, it is never replaced.
    """
    return Photo.objects.owned_by(user).filter(
        _CAPTIONABLE if full_scan else needs_caption()
    )


# Photos the captioner can read: a big thumbnail, no video, not in the trash.
_CAPTIONABLE = Q(video=False, in_trashcan=False, removed=False) & ~MISSING_BIG_THUMBNAIL


def needs_caption() -> Q:
    """Photos an incremental caption run reads: captionable, no generated caption."""
    return _CAPTIONABLE & (
        Q(caption_instance__isnull=True)
        | Q(caption_instance__captions_json__isnull=True)
        | Q(caption_instance__captions_json__im2txt__isnull=True)
    )


def generate_captions(user: User, job_id: UUID, full_scan: bool = False) -> None:
    """Caption the photos of ``user`` with the captioning sidecar (#2211).

    Like :func:`generate_ocr`, the work fans out to one task per photo that
    bumps the job's counter, so progress, cancel and the stuck-job check
    work per photo. Without ``full_scan`` only photos without a generated
    caption are covered, so a run picks up where a cancelled one stopped.
    Started by hand only: captioning a library takes hours.

    Args:
        user: The user whose photos to caption
        job_id: Job ID for tracking progress
        full_scan: Caption again the photos that have a generated caption
    """
    lrj = LongRunningJob.claim(user, LongRunningJob.JOB_GENERATE_CAPTIONS, job_id)
    if lrj is None:
        return

    try:
        if not captioning.captioning_available():
            # Turned off while the job waited: nothing to do.
            lrj.update_progress(current=0, target=0)
            lrj.complete()
            return
        if not captioning_model_exists():
            # The download chained in front of this job failed; every photo
            # would fail the same way.
            lrj.fail(error="The captioning model is not downloaded.")
            return

        photo_ids = _begin_photo_scan(lrj, photos_to_caption(user, full_scan))
        if not photo_ids:
            return

        _queue_per_photo_tasks(
            generate_caption_job, photo_ids, job_id, "Generate captions job cancelled"
        )

    except Exception as err:
        logger.exception("An error occurred: ")
        lrj.fail(error=err)


def generate_caption_job(photo_id: UUID | Photo, job_id: str) -> None:
    """
    Worker task to caption a single photo.

    A photo is skipped (and counted) when captioning was turned off while
    the job ran.

    Args:
        photo_id: Primary key of the photo to process
        job_id: Job ID for tracking progress
    """
    photo = _photo_for_task(photo_id, job_id)
    if photo is None:
        return
    error = None
    if captioning.captioning_available():
        try:
            caption, _ = PhotoCaption.objects.get_or_create(photo=photo)
            captioning.caption_photo(caption)
        except Exception as err:
            error = _record_photo_error(photo, err)
    _count_photo(job_id, photo.pk, error is not None, error)


# Minimum per-block confidence handed to the OCR sidecar (its contract default).
OCR_MIN_CONFIDENCE = 0.6


def ocr_image_source(photo: Photo) -> str | None:
    """Return the best local image path to feed the OCR sidecar for ``photo``.

    Prefer the original file when its extension is directly cv2-decodable
    (the sidecar reads with cv2.imread). RAW and HEIC/HEIF originals are not
    cv2-decodable, so those fall back to the already-rendered big thumbnail.
    Returns ``None`` when neither source is available.
    """
    main_file = photo.main_file
    if main_file and extension(main_file.path) in CV2_DECODABLE_EXTENSIONS:
        if not on_wrong_drive(photo.owner_id, main_file.path):
            return main_file.path
    try:
        return photo.thumbnail.thumbnail_big.path
    except Exception:
        return None


# A photo whose OCR call failed this many times is given up on: the scan and
# upload follow-ups no longer pick it up. Extract started by hand and a full
# run ("Extract text again for all photos") still try it.
OCR_MAX_FAILURES = 3


def active_ocr_model() -> str | None:
    """The selected OCR model, or None while OCR is off.

    The same semantics as ml_models ("", None and any-case "none" are off), so
    a value like "none" cannot fan out and store rows with a bogus engine
    while ml_models refuses to download the model.
    """
    from constance import config as site_config

    from api.runtime.ml_models import _is_model_not_selected

    ocr_model = site_config.OCR_MODEL
    if _is_model_not_selected(ocr_model):
        return None
    return str(ocr_model)


def photos_needing_ocr(
    user: User, ocr_model: str, retry_given_up: bool = False
) -> QuerySet[Photo]:
    """The user's photos an incremental OCR run reads.

    Selected by need, not by when they were added (#2736): no text stored by
    ``ocr_model`` yet (so a model switch reads them again), a big thumbnail to
    read (a photo whose thumbnail is not ready waits for a later run), and
    fewer than ``OCR_MAX_FAILURES`` failed calls, unless ``retry_given_up``.
    """
    unread = _ocr_unread(ocr_model)
    return Photo.objects.owned_by(user).filter(
        unread if retry_given_up else needs_ocr(ocr_model)
    )


def _ocr_unread(ocr_model: str) -> Q:
    return Q(video=False) & ~MISSING_BIG_THUMBNAIL & ~Q(ocr__engine=ocr_model)


def needs_ocr(ocr_model: str) -> Q:
    """``photos_needing_ocr`` as a ``Q`` (one-to-one relations only, #2741)."""
    return _ocr_unread(ocr_model) & Q(ocr_failures__lt=OCR_MAX_FAILURES)


def ocr_has_work(user: User) -> bool:
    ocr_model = active_ocr_model()
    return (
        ocr_model is not None
        and photos_needing_ocr(user, ocr_model).exists()
        and not ocr_model_out_of_reach()
    )


def queue_ocr_followup(user: User) -> bool:
    """Queue Extract Text for ``user`` unless one is queued or running already.

    For the scan and upload follow-ups. Returns whether a job was queued.
    """
    try:
        enqueue_job(
            user,
            LongRunningJob.JOB_GENERATE_OCR,
            generate_ocr,
            user,
            prerequisites=ocr_model_prerequisites(user),
        )
    except JobAlreadyRunning:
        return False
    return True


def generate_ocr(
    user: User, job_id: UUID, full_scan: bool = False, retry_given_up: bool = False
) -> None:
    """
    Extract text (OCR) from photos via the OCR sidecar.

    Mirrors :func:`generate_tags`: fans work out to per-photo AsyncTasks that
    each bump the shared job counter.

    Args:
        user: The user whose photos to process
        job_id: Job ID for tracking progress
        full_scan: If True, reprocess every (non-video) photo regardless of
            what OCR data already exists or how often it failed; otherwise
            the photos ``photos_needing_ocr`` selects
        retry_given_up: Also the photos without text that failed
            ``OCR_MAX_FAILURES`` times (Extract started by hand)
    """
    lrj = LongRunningJob.claim(user, LongRunningJob.JOB_GENERATE_OCR, job_id)
    if lrj is None:
        return

    try:
        ocr_model = active_ocr_model()
        if ocr_model is None:
            # OCR disabled: finish cleanly with nothing to do.
            lrj.update_progress(current=0, target=0)
            lrj.complete()
            return

        if not ocr_model_exists(ocr_model):
            lrj.fail(error=f"The text recognition model {ocr_model} is not downloaded.")
            return

        existing_photos: QuerySet[Photo]
        if full_scan:
            existing_photos = Photo.objects.owned_by(user).filter(video=False)
        else:
            existing_photos = photos_needing_ocr(user, ocr_model, retry_given_up)

        photo_ids = _begin_photo_scan(lrj, existing_photos)
        if not photo_ids:
            return

        _queue_per_photo_tasks(
            generate_ocr_job, photo_ids, job_id, "Generate OCR job cancelled"
        )

    except Exception as err:
        logger.exception("An error occurred: ")
        lrj.fail(error=err)


class OcrServiceError(RuntimeError):
    pass


class OcrModelMissingError(OcrServiceError):
    pass


def generate_ocr_job(photo_id: UUID | Photo, job_id: str) -> None:
    """
    Worker task to run OCR for a single photo and store the result.

    Args:
        photo_id: Primary key of the photo to process
        job_id: Job ID for tracking progress
    """
    photo = _photo_for_task(photo_id, job_id)
    if photo is None:
        return
    error = None
    try:
        _run_ocr_for_photo(photo, job_id)
    except JobCancelledError:
        logger.info("OCR of photo %s stopped: its job was cancelled", photo.pk)
        return
    except OcrServiceError as err:
        logger.warning("OCR of photo %s failed: %s", photo.image_hash, err)
        error = _ocr_failure(photo, err)
    except Exception as err:
        logger.exception("An error occurred: %s", photo.image_hash)
        error = _ocr_failure(photo, err)
    _count_photo(job_id, photo.pk, error is not None, error)


def _ocr_failure(photo: Photo, err: Exception) -> str:
    _count_ocr_failure(photo, err)
    return f"Photo {photo.image_hash}: {err}\n{traceback.format_exc()}"


def _count_ocr_failure(photo: Photo, err: Exception) -> None:
    """Count a failed OCR call against the photo (see ``OCR_MAX_FAILURES``).

    An unreachable service says nothing about the photo, so that is not
    counted: a stopped sidecar must not use up every photo's attempts.
    """
    if isinstance(err, requests.ConnectionError | OcrModelMissingError):
        return
    Photo.objects.filter(pk=photo.pk).update(ocr_failures=F("ocr_failures") + 1)


def _get_photo_ocr(photo: Photo) -> PhotoOcr | None:
    """Return the photo's :class:`PhotoOcr`, or ``None`` if it has none.

    The reverse one-to-one accessor raises when no row exists, so it is guarded.
    When the caller has ``select_related("ocr")`` this touches no extra query.
    """
    try:
        return photo.ocr
    except PhotoOcr.DoesNotExist:
        return None


def _tag_labels_for_photo(photo: Photo) -> set[str]:
    """Return the lower-cased OpenCLIP tag labels attached to ``photo``.

    Tags are stored as :class:`~api.models.album_thing.AlbumThing` rows
    (``thing_type=TAG_THING_TYPE``) linked to the photo through the ``photos``
    M2M. Only the labels the document detector cares about are relevant, but we
    return them all lower-cased and let the detector intersect -- the set is
    tiny (a handful of tags per photo).
    """
    titles = AlbumThing.objects.filter(
        photos=photo, thing_type=TAG_THING_TYPE
    ).values_list("title", flat=True)
    return {title.lower() for title in titles if title}


def detect_media_category(photo: Photo) -> tuple[bool, bool | None]:
    """``(is_screenshot, is_document)`` as the detectors see ``photo`` now.

    Both are DB-only heuristics: :func:`api.classification.screenshots.classify` and,
    for a photo with an OCR row, :func:`classify_document` over its OCR text
    and tag labels. ``is_document`` is ``None`` without an OCR row: there is
    no evidence either way. No service call, no file read.
    """
    from api.classification.screenshots import classify

    return classify(photo), detect_document(photo)


def detect_document(photo: Photo) -> bool | None:
    """The document detector's verdict, or ``None`` without an OCR row."""
    ocr = _get_photo_ocr(photo)
    if ocr is None:
        return None
    return classify_document(
        ocr.text, ocr.text_area_fraction, _tag_labels_for_photo(photo)
    )


def _derive_is_document(
    photo: Photo, ocr_text: str | None, text_area_fraction: float | None
) -> bool:
    if photo.category_source == CategorySource.USER:
        return photo.is_document

    new_value = classify_document(
        ocr_text, text_area_fraction, _tag_labels_for_photo(photo)
    )
    if new_value == photo.is_document:
        return new_value
    written = _set_unless_user_category(
        Photo.objects.filter(pk=photo.pk), is_document=new_value
    )
    if not written:
        photo.refresh_from_db(fields=["is_document", "category_source"])
        return photo.is_document
    photo.is_document = new_value
    return new_value


def _set_unless_user_category(photos: QuerySet[Photo], **flags: bool) -> int:
    return photos.exclude(category_source=CategorySource.USER).update(**flags)


def _read_text(image_path: str, ocr_model: str, job_id: UUID | str) -> dict[str, Any]:
    from api.runtime.http_timeouts import OCR

    request: dict[str, Any] = {
        "image_path": image_path,
        "min_confidence": OCR_MIN_CONFIDENCE,
        "model": ocr_model,
    }
    while True:
        response = sidecars.post("ocr", "/ocr", json=request, timeout=OCR)
        answer: dict[str, Any] = response.json()
        if answer.get("resume") is None:
            return answer
        if is_job_cancelled(job_id):
            raise JobCancelledError(str(job_id))
        request = {**request, "resume": answer["resume"]}


def _run_ocr_for_photo(photo: Photo, job_id: UUID | str) -> None:
    """Call the OCR sidecar for ``photo`` and persist the result.

    Raises on a non-OK service response so the caller records a per-photo
    failure (the job continues with the remaining photos).
    """
    ocr_model = active_ocr_model()
    if ocr_model is None:
        return

    image_path = ocr_image_source(photo)
    if not image_path:
        logger.warning("No OCR image source for photo %s", photo.image_hash)
        return

    try:
        data = _read_text(image_path, ocr_model, job_id)
    except requests.HTTPError as error:
        # sidecars.post raises through raise_for_status(), which always attaches
        # the response to the error.
        assert error.response is not None
        missing = error.response.status_code == HTTPStatus.FAILED_DEPENDENCY
        raise (OcrModelMissingError if missing else OcrServiceError)(
            f"OCR service returned status {error.response.status_code} "
            f"for {image_path}: {sidecars.error_detail(error)}"
        ) from error

    ocr_text = data.get("text", "") or ""
    text_area_fraction = data.get("text_area_fraction")

    with transaction.atomic():
        if not still_the_loaded_picture(photo):
            logger.info(
                "OCR of photo %s dropped: its picture was replaced meanwhile",
                photo.image_hash,
            )
            return
        if active_ocr_model() != ocr_model:
            logger.info(
                "OCR of photo %s dropped: %s is not the selected model anymore",
                photo.image_hash,
                ocr_model,
            )
            return
        PhotoOcr.objects.update_or_create(
            photo=photo,
            defaults={
                "text": ocr_text,
                "blocks": data.get("blocks", []) or [],
                "source_width": data.get("image_width"),
                "source_height": data.get("image_height"),
                "engine": ocr_model,
                "mean_confidence": data.get("mean_confidence"),
                "text_area_fraction": text_area_fraction,
            },
        )
        if photo.ocr_failures:
            Photo.objects.filter(pk=photo.pk).update(ocr_failures=0)
        _derive_is_document(photo, ocr_text, text_area_fraction)

    # Note: OCR text is not folded into PhotoSearch.recreate_search_captions yet
    # -- indexing OCR text for search is a separate work package.
    logger.info(
        "generated OCR (%s) for image %s (%s chars).",
        ocr_model,
        image_path,
        len(data.get("text", "") or ""),
    )


def classify_media(user: User, job_id: UUID) -> None:
    """
    Backfill media-category flags (screenshot/document) for a user's photos.

    Unlike the tag/geolocation jobs the per-photo work is DB-only: it runs the
    pure :func:`api.classification.screenshots.classify` heuristic (``is_screenshot``)
    and, for photos that already carry an OCR row, the pure
    :func:`api.classification.documents.classify_document` heuristic (``is_document``),
    then writes the results back in batches. No service calls, thumbnails or file
    reads. Photos a user has manually corrected (``category_source == "user"``)
    are left alone. Photos without an OCR row keep their existing ``is_document``
    (screenshot logic is unchanged for them).

    Args:
        user: The user whose photos to classify
        job_id: Job ID for tracking progress
    """
    from api.classification.screenshots import classify

    lrj = LongRunningJob.claim(user, LongRunningJob.JOB_CLASSIFY_MEDIA, job_id)
    if lrj is None:
        return

    # Flush accumulated updates in chunks to keep memory bounded on large
    # libraries while avoiding a write per photo.
    BATCH_SIZE = 200

    try:
        # select_related the OCR row so the per-photo is_document derivation does
        # not issue an extra query just to discover whether OCR exists.
        existing_photos = (
            Photo.objects.owned_by(user)
            .exclude(category_source=CategorySource.USER)
            .select_related("ocr")
        )

        photo_ids = _begin_photo_scan(lrj, existing_photos)

        pending_screenshot: list[Photo] = []
        pending_document: list[Photo] = []

        def flush() -> None:
            _write_category_flags(pending_screenshot, "is_screenshot")
            _write_category_flags(pending_document, "is_document")

        for idx, photo in enumerate(_listed(photo_ids, existing_photos, job_id)):
            # Check for cancellation periodically
            if idx % CANCELLATION_CHECK_INTERVAL == 0 and is_job_cancelled(job_id):
                logger.info("Classify media job cancelled")
                # The photos classified so far were counted: keep their flags.
                flush()
                return
            failed = False
            error = None
            try:
                # Screenshot first and queued before the document lookup, so a
                # failing OCR/tag lookup still keeps the screenshot update.
                new_screenshot = classify(photo)
                if new_screenshot != photo.is_screenshot:
                    photo.is_screenshot = new_screenshot
                    pending_screenshot.append(photo)

                new_document = detect_document(photo)
                if new_document is not None and new_document != photo.is_document:
                    photo.is_document = new_document
                    pending_document.append(photo)

                if len(pending_screenshot) + len(pending_document) >= BATCH_SIZE:
                    flush()
            except Exception as err:
                logger.exception("An error occurred: ")
                failed = True
                error_msg = (
                    f"Photo {photo.image_hash}: {str(err)}\n{traceback.format_exc()}"
                )
                error = error_msg
            update_scan_counter(job_id, failed, error)

        flush()

    except Exception as err:
        logger.exception("An error occurred: ")
        lrj.fail(error=err)


def _write_category_flags(pending: list[Photo], flag: str) -> None:
    for value in (True, False):
        ids = [photo.pk for photo in pending if getattr(photo, flag) is value]
        if ids:
            _set_unless_user_category(Photo.objects.filter(pk__in=ids), **{flag: value})
    pending.clear()


UNPROBED_VIDEO = Q(
    video=True,
    video_color_transfer__isnull=True,
    main_file__isnull=False,
    main_file__missing=False,
    removed=False,
)


def unprobed_videos() -> QuerySet[Photo]:
    """Every user's videos the scan has never probed: indexed before #2045.

    A file flagged missing is left out: probing it can only fail, and counting
    it would queue this job after every scan until the drive comes back.
    """
    return Photo.objects.filter(UNPROBED_VIDEO)


def videos_to_probe(user: User) -> QuerySet[Photo]:
    """The user's ``unprobed_videos``."""
    return Photo.objects.owned_by(user).filter(UNPROBED_VIDEO)


def _repair_probed_video(photo: Photo, fields: list[str]) -> None:
    try:
        if color.converted_wrongly_before(photo):
            transcode_cache.discard(photo.image_hash)
            # Fetched with select_related, so its photo is this one, and the
            # rebuild reads the values not saved yet.
            thumbnail = getattr(photo, "thumbnail", None)
            if thumbnail is not None:
                # If ffmpeg fails, the old thumbnail stays: washed out or not,
                # it is the video's picture, and none at all would be worse.
                render.regenerate_thumbnails(thumbnail, new_colors=True)
    except Exception:
        photo.save(update_fields=fields)
        raise
    photo.save(update_fields=fields)


def probe_videos(user: User, job_id: UUID) -> None:
    """Probe the videos indexed before the scan stored what they are.

    New videos are probed as they are scanned. Older ones would never be: the
    scan skips a file it already knows. (A full rescan does not, and does the
    repair below itself while none of these jobs is running: see
    ``file_handlers._process_photo``.) Until they are,
    every conversion of one probes the file itself, and their thumbnails date
    from before HDR sources were tonemapped and every output was forced to
    8-bit 4:2:0 -- ``api.thumbnails.render.generate_thumbnail`` keeps a
    thumbnail that exists, so a washed-out or unplayable one stays that way,
    and so does the cached copy. This fills the fields in and, for the videos
    :func:`api.video.color.converted_wrongly_before` names, drops the cached
    copy and rebuilds the thumbnails. An 8-bit 4:2:0 SDR video's were already
    right.

    A video that cannot be probed right now -- ffprobe missing, the file on a
    drive that is not mounted -- is left unprobed and tried again after the
    next scan.
    """
    lrj = LongRunningJob.claim(user, LongRunningJob.JOB_PROBE_VIDEOS, job_id)
    if lrj is None:
        return
    try:
        videos = videos_to_probe(user).select_related("main_file", "thumbnail")
        photo_ids = _begin_photo_scan(lrj, videos)
        for idx, photo in enumerate(_listed(photo_ids, videos, job_id)):
            if _scan_cancelled(idx, job_id, "Probe videos job cancelled"):
                return
            error = None
            try:
                if Photo.objects.filter(
                    pk=photo.pk, video_color_transfer__isnull=False
                ).exists():
                    # Probed and repaired since this job listed it, by a full
                    # rescan or another of these jobs; doing it again would
                    # only rebuild the same thumbnails.
                    pass
                elif (fields := color.apply_probe(photo)) is None:
                    error = f"Photo {photo.image_hash}: could not probe the video"
                else:
                    _repair_probed_video(photo, fields)
            except Exception as err:
                logger.exception("An error occurred: ")
                error = (
                    f"Photo {photo.image_hash}: {str(err)}\n{traceback.format_exc()}"
                )
            update_scan_counter(job_id, error is not None, error)
    except Exception as err:
        logger.exception("An error occurred: ")
        lrj.fail(error=err)


def add_geolocation(user: User, job_id: UUID, full_scan: bool = False) -> None:
    """
    Add geolocation data to photos based on GPS coordinates.

    Args:
        user: The user whose photos to process
        job_id: Job ID for tracking progress
        full_scan: If True, process all photos; otherwise the new ones and
            those whose position has no place looked up for it yet (#2264):
            a scan changed it, or an earlier lookup failed
    """
    lrj = LongRunningJob.claim(user, LongRunningJob.JOB_ADD_GEOLOCATION, job_id)
    if lrj is None:
        return

    try:
        owned = Photo.objects.owned_by(user)
        existing_photos = _limit_to_photos_added_since_last_scan(
            owned, user, LongRunningJob.JOB_ADD_GEOLOCATION, full_scan
        )
        if not full_scan:
            existing_photos = existing_photos | owned.filter(needs_geocoding())
        photo_ids = _begin_photo_scan(lrj, existing_photos)
        if not photo_ids:
            return

        _queue_per_photo_tasks(
            geolocation_job, photo_ids, job_id, "Add geolocation job cancelled"
        )

    except Exception as err:
        logger.exception("An error occurred: ")
        lrj.fail(error=err)


def look_up_places(user: User, job_id: UUID) -> None:
    """Look the place of every photo with a position up again (#2302).

    Every user's photos, with the Map Provider set now: switching the
    provider renames nothing by itself, so an admin starts this afterwards.
    A day's place follows from its photos' towns; the Places albums of the
    old names are left empty.
    """
    lrj = LongRunningJob.claim(user, LongRunningJob.JOB_LOOK_UP_PLACES, job_id)
    if lrj is None:
        return
    try:
        photo_ids = _begin_photo_scan(lrj, Photo.objects.filter(HAS_POSITION))
        if not photo_ids:
            return
        _queue_per_photo_tasks(
            geolocation_job,
            photo_ids,
            job_id,
            "Look up place names job cancelled",
            force=True,
        )
    except Exception as err:
        logger.exception("An error occurred: ")
        lrj.fail(error=err)


def geolocation_job(photo_id: UUID | Photo, job_id: UUID, force: bool = False) -> None:
    """
    Worker task to add geolocation for a single photo.

    Args:
        photo_id: Primary key of the photo to process
        job_id: Job ID for tracking progress
        force: Look the place up even when the stored one is current
    """
    photo = _photo_for_task(photo_id, job_id)
    if photo is None:
        return
    failed = False
    error = None
    try:
        geolocate_photo(photo, force=force)
    except Exception as err:
        logger.exception("An error occurred: ")
        failed = True
        error_msg = f"Photo {photo.image_hash}: {str(err)}\n{traceback.format_exc()}"
        error = error_msg
    _count_photo(job_id, photo.pk, failed, error)


FACE_SERVICE_UNREACHABLE_LIMIT = 20
PLANNER_STATS_CHECK_INTERVAL = 5000
FACE_SCAN_CHUNK = 64
UNREACHABLE_KEY = "face_service_unreachable"


def _face_item(photo_id: object) -> str:
    return item_key("face-photo", photo_id)


def _extract_faces_for_photo(photo: Photo, job_id: UUID | str) -> Exception | None:
    failure = None
    error = None
    try:
        extract_faces(photo)
    except FaceModelMissingError:
        raise
    except Exception as err:
        failure = err
        error = _record_photo_error(photo, err)
    update_scan_counter(job_id, failure is not None, error, item=_face_item(photo.pk))
    return failure


def _faces_to_scan(
    user: User,
    full_scan: bool,
    path: str | None = None,
    photo_ids: list[str] | None = None,
) -> QuerySet[Photo]:
    """The photos a Scan Faces covers: every one, or those not scanned yet.

    Not scanned: new, the face service failed on them (#2199), or their file
    was replaced. A window of photos added since the last run would miss the
    last two. ``path`` narrows them to the photos with a file in that folder
    or below it, ``photo_ids`` to those photos (#524).
    """
    photos = Photo.objects.owned_by(user).filter(_FACE_SCANNABLE)
    if path:
        photos = photos.filter(
            pk__in=Photo.objects.owned_by(user)
            .filter(folder_path_q("files__path", path))
            .values("pk")
        )
    if photo_ids is not None:
        photos = photos.filter(pk__in=photo_ids)
    if full_scan:
        return photos
    return photos.filter(_FACES_NOT_SCANNED)


# Photos Scan Faces can read (a big thumbnail), and those it has not read yet.
_FACE_SCANNABLE = ~MISSING_BIG_THUMBNAIL
_FACES_NOT_SCANNED = Q(faces_scanned_at__isnull=True)


def needs_face_scan() -> Q:
    """The photos an incremental Scan Faces reads, as a ``Q`` (#2741)."""
    return _FACE_SCANNABLE & _FACES_NOT_SCANNED


def scan_faces(
    user: User,
    job_id: UUID,
    full_scan: bool = False,
    path: str | None = None,
    photo_ids: list[str] | None = None,
) -> None:
    lrj = LongRunningJob.claim(user, LongRunningJob.JOB_SCAN_FACES, job_id)
    if lrj is None:
        return
    try:
        if _face_detection_turned_off(0, lrj):
            return
        photo_faces.restore_missing_crops(user)
        refresh_planner_stats(reload=True)
        existing_photos = _faces_to_scan(user, full_scan, path, photo_ids)
        listed = _begin_photo_scan(lrj, existing_photos)
        if not listed:
            return
        chunks = [
            [str(pk) for pk in listed[start : start + FACE_SCAN_CHUNK]]
            for start in range(0, len(listed), FACE_SCAN_CHUNK)
        ]
        enqueue_group(
            lrj.job_id,
            [
                Task(scan_faces_chunk, (lrj.job_id, chunk, index, full_scan))
                for index, chunk in enumerate(chunks)
            ],
            then=Task(finish_face_scan, (user, lrj.job_id)),
            queue=HEAVY_QUEUE,
        )
    except Exception as err:
        logger.exception("An error occurred: ")
        lrj.fail(error=err)


def scan_faces_chunk(
    job_id: str, photo_ids: list[str], index: int = 0, full_scan: bool = False
) -> None:
    lrj = LongRunningJob.objects.filter(job_id=job_id, finished=False).first()
    if lrj is None or _face_detection_turned_off(0, lrj):
        return
    if (
        index
        and index * FACE_SCAN_CHUNK % PLANNER_STATS_CHECK_INTERVAL < FACE_SCAN_CHUNK
    ):
        refresh_planner_stats(reload=True)
    items = {pk: _face_item(pk) for pk in photo_ids}
    counted = set(
        CountedJobItem.objects.filter(
            job_id=job_id, item__in=items.values()
        ).values_list("item", flat=True)
    )
    todo = [pk for pk in photo_ids if items[pk] not in counted]
    scannable = Photo.objects.owned_by(lrj.started_by).filter(_FACE_SCANNABLE)
    if not full_scan:
        scannable = scannable.filter(_FACES_NOT_SCANNED)
    photos = {str(pk): photo for pk, photo in scannable.in_bulk(todo).items()}
    unreachable = int((lrj.result or {}).get(UNREACHABLE_KEY, 0))
    for idx, pk in enumerate(todo):
        checkpoint()
        if _scan_cancelled(idx, job_id, "Scan faces job cancelled"):
            return
        photo = photos.get(pk)
        if photo is None:
            update_scan_counter(job_id, item=items[pk])
            continue
        try:
            failure = _extract_faces_for_photo(photo, job_id)
        except FaceModelMissingError as err:
            _stop_without_face_model(lrj, err)
            return
        down = isinstance(failure, requests.ConnectionError | requests.Timeout)
        if down or unreachable:
            unreachable = unreachable + 1 if down else 0
            _record_unreachable(job_id, unreachable)
        if unreachable >= FACE_SERVICE_UNREACHABLE_LIMIT:
            logger.error("Scan faces job %s: face service unreachable", job_id)
            lrj.fail(
                error=f"Face service unreachable: {unreachable} photos in a "
                f"row failed with: {failure}"
            )
            return


def _record_unreachable(job_id: str, count: int) -> None:
    def write(result: dict[str, object], job: LongRunningJob) -> None:
        result[UNREACHABLE_KEY] = count

    update_job_result(job_id, write, unfinished_only=True)


def finish_face_scan(user: User, job_id: str) -> None:
    job = LongRunningJob.objects.filter(job_id=job_id).first()
    if job is None or is_job_cancelled(job_id):
        return
    reached = job.progress_target > 0 and job.progress_current >= job.progress_target
    if job.failed and not reached:
        return
    job.complete()
    if _faces_read_by(job):
        _queue_face_followups(user)
    refresh_planner_stats()


def _faces_read_by(job: LongRunningJob) -> bool:
    if job.started_at is None:
        return False
    photos = Photo.objects.owned_by(job.started_by)
    return (
        photos.filter(faces_scanned_at__gte=job.started_at).exists()
        or faces_missing_encoding(job.started_by).exists()
    )


def _face_detection_turned_off(idx: int, lrj: LongRunningJob) -> bool:
    """Whether face detection was turned off; the job is then complete.

    Checked when a face job starts and then as often as cancellation: the
    watchdog stops the face sidecar within a minute, and asking it about
    every photo or face left only fails slowly. What is left stays to do
    (``faces_scanned_at``, an empty encoding) for when it is on again.
    """
    if idx % CANCELLATION_CHECK_INTERVAL or feature_enabled("FACE_DETECTION"):
        return False
    logger.info("job %s: face detection is turned off, stopping", lrj.job_id)
    lrj.complete()
    return True


def _queue_face_followups(user: User) -> None:
    steps = []
    if faces_missing_encoding(user).exists():
        steps.append(
            JobStep(
                LongRunningJob.JOB_GENERATE_FACE_EMBEDDINGS,
                generate_face_embeddings,
                (user,),
            )
        )
    if feature_enabled("FACE_CLUSTER"):
        steps.append(
            JobStep(LongRunningJob.JOB_CLUSTER_ALL_FACES, cluster_all_faces, (user,))
        )
    if steps:
        enqueue_unique_followups(user, steps)
