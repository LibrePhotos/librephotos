from __future__ import annotations

import json
import math
import re
import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Final, Literal

type Json = None | bool | int | float | str | list[Json] | dict[str, Json]

VERSION: Final = 1
ASPECTS: Final[dict[str, tuple[int, int]]] = {
    "16:9": (1920, 1080),
    "9:16": (1080, 1920),
    "1:1": (1080, 1080),
    "4:3": (1440, 1080),
}
SPEEDS: Final = (0.5, 1.0, 1.5, 2.0)
FITS: Final = ("fit", "fill")
KINDS: Final = ("video", "photo")
TITLE_SIZES: Final = ("small", "medium", "large")
TITLE_POSITIONS: Final = ("top", "center", "bottom")
MAX_CLIPS: Final = 200
MAX_TITLES: Final = 50
MAX_TEXT: Final = 200
MAX_DOCUMENT_BYTES: Final = 256 * 1024
MAX_MOVIE_SECONDS: Final = 3600.0
MAX_SOURCE_SECONDS: Final = 86400.0
MIN_VIDEO_SECONDS: Final = 0.1
PHOTO_SECONDS: Final = (0.5, 30.0)
TITLE_SECONDS: Final = (0.5, 30.0)
MAX_DISSOLVE: Final = 2.0
MAX_VOLUME: Final = 2.0
ID_PATTERN: Final = re.compile(r"[A-Za-z0-9_-]{1,36}")

Fit = Literal["fit", "fill"]
TitleSize = Literal["small", "medium", "large"]
TitlePosition = Literal["top", "center", "bottom"]


class DocumentError(ValueError):
    def __init__(
        self, field: str, message: str, code: str = "invalid_document"
    ) -> None:
        super().__init__(f"{field}: {message}")
        self.field = field
        self.message = message
        self.code = code


@dataclass(frozen=True)
class VideoClip:
    id: str
    photo_id: str
    start: float
    end: float
    speed: float
    volume: float
    fit: Fit
    dissolve: float
    kind: Literal["video"] = "video"


@dataclass(frozen=True)
class PhotoClip:
    id: str
    photo_id: str
    duration: float
    fit: Fit
    dissolve: float
    kind: Literal["photo"] = "photo"


type Clip = VideoClip | PhotoClip


@dataclass(frozen=True)
class Title:
    id: str
    clip_id: str
    offset: float
    duration: float
    text: str
    size: TitleSize
    position: TitlePosition


@dataclass(frozen=True)
class Music:
    volume: float
    start: float
    fade_out: bool


@dataclass(frozen=True)
class Document:
    aspect: str
    clips: tuple[Clip, ...]
    titles: tuple[Title, ...]
    music: Music | None

    @property
    def frame_size(self) -> tuple[int, int]:
        return ASPECTS[self.aspect]

    def photo_ids(self) -> list[str]:
        return list(dict.fromkeys(clip.photo_id for clip in self.clips))


def empty(aspect: str = "16:9") -> Document:
    return Document(aspect=aspect, clips=(), titles=(), music=None)


