from __future__ import annotations

import struct
from collections.abc import Mapping
from typing import TYPE_CHECKING, Final

from django.core.files.uploadedfile import UploadedFile

from api.lazy_import import LazyModule
from api.movies.document import MAX_TITLES, Document, DocumentError
from api.movies.timeline import Timeline

if TYPE_CHECKING:
    import cv2
    import numpy as np
else:
    cv2 = LazyModule("cv2")
    np = LazyModule("numpy")

MAX_TITLE_BYTES: Final = 4 * 1024 * 1024
PNG_SIGNATURE: Final = b"\x89PNG\r\n\x1a\n"
FIELD_PREFIX: Final = "title-"
RGBA_COLOR_TYPE: Final = 6


def _refuse(title_id: str, message: str) -> DocumentError:
    return DocumentError(f"{FIELD_PREFIX}{title_id}", message, "invalid_title")


def _read(title_id: str, upload: UploadedFile) -> bytes:
    if upload.size is not None and upload.size > MAX_TITLE_BYTES:
        raise _refuse(title_id, "Over 4 MB.")
    data = bytearray()
    for chunk in upload.chunks():
        data += chunk
        if len(data) > MAX_TITLE_BYTES:
            raise _refuse(title_id, "Over 4 MB.")
    return bytes(data)


def checked_png(title_id: str, data: bytes, size: tuple[int, int]) -> None:
    if len(data) < 33 or not data.startswith(PNG_SIGNATURE) or data[12:16] != b"IHDR":
        raise _refuse(title_id, "Not a PNG.")
    width, height, depth, color_type = struct.unpack(">IIBB", data[16:26])
    if (width, height) != size:
        raise _refuse(title_id, f"Must be {size[0]} x {size[1]} pixels.")
    if depth != 8 or color_type != RGBA_COLOR_TYPE:
        raise _refuse(title_id, "Must be 8-bit RGBA.")
    picture = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_UNCHANGED)
    if picture is None or picture.shape != (size[1], size[0], 4):
        raise _refuse(title_id, "Not a readable RGBA PNG.")


def checked_titles(
    document: Document, timeline: Timeline, uploads: Mapping[str, UploadedFile]
) -> dict[str, bytes]:
    if len(uploads) > MAX_TITLES:
        raise DocumentError("titles", f"At most {MAX_TITLES} titles.", "invalid_title")
    known = {title.id for title in document.titles}
    for title_id in uploads:
        if title_id not in known:
            raise _refuse(title_id, "No title of the movie has this id.")
    shown = [span.title_id for span in timeline.titles]
    checked = {}
    for title_id in shown:
        upload = uploads.get(title_id)
        if upload is None:
            raise _refuse(title_id, "The picture of this title is missing.")
        data = _read(title_id, upload)
        checked_png(title_id, data, document.frame_size)
        checked[title_id] = data
    return checked
