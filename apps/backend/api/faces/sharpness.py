from __future__ import annotations

from typing import TYPE_CHECKING

from api.lazy_import import LazyModule

if TYPE_CHECKING:
    import cv2
    import numpy as np
else:
    cv2 = LazyModule("cv2")
    np = LazyModule("numpy")

SHARPNESS_SIZE = 112


def sharpness_of(jpeg: bytes) -> float | None:
    if not jpeg:
        return None
    try:
        gray = cv2.imdecode(np.frombuffer(jpeg, dtype=np.uint8), cv2.IMREAD_GRAYSCALE)
    except cv2.error:
        return None
    if gray is None:
        return None
    shrinking = min(gray.shape[:2]) >= SHARPNESS_SIZE
    face = cv2.resize(
        gray,
        (SHARPNESS_SIZE, SHARPNESS_SIZE),
        interpolation=cv2.INTER_AREA if shrinking else cv2.INTER_LINEAR,
    )
    return float(cv2.Laplacian(face, cv2.CV_64F).var())