class _Reader:
    def __init__(
        self, raw: Mapping[str, Json], path: str, keys: frozenset[str]
    ) -> None:
        unknown = sorted(set(raw) - keys)
        if unknown:
            raise DocumentError(f"{path}.{unknown[0]}", "Unknown key.")
        self.raw = raw
        self.path = path

    def at(self, key: str) -> str:
        return f"{self.path}.{key}"

    def has(self, key: str) -> bool:
        return key in self.raw

    def value(self, key: str) -> Json:
        if key not in self.raw:
            raise DocumentError(self.at(key), "This key is required.")
        return self.raw[key]

    def number(
        self, key: str, low: float, high: float, default: float | None = None
    ) -> float:
        if default is not None and key not in self.raw:
            return default
        value = self.value(key)
        if isinstance(value, bool) or not isinstance(value, int | float):
            raise DocumentError(self.at(key), "Must be a number.")
        number = float(value)
        if not math.isfinite(number) or number < low or number > high:
            raise DocumentError(self.at(key), f"Must be between {low:g} and {high:g}.")
        return number

    def choice[T: str](
        self, key: str, choices: tuple[T, ...], default: T | None = None
    ) -> T:
        if default is not None and key not in self.raw:
            return default
        value = self.value(key)
        for choice in choices:
            if value == choice:
                return choice
        raise DocumentError(self.at(key), f"Must be one of {', '.join(choices)}.")

    def identifier(self, key: str) -> str:
        value = self.value(key)
        if not isinstance(value, str) or not ID_PATTERN.fullmatch(value):
            raise DocumentError(
                self.at(key), "Must be 1 to 36 letters, digits, - or _."
            )
        return value

    def uuid_text(self, key: str) -> str:
        value = self.value(key)
        if not isinstance(value, str):
            raise DocumentError(self.at(key), "Must be a photo id.")
        try:
            return str(uuid.UUID(value))
        except ValueError:
            raise DocumentError(self.at(key), "Must be a photo id.") from None

    def text(self, key: str, longest: int) -> str:
        value = self.value(key)
        if not isinstance(value, str) or not value.strip() or len(value) > longest:
            raise DocumentError(self.at(key), f"Must be 1 to {longest} characters.")
        return value

    def boolean(self, key: str, default: bool) -> bool:
        if key not in self.raw:
            return default
        value = self.value(key)
        if not isinstance(value, bool):
            raise DocumentError(self.at(key), "Must be true or false.")
        return value


def _object(value: Json, path: str) -> dict[str, Json]:
    if not isinstance(value, dict):
        raise DocumentError(path, "Must be an object.")
    return value


def _list(value: Json, path: str, longest: int) -> list[Json]:
    if not isinstance(value, list):
        raise DocumentError(path, "Must be a list.")
    if len(value) > longest:
        raise DocumentError(path, f"At most {longest} entries.")
    return value


VIDEO_KEYS: Final = frozenset(
    {"id", "photo_id", "kind", "start", "end", "speed", "volume", "fit", "dissolve"}
)
PHOTO_KEYS: Final = frozenset({"id", "photo_id", "kind", "duration", "fit", "dissolve"})
TITLE_KEYS: Final = frozenset(
    {"id", "clip_id", "offset", "duration", "text", "size", "position"}
)
MUSIC_KEYS: Final = frozenset({"volume", "start", "fade_out"})
DOCUMENT_KEYS: Final = frozenset({"version", "aspect", "clips", "titles", "music"})


def _speed(reader: _Reader) -> float:
    if not reader.has("speed"):
        return 1.0
    value = reader.value("speed")
    if isinstance(value, int | float) and not isinstance(value, bool):
        for speed in SPEEDS:
            if float(value) == speed:
                return speed
    raise DocumentError(reader.at("speed"), "Must be 0.5, 1, 1.5 or 2.")


def _clip(raw: Json, path: str) -> Clip:
    data = _object(raw, path)
    kind = data.get("kind")
    if kind == "video":
        reader = _Reader(data, path, VIDEO_KEYS)
        start = reader.number("start", 0.0, MAX_SOURCE_SECONDS)
        end = reader.number("end", 0.0, MAX_SOURCE_SECONDS)
        if end - start < MIN_VIDEO_SECONDS:
            raise DocumentError(
                reader.at("end"),
                f"Must be at least {MIN_VIDEO_SECONDS:g} s after start.",
            )
        return VideoClip(
            id=reader.identifier("id"),
            photo_id=reader.uuid_text("photo_id"),
            start=start,
            end=end,
            speed=_speed(reader),
            volume=reader.number("volume", 0.0, MAX_VOLUME, 1.0),
            fit=reader.choice("fit", FITS, "fit"),
            dissolve=reader.number("dissolve", 0.0, MAX_DISSOLVE, 0.0),
        )
    if kind == "photo":
        reader = _Reader(data, path, PHOTO_KEYS)
        return PhotoClip(
            id=reader.identifier("id"),
            photo_id=reader.uuid_text("photo_id"),
            duration=reader.number("duration", *PHOTO_SECONDS),
            fit=reader.choice("fit", FITS, "fit"),
            dissolve=reader.number("dissolve", 0.0, MAX_DISSOLVE, 0.0),
        )
    raise DocumentError(f"{path}.kind", "Must be video or photo.")


