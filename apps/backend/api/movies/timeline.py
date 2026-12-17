from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Final

from api.movies.document import (
    MAX_MOVIE_SECONDS,
    Clip,
    Document,
    DocumentError,
    Title,
    VideoClip,
)

FPS: Final = 30
SAMPLE_RATE: Final = 48000


@dataclass(frozen=True)
class TitleSpan:
    title_id: str
    start: float
    end: float


@dataclass(frozen=True)
class Timeline:
    lengths: tuple[float, ...]
    mixes: tuple[float, ...]
    begins: tuple[float, ...]
    total: float
    titles: tuple[TitleSpan, ...]

    @property
    def frame_count(self) -> int:
        return frame_at(self.total)

    @property
    def sample_count(self) -> int:
        return sample_at(self.total)

    def clip_frames(self, index: int) -> tuple[int, int]:
        begin = self.begins[index]
        return frame_at(begin), frame_at(begin + self.lengths[index])

    def clip_samples(self, index: int) -> tuple[int, int]:
        begin = self.begins[index]
        return sample_at(begin), sample_at(begin + self.lengths[index])


def frame_at(seconds: float) -> int:
    return math.floor(seconds * FPS + 0.5)


def sample_at(seconds: float) -> int:
    return math.floor(seconds * SAMPLE_RATE + 0.5)


def clip_length(clip: Clip) -> float:
    if isinstance(clip, VideoClip):
        return (clip.end - clip.start) / clip.speed
    return clip.duration


def mixes(lengths: Sequence[float], dissolves: Sequence[float]) -> list[float]:
    result = []
    for index, length in enumerate(lengths):
        if index == len(lengths) - 1:
            result.append(0.0)
            continue
        result.append(min(dissolves[index], length / 2, lengths[index + 1] / 2))
    return result


def _title_spans(
    titles: Sequence[Title], begin_of: dict[str, float], total: float
) -> tuple[TitleSpan, ...]:
    spans = []
    for title in titles:
        begin = begin_of.get(title.clip_id)
        if begin is None:
            continue
        start = begin + title.offset
        if start >= total:
            continue
        spans.append(TitleSpan(title.id, start, min(start + title.duration, total)))
    return tuple(spans)


def build(document: Document) -> Timeline:
    lengths = [clip_length(clip) for clip in document.clips]
    mixed = mixes(lengths, [clip.dissolve for clip in document.clips])
    begins: list[float] = []
    position = 0.0
    for index, length in enumerate(lengths):
        begins.append(position)
        position += length - mixed[index]
    total = begins[-1] + lengths[-1] if lengths else 0.0
    begin_of = {clip.id: begins[i] for i, clip in enumerate(document.clips)}
    return Timeline(
        lengths=tuple(lengths),
        mixes=tuple(mixed),
        begins=tuple(begins),
        total=total,
        titles=_title_spans(document.titles, begin_of, total),
    )


def checked_timeline(document: Document) -> Timeline:
    timeline = build(document)
    if timeline.total > MAX_MOVIE_SECONDS:
        raise DocumentError(
            "document.clips", "The movie is over 60 minutes.", "too_long"
        )
    return timeline
