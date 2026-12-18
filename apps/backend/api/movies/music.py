from __future__ import annotations

import os
from typing import Final

from api.movies import probe
from api.runtime import binaries
from api.video import ffmpeg_budget

MAX_MUSIC_BYTES: Final = 100 * 1024 * 1024
MAX_MUSIC_SECONDS: Final = 3600.0
CONVERT_TIMEOUT: Final = 50
AAC_CODER: Final = "fast"
MUSIC_BITRATE: Final = "192k"


class NotAudioError(Exception):
    pass


class ConvertTimeoutError(Exception):
    pass


def convert_args(source: str, output: str) -> list[str]:
    threads = str(ffmpeg_budget.cpu_share(2))
    return [
        "-nostdin",
        "-v",
        "error",
        "-y",
        "-threads",
        threads,
        "-filter_threads",
        threads,
        *probe.audio_input_options(),
        "-i",
        source,
        "-map",
        "0:a:0",
        "-vn",
        "-sn",
        "-dn",
        "-map_metadata",
        "-1",
        "-map_chapters",
        "-1",
        "-t",
        f"{MAX_MUSIC_SECONDS:g}",
        "-threads",
        threads,
        "-c:a",
        "aac",
        "-aac_coder",
        AAC_CODER,
        "-b:a",
        MUSIC_BITRATE,
        "-ar",
        "48000",
        "-ac",
        "2",
        "-movflags",
        "+faststart",
        "-f",
        "ipod",
        output,
    ]


def checked_duration(source: str) -> float:
    try:
        probed = probe.probe(source, probe.audio_input_options())
    except probe.ProbeError as error:
        raise NotAudioError(str(error)) from error
    if not probed.has_audio:
        raise NotAudioError("no audio stream")
    if probed.duration is not None and probed.duration > MAX_MUSIC_SECONDS + 1:
        raise NotAudioError("longer than 60 minutes")
    return probed.duration or 0.0


def convert(source: str, output: str) -> float:
    if os.path.getsize(source) > MAX_MUSIC_BYTES:
        raise NotAudioError("over 100 MB")
    checked_duration(source)
    try:
        binaries.run_tool(
            "ffmpeg", convert_args(source, output), timeout=CONVERT_TIMEOUT
        )
    except binaries.ToolFailedError as error:
        if error.returncode is None:
            raise ConvertTimeoutError(str(error)) from error
        raise NotAudioError(str(error)) from error
    except binaries.ToolError as error:
        raise NotAudioError(str(error)) from error
    try:
        converted = probe.probe(output)
    except probe.ProbeError as error:
        raise NotAudioError(str(error)) from error
    if not converted.has_audio or converted.duration is None:
        raise NotAudioError("the converted file has no audio")
    return converted.duration
