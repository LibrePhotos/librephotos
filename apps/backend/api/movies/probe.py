from __future__ import annotations

import json
import logging
import math
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Final

from django.core.cache import cache

from api.runtime import binaries

logger = logging.getLogger(__name__)

PROBE_TIMEOUT: Final = 30
CACHE_SECONDS: Final = 7 * 24 * 3600
AUDIO_FORMATS: Final = "mp3,mov,wav,flac,ogg,aac,matroska"


class ProbeError(Exception):
    pass


@dataclass(frozen=True)
class Probed:
    duration: float | None
    has_audio: bool
    has_video: bool
    width: int | None
    height: int | None
    format_name: str


def _number(value: object) -> float | None:
    try:
        number = float(str(value))
    except ValueError:
        return None
    return number if math.isfinite(number) and number > 0 else None


def _integer(value: object) -> int | None:
    return value if isinstance(value, int) and value > 0 else None


def _parse(output: str) -> Probed:
    try:
        data = json.loads(output)
    except ValueError as error:
        raise ProbeError("ffprobe answered no JSON") from error
    if not isinstance(data, dict):
        raise ProbeError("ffprobe answered no JSON object")
    streams = data.get("streams")
    streams = streams if isinstance(streams, list) else []
    container = data.get("format")
    container = container if isinstance(container, dict) else {}
    types = [stream.get("codec_type") for stream in streams if isinstance(stream, dict)]
    video = next(
        (s for s in streams if isinstance(s, dict) and s.get("codec_type") == "video"),
        {},
    )
    return Probed(
        duration=_number(container.get("duration")),
        has_audio="audio" in types,
        has_video="video" in types,
        width=_integer(video.get("width")),
        height=_integer(video.get("height")),
        format_name=str(container.get("format_name") or ""),
    )


def probe(path: str, input_options: Sequence[str] = ()) -> Probed:
    try:
        completed = binaries.run_tool(
            "ffprobe",
            [
                "-v",
                "error",
                *input_options,
                "-show_entries",
                "stream=codec_type,width,height:format=duration,format_name",
                "-of",
                "json",
                path,
            ],
            timeout=PROBE_TIMEOUT,
            text=True,
        )
    except binaries.ToolError as error:
        raise ProbeError(str(error)) from error
    return _parse(completed.stdout)


def audio_input_options() -> list[str]:
    return ["-protocol_whitelist", "file", "-format_whitelist", AUDIO_FORMATS]


def cached_probe(path: str, key: str) -> Probed | None:
    cache_key = f"movie-probe:{key}"
    found = cache.get(cache_key)
    if isinstance(found, Probed):
        return found
    try:
        probed = probe(path)
    except ProbeError:
        return None
    cache.set(cache_key, probed, CACHE_SECONDS)
    return probed
