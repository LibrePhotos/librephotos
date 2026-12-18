from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Final

from api.movies.document import Json, parse_document
from api.movies.timeline import FPS, SAMPLE_RATE, build

GOLDEN_PATH: Final = Path(__file__).parent / "testdata" / "timeline_goldens.json"
FORMAT: Final = 1
PHOTO_ID: Final = "4f1c2d3e-0000-4000-8000-000000000001"


def _video(
    clip_id: str,
    start: float,
    end: float,
    speed: float = 1,
    dissolve: float = 0,
) -> dict[str, Json]:
    return {
        "id": clip_id,
        "photo_id": PHOTO_ID,
        "kind": "video",
        "start": start,
        "end": end,
        "speed": speed,
        "volume": 1,
        "fit": "fit",
        "dissolve": dissolve,
    }


def _photo(clip_id: str, duration: float, dissolve: float = 0) -> dict[str, Json]:
    return {
        "id": clip_id,
        "photo_id": PHOTO_ID,
        "kind": "photo",
        "duration": duration,
        "fit": "fill",
        "dissolve": dissolve,
    }


def _title(
    title_id: str, clip_id: str, offset: float, duration: float
) -> dict[str, Json]:
    return {
        "id": title_id,
        "clip_id": clip_id,
        "offset": offset,
        "duration": duration,
        "text": "Title",
        "size": "medium",
        "position": "center",
    }


def _document(
    clips: list[dict[str, Json]], titles: list[dict[str, Json]] | None = None
) -> dict[str, Json]:
    clip_list: list[Json] = list(clips)
    title_list: list[Json] = list(titles or [])
    return {
        "version": 1,
        "aspect": "16:9",
        "clips": clip_list,
        "titles": title_list,
        "music": None,
    }


def _cases() -> list[tuple[str, dict[str, Json]]]:
    return [
        ("empty", _document([])),
        ("one photo", _document([_photo("a", 3)])),
        ("one video", _document([_video("a", 1.5, 6)])),
        (
            "two clips, a dissolve",
            _document([_video("a", 1.5, 6, dissolve=0.5), _photo("b", 3)]),
        ),
        (
            "dissolve on the last clip is ignored",
            _document([_photo("a", 2), _photo("b", 2, dissolve=1)]),
        ),
        (
            "dissolve longer than half the clip",
            _document([_photo("a", 1, dissolve=2), _photo("b", 4)]),
        ),
        (
            "dissolve longer than half the next clip",
            _document([_photo("a", 4, dissolve=2), _photo("b", 1)]),
        ),
        (
            "speed",
            _document(
                [
                    _video("a", 0, 4, speed=2, dissolve=0.5),
                    _video("b", 2, 3.5, speed=0.5, dissolve=0.25),
                    _video("c", 0, 3, speed=1.5),
                ]
            ),
        ),
        (
            "shortest video",
            _document([_video("a", 0, 0.1, speed=2), _photo("b", 0.5)]),
        ),
        (
            "titles",
            _document(
                [_photo("a", 3, dissolve=1), _photo("b", 3)],
                [_title("t1", "a", 0.5, 2), _title("t2", "b", 1, 1.5)],
            ),
        ),
        (
            "title cut at the end",
            _document([_photo("a", 2)], [_title("t1", "a", 1, 5)]),
        ),
        (
            "title after the end is not shown",
            _document([_photo("a", 2)], [_title("t1", "a", 2.5, 1)]),
        ),
        (
            "title of a middle clip moves with it",
            _document(
                [
                    _photo("a", 2.4, dissolve=0.7),
                    _photo("b", 1.7, dissolve=0.3),
                    _photo("c", 2),
                ],
                [_title("t1", "b", 0.2, 3)],
            ),
        ),
        (
            "frames round half up",
            _document([_photo("a", 0.55), _video("b", 0.01, 0.2), _photo("c", 1.05)]),
        ),
    ]


def _r(value: float) -> float:
    return round(float(value), 9) + 0.0


def case(name: str, raw: dict[str, Json]) -> dict[str, Json]:
    timeline = build(parse_document(raw))
    count = len(timeline.lengths)
    return {
        "name": name,
        "document": raw,
        "lengths": [_r(v) for v in timeline.lengths],
        "mixes": [_r(v) for v in timeline.mixes],
        "begins": [_r(v) for v in timeline.begins],
        "total": _r(timeline.total),
        "frames": timeline.frame_count,
        "samples": timeline.sample_count,
        "clip_frames": [list(timeline.clip_frames(i)) for i in range(count)],
        "titles": [
            {"id": span.title_id, "start": _r(span.start), "end": _r(span.end)}
            for span in timeline.titles
        ],
    }


def generate() -> dict[str, Json]:
    cases: list[Json] = [case(name, raw) for name, raw in _cases()]
    return {
        "format": FORMAT,
        "fps": FPS,
        "sample_rate": SAMPLE_RATE,
        "cases": cases,
    }


def golden_text(data: dict[str, Json]) -> str:
    lines = ["{"]
    keys = list(data)
    for index, key in enumerate(keys):
        value = data[key]
        comma = "," if index < len(keys) - 1 else ""
        if isinstance(value, list):
            lines.append(f"  {json.dumps(key)}: [")
            for item_index, item in enumerate(value):
                item_comma = "," if item_index < len(value) - 1 else ""
                lines.append(
                    f"    {json.dumps(item, separators=(',', ':'))}{item_comma}"
                )
            lines.append(f"  ]{comma}")
        else:
            lines.append(f"  {json.dumps(key)}: {json.dumps(value)}{comma}")
    lines.append("}")
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="The movie timeline goldens.")
    parser.add_argument("--write", action="store_true", help="rewrite the golden file")
    args = parser.parse_args(argv)
    text = golden_text(generate())
    if args.write:
        GOLDEN_PATH.parent.mkdir(parents=True, exist_ok=True)
        GOLDEN_PATH.write_text(text, encoding="utf-8", newline="\n")
        return 0
    if not GOLDEN_PATH.exists() or GOLDEN_PATH.read_text(encoding="utf-8") != text:
        sys.stderr.write(f"{GOLDEN_PATH} is stale; run with --write\n")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
