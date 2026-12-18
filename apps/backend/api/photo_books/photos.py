from __future__ import annotations

import os
import re
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from typing import Final

import PIL.Image
from django.db.models import QuerySet

from api.editing import files as edit_files
from api.models.photo import Photo
from api.models.photo_edit import PhotoEdit
from api.models.user import User
from api.photos.right_drive import on_wrong_drive

PLACE_LEVEL_SPLIT: Final = re.compile(r"\s+/\s+")
SHORT_PLACE_LEVELS: Final = 2


@dataclass(frozen=True)
class PhotoInfo:
    image_hash: str
    width: int | None
    height: int | None
    taken_at: datetime | None
    place: str | None
    caption: str | None
    available: bool


def owned_photos(user: User, photo_ids: Iterable[str]) -> QuerySet[Photo]:
    photos = Photo.objects.owned_by(user).filter(pk__in=list(dict.fromkeys(photo_ids)))
    return photos.select_related(
        "main_file",
        "metadata",
        "edit",
        "thumbnail",
        "search_instance",
        "caption_instance",
    )


def owned_photo_map(user: User, photo_ids: Iterable[str]) -> dict[str, Photo]:
    return {str(photo.pk): photo for photo in owned_photos(user, photo_ids)}


def file_path(photo: Photo) -> str | None:
    main_file = photo.main_file
    if main_file is None or not main_file.path:
        return None
    return main_file.path


def file_on_disk(photo: Photo) -> str | None:
    path = file_path(photo)
    if path is None or not os.path.isfile(path) or on_wrong_drive(photo.owner_id, path):
        return None
    return path


def is_available(photo: Photo) -> bool:
    if photo.removed or photo.in_trashcan:
        return False
    return file_on_disk(photo) is not None


def shown_edit(photo: Photo) -> PhotoEdit | None:
    edit: PhotoEdit | None = getattr(photo, "edit", None)
    if photo.video or edit is None or not edit.shown:
        return None
    return edit


def _picture_size(path: str) -> tuple[int | None, int | None]:
    try:
        with PIL.Image.open(path) as image:
            return image.width, image.height
    except OSError:
        return None, None


def _edited_size(photo: Photo, edit: PhotoEdit) -> tuple[int | None, int | None]:
    ready = edit.rendition == PhotoEdit.Rendition.READY
    if ready and edit.width and edit.height:
        return edit.width, edit.height
    found = edit_files.picture_on_disk(photo.image_hash, edit.version, ready)
    if found is None:
        return edit.width, edit.height
    return _picture_size(found[0])


def picture_size(photo: Photo) -> tuple[int | None, int | None]:
    edit = shown_edit(photo)
    if edit is not None:
        return _edited_size(photo, edit)
    metadata = getattr(photo, "metadata", None)
    return getattr(metadata, "width", None), getattr(metadata, "height", None)


def short_place(location: str | None) -> str | None:
    if not location:
        return None
    levels = [
        PLACE_LEVEL_SPLIT.split(level)[0].strip() for level in location.split(",")
    ]
    short = ", ".join([level for level in levels if level][:SHORT_PLACE_LEVELS])
    return short or None


def _place(photo: Photo) -> str | None:
    search = getattr(photo, "search_instance", None)
    return short_place(getattr(search, "search_location", None))


def _caption(photo: Photo) -> str | None:
    captions = getattr(getattr(photo, "caption_instance", None), "captions_json", None)
    if not isinstance(captions, dict):
        return None
    caption = captions.get("user_caption")
    if not isinstance(caption, str) or not caption.strip():
        return None
    return caption


def describe(photo: Photo) -> PhotoInfo:
    width, height = picture_size(photo)
    return PhotoInfo(
        image_hash=photo.image_hash,
        width=width,
        height=height,
        taken_at=photo.exif_timestamp,
        place=_place(photo),
        caption=_caption(photo),
        available=is_available(photo),
    )
