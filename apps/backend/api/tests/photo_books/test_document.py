from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from django.test import SimpleTestCase

from api.photo_books.document import (
    MAX_DOCUMENT_BYTES,
    DocumentError,
    document_to_json,
    parse_document,
)

GOLDEN_PATH = (
    Path(__file__).resolve().parents[2]
    / "photo_books"
    / "testdata"
    / "document_goldens.json"
)
PHOTO = "4f1c2d3e-0000-4000-8000-000000000001"


def goldens() -> dict[str, Any]:
    loaded: dict[str, Any] = json.loads(GOLDEN_PATH.read_text(encoding="utf-8"))
    return loaded


def photo(item_id: str = "i1", **fields: Any) -> dict[str, Any]:
    return {
        "id": item_id,
        "kind": "photo",
        "x": 0,
        "y": 0,
        "w": 100,
        "h": 80,
        "photo_id": PHOTO,
        "fit": "fill",
        "focus_x": 0.5,
        "focus_y": 0.5,
        "zoom": 1,
        "radius": 0,
        **fields,
    }


def document(*items: dict[str, Any]) -> dict[str, Any]:
    return {
        "version": 1,
        "size": "square-21",
        "margin": 12,
        "gap": 4,
        "pages": [{"id": "p1", "background": "#ffffff", "items": list(items)}],
    }


class GoldenDocumentTest(SimpleTestCase):
    def test_every_valid_golden_is_accepted_and_kept_as_it_is(self):
        cases = goldens()["valid"]
        self.assertGreaterEqual(len(cases), 10)
        for case in cases:
            with self.subTest(case["name"]):
                raw = case["document"]
                parsed = parse_document(raw)
                kept = document_to_json(parsed)
                for page in raw["pages"]:
                    for item in page["items"]:
                        if isinstance(item.get("photo_id"), str):
                            item["photo_id"] = item["photo_id"].lower()
                self.assertEqual(kept, raw)

    def test_every_invalid_golden_is_refused_naming_its_field(self):
        cases = goldens()["invalid"]
        self.assertGreaterEqual(len(cases), 30)
        for case in cases:
            with self.subTest(case["name"]):
                with self.assertRaises(DocumentError) as raised:
                    parse_document(case["document"])
                self.assertEqual(raised.exception.field, case["field"])
                self.assertEqual(raised.exception.code, case["code"])


class DocumentTest(SimpleTestCase):
    def test_a_document_over_512_kib_is_too_large(self):
        text = {
            "id": "t",
            "kind": "text",
            "x": 0,
            "y": 0,
            "w": 10,
            "h": 10,
            "text": "x" * 2000,
            "font": "sans",
            "size": 12,
            "colour": "#000000",
            "align": "left",
            "bold": False,
            "italic": False,
        }
        pages = [
            {
                "id": f"p{page}",
                "background": "#ffffff",
                "items": [{**text, "id": f"t{page}-{n}"} for n in range(40)],
            }
            for page in range(7)
        ]
        raw = {**document(), "pages": pages}
        with self.assertRaises(DocumentError) as raised:
            parse_document(raw)
        self.assertEqual(raised.exception.code, "too_large")
        self.assertGreater(len(json.dumps(raw)), MAX_DOCUMENT_BYTES)

    def test_photo_ids_are_the_used_photos_once_in_reading_order(self):
        other = "4f1c2d3e-0000-4000-8000-000000000002"
        parsed = parse_document(
            document(
                photo("a", photo_id=other),
                photo("b"),
                photo("c", photo_id=other),
                photo("d", photo_id=None),
            )
        )
        self.assertEqual(parsed.photo_ids(), [other, PHOTO])

    def test_a_float_version_of_one_is_version_one(self):
        parsed = parse_document({**document(), "version": 1.0})
        self.assertEqual(document_to_json(parsed)["version"], 1)

    def test_infinity_is_not_a_number(self):
        with self.assertRaises(DocumentError) as raised:
            parse_document(document(photo(x=float("inf"))))
        self.assertEqual(raised.exception.field, "document.pages.0.items.0.x")

    def test_a_huge_integer_is_refused_as_a_number(self):
        with self.assertRaises(DocumentError) as raised:
            parse_document(document(photo(x=10**400)))
        self.assertEqual(raised.exception.field, "document.pages.0.items.0.x")

    def test_a_lone_surrogate_or_nul_in_a_text_is_refused(self):
        def text(value: str) -> dict[str, Any]:
            return {
                "id": "t1",
                "kind": "text",
                "x": 0,
                "y": 0,
                "w": 100,
                "h": 10,
                "text": value,
                "font": "sans",
                "size": 12,
                "colour": "#202020",
                "align": "left",
                "bold": False,
                "italic": False,
            }

        for value in ("a\ud83d", "a\x00b"):
            with self.assertRaises(DocumentError) as raised:
                parse_document(document(text(value)))
            self.assertEqual(raised.exception.field, "document.pages.0.items.0.text")
        parsed = parse_document(document(text("a\U0001f600")))
        self.assertEqual(
            document_to_json(parsed)["pages"][0]["items"][0]["text"], "a\U0001f600"
        )
