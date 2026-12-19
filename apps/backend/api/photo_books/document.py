from __future__ import annotations

import json
import math
import re
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Final, Literal

type Json = None | bool | int | float | str | list[Json] | dict[str, Json]

Size = Literal[
    "square-21", "square-30", "a4-landscape", "a4-portrait", "letter-landscape"
]
Fit = Literal["fill", "fit"]
Font = Literal["sans", "serif", "hand"]
Align = Literal["left", "center", "right"]

VERSION: Final = 1
SIZES: Final[tuple[Size, ...]] = (
    "square-21",
    "square-30",
    "a4-landscape",
    "a4-portrait",
    "letter-landscape",
)
FITS: Final = ("fill", "fit")
FONTS: Final = ("sans", "serif", "hand")
ALIGNS: Final = ("left", "center", "right")
MAX_PAGES: Final = 200
MAX_ITEMS: Final = 40
MAX_TEXT: Final = 2000
MAX_DOCUMENT_BYTES: Final = 512 * 1024
MARGIN: Final = (0.0, 50.0)
GAP: Final = (0.0, 30.0)
POSITION: Final = (-1000.0, 1000.0)
LENGTH: Final = (1.0, 1000.0)
FOCUS: Final = (0.0, 1.0)
ZOOM: Final = (1.0, 8.0)
RADIUS: Final = (0.0, 500.0)
TEXT_SIZE: Final = (6.0, 200.0)
ID_PATTERN: Final = re.compile(r"[A-Za-z0-9_-]{1,36}")
COLOUR_PATTERN: Final = re.compile(r"#[0-9a-f]{6}")
SURROGATE: Final = re.compile(r"[\ud800-\udfff]")
UUID_PATTERN: Final = re.compile(
    r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
)


class DocumentError(ValueError):
    def __init__(
        self, field: str, message: str, code: str = "invalid_document"
    ) -> None:
        super().__init__(f"{field}: {message}")
        self.field = field
        self.message = message
        self.code = code


@dataclass(frozen=True)
class Box:
    x: float
    y: float
    w: float
    h: float


@dataclass(frozen=True)
class PhotoItem:
    id: str
    box: Box
    photo_id: str | None
    fit: Fit
    focus_x: float
    focus_y: float
    zoom: float
    radius: float
    kind: Literal["photo"] = "photo"


@dataclass(frozen=True)
class TextItem:
    id: str
    box: Box
    text: str
    font: Font
    size: float
    colour: str
    align: Align
    bold: bool
    italic: bool
    kind: Literal["text"] = "text"


type Item = PhotoItem | TextItem


@dataclass(frozen=True)
class Page:
    id: str
    background: str
    items: tuple[Item, ...]


@dataclass(frozen=True)
class Document:
    size: Size
    margin: float
    gap: float
    pages: tuple[Page, ...]

    def photo_ids(self) -> list[str]:
        return list(
            dict.fromkeys(
                item.photo_id
                for page in self.pages
                for item in page.items
                if isinstance(item, PhotoItem) and item.photo_id is not None
            )
        )


def serialised_bytes(raw: Json) -> int:
    return len(
        json.dumps(raw, separators=(",", ":"), ensure_ascii=False).encode(
            "utf-8", "surrogatepass"
        )
    )


