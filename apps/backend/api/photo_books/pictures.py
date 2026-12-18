from __future__ import annotations

import io
from typing import TYPE_CHECKING, Final

import PIL.Image

from api.editing.files import RENDITION_JPEG
from api.editing.pipeline import render
from api.editing.recipe import DEFAULT_RECIPE
from api.editing.source import load_source
from api.mime import original_mime_type

if TYPE_CHECKING:
    import numpy as np
    import numpy.typing as npt

DRAWABLE_TYPES: Final = frozenset({"image/jpeg", "image/png", "image/webp"})
UPRIGHT: Final = frozenset({0, 1})
JPEG_TYPE: Final = "image/jpeg"
LONG_EDGE: Final = 8000


class UnreadablePictureError(Exception):
    pass


def is_drawable(path: str, local_orientation: int) -> bool:
    return local_orientation in UPRIGHT and original_mime_type(path) in DRAWABLE_TYPES


def _upright_pixels(path: str, local_orientation: int) -> npt.NDArray[np.uint8]:
    source = load_source(path, local_orientation or 1, LONG_EDGE)
    if source.kind == "srgb8":
        return source.pixels.astype("uint8", copy=False)
    return render(source, DEFAULT_RECIPE)


def full_size_jpeg(path: str, local_orientation: int) -> bytes:
    try:
        pixels = _upright_pixels(path, local_orientation)
        buffer = io.BytesIO()
        PIL.Image.fromarray(pixels).save(buffer, "JPEG", **RENDITION_JPEG)
    except Exception as error:
        raise UnreadablePictureError(type(error).__name__) from error
    return buffer.getvalue()
