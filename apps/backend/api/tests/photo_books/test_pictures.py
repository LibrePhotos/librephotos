from __future__ import annotations

import io
import os
import unittest
from typing import Any

import PIL.Image
import PIL.ImageOps
from django.test import override_settings

from api.editing.files import rendition_path
from api.models import Photo, PhotoEdit
from api.tests.editing.test_raw_source import HEIGHT as CARD_HEIGHT
from api.tests.editing.test_raw_source import WIDTH as CARD_WIDTH
from api.tests.editing.test_raw_source import dng_bytes
from api.tests.metadata.exiftool_harness import heic_encoder
from api.tests.photo_books.fixtures import PhotoBookTestCase, jpeg, picture


def body(response: Any) -> bytes:
    if hasattr(response, "streaming_content"):
        return b"".join(response.streaming_content)
    content: bytes = response.content
    return content


def drawn(content: bytes) -> PIL.Image.Image:
    image = PIL.Image.open(io.BytesIO(content))
    image.load()
    return image


class PhotoBookPictureTest(PhotoBookTestCase):
    def picture(self, photo: Photo) -> Any:
        return self.client.get(f"/api/photo-books/pictures/{photo.pk}/")

    def test_a_jpeg_is_its_original(self):
        content = jpeg((64, 48), orientation=6)
        photo = self.photo_file(content)
        response = self.picture(photo)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "image/jpeg")
        self.assertEqual(response["Cache-Control"], "private, no-cache")
        content = body(response)
        with open(photo.main_file.path, "rb") as original:
            self.assertEqual(content, original.read())
        upright = PIL.ImageOps.exif_transpose(drawn(content))
        self.assertEqual(upright.size, (48, 64))

    def test_png_and_webp_are_their_originals(self):
        for fmt, extension, mime in (
            ("PNG", ".png", "image/png"),
            ("WEBP", ".webp", "image/webp"),
        ):
            with self.subTest(fmt):
                response = self.picture(self.photo_file(picture(fmt), extension))
                self.assertEqual(response["Content-Type"], mime)

    def test_a_photo_the_user_turned_is_turned_into_a_jpeg(self):
        photo = self.photo_file(jpeg((64, 48)), local_orientation=6)
        response = self.picture(photo)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "image/jpeg")
        image = drawn(body(response))
        self.assertEqual(image.size, (48, 64))
        self.assertGreater(image.getpixel((24, 2))[2], 150)
        self.assertGreater(image.getpixel((24, 61))[0], 150)

    def test_a_tiff_becomes_a_full_size_jpeg(self):
        response = self.picture(self.photo_file(picture("TIFF", (90, 60)), ".tif"))
        self.assertEqual(response["Content-Type"], "image/jpeg")
        image = drawn(body(response))
        self.assertEqual((image.format, image.size), ("JPEG", (90, 60)))

    def test_a_heic_becomes_a_full_size_jpeg(self):
        if not heic_encoder():
            raise unittest.SkipTest("this pillow-heif build has no HEVC encoder")
        response = self.picture(self.photo_file(picture("HEIF", (96, 64)), ".heic"))
        self.assertEqual(response.status_code, 200)
        image = drawn(body(response))
        self.assertEqual((image.format, image.size), ("JPEG", (96, 64)))

    def test_a_raw_file_is_developed_at_full_size(self):
        response = self.picture(self.photo_file(dng_bytes(orientation=6), ".dng"))
        self.assertEqual(response.status_code, 200)
        image = drawn(body(response))
        self.assertEqual(
            (image.format, image.size), ("JPEG", (CARD_HEIGHT, CARD_WIDTH))
        )

    def test_an_edited_photo_is_its_edited_picture(self):
        photo = self.photo_file(jpeg((64, 48)))
        PhotoEdit.objects.create(
            photo=photo,
            version=2,
            rendition=PhotoEdit.Rendition.READY,
            width=30,
            height=20,
        )
        target = rendition_path(photo.image_hash)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        PIL.Image.new("RGB", (30, 20), (1, 2, 3)).save(target, "JPEG")
        response = self.picture(photo)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(drawn(body(response)).size, (30, 20))
        entry = self.client.post(
            "/api/photo-books/photos/", {"photo_ids": [str(photo.pk)]}, format="json"
        ).json()["photos"][str(photo.pk)]
        self.assertEqual((entry["width"], entry["height"]), (30, 20))
        asked = self.client.get(f"/api/photo-books/pictures/{photo.pk}/?original=1")
        self.assertEqual(drawn(body(asked)).size, (30, 20))

    def test_behind_the_proxy_nginx_sends_the_original(self):
        photo = self.photo_file(jpeg())
        with override_settings(SERVE_FRONTEND=False, PHOTOS=self.library):
            response = self.picture(photo)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response["X-Accel-Redirect"].startswith("/original"))
        self.assertEqual(response["Cache-Control"], "private, no-cache")

    def test_only_the_owners_photos_and_never_a_video(self):
        theirs = self.photo_file(jpeg(), owner=self.other)
        video = self.photo_file(b"video", ".mp4", video=True)
        missing = self.photo_file(picture("TIFF"), ".tif")
        os.remove(missing.main_file.path)
        for photo in (theirs, video, missing):
            with self.subTest(str(photo.pk)):
                self.assertEqual(self.picture(photo).status_code, 404)

    def test_a_signed_out_request_is_refused(self):
        photo = self.photo_file(jpeg())
        self.client.force_authenticate(None)
        self.assertIn(self.picture(photo).status_code, (401, 403))
