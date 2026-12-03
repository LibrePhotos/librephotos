from __future__ import annotations

from dataclasses import dataclass
from typing import NamedTuple

import PIL.Image
from django.conf import settings

from api.metadata.orientation import (
    Region,
    compose_orientation,
    region_to_display,
    region_turned,
)
from api.models import Face, Photo, Thumbnail
from api.models.photo_metadata import PhotoMetadata
from api.thumbnails.face_boxes import FACE_BOX_FIELDS, Size, locked_faces

type FaceBox = tuple[int, int, int, int]

UPRIGHT = 1
QUARTER_TURNS = (5, 6, 7, 8)


class UnrenderedTurn(NamedTuple):
    orientation: int
    size: Size | None


def unrendered_turn(stored: object) -> UnrenderedTurn | None:
    if not isinstance(stored, dict):
        return None
    orientation, size = stored.get("orientation"), stored.get("size")
    if not isinstance(orientation, int):
        return None
    if not isinstance(size, list) or len(size) != 2:
        return UnrenderedTurn(orientation, None)
    return UnrenderedTurn(orientation, (int(size[0]), int(size[1])))


@dataclass(frozen=True)
class TurnFrame:
    orientation: int
    shown_size: Size

    @property
    def unedited_size(self) -> Size:
        return _turned_size(self.shown_size, self.orientation)

    def to_unedited(self, box: FaceBox) -> FaceBox:
        turned = region_turned(_region(box, self.shown_size), self.orientation)
        return _pixels(turned, self.unedited_size)

    def to_shown(self, box: FaceBox) -> FaceBox:
        shown = region_to_display(_region(box, self.unedited_size), self.orientation)
        return _pixels(shown, self.shown_size)


def turn_frame(photo: Photo, big_thumbnail_path: str) -> TurnFrame | None:
    turn = unrendered_turn(photo.thumbnail.unrendered_turn)
    if turn is None:
        return None
    with PIL.Image.open(big_thumbnail_path) as thumbnail:
        return TurnFrame(turn.orientation, thumbnail.size)


def _turned_size(size: Size, orientation: int) -> Size:
    return (size[1], size[0]) if orientation in QUARTER_TURNS else size


def _region(box: FaceBox, size: Size) -> Region:
    top, right, bottom, left = box
    width, height = size
    return (
        (left + right) / 2 / width,
        (top + bottom) / 2 / height,
        (right - left) / width,
        (bottom - top) / height,
    )


def _pixels(region: Region, size: Size) -> FaceBox:
    x, y, w, h = region
    width, height = size
    return (
        round((y - h / 2) * height),
        round((x + w / 2) * width),
        round((y + h / 2) * height),
        round((x - w / 2) * width),
    )


def _turn_of(photo: Photo) -> UnrenderedTurn | None:
    rows = Thumbnail.objects.filter(pk=photo.pk)
    return unrendered_turn(rows.values_list("unrendered_turn", flat=True).first())


def record_turn(photo: Photo, angle: int, flip: bool, shown_size: Size | None) -> None:
    before = _turn_of(photo) or UnrenderedTurn(UPRIGHT, shown_size)
    turned = compose_orientation(before.orientation, delta_angle_cw=angle, flip_h=flip)
    Thumbnail.objects.filter(pk=photo.pk).update(
        unrendered_turn={"orientation": turned, "size": before.size}
    )


def turn_face_boxes(photo: Photo, unedited: Size) -> Size | None:
    turn = _turn_of(photo)
    if turn is None:
        return None
    before = turn.size or thumbnail_size(
        _turned_size(_full_size(photo, unedited), turn.orientation)
    )
    frame = TurnFrame(turn.orientation, before)
    faces = list(locked_faces(photo).filter(video_time__isnull=True))
    for face in faces:
        _turn_box(face, frame)
    Face.objects.bulk_update(faces, [*FACE_BOX_FIELDS, "unmatched_by"])
    Thumbnail.objects.filter(pk=photo.pk).update(unrendered_turn=None)
    return frame.unedited_size


def thumbnail_size(full: Size) -> Size:
    width, height = full
    shown = min(height, settings.BIG_THUMBNAIL_HEIGHT)
    return max(1, round(width * shown / height)), shown


def unedited_thumbnail_size(photo: Photo, unedited: Size) -> Size:
    return thumbnail_size(_full_size(photo, unedited))


def _full_size(photo: Photo, unedited: Size) -> Size:
    sizes = PhotoMetadata.objects.filter(photo=photo).values_list("width", "height")
    width, height = sizes.first() or (None, None)
    if not width or not height:
        return unedited
    if (width > height) != (unedited[0] > unedited[1]):
        return height, width
    return width, height


def _turn_box(face: Face, frame: TurnFrame) -> None:
    (
        face.location_top,
        face.location_right,
        face.location_bottom,
        face.location_left,
    ) = frame.to_unedited(
        (
            face.location_top,
            face.location_right,
            face.location_bottom,
            face.location_left,
        )
    )
    face.unmatched_by = ""