class _Reader:
    def __init__(
        self, raw: Mapping[str, Json], path: str, keys: tuple[str, ...]
    ) -> None:
        self.raw = raw
        self.path = path
        for key in keys:
            if key not in raw:
                raise DocumentError(self.at(key), "This key is required.")
        unknown = sorted(set(raw) - set(keys))
        if unknown:
            raise DocumentError(self.at(unknown[0]), "Unknown key.")

    def at(self, key: str) -> str:
        return f"{self.path}.{key}"

    def number(self, key: str, bounds: tuple[float, float]) -> float:
        value = self.raw[key]
        if isinstance(value, bool) or not isinstance(value, int | float):
            raise DocumentError(self.at(key), "Must be a number.")
        try:
            number = float(value)
        except OverflowError:
            raise DocumentError(self.at(key), "Must be a finite number.") from None
        low, high = bounds
        if not math.isfinite(number) or number < low or number > high:
            raise DocumentError(self.at(key), f"Must be between {low:g} and {high:g}.")
        return number

    def choice[T: str](self, key: str, choices: tuple[T, ...]) -> T:
        value = self.raw[key]
        for choice in choices:
            if value == choice:
                return choice
        raise DocumentError(self.at(key), f"Must be one of {', '.join(choices)}.")

    def matching(self, key: str, pattern: re.Pattern[str], message: str) -> str:
        value = self.raw[key]
        if not isinstance(value, str) or not pattern.fullmatch(value):
            raise DocumentError(self.at(key), message)
        return value

    def identifier(self, key: str) -> str:
        return self.matching(
            key, ID_PATTERN, "Must be 1 to 36 letters, digits, - or _."
        )

    def colour(self, key: str) -> str:
        return self.matching(key, COLOUR_PATTERN, "Must be #rrggbb in lower case.")

    def photo_id(self, key: str) -> str | None:
        if self.raw[key] is None:
            return None
        return self.matching(key, UUID_PATTERN, "Must be a photo id or null.").lower()

    def text(self, key: str, longest: int) -> str:
        value = self.raw[key]
        if not isinstance(value, str) or len(value) > longest:
            raise DocumentError(self.at(key), f"Must be at most {longest} characters.")
        if "\x00" in value or SURROGATE.search(value):
            raise DocumentError(
                self.at(key), "Must be text without NUL or a lone surrogate."
            )
        return value

    def boolean(self, key: str) -> bool:
        value = self.raw[key]
        if not isinstance(value, bool):
            raise DocumentError(self.at(key), "Must be true or false.")
        return value

    def box(self) -> Box:
        return Box(
            x=self.number("x", POSITION),
            y=self.number("y", POSITION),
            w=self.number("w", LENGTH),
            h=self.number("h", LENGTH),
        )


def _object(value: Json, path: str) -> dict[str, Json]:
    if not isinstance(value, dict):
        raise DocumentError(path, "Must be an object.")
    return value


def _list(value: Json, path: str, fewest: int, most: int) -> list[Json]:
    if not isinstance(value, list):
        raise DocumentError(path, "Must be a list.")
    if len(value) < fewest or len(value) > most:
        raise DocumentError(path, f"Must have {fewest} to {most} entries.")
    return value


BOX_KEYS: Final = ("id", "kind", "x", "y", "w", "h")
PHOTO_KEYS: Final = (
    *BOX_KEYS,
    "photo_id",
    "fit",
    "focus_x",
    "focus_y",
    "zoom",
    "radius",
)
TEXT_KEYS: Final = (
    *BOX_KEYS,
    "text",
    "font",
    "size",
    "colour",
    "align",
    "bold",
    "italic",
)
PAGE_KEYS: Final = ("id", "background", "items")
DOCUMENT_KEYS: Final = ("version", "size", "margin", "gap", "pages")


def _item(raw: Json, path: str) -> Item:
    data = _object(raw, path)
    kind = data.get("kind")
    if kind == "photo":
        reader = _Reader(data, path, PHOTO_KEYS)
        return PhotoItem(
            id=reader.identifier("id"),
            box=reader.box(),
            photo_id=reader.photo_id("photo_id"),
            fit=reader.choice("fit", FITS),
            focus_x=reader.number("focus_x", FOCUS),
            focus_y=reader.number("focus_y", FOCUS),
            zoom=reader.number("zoom", ZOOM),
            radius=reader.number("radius", RADIUS),
        )
    if kind == "text":
        reader = _Reader(data, path, TEXT_KEYS)
        return TextItem(
            id=reader.identifier("id"),
            box=reader.box(),
            text=reader.text("text", MAX_TEXT),
            font=reader.choice("font", FONTS),
            size=reader.number("size", TEXT_SIZE),
            colour=reader.colour("colour"),
            align=reader.choice("align", ALIGNS),
            bold=reader.boolean("bold"),
            italic=reader.boolean("italic"),
        )
    raise DocumentError(f"{path}.kind", "Must be photo or text.")


