from __future__ import annotations

import io
import json
from contextlib import redirect_stderr
from typing import Any

from django.test import SimpleTestCase

from api.movies import goldens
from api.movies.document import (
    DocumentError,
    document_to_json,
    parse_document,
)
from api.movies.timeline import build, checked_timeline, frame_at, sample_at

PHOTO = "4f1c2d3e-0000-4000-8000-000000000001"


def video(clip_id: str = "c1", **fields: Any) -> dict[str, Any]:
    clip = {
        "id": clip_id,
        "photo_id": PHOTO,
        "kind": "video",
        "start": 0,
        "end": 4,
        "speed": 1,
        "volume": 1,
        "fit": "fit",
        "dissolve": 0,
    }
    clip.update(fields)
    return clip


def photo(clip_id: str = "p1", **fields: Any) -> dict[str, Any]:
    clip = {
        "id": clip_id,
        "photo_id": PHOTO,
        "kind": "photo",
        "duration": 3,
        "fit": "fill",
        "dissolve": 0,
    }
    clip.update(fields)
    return clip


def document(clips: list[dict[str, Any]], **fields: Any) -> dict[str, Any]:
    raw: dict[str, Any] = {"version": 1, "aspect": "16:9", "clips": clips}
    raw.update(fields)
    return raw


class GoldenTest(SimpleTestCase):
    def test_the_golden_file_is_current(self):
        with redirect_stderr(io.StringIO()):
            self.assertEqual(
                goldens.main([]), 0, "run python -m api.movies.goldens --write"
            )

    def test_every_golden_case_matches_the_timeline(self):
        data = json.loads(goldens.GOLDEN_PATH.read_text(encoding="utf-8"))
        self.assertGreaterEqual(len(data["cases"]), 10)
        for case in data["cases"]:
            self.assertEqual(goldens.case(case["name"], case["document"]), case)


class TimelineTest(SimpleTestCase):
    def test_a_dissolve_overlaps_two_clips(self):
        timeline = build(parse_document(document([video(dissolve=1), photo()])))
        self.assertEqual(timeline.total, 6.0)
        self.assertEqual(timeline.begins, (0.0, 3.0))
        self.assertEqual(timeline.frame_count, 180)
        self.assertEqual(timeline.sample_count, 288000)

    def test_speed_shortens_a_clip(self):
        timeline = build(parse_document(document([video(speed=2)])))
        self.assertEqual(timeline.total, 2.0)

    def test_rounding_is_half_up(self):
        self.assertEqual(frame_at(0.05), 2)
        self.assertEqual(sample_at(1 / 96000), 1)

    def test_a_movie_over_an_hour_is_refused(self):
        clips = [photo(f"p{i}", duration=30) for i in range(121)]
        with self.assertRaises(DocumentError) as raised:
            checked_timeline(parse_document(document(clips)))
        self.assertEqual(raised.exception.code, "too_long")


class ParseDocumentTest(SimpleTestCase):
    def assertRefused(
        self, raw: Any, field: str, code: str = "invalid_document"
    ) -> None:
        with self.assertRaises(DocumentError) as raised:
            parse_document(raw)
        self.assertEqual(raised.exception.field, field)
        self.assertEqual(raised.exception.code, code)

    def test_a_round_trip_keeps_the_document(self):
        raw = document(
            [video(dissolve=0.5), photo()],
            titles=[
                {
                    "id": "t1",
                    "clip_id": "c1",
                    "offset": 0.5,
                    "duration": 2,
                    "text": "Summer",
                    "size": "large",
                    "position": "bottom",
                }
            ],
            music={"volume": 0.8, "start": 1, "fade_out": False},
        )
        self.assertEqual(document_to_json(parse_document(raw)), raw)

    def test_defaults_fill_optional_keys(self):
        parsed = parse_document(
            {
                "version": 1,
                "aspect": "1:1",
                "clips": [
                    {
                        "id": "a",
                        "photo_id": PHOTO,
                        "kind": "video",
                        "start": 0,
                        "end": 2,
                    }
                ],
            }
        )
        self.assertEqual(parsed.frame_size, (1080, 1080))
        self.assertEqual(parsed.titles, ())
        self.assertIsNone(parsed.music)

    def test_malformed_documents_name_the_field(self):
        self.assertRefused([], "document")
        self.assertRefused(document([video()], extra=1), "document.extra")
        self.assertRefused(document([video(speed=3)]), "document.clips.0.speed")
        self.assertRefused(document([video(end=0)]), "document.clips.0.end")
        self.assertRefused(
            document([video(start=float("nan"))]), "document.clips.0.start"
        )
        self.assertRefused(document([video(), video()]), "document.clips.1.id")
        self.assertRefused(document([video(id="a b")]), "document.clips.0.id")
        self.assertRefused(
            document([video(photo_id="nope")]), "document.clips.0.photo_id"
        )
        self.assertRefused(document([photo(duration=31)]), "document.clips.0.duration")
        self.assertRefused(document([video(kind="gif")]), "document.clips.0.kind")
        self.assertRefused(document([video()], aspect="21:9"), "document.aspect")
        self.assertRefused(document([video()], version=2), "document.version")
        self.assertRefused(
            document(
                [video()],
                titles=[
                    {
                        "id": "t",
                        "clip_id": "zz",
                        "offset": 0,
                        "duration": 1,
                        "text": "x",
                        "size": "small",
                        "position": "top",
                    }
                ],
            ),
            "document.titles.0.clip_id",
        )

    def test_a_huge_document_is_too_large(self):
        clips = [video(f"c{i}") for i in range(200)]
        raw = document(clips, padding="x" * 300_000)
        with self.assertRaises(DocumentError) as raised:
            parse_document(raw)
        self.assertEqual(raised.exception.code, "too_large")
