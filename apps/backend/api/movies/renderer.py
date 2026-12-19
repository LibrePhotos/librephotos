from __future__ import annotations

import datetime
import os
from collections.abc import Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Final

from api.lazy_import import LazyModule
from api.movies import audio, ffmpeg_args
from api.movies.document import Document, VideoClip
from api.movies.frames import (
    Frame,
    Overlay,
    black,
    dissolve,
    lay_over,
    overlay_from_bgra,
)
from api.movies.processes import Processes, RenderError
from api.movies.sources import FrameSource, StillFrames, VideoFrames
from api.movies.timeline import FPS, Timeline, frame_at

if TYPE_CHECKING:
    import cv2
    import numpy as np
else:
    cv2 = LazyModule("cv2")
    np = LazyModule("numpy")

LOOKAHEAD_FRAMES: Final = 15
SOUND_SHARE: Final = 10
PROGRESS_EVERY: Final = FPS


@dataclass(frozen=True)
class VideoInput:
    path: str
    transfer: str | None
    has_audio: bool


@dataclass(frozen=True)
class StillInput:
    load: Callable[[], Frame]


type ClipInput = VideoInput | StillInput


@dataclass(frozen=True)
class Plan:
    document: Document
    timeline: Timeline
    inputs: tuple[ClipInput, ...]
    titles: dict[str, str]
    music: str | None


@dataclass(frozen=True)
class Job:
    folder: str
    output: str
    threads: int
    created: datetime.datetime
    progress: Callable[[int], None]
    check: Callable[[], None]


@dataclass(frozen=True)
class _Span:
    first: int
    end: int
    overlay: Overlay


def _sounds(plan: Plan) -> list[audio.ClipSound]:
    timeline = plan.timeline
    sounds = []
    for index, (clip, source) in enumerate(
        zip(plan.document.clips, plan.inputs, strict=True)
    ):
        if not isinstance(clip, VideoClip) or not isinstance(source, VideoInput):
            continue
        if not source.has_audio or clip.volume <= 0:
            continue
        first, end = timeline.clip_samples(index)
        last = index == len(timeline.lengths) - 1
        sounds.append(
            audio.ClipSound(
                path=source.path,
                start=clip.start,
                source_seconds=clip.end - clip.start,
                speed=clip.speed,
                volume=clip.volume,
                begin=timeline.begins[index],
                first=first,
                end=end,
                fade_in=timeline.mixes[index - 1] if index else 0.0,
                fade_out_at=timeline.total if last else timeline.begins[index + 1],
                fade_out=timeline.mixes[index],
            )
        )
    return sounds


