"""Finding the faces in a photo and saving them as ``Face`` rows.

``api.faces.extractor`` locates faces (XMP regions and the face service);
this module crops and persists them for a photo, reconciling XMP names and
detected encodings with faces already found. Moved out of ``Photo``; every function taking a photo takes it
as its first argument.
"""

from __future__ import annotations

import logging
import os
from collections.abc import Iterable
from dataclasses import dataclass, field
from http import HTTPStatus
from io import BytesIO
from typing import TYPE_CHECKING

import PIL.Image
import requests
from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Q
from django.db.utils import IntegrityError
from django.utils import timezone

import api.models
from api.editing.faces import region_frame
from api.faces import extractor, video_faces
from api.faces.extractor import detection_of
from api.faces.geometry import (
    FACE_OVERLAP_IOU_THRESHOLD,
    box_in_picture,
    calculate_iou,
    min_face_height,
    relative_size,
)
from api.faces.labels import recreate_search_captions
from api.faces.picture import FacePicture, load_photo, lock_picture, picture_of
from api.faces.recognition import get_face_encodings
from api.faces.sharpness import sharpness_of
from api.lazy_import import LazyModule
from api.metadata.file_claim import file_free
from api.metadata.reader import MetadataReadError, sidecar_files_for_photo
from api.models.face import FaceQuerySet
from api.photos.right_drive import on_wrong_drive
from api.runtime.features import feature_enabled
from api.thumbnails.face_turns import turn_frame

if TYPE_CHECKING:
    import numpy.typing as npt
    from numpy import float64

    from api.models import Photo, User

if TYPE_CHECKING:
    import numpy as np
else:
    np = LazyModule("numpy")

logger = logging.getLogger(__name__)

type FaceBox = tuple[int, int, int, int]


def overlaps_existing_face(
    existing_face_locations: Iterable[tuple[int, int, int, int]],
    top: int,
    right: int,
    bottom: int,
    left: int,
) -> bool:
    """Return True if a new face region overlaps significantly with any
    existing face (IoU >= FACE_OVERLAP_IOU_THRESHOLD).

    *existing_face_locations* is an iterable of (top, right, bottom, left) tuples.
    """
    for existing in existing_face_locations:
        if calculate_iou((top, right, bottom, left), existing) >= (
            FACE_OVERLAP_IOU_THRESHOLD
        ):
            return True
    return False


MAX_READS = 2


def extract_faces(photo: Photo) -> None:
    if not feature_enabled("FACE_DETECTION"):
        logger.info("Face detection is disabled")
        return
    for _ in range(MAX_READS):
        loaded = load_photo(photo.pk)
        if loaded is None:
            logger.info("image %s: gone, no faces to find", photo.image_hash)
            return
        if not _big_thumbnail_on_disk(loaded):
            logger.warning(
                "image %s: no big thumbnail to find faces in, skipped",
                loaded.image_hash,
            )
            return
        try:
            if _read_faces(loaded):
                return
        except IntegrityError:
            logger.info("image %s: its faces were not saved", loaded.image_hash)
    logger.warning(
        "image %s: changed while its faces were read; the next Scan Faces reads it",
        photo.image_hash,
    )
    api.models.Photo.objects.filter(pk=photo.pk).update(faces_scanned_at=None)


def _read_faces(photo: Photo) -> bool:
    picture = picture_of(photo)
    if picture is None:
        return False
    unknown_cluster = api.models.cluster.get_unknown_cluster(user=photo.owner)
    try:
        return _detect_and_save_faces(photo, picture, unknown_cluster)
    except Exception as e:
        with transaction.atomic():
            current = lock_picture(picture)
            if current and _fails_for_good(e):
                _mark_faces_scanned(photo)
        if not current:
            return False
        raise


def _big_thumbnail_on_disk(photo: Photo) -> bool:
    """Whether the picture faces are found in is there.

    Not when making it failed (the row names no file) or its file is gone.
    The photo stays unscanned: the scan that makes its thumbnail puts it on
    the next incremental Scan Faces.
    """
    return _names_big_thumbnail(photo) and os.path.exists(
        photo.thumbnail.thumbnail_big.path
    )


def _names_big_thumbnail(photo: Photo) -> bool:
    thumbnail: api.models.thumbnail.Thumbnail | None = getattr(photo, "thumbnail", None)
    return thumbnail is not None and bool(thumbnail.thumbnail_big)


