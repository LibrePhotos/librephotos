from __future__ import annotations

import datetime
from typing import Final, Literal

from api.movies.timeline import FPS, SAMPLE_RATE
from api.video import color

JPEG_QUALITY: Final = "2"
CRF: Final = "20"
PRESET: Final = "veryfast"
AUDIO_BITRATE: Final = "192k"
COLOR_TAGS: Final = (
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-colorspace",
    "bt709",
    "-color_range",
    "tv",
)


def _seconds(value: float) -> str:
    return f"{value:.6f}"


def frame_filter(
    path: str,
    transfer: str | None,
    size: tuple[int, int],
    fit: Literal["fit", "fill"],
    speed: float,
) -> str:
    width, height = size
    steps = []
    tonemap = color.video_filter(path, transfer=transfer)
    if tonemap:
        steps.append(tonemap)
    steps.append(f"setpts=(PTS-STARTPTS)/{speed:g}")
    steps.append(f"fps={FPS}")
    if fit == "fill":
        steps.append(
            f"scale=w={width}:h={height}:force_original_aspect_ratio=increase"
            ":flags=bicubic+accurate_rnd+full_chroma_int:out_color_matrix=bt601:out_range=full"
        )
        steps.append(f"crop={width}:{height}")
    else:
        steps.append(
            f"scale=w={width}:h={height}:force_original_aspect_ratio=decrease"
            ":force_divisible_by=2:flags=bicubic+accurate_rnd+full_chroma_int"
            ":out_color_matrix=bt601:out_range=full"
        )
    steps.append("setsar=1")
    steps.append("format=yuvj444p")
    return ",".join(steps)


def decode_video_args(
    path: str,
    start: float,
    duration: float,
    frame_filter_text: str,
    threads: int,
) -> list[str]:
    return [
        "-nostdin",
        "-v",
        "error",
        "-threads",
        str(threads),
        "-ss",
        _seconds(start),
        "-t",
        _seconds(duration),
        "-i",
        path,
        "-map",
        "0:v:0",
        "-an",
        "-sn",
        "-dn",
        "-filter:v",
        frame_filter_text,
        "-filter_threads",
        str(threads),
        "-c:v",
        "mjpeg",
        "-q:v",
        JPEG_QUALITY,
        "-threads",
        str(threads),
        "-f",
        "avi",
        "pipe:1",
    ]


def decode_audio_args(
    path: str, start: float, duration: float, input_options: tuple[str, ...] = ()
) -> list[str]:
    return [
        "-nostdin",
        "-v",
        "error",
        *input_options,
        "-ss",
        _seconds(start),
        "-t",
        _seconds(duration),
        "-i",
        path,
        "-map",
        "0:a:0",
        "-vn",
        "-sn",
        "-dn",
        "-filter:a",
        f"aresample={SAMPLE_RATE},aformat=sample_fmts=s16:channel_layouts=stereo",
        "-c:a",
        "pcm_s16le",
        "-f",
        "avi",
        "pipe:1",
    ]


def encode_audio_args(output: str) -> list[str]:
    return [
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-f",
        "s16le",
        "-ar",
        str(SAMPLE_RATE),
        "-ac",
        "2",
        "-i",
        "pipe:0",
        "-c:a",
        "aac",
        "-b:a",
        AUDIO_BITRATE,
        "-f",
        "ipod",
        output,
    ]


def encode_movie_args(
    size: tuple[int, int],
    audio: str,
    output: str,
    threads: int,
    created: datetime.datetime,
) -> list[str]:
    width, height = size
    utc = created.astimezone(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%S.000000Z")
    local = created.isoformat(timespec="seconds")
    return [
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "bgr24",
        "-video_size",
        f"{width}x{height}",
        "-framerate",
        str(FPS),
        "-i",
        "pipe:0",
        "-i",
        audio,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-filter:v",
        "scale=flags=accurate_rnd+full_chroma_int:out_color_matrix=bt709:out_range=tv,"
        "format=yuv420p",
        "-filter_threads",
        str(threads),
        "-c:v",
        "libx264",
        "-preset",
        PRESET,
        "-crf",
        CRF,
        "-threads",
        str(threads),
        *COLOR_TAGS,
        "-c:a",
        "copy",
        "-map_metadata",
        "-1",
        "-metadata",
        f"creation_time={utc}",
        "-metadata",
        f"com.apple.quicktime.creationdate={local}",
        "-movflags",
        "+faststart+use_metadata_tags",
        "-f",
        "mp4",
        output,
    ]