def render_sound(plan: Plan, job: Job, processes: Processes, output: str) -> None:
    samples = plan.timeline.sample_count
    track_path = os.path.join(job.folder, "sound.f32")
    track = np.memmap(
        track_path, dtype=np.float32, mode="w+", shape=(max(samples, 1), 2)
    )
    try:
        sounds = _sounds(plan)
        for done, sound in enumerate(sounds, start=1):
            audio.mix_clip(track, processes, sound, job.check)
            job.progress(SOUND_SHARE * done // (len(sounds) + 1))
        music = None
        document_music = plan.document.music
        if plan.music is not None and document_music is not None:
            music = audio.MusicSound(
                plan.music,
                document_music.start,
                document_music.volume,
                document_music.fade_out,
            )
        audio.finish_track(track[:samples], music, processes, output, job.check)
    finally:
        del track
        os.remove(track_path)


def _title_spans(plan: Plan) -> list[_Span]:
    spans = []
    for span in plan.timeline.titles:
        path = plan.titles.get(span.title_id)
        if path is None:
            continue
        bgra = cv2.imread(path, cv2.IMREAD_UNCHANGED)
        if bgra is None or bgra.ndim != 3 or bgra.shape[2] != 4:
            raise RenderError(f"the title {span.title_id} is not an RGBA picture")
        overlay = overlay_from_bgra(np.asarray(bgra, dtype=np.uint8))
        if overlay is not None:
            spans.append(_Span(frame_at(span.start), frame_at(span.end), overlay))
    return spans


class _Clips:
    def __init__(self, plan: Plan, job: Job, processes: Processes) -> None:
        self.plan = plan
        self.job = job
        self.processes = processes
        self.size = plan.document.frame_size
        self.ranges = [plan.timeline.clip_frames(i) for i in range(len(plan.inputs))]
        self.open: dict[int, FrameSource] = {}
        self.next_to_open = 0

    def _source(self, index: int) -> FrameSource:
        clip = self.plan.document.clips[index]
        source = self.plan.inputs[index]
        if isinstance(source, StillInput):
            return StillFrames(source.load())
        if not isinstance(clip, VideoClip):
            raise RenderError(f"clip {clip.id} is a photo with a video")
        frame_filter = ffmpeg_args.frame_filter(
            source.path, source.transfer, self.size, clip.fit, clip.speed
        )
        args = ffmpeg_args.decode_video_args(
            source.path,
            clip.start,
            clip.end - clip.start,
            frame_filter,
            self.job.threads,
        )
        return VideoFrames(self.processes, args, self.size)

    def active(self, frame: int) -> list[tuple[int, FrameSource]]:
        while (
            self.next_to_open < len(self.ranges)
            and self.ranges[self.next_to_open][0] <= frame + LOOKAHEAD_FRAMES
        ):
            self.open[self.next_to_open] = self._source(self.next_to_open)
            self.next_to_open += 1
        for index in [i for i in self.open if self.ranges[i][1] <= frame]:
            self.open.pop(index).close()
        return [
            (index, self.open[index])
            for index in sorted(self.open)
            if self.ranges[index][0] <= frame
        ]

    def close(self) -> None:
        for source in self.open.values():
            source.close()
        self.open.clear()


def _opacity(plan: Plan, index: int, frame: int) -> float:
    if index == 0:
        return 1.0
    mix = plan.timeline.mixes[index - 1]
    if mix <= 0:
        return 1.0
    return min(1.0, max(0.0, (frame / FPS - plan.timeline.begins[index]) / mix))


def _picture(plan: Plan, clips: _Clips, frame: int) -> Frame | None:
    picture: Frame | None = None
    for index, source in clips.active(frame):
        shown = source.next_frame()
        picture = (
            shown
            if picture is None
            else dissolve(picture, shown, _opacity(plan, index, frame))
        )
    return picture


def render_video(plan: Plan, job: Job, processes: Processes, sound: str) -> None:
    encoder = processes.start(
        "ffmpeg (encoder)",
        ffmpeg_args.encode_movie_args(
            plan.document.frame_size, sound, job.output, job.threads, job.created
        ),
        stdin_pipe=True,
        stdout_pipe=False,
    )
    stdin = encoder.process.stdin
    if stdin is None:
        raise RenderError("the encoder has no input")
    spans = _title_spans(plan)
    clips = _Clips(plan, job, processes)
    count = plan.timeline.frame_count
    empty = black(plan.document.frame_size)
    try:
        for frame in range(count):
            job.check()
            picture = _picture(plan, clips, frame)
            shown = [span for span in spans if span.first <= frame < span.end]
            if shown:
                picture = np.array(picture if picture is not None else empty)
                for span in shown:
                    lay_over(picture, span.overlay)
            stdin.write((picture if picture is not None else empty).data)
            if frame % PROGRESS_EVERY == 0:
                job.progress(
                    SOUND_SHARE + (100 - SOUND_SHARE - 1) * frame // max(count, 1)
                )
    except OSError as error:
        raise RenderError(f"the encoder stopped: {encoder.stderr_tail()}") from error
    finally:
        clips.close()
    stdin.close()
    encoder.finish()


def render(plan: Plan, job: Job) -> None:
    if plan.timeline.frame_count == 0:
        raise RenderError("the movie has no frames")
    with Processes(job.folder) as processes:
        sound = os.path.join(job.folder, "sound.m4a")
        render_sound(plan, job, processes, sound)
        render_video(plan, job, processes, sound)