def _fails_for_good(error: Exception) -> bool:
    """Whether detecting faces again would fail the same way (#2199).

    The big thumbnail is not a picture, or the face service answered 422:
    it could not read the picture. A connection error, a timeout or any
    other status (a sidecar restarting or out of memory answers 500) may
    pass next time, so the photo stays unscanned and the next incremental
    Scan Faces tries it again.
    """
    if isinstance(
        error, (PIL.UnidentifiedImageError, PIL.Image.DecompressionBombError)
    ):
        return True
    if isinstance(error, requests.HTTPError) and error.response is not None:
        return error.response.status_code == HTTPStatus.UNPROCESSABLE_ENTITY
    return False


def _mark_faces_scanned(photo: Photo) -> None:
    """Record that face detection ran on the photo's picture as it is now."""
    photo.faces_scanned_at = timezone.now()
    api.models.Photo.objects.filter(pk=photo.pk).update(
        faces_scanned_at=photo.faces_scanned_at
    )


def _detect_and_save_faces(
    photo: Photo,
    picture: FacePicture,
    unknown_cluster: api.models.cluster.Cluster,
) -> bool:
    """Save the photo's face regions from XMP, then the faces the service finds.

    Both, always (#2260): a desktop photo manager stores regions only for
    the faces someone tagged there. Regions go first, since they carry the
    names. They are read with the detections, which can confirm a region
    whose picture was turned since it was written (#2887); when the face
    service fails they are saved as written before the error is re-raised
    (the photo is scanned again), so they are not lost. A detection
    overlapping a saved face is that face: it is not saved again, and gives
    the face its encoding if it has none.
    """
    thumbnail_path = photo.thumbnail.thumbnail_big.path
    scan = _FaceScan(
        photo, picture, np.array(PIL.Image.open(thumbnail_path)), unknown_cluster
    )

    try:
        detected = extractor.extract_from_face_service(thumbnail_path)
    except Exception:
        regions = _face_regions(photo, thumbnail_path, None) or []
        _save_scan(scan, _found_faces(scan, regions), [], [], scanned=False)
        raise
    regions = _face_regions(photo, thumbnail_path, detected) or []
    return _save_scan(
        scan,
        _found_faces(scan, regions),
        _found_faces(scan, big_enough_faces(scan, detected)),
        _frame_faces(photo),
        scanned=True,
    )


def _save_scan(
    scan: _FaceScan,
    regions: list[_FoundFace],
    detections: list[_FoundFace],
    frames: list[tuple[video_faces.FrameFace, DetectedFace]],
    scanned: bool,
) -> bool:
    photo = scan.photo
    named = {found.person.pk for found in regions if found.person is not None}
    try:
        with transaction.atomic():
            if not lock_picture(scan.picture):
                return False
            if regions and not _file_is_free(photo):
                return False
            people = api.models.person.Person.objects.filter(pk__in=named)
            if people.lock_for_update() != named:
                return False
            scan.face_locations = _lock_first_frame_boxes(photo)
            _save_new_faces(scan, regions)
            _save_new_faces(scan, detections)
            _save_frame_faces(scan, frames)
            if scan.labelled:
                api.models.person.recount_people(scan.labelled)
            if scanned:
                _mark_faces_scanned(photo)
    except Exception:
        for face in scan.saved:
            face.image.delete(save=False)
        raise
    if scan.labelled:
        _index_person_names(photo)
    logger.info("image %s: %s face(s) saved", photo.image_hash, len(scan.saved))
    return True


def _file_is_free(photo: Photo) -> bool:
    return api.models.Photo.objects.filter(file_free(), pk=photo.pk).exists()


def _lock_first_frame_boxes(photo: Photo) -> list[FaceBox]:
    faces = api.models.face.Face.objects.filter(photo=photo).order_by("pk")
    boxes = faces.select_for_update(no_key=True).values_list(
        "video_time",
        "location_top",
        "location_right",
        "location_bottom",
        "location_left",
    )
    return [
        (top, right, bottom, left)
        for video_time, top, right, bottom, left in boxes
        if video_time is None
    ]