def _page(raw: Json, path: str) -> Page:
    reader = _Reader(_object(raw, path), path, PAGE_KEYS)
    page_id = reader.identifier("id")
    background = reader.colour("background")
    raw_items = _list(reader.raw["items"], reader.at("items"), 0, MAX_ITEMS)
    items = tuple(
        _item(item, f"{path}.items.{index}") for index, item in enumerate(raw_items)
    )
    return Page(id=page_id, background=background, items=items)


def _unique_ids(pages: tuple[Page, ...], path: str) -> None:
    seen: set[str] = set()
    for page_index, page in enumerate(pages):
        if page.id in seen:
            raise DocumentError(
                f"{path}.{page_index}.id", "Another page or item has this id."
            )
        seen.add(page.id)
        for item_index, item in enumerate(page.items):
            if item.id in seen:
                raise DocumentError(
                    f"{path}.{page_index}.items.{item_index}.id",
                    "Another page or item has this id.",
                )
            seen.add(item.id)


def _version(reader: _Reader) -> None:
    value = reader.raw["version"]
    if (
        isinstance(value, bool)
        or not isinstance(value, int | float)
        or value != VERSION
    ):
        raise DocumentError(reader.at("version"), f"Must be {VERSION}.")


def parse_document(raw: Json, path: str = "document") -> Document:
    data = _object(raw, path)
    if serialised_bytes(data) > MAX_DOCUMENT_BYTES:
        raise DocumentError(path, "The document is over 512 KB.", "too_large")
    reader = _Reader(data, path, DOCUMENT_KEYS)
    _version(reader)
    size = reader.choice("size", SIZES)
    margin = reader.number("margin", MARGIN)
    gap = reader.number("gap", GAP)
    raw_pages = _list(reader.raw["pages"], reader.at("pages"), 1, MAX_PAGES)
    pages = tuple(
        _page(page, f"{path}.pages.{index}") for index, page in enumerate(raw_pages)
    )
    _unique_ids(pages, reader.at("pages"))
    return Document(size=size, margin=margin, gap=gap, pages=pages)


def _number(value: float) -> int | float:
    return int(value) if value.is_integer() else value


def _box_json(item: Item) -> dict[str, Json]:
    return {
        "id": item.id,
        "kind": item.kind,
        "x": _number(item.box.x),
        "y": _number(item.box.y),
        "w": _number(item.box.w),
        "h": _number(item.box.h),
    }


def item_to_json(item: Item) -> dict[str, Json]:
    if isinstance(item, PhotoItem):
        return {
            **_box_json(item),
            "photo_id": item.photo_id,
            "fit": item.fit,
            "focus_x": _number(item.focus_x),
            "focus_y": _number(item.focus_y),
            "zoom": _number(item.zoom),
            "radius": _number(item.radius),
        }
    return {
        **_box_json(item),
        "text": item.text,
        "font": item.font,
        "size": _number(item.size),
        "colour": item.colour,
        "align": item.align,
        "bold": item.bold,
        "italic": item.italic,
    }


def page_to_json(page: Page) -> dict[str, Json]:
    return {
        "id": page.id,
        "background": page.background,
        "items": [item_to_json(item) for item in page.items],
    }


def document_to_json(document: Document) -> dict[str, Json]:
    return {
        "version": VERSION,
        "size": document.size,
        "margin": _number(document.margin),
        "gap": _number(document.gap),
        "pages": [page_to_json(page) for page in document.pages],
    }
