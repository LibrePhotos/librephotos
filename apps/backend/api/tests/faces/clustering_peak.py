import sys
import tracemalloc
from collections.abc import Callable
from unittest.mock import patch

import numpy as np
import numpy.typing as npt

from api.faces import hdbscan

FACES = 2000
DIMENSIONS = 512


def library(seed: int = 5) -> npt.NDArray[np.float64]:
    rng = np.random.RandomState(seed)
    people = rng.normal(size=(60, DIMENSIONS))
    faces = people[rng.randint(0, 60, FACES)] + 0.05 * rng.normal(
        size=(FACES, DIMENSIONS)
    )
    faces /= np.linalg.norm(faces, axis=1, keepdims=True)
    faces[FACES // 2 :: 7] = faces[: len(faces[FACES // 2 :: 7])]
    return faces


def peak_bytes(work: Callable[[], object]) -> int:
    tracemalloc.start()
    try:
        tracemalloc.reset_peak()
        before = tracemalloc.get_traced_memory()[0]
        work()
        return tracemalloc.get_traced_memory()[1] - before
    finally:
        tracemalloc.stop()


WORK: dict[str, Callable[[npt.NDArray[np.float64]], object]] = {
    "core_distances": lambda points: hdbscan.core_distances(points, 2),
    "hdbscan_labels": lambda points: hdbscan.hdbscan_labels(points, 4, 2, 0.0),
}


def measure(work: str) -> int:
    points = library()
    with (
        patch.object(hdbscan, "_BLOCK_ENTRIES", 1 << 16),
        patch.object(hdbscan, "_EXACT_BLOCK", 256),
    ):
        return peak_bytes(lambda: WORK[work](points))


if __name__ == "__main__":
    sys.stdout.write(str(measure(sys.argv[1])))