def _face_regions(
    photo: Photo,
    thumbnail_path: str,
    detected: list[extractor.FaceLocation] | None,
) -> list[extractor.FaceLocation] | None:
    """The photo's face regions from XMP, checked against ``detected``.

    Optional: when the exif service cannot read the file, the photo gets the
    detected faces alone, and a Rescan Faces reads its regions again.
    """
    if _main_file(photo) is None:
        logger.info("image %s: no main file, detected faces only", photo.image_hash)
        return None
    try:
        return read_face_regions(photo, thumbnail_path, detected)
    except MetadataReadError:
        # The error names the file's path, which is only logged at DEBUG.
        logger.warning(
            "image %s: face regions not read, detected faces only", photo.image_hash
        )
        logger.debug("image %s: face regions not read", photo.image_hash, exc_info=True)
        return None


def _main_file(photo: Photo) -> api.models.File | None:
    try:
        return photo.main_file
    except api.models.File.DoesNotExist:
        return None


def read_face_regions(
    photo: Photo,
    thumbnail_path: str,
    detected: list[extractor.FaceLocation] | None,
) -> list[extractor.FaceLocation] | None:
    """The photo's face regions from XMP on its big thumbnail, checked against ``detected``.

    Through the photo's edit when it crops or turns the picture
    (``api.editing.faces.region_frame``): the regions are of the unedited one.
    """
    assert photo.main_file is not None
    if on_wrong_drive(photo.owner_id, photo.main_file.path):
        return None
    sidecar_files = sidecar_files_for_photo(photo)
    frame = region_frame(photo, thumbnail_path) or turn_frame(photo, thumbnail_path)
    if frame is not None:
        return extractor.extract_through_edit(
            frame,
            photo.main_file.path,
            sidecar_files,
            photo.local_orientation,
            detected,
        )
    return extractor.extract_from_exif(
        photo.main_file.path,
        thumbnail_path,
        sidecar_files,
        local_orientation=photo.local_orientation,
        detected_faces=detected,
    )


def _first_frame_faces(photo: Photo) -> FaceQuerySet:
    """The faces whose box is in the big thumbnail: all of a photo's.

    A video's faces from its later frames (``Face.video_time``) are in the
    pixels of another frame: overlapping one of them says nothing.
    """
    return api.models.face.Face.objects.filter(photo=photo, video_time__isnull=True)


def _frame_faces(
    photo: Photo,
) -> list[tuple[video_faces.FrameFace, DetectedFace]]:
    if not photo.video or not feature_enabled("FACE_DETECTION_IN_VIDEOS"):
        return []
    return [
        (
            face,
            DetectedFace(
                face.image,
                face.location,
                face.encoding,
                face.video_time,
                det_score=face.det_score,
                relative_size=face.relative_size,
            ),
        )
        for face in video_faces.frame_faces(photo)
    ]


def _save_frame_faces(
    scan: _FaceScan, frames: list[tuple[video_faces.FrameFace, DetectedFace]]
) -> None:
    """Save the people of a video's later frames that it has no face of (#2761).

    A person is matched by encoding against every face the video has, the
    deleted ones too: a face the user deleted is not found again.
    """
    if not frames:
        return
    with_encoding = api.models.face.Face.objects.filter(photo=scan.photo).exclude(
        encoding=""
    )
    known = [face.get_encoding_array() for face in with_encoding]
    kept = video_faces.distinct_people([face for face, _ in frames], known)
    detected = {id(face): crop for face, crop in frames}
    for face in kept:
        scan.save(detected[id(face)], None)


def big_enough_faces(
    scan: _FaceScan, face_locations: list[extractor.FaceLocation]
) -> list[extractor.FaceLocation]:
    """The detected faces at least the owner's ``min_face_size`` tall (#2749).

    The size is a share of the big thumbnail's shorter side, so it means the
    same for portrait and landscape photos; 0 keeps every face. Only the face
    service's detections are filtered: face regions from the file and faces
    drawn by hand are the user's own and always kept.
    """
    min_height = min_face_height(
        scan.big_thumbnail_image.shape, scan.photo.owner.min_face_size
    )
    kept = [
        location
        for location in face_locations
        if location[2] - location[0] >= min_height
    ]
    if len(kept) < len(face_locations):
        logger.debug(
            "image %s: %s face(s) below the minimum face size skipped",
            scan.photo.image_hash,
            len(face_locations) - len(kept),
        )
    return kept


@dataclass
class _FaceScan:
    """One photo's face detection: its big thumbnail and the faces it has."""

    photo: Photo
    picture: FacePicture
    big_thumbnail_image: npt.NDArray[np.uint8]
    unknown_cluster: api.models.cluster.Cluster
    # (top, right, bottom, left) of every face of the photo.
    face_locations: list[FaceBox] = field(default_factory=list)
    saved: list[api.models.face.Face] = field(default_factory=list)
    labelled: set[int] = field(default_factory=set)

    def save(
        self, detected: DetectedFace, person: api.models.person.Person | None
    ) -> None:
        name = f"{self.photo.image_hash}_{len(self.saved)}.jpg"
        self.saved.append(
            save_detected_face(self.photo, detected, name, person, self.unknown_cluster)
        )


