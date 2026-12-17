from __future__ import annotations

from typing import TYPE_CHECKING, Final

from api.lazy_import import LazyModule

if TYPE_CHECKING:
    import numpy as np
    import numpy.typing as npt
else:
    np = LazyModule("numpy")

type Samples = npt.NDArray[np.float32]

WINDOW: Final = 2048
TOLERANCE: Final = 512
DECIMATE: Final = 4


def _window() -> npt.NDArray[np.float32]:
    n = np.arange(WINDOW, dtype=np.float64)
    return (0.5 - 0.5 * np.cos(2 * np.pi * n / WINDOW)).astype(np.float32)


class Stretcher:
    def __init__(self, speed: float, channels: int = 2) -> None:
        self.speed = speed
        self.channels = channels
        self.synthesis_hop = WINDOW // 2
        self.analysis_hop = self.synthesis_hop * speed
        self.window = _window()[:, None]
        self.buffer: Samples = np.zeros((TOLERANCE, channels), dtype=np.float32)
        self.buffer_start = -TOLERANCE
        self.frame = 0
        self.previous: int | None = None
        self.pending: Samples = np.zeros((WINDOW, channels), dtype=np.float32)

    def _needed_end(self) -> int:
        nominal = round(self.frame * self.analysis_hop)
        end = nominal + TOLERANCE + WINDOW
        if self.previous is not None:
            end = max(end, self.previous + self.synthesis_hop + WINDOW)
        return end

    def _segment(self, position: int) -> Samples:
        offset = position - self.buffer_start
        return self.buffer[offset : offset + WINDOW]

    def _best_position(self) -> int:
        nominal = round(self.frame * self.analysis_hop)
        if self.previous is None:
            return nominal
        template = self._segment(self.previous + self.synthesis_hop).mean(axis=1)
        low = nominal - TOLERANCE
        offset = low - self.buffer_start
        region = self.buffer[offset : offset + WINDOW + 2 * TOLERANCE].mean(axis=1)
        scores = np.correlate(region[::DECIMATE], template[::DECIMATE], mode="valid")
        if not np.any(scores):
            return nominal
        return low + int(np.argmax(scores)) * DECIMATE

    def _step(self) -> Samples:
        position = self._best_position()
        self.pending += self._segment(position) * self.window
        hop = self.synthesis_hop
        ready = self.pending[:hop].copy()
        self.pending = np.concatenate(
            [self.pending[hop:], np.zeros((hop, self.channels), dtype=np.float32)]
        )
        self.previous = position
        self.frame += 1
        self._drop_used()
        return ready

    def _drop_used(self) -> None:
        nominal = round(self.frame * self.analysis_hop)
        keep_from = min(nominal - TOLERANCE, (self.previous or 0) + self.synthesis_hop)
        drop = keep_from - self.buffer_start
        if drop > 0:
            self.buffer = self.buffer[drop:]
            self.buffer_start += drop

    def push(self, samples: Samples) -> Samples:
        self.buffer = np.concatenate([self.buffer, samples.astype(np.float32)])
        out = []
        while self.buffer_start + len(self.buffer) >= self._needed_end():
            out.append(self._step())
        if not out:
            return np.zeros((0, self.channels), dtype=np.float32)
        return np.concatenate(out)

    def flush(self) -> Samples:
        tail = np.zeros((WINDOW + 2 * TOLERANCE, self.channels), dtype=np.float32)
        out = [self.push(tail)]
        out.append(self.pending[: self.synthesis_hop].copy())
        return np.concatenate(out)
