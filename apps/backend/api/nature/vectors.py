from collections.abc import Sequence

import numpy as np
import numpy.typing as npt

DIMENSION = 768


def to_bytes(vector: Sequence[float]) -> bytes:
    return np.asarray(vector, dtype=np.float16).tobytes()


def from_bytes(data: bytes | memoryview) -> npt.NDArray[np.float64]:
    return np.frombuffer(bytes(data), dtype=np.float16).astype(np.float64)