@dataclass(frozen=True)
class _FoundFace:
    detected: DetectedFace
    person: api.models.person.Person | None


def _found_faces(
    scan: _FaceScan, face_locations: list[extractor.FaceLocation]
) -> list[_FoundFace]:
    photo = scan.photo
    found: list[_FoundFace] = []
    for face_location in face_locations:
        # Faces from the face service carry their encoding; XMP regions
        # get one from an overlapping detection or generate_face_embeddings.
        top, right, bottom, left, person_name = face_location[:5]
        height, width = scan.big_thumbnail_image.shape[:2]
        location = box_in_picture((top, right, bottom, left), width, height)
        if location is None:
            logger.warning(
                "image %s: face box %s is outside the big thumbnail, skipped",
                photo.image_hash,
                (top, right, bottom, left),
            )
            continue
        top, right, bottom, left = location
        encoding_array, det_score = detection_of(face_location)
        face_image = PIL.Image.fromarray(
            scan.big_thumbnail_image[top:bottom, left:right]
        )
        found.append(
            _FoundFace(
                DetectedFace(
                    face_image,
                    location,
                    encoding_array,
                    det_score=det_score,
                    relative_size=relative_size(location, width, height),
                ),
                _get_or_create_named_person(photo, person_name),
            )
        )
    return found


def _save_new_faces(scan: _FaceScan, faces: list[_FoundFace]) -> None:
    photo = scan.photo
    for found in faces:
        detected, person = found.detected, found.person
        if overlaps_existing_face(scan.face_locations, *detected.location):
            if person is not None and _reconcile_xmp_face_name(
                photo, person, detected.location
            ):
                scan.labelled.add(person.pk)
            if detected.encoding is not None:
                _give_encoding_to_overlapping_face(
                    photo, detected.location, detected.encoding
                )
            if detected.det_score is not None:
                _give_det_score_to_overlapping_face(
                    photo, detected.location, detected.det_score
                )
            continue
        scan.save(detected, person)
        if person is not None:
            scan.labelled.add(person.pk)
        scan.face_locations.append(detected.location)


def _index_person_names(photo: Photo) -> None:
    """Rebuild the photo's search captions: a person's name finds the photo.

    As ``relabel_faces`` does for a labelling. Nothing is written back to the
    file, where the names came from, and the follow-ups' clustering is not
    held back (``record_face_label``): no user labelled anything.
    """
    recreate_search_captions([api.models.Photo.objects.get(pk=photo.pk)])


def _give_encoding_to_overlapping_face(
    photo: Photo,
    location: tuple[int, int, int, int],
    encoding: npt.NDArray[float64],
) -> None:
    """Store a detection's encoding on the face it overlaps most, if it has none.

    That face came from an XMP region, which has no encoding of its own.
    """
    best_face = _most_overlapping_face(photo, location)
    if best_face is None or best_face.encoding:
        return
    # As save_detected_face and generate_face_encoding store it.
    best_face.encoding = encoding.tobytes().hex()
    best_face.unmatched_by = ""
    best_face.save(update_fields=["encoding", "unmatched_by"])


def _give_det_score_to_overlapping_face(
    photo: Photo, location: FaceBox, det_score: float
) -> None:
    best_face = _most_overlapping_face(photo, location)
    if best_face is not None:
        api.models.face.Face.objects.filter(
            pk=best_face.pk, det_score__isnull=True
        ).update(det_score=det_score)


def _most_overlapping_face(
    photo: Photo, location: FaceBox
) -> api.models.face.Face | None:
    best_face = None
    best_iou = FACE_OVERLAP_IOU_THRESHOLD
    for face in _first_frame_faces(photo):
        iou = calculate_iou(location, box_of(face))
        if iou >= best_iou:
            best_face, best_iou = face, iou
    return best_face


def _get_or_create_named_person(
    photo: Photo, person_name: str | None
) -> api.models.person.Person | None:
    if not person_name:
        return None
    return api.models.person.get_or_create_person(
        name=person_name,
        owner=photo.owner,
        kind=api.models.person.Person.KIND_USER,
    )


