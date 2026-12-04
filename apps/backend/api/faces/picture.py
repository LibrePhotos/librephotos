from __future__ import annotations

import uuid
from dataclasses import dataclass

from api.faces.recognition import face_model_name
from api.models.photo import Photo
from api.models.thumbnail import Thumbnail
from api.thumbnails.render import is_being_rendered


@dataclass(frozen=True)
class FacePicture:
    photo_id: uuid.UUID
    image_hash: str
    main_file_id: str | None
    render_version: int
    rendered_version: int
    revision: int
    face_model: str


def load_photo(photo_id: uuid.UUID) -> Photo | None:
    return (
        Photo.objects.select_related("owner", "main_file", "thumbnail")
        .filter(pk=photo_id)
        .first()
    )


def picture_of(photo: Photo) -> FacePicture | None:
    thumbnail: Thumbnail = photo.thumbnail
    if is_being_rendered(thumbnail):
        return None
    return FacePicture(
        photo.pk,
        photo.image_hash,
        photo.main_file_id,
        thumbnail.render_version,
        thumbnail.rendered_version,
        thumbnail.revision,
        face_model_name(),
    )


def lock_picture(picture: FacePicture) -> bool:
    photo = Photo.objects.filter(
        pk=picture.photo_id,
        image_hash=picture.image_hash,
        main_file=picture.main_file_id,
    ).select_for_update(no_key=True)
    if photo.values_list("pk", flat=True).first() is None:
        return False
    shown = Thumbnail.objects.filter(
        pk=picture.photo_id,
        render_version=picture.render_version,
        rendered_version=picture.rendered_version,
        revision=picture.revision,
    )
    return shown.exists() and face_model_name() == picture.face_model
