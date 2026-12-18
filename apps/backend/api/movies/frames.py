from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Literal

from api.lazy_import import LazyModule

if TYPE_CHECKING:
    import cv2
    import numpy as np
    import numpy.typing as npt
else:
    cv2 = LazyModule("cv2")
    np = LazyModule("numpy")

type Frame = npt.NDArray[np.uint8]


def black(size: tuple[int, int]) -> Frame:
    width, height = size
    return np.zeros((height, width, 3), dtype=np.uint8)


class Canvas:
    def __init__(self, size: tuple[int, int]) -> None:
        self.size = size
        self.frame = black(size)
        self.placed: tuple[int, int] | None = None

    def place(self, picture: Frame) -> Frame:
        width, height = self.size
        h, w = picture.shape[:2]
        if (w, h) == (width, height):
            return picture
        if self.placed != (w, h):
            self.frame[:] = 0
            self.placed = (w, h)
        left, top = (width - w) // 2, (height - h) // 2
        self.frame[top : top + h, left : left + w] = picture
        return self.frame


def fitted(picture: Frame, size: tuple[int, int], fit: Literal["fit", "fill"]) -> Frame:
    width, height = size
    h, w = picture.shape[:2]
    if fit == "fit":
        scale = min(width / w, height / h)
        new_w = min(width, max(1, round(w * scale)))
        new_h = min(height, max(1, round(h * scale)))
    else:
        scale = max(width / w, height / h)
        new_w = max(width, round(w * scale))
        new_h = max(height, round(h * scale))
    interpolation = cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC
    resized = np.asarray(
        cv2.resize(picture, (new_w, new_h), interpolation=interpolation), dtype=np.uint8
    )
    if fit == "fill":
        left, top = (new_w - width) // 2, (new_h - height) // 2
        resized = np.ascontiguousarray(resized[top : top + height, left : left + width])
    canvas = black(size)
    left, top = (width - resized.shape[1]) // 2, (height - resized.shape[0]) // 2
    canvas[top : top + resized.shape[0], left : left + resized.shape[1]] = resized
    return canvas


def dissolve(below: Frame, above: Frame, opacity: float) -> Frame:
    if opacity <= 0:
        return below
    if opacity >= 1:
        return above
    return np.asarray(
        cv2.addWeighted(below, 1.0 - opacity, above, opacity, 0.0), dtype=np.uint8
    )


@dataclass(frozen=True)
class Overlay:
    top: int
    left: int
    colour: npt.NDArray[np.uint16]
    alpha: npt.NDArray[np.uint16]


def overlay_from_bgra(bgra: Frame) -> Overlay | None:
    alpha = bgra[:, :, 3]
    rows = np.flatnonzero(alpha.any(axis=1))
    columns = np.flatnonzero(alpha.any(axis=0))
    if rows.size == 0:
        return None
    top, bottom = int(rows[0]), int(rows[-1]) + 1
    left, right = int(columns[0]), int(columns[-1]) + 1
    box = bgra[top:bottom, left:right].astype(np.uint16)
    box_alpha = box[:, :, 3:4]
    return Overlay(
        top=top,
        left=left,
        colour=box[:, :, :3] * box_alpha,
        alpha=255 - box_alpha,
    )


def lay_over(frame: Frame, overlay: Overlay) -> None:
    h, w = overlay.alpha.shape[:2]
    region = frame[overlay.top : overlay.top + h, overlay.left : overlay.left + w]
    mixed = region.astype(np.uint16) * overlay.alpha + overlay.colour + 127
    region[:] = (mixed // 255).astype(np.uint8)
