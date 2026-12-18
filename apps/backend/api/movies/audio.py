from __future__ import annotations

from collections.abc import Callable, Iterator
from dataclasses import dataclass
from typing import TYPE_CHECKING, Final

from api.lazy_import import LazyModule
from api.movies import avi, ffmpeg_args
from api.movies.processes import Processes, RenderError, Tool
from api.movies.stretch import Samples, Stretcher
from api.movies.timeline import SAMPLE_RATE

if TYPE_CHECKING:
    import numpy as np
    import numpy.typing as npt
else:
    np = LazyModule("numpy")

AUDIO_CHUNKS: Final = (b"wb",)
CHANNELS: Final = 2
BLOCK: Final = SAMPLE_RATE
MUSIC_FADE_SECONDS: Final = 2.0
KNEE: Final = 0.8


@dataclass(frozen=True)
class ClipSound:
    path: str
    start: float
    source_seconds: float
    speed: float
    volume: float
    begin: float
    first: int
    end: int
    fade_in: float
    fade_out_at: float
    fade_out: float


@dataclass(frozen=True)
class MusicSound:
    path: str
    start: float
    volume: float
    fade_out: bool


def weights(clip: ClipSound, first: int, count: int) -> npt.NDArray[np.float32]:
    seconds = (np.arange(first, first + count, dtype=np.float64)) / SAMPLE_RATE
    gain = np.ones(count, dtype=np.float64)
    if clip.fade_in > 0:
        gain = np.minimum(gain, np.clip((seconds - clip.begin) / clip.fade_in, 0, 1))
    if clip.fade_out > 0:
        gain = np.minimum(
            gain, np.clip(1 - (seconds - clip.fade_out_at) / clip.fade_out, 0, 1)
        )
    return (gain * clip.volume).astype(np.float32)


def soft_clip(samples: Samples) -> Samples:
    magnitude = np.abs(samples)
    over = magnitude > KNEE
    if not np.any(over):
        return samples
    squeezed = KNEE + (1 - KNEE) * np.tanh((magnitude - KNEE) / (1 - KNEE))
    return np.where(over, np.sign(samples) * squeezed, samples).astype(np.float32)


def to_pcm(samples: Samples) -> bytes:
    scaled = np.clip(np.round(soft_clip(samples) * 32767.0), -32768, 32767)
    return scaled.astype("<i2").tobytes()


def _decoded(tool: Tool) -> Iterator[Samples]:
    stdout = tool.process.stdout
    if stdout is None:
        raise RenderError("the sound decoder has no output")
    remainder = b""
    for chunk in avi.stream_chunks(stdout, AUDIO_CHUNKS):
        data = remainder + chunk
        usable = len(data) - len(data) % (2 * CHANNELS)
        remainder = data[usable:]
        pcm = np.frombuffer(data[:usable], dtype="<i2").reshape(-1, CHANNELS)
        yield pcm.astype(np.float32) / 32768.0


class SoundReader:
    def __init__(self, processes: Processes, args: list[str], name: str) -> None:
        self.processes = processes
        self.tool = processes.start(name, args, stdin_pipe=False, stdout_pipe=True)
        self.stream = _decoded(self.tool)
        self.buffer: Samples = np.zeros((0, CHANNELS), dtype=np.float32)
        self.done = False

    def read(self, count: int) -> Samples:
        while len(self.buffer) < count and not self.done:
            try:
                self.buffer = np.concatenate([self.buffer, next(self.stream)])
            except StopIteration:
                self.done = True
                self.tool.finish()
        taken, self.buffer = self.buffer[:count], self.buffer[count:]
        return taken

    def close(self) -> None:
        self.processes.stop(self.tool)


def _clip_samples(
    processes: Processes, clip: ClipSound, check: Callable[[], None]
) -> Iterator[Samples]:
    args = ffmpeg_args.decode_audio_args(clip.path, clip.start, clip.source_seconds)
    reader = SoundReader(processes, args, "ffmpeg (clip sound)")
    stretcher = Stretcher(clip.speed) if clip.speed != 1 else None
    try:
        while True:
            check()
            block = reader.read(BLOCK)
            if len(block) == 0:
                break
            yield stretcher.push(block) if stretcher else block
        if stretcher:
            yield stretcher.flush()
    finally:
        reader.close()


def mix_clip(
    track: npt.NDArray[np.float32],
    processes: Processes,
    clip: ClipSound,
    check: Callable[[], None],
) -> None:
    position = clip.first
    for samples in _clip_samples(processes, clip, check):
        count = min(len(samples), clip.end - position)
        if count <= 0:
            break
        gain = weights(clip, position, count)
        track[position : position + count] += samples[:count] * gain[:, None]
        position += count


def music_gain(
    first: int, count: int, total: float, music: MusicSound
) -> npt.NDArray[np.float32]:
    gain = np.full(count, music.volume, dtype=np.float64)
    if music.fade_out:
        seconds = np.arange(first, first + count, dtype=np.float64) / SAMPLE_RATE
        gain *= np.clip((total - seconds) / MUSIC_FADE_SECONDS, 0, 1)
    return gain.astype(np.float32)


def finish_track(
    track: npt.NDArray[np.float32],
    music: MusicSound | None,
    processes: Processes,
    output: str,
    check: Callable[[], None],
) -> None:
    total_samples = len(track)
    total = total_samples / SAMPLE_RATE
    encoder = processes.start(
        "ffmpeg (sound encoder)",
        ffmpeg_args.encode_audio_args(output),
        stdin_pipe=True,
        stdout_pipe=False,
    )
    reader = None
    if music is not None and total > 0:
        reader = SoundReader(
            processes,
            ffmpeg_args.decode_audio_args(music.path, music.start, total),
            "ffmpeg (music)",
        )
    stdin = encoder.process.stdin
    if stdin is None:
        raise RenderError("the sound encoder has no input")
    try:
        for first in range(0, total_samples, BLOCK):
            check()
            block = np.array(track[first : first + BLOCK], dtype=np.float32)
            if reader is not None:
                tune = reader.read(len(block))
                gain = music_gain(first, len(tune), total, music) if music else None
                if gain is not None and len(tune):
                    block[: len(tune)] += tune * gain[:, None]
            stdin.write(to_pcm(block))
    except OSError as error:
        raise RenderError(
            f"the sound encoder stopped: {encoder.stderr_tail()}"
        ) from error
    finally:
        if reader is not None:
            reader.close()
    stdin.close()
    encoder.finish()
    processes.stop(encoder)
