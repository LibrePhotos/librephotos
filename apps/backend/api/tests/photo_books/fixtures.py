from __future__ import annotations

import io
import os
import shutil
import tempfile
from typing import Any

import numpy as np
import PIL.Image
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from api.models import Photo, User
from api.tests.utils import create_test_file, create_test_photo, create_test_user


def jpeg(size: tuple[int, int] = (64, 48), orientation: int | None = None) -> bytes:
    pixels = np.zeros((size[1], size[0], 3), dtype=np.uint8)
    pixels[:, : size[0] // 2] = (220, 40, 40)
    pixels[:, size[0] // 2 :] = (40, 40, 220)
    image = PIL.Image.fromarray(pixels)
    buffer = io.BytesIO()
    exif = PIL.Image.Exif()
    if orientation is not None:
        exif[0x0112] = orientation
    image.save(buffer, "JPEG", quality=95, exif=exif.tobytes())
    return buffer.getvalue()


def picture(fmt: str, size: tuple[int, int] = (64, 48)) -> bytes:
    pixels = np.full((size[1], size[0], 3), (30, 160, 90), dtype=np.uint8)
    buffer = io.BytesIO()
    PIL.Image.fromarray(pixels).save(buffer, fmt)
    return buffer.getvalue()


def photo_item(item_id: str, photo_id: str | None) -> dict[str, Any]:
    return {
        "id": item_id,
        "kind": "photo",
        "x": 0,
        "y": 0,
        "w": 100,
        "h": 80,
        "photo_id": photo_id,
        "fit": "fill",
        "focus_x": 0.5,
        "focus_y": 0.5,
        "zoom": 1,
        "radius": 0,
    }


def text_item(item_id: str) -> dict[str, Any]:
    return {
        "id": item_id,
        "kind": "text",
        "x": 10,
        "y": 10,
        "w": 100,
        "h": 12,
        "text": "Summer",
        "font": "serif",
        "size": 24,
        "colour": "#202020",
        "align": "left",
        "bold": False,
        "italic": False,
    }


def book_document(*pages: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "version": 1,
        "size": "a4-landscape",
        "margin": 12,
        "gap": 4,
        "pages": [
            {"id": f"p{index}", "background": "#ffffff", "items": items}
            for index, items in enumerate(pages or ([],))
        ],
    }


class PhotoBookTestCase(TestCase):
    def setUp(self) -> None:
        super().setUp()
        self.library = tempfile.mkdtemp(prefix="photo-book-library-")
        self.media = tempfile.mkdtemp(prefix="photo-book-media-")
        self.addCleanup(shutil.rmtree, self.library, True)
        self.addCleanup(shutil.rmtree, self.media, True)
        overridden = override_settings(MEDIA_ROOT=self.media, SERVE_FRONTEND=True)
        overridden.enable()
        self.addCleanup(overridden.disable)
        self.user = create_test_user(scan_directory=self.library)
        self.other = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def photo_file(
        self,
        content: bytes,
        extension: str = ".jpg",
        owner: User | None = None,
        **fields: Any,
    ) -> Photo:
        path = os.path.join(self.library, f"{os.urandom(6).hex()}{extension}")
        main_file = create_test_file(path, owner or self.user, content + os.urandom(16))
        return create_test_photo(
            owner=owner or self.user, main_file=main_file, **fields
        )

    def create(self, document: dict[str, Any], title: str = "Norway") -> Any:
        return self.client.post(
            "/api/photo-books/", {"title": title, "document": document}, format="json"
        )

    def save(
        self, book: dict[str, Any], document: dict[str, Any], **fields: Any
    ) -> Any:
        body = {
            "title": book["title"],
            "document": document,
            "base_version": book["version"],
            **fields,
        }
        return self.client.put(f"/api/photo-books/{book['id']}/", body, format="json")


def error(response: Any) -> dict[str, Any]:
    errors: list[dict[str, Any]] = response.json()["errors"]
    return errors[0]