def _title(raw: Json, path: str, clip_ids: set[str]) -> Title:
    reader = _Reader(_object(raw, path), path, TITLE_KEYS)
    clip_id = reader.identifier("clip_id")
    if clip_id not in clip_ids:
        raise DocumentError(reader.at("clip_id"), "No clip has this id.")
    return Title(
        id=reader.identifier("id"),
        clip_id=clip_id,
        offset=reader.number("offset", 0.0, MAX_MOVIE_SECONDS),
        duration=reader.number("duration", *TITLE_SECONDS),
        text=reader.text("text", MAX_TEXT),
        size=reader.choice("size", TITLE_SIZES, "medium"),
        position=reader.choice("position", TITLE_POSITIONS, "center"),
    )


def _music(raw: Json, path: str) -> Music | None:
    if raw is None:
        return None
    reader = _Reader(_object(raw, path), path, MUSIC_KEYS)
    return Music(
        volume=reader.number("volume", 0.0, MAX_VOLUME, 1.0),
        start=reader.number("start", 0.0, MAX_MOVIE_SECONDS, 0.0),
        fade_out=reader.boolean("fade_out", True),
    )


def _unique(ids: list[str], path: str, what: str) -> None:
    seen: set[str] = set()
    for index, value in enumerate(ids):
        if value in seen:
            raise DocumentError(f"{path}.{index}.id", f"Another {what} has this id.")
        seen.add(value)


def parse_document(raw: Json, path: str = "document") -> Document:
    data = _object(raw, path)
    if len(json.dumps(data, separators=(",", ":"))) > MAX_DOCUMENT_BYTES:
        raise DocumentError(path, "The document is over 256 KB.", "too_large")
    reader = _Reader(data, path, DOCUMENT_KEYS)
    if reader.value("version") != VERSION or isinstance(reader.value("version"), bool):
        raise DocumentError(reader.at("version"), f"Must be {VERSION}.")
    aspect = reader.choice("aspect", tuple(ASPECTS))
    raw_clips = _list(reader.value("clips"), reader.at("clips"), MAX_CLIPS)
    clips = tuple(
        _clip(clip, f"{path}.clips.{index}") for index, clip in enumerate(raw_clips)
    )
    _unique([clip.id for clip in clips], reader.at("clips"), "clip")
    raw_titles = _list(data.get("titles", []), reader.at("titles"), MAX_TITLES)
    clip_ids = {clip.id for clip in clips}
    titles = tuple(
        _title(title, f"{path}.titles.{index}", clip_ids)
        for index, title in enumerate(raw_titles)
    )
    _unique([title.id for title in titles], reader.at("titles"), "title")
    music = _music(data.get("music"), reader.at("music"))
    return Document(aspect=aspect, clips=clips, titles=titles, music=music)


def _number(value: float) -> int | float:
    return int(value) if value.is_integer() else value


def clip_to_json(clip: Clip) -> dict[str, Json]:
    if isinstance(clip, VideoClip):
        return {
            "id": clip.id,
            "photo_id": clip.photo_id,
            "kind": "video",
            "start": _number(clip.start),
            "end": _number(clip.end),
            "speed": _number(clip.speed),
            "volume": _number(clip.volume),
            "fit": clip.fit,
            "dissolve": _number(clip.dissolve),
        }
    return {
        "id": clip.id,
        "photo_id": clip.photo_id,
        "kind": "photo",
        "duration": _number(clip.duration),
        "fit": clip.fit,
        "dissolve": _number(clip.dissolve),
    }


def title_to_json(title: Title) -> dict[str, Json]:
    return {
        "id": title.id,
        "clip_id": title.clip_id,
        "offset": _number(title.offset),
        "duration": _number(title.duration),
        "text": title.text,
        "size": title.size,
        "position": title.position,
    }


def document_to_json(document: Document) -> dict[str, Json]:
    music: Json = None
    if document.music is not None:
        music = {
            "volume": _number(document.music.volume),
            "start": _number(document.music.start),
            "fade_out": document.music.fade_out,
        }
    return {
        "version": VERSION,
        "aspect": document.aspect,
        "clips": [clip_to_json(clip) for clip in document.clips],
        "titles": [title_to_json(title) for title in document.titles],
        "music": music,
    }