def _reconcile_xmp_face_name(
    photo: Photo,
    person: api.models.person.Person,
    location: tuple[int, int, int, int],
) -> bool:
    """Give a face region's name to the face found where it is; whether it did.

    Only to a face that is not deleted and has no person, and never a person
    the user said the face is not (#2747): without face tags written back,
    the file keeps the region after a "Not Anna", and each rescan would label
    the face again. One conditional update, so a label set meanwhile stays.
    """
    top, right, bottom, left = location
    for existing_face in _first_frame_faces(photo).filter(deleted=False):
        existing_location = (
            existing_face.location_top,
            existing_face.location_right,
            existing_face.location_bottom,
            existing_face.location_left,
        )
        if not overlaps_existing_face([existing_location], top, right, bottom, left):
            continue
        named = (
            api.models.face.Face.objects.filter(
                pk=existing_face.pk, person__isnull=True
            )
            .exclude(rejected_persons=person)
            .update(person=person)
        )
        if not named:
            return False
        logger.info(
            "image %s: face region name given to face %s",
            photo.image_hash,
            existing_face.id,
        )
        return True
    return False


@dataclass
class DetectedFace:
    """A face found in a photo: its crop, where it is, and its encoding."""

    image: PIL.Image.Image
    # (top, right, bottom, left) in the big thumbnail.
    location: tuple[int, int, int, int]
    # None until the face service encodes it (generate_face_encoding).
    encoding: npt.NDArray[float64] | None = None
    # The second of the video frame it was found in (#2761); None for the
    # big thumbnail, where ``location`` is then.
    video_time: float | None = None
    det_score: float | None = None
    relative_size: float | None = None
    jpeg: bytes = field(init=False, repr=False)
    sharpness: float | None = field(init=False)

    def __post_init__(self) -> None:
        self.jpeg = _jpeg(self.image)
        self.sharpness = sharpness_of(self.jpeg)


def save_detected_face(
    photo: Photo,
    detected: DetectedFace,
    image_path: str,
    person: api.models.person.Person | None,
    cluster: api.models.cluster.Cluster | None,
) -> api.models.face.Face:
    """Save the crop of ``detected`` as a new ``Face`` of ``photo``."""
    top, right, bottom, left = detected.location
    encoding = detected.encoding
    face = api.models.face.Face(
        photo=photo,
        location_top=top,
        location_right=right,
        location_bottom=bottom,
        location_left=left,
        # As generate_face_encoding stores it.
        encoding="" if encoding is None else encoding.tobytes().hex(),
        person=person,
        cluster=cluster,
        video_time=detected.video_time,
        det_score=detected.det_score,
        sharpness=detected.sharpness,
        relative_size=detected.relative_size,
    )
    face.image.save(image_path, ContentFile(detected.jpeg), save=False)
    try:
        face.save()
    except Exception:
        face.image.delete(save=False)
        raise
    return face


def _jpeg(image: PIL.Image.Image) -> bytes:
    """A face crop as the JPEG file stored for it."""
    if image.mode in ("RGBA", "P"):
        image = image.convert("RGB")
    with BytesIO() as face_io:
        image.save(face_io, format="JPEG")
        return face_io.getvalue()


def restore_missing_crops(user: User) -> int:
    """Cut the crop of every face of ``user`` that has none again (#2642).

    ``Face.image`` is empty for legacy rows and for a crop that failed to
    save. The face's box is in big-thumbnail pixels (as ``_save_new_faces``
    and ``AddFace`` cut it), so its crop comes from the big thumbnail again,
    without the face service. A face that cannot be cut (no thumbnail, an
    unreadable one, a box outside it) keeps no crop and is tried again on the
    next run. Deleted faces are left alone, and so are faces from a video's
    later frames (#2761): their frame is gone, and the scan saved their crop.
    Returns how many crops were saved.
    """
    faces = (
        api.models.face.Face.objects.owned_by(user)
        .filter(
            Q(image="") | Q(image__isnull=True), deleted=False, video_time__isnull=True
        )
        .select_related("photo__thumbnail")
    )
    restored = 0
    for face in faces:
        if cut_crop(face):
            restored += 1
    if restored:
        logger.info("restored the crop of %d face(s) of %s", restored, user)
    return restored


