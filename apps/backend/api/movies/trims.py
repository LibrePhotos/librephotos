from __future__ import annotations

from api.models.photo import Photo
from api.models.photo_edit import PhotoEdit


def library_trim(photo: Photo) -> tuple[float, float] | None:
    try:
        edit = photo.edit
    except PhotoEdit.DoesNotExist:
        return None
    if edit.trim_start is None or edit.trim_end is None:
        return None
    return edit.trim_start, edit.trim_end
