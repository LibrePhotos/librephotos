from __future__ import annotations

from collections.abc import Callable
from typing import TYPE_CHECKING, Final, Literal

from api.editing.renditions import NoEditedFileError, edited_picture
from api.editing.source import load_source
from api.lazy_import import LazyModule
from api.models.photo import Photo
from api.movies.frames import Frame, fitted
from api.movies.processes import RenderError
from api.photos.media_files import is_raw

if TYPE_CHECKING:
    import cv2
    import numpy as np
else:
    cv2 = LazyModule("cv2")
    np = LazyModule("numpy")

LOAD_EDGE_FACTOR: Final = 2.0


def _picture_path(photo: Photo) -> tuple[str, int]:
    try:
        edited = edited_picture(photo)
    except NoEditedFileError:
        edited = None
    if edited is not None:
        return edited.path, 1
    if photo.main_file is None:
        raise RenderError(f"photo {photo.pk} has no file")
    path = photo.main_file.path
    thumbnail = getattr(photo, "thumbnail", None)
    if is_raw(path) and thumbnail is not None and thumbnail.thumbnail_big:
        return thumbnail.thumbnail_big.path, 1
    return path, photo.local_orientation


def still_loader(
    photo: Photo, size: tuple[int, int], fit: Literal["fit", "fill"]
) -> Callable[[], Frame]:
    path, orientation = _picture_path(photo)
    long_edge = round(max(size) * LOAD_EDGE_FACTOR)

    def load() -> Frame:
        try:
            source = load_source(path, orientation, long_edge)
        except Exception as error:
            raise RenderError(f"photo {photo.pk} cannot be read: {error}") from error
        if source.kind != "srgb8":
            raise RenderError(f"photo {photo.pk} is not an 8-bit picture")
        rgb = np.ascontiguousarray(source.pixels, dtype=np.uint8)
        bgr = np.asarray(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), dtype=np.uint8)
        return fitted(bgr, size, fit)

    return load