def cut_crop(face: api.models.face.Face) -> bool:
    """Cut and save the crop of one face from its box; whether it worked.

    The file of a crop the face had before stays on disk.
    """
    photo = load_photo(face.photo_id) if face.photo_id is not None else None
    if photo is None or not _names_big_thumbnail(photo):
        logger.warning("face %s: no big thumbnail to cut its crop from", face.id)
        return False
    picture = picture_of(photo)
    if picture is None:
        logger.info("face %s: its photo is rendered again first", face.id)
        return False
    box = box_of(face)
    jpeg = crop_jpeg(photo, box)
    if jpeg is None:
        logger.warning("face %s: cannot cut its crop", face.id)
        return False
    write_crop(face, photo, jpeg)
    with transaction.atomic():
        saved = lock_picture(picture) and bool(
            _faces_at(face, box).update(image=face.image.name)
        )
    if not saved:
        logger.info("face %s: deleted or moved meanwhile, left alone", face.id)
        face.image.delete(save=False)
    return saved


def write_crop(face: api.models.face.Face, photo: Photo, jpeg: bytes) -> None:
    name = f"{photo.image_hash}_{face.id}.jpg"
    face.image.save(name, ContentFile(jpeg), save=False)


def crop_jpeg(photo: Photo, face_box: FaceBox) -> bytes | None:
    try:
        with PIL.Image.open(photo.thumbnail.thumbnail_big.path) as big_thumbnail:
            box = box_in_picture(face_box, big_thumbnail.width, big_thumbnail.height)
            if box is None:
                return None
            top, right, bottom, left = box
            return _jpeg(big_thumbnail.crop((left, top, right, bottom)))
    except OSError, PIL.Image.DecompressionBombError:
        logger.warning("image %s: no crop cut", photo.image_hash, exc_info=True)
        return None


def box_of(face: api.models.face.Face) -> FaceBox:
    return (
        face.location_top,
        face.location_right,
        face.location_bottom,
        face.location_left,
    )


def _faces_at(face: api.models.face.Face, box: FaceBox) -> FaceQuerySet:
    top, right, bottom, left = box
    return api.models.face.Face.objects.filter(
        pk=face.pk,
        location_top=top,
        location_right=right,
        location_bottom=bottom,
        location_left=left,
    )


class NoFaceInRegionError(ValueError):
    """The face model found no face in a face's box; the face was marked so."""


def generate_face_encoding(face: api.models.face.Face) -> None:
    """Ask the face service for the encoding of ``face``'s region and save it.

    Moved out of ``Face`` so the model makes no sidecar calls (#2336). A
    face from a video's later frames is left as it is: its box is not in the
    big thumbnail, and the scan saved its encoding with it (#2761).

    When the face model finds no face in the box, the face keeps no encoding
    and records the model in ``unmatched_by``, so Generate Face Embeddings
    does not ask that model again (#2888), and ``NoFaceInRegionError`` is raised.
    """
    if face.video_time is not None:
        logger.debug("face %s: from a video frame, not encoded again", face.id)
        return
    assert face.photo_id is not None
    photo = load_photo(face.photo_id)
    picture = picture_of(photo) if photo is not None else None
    if photo is None or picture is None:
        logger.info("face %s: its photo is gone or rendered again first", face.id)
        return
    box = box_of(face)
    encodings = get_face_encodings(photo.thumbnail.thumbnail_big.path, [box])
    if not encodings:
        raise ValueError(f"Face service returned no encoding for face {face.id}")
    if encodings[0] is None:
        # Another face's embedding would file this one under a stranger,
        # so the face keeps no encoding and stays out of clustering.
        if _store_encoding_result(face, box, picture, unmatched_by=picture.face_model):
            raise NoFaceInRegionError(
                f"The face service detected no face in face {face.id}"
            )
        return
    _store_encoding_result(
        face, box, picture, encoding=encodings[0].tobytes().hex(), unmatched_by=""
    )


def _store_encoding_result(
    face: api.models.face.Face, box: FaceBox, picture: FacePicture, **fields: str
) -> bool:
    """Write what the face model said about ``box`` onto ``face``; whether it did.

    The face was loaded when Generate Face Embeddings started, so only these
    fields are written, and only while the row still has that box: a full
    save would undo a label or delete made since, and insert again a face
    deleted since (Deduplicate Faces, a turned region, a replaced file).
    """
    with transaction.atomic():
        stored = lock_picture(picture) and _faces_at(face, box).update(**fields)
    if not stored:
        logger.info("face %s: changed while encoding, left alone", face.id)
        return False
    for name, value in fields.items():
        setattr(face, name, value)
    return True
