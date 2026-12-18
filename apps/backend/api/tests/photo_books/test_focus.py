from __future__ import annotations

import os

import PIL.Image
from django.db import connection
from django.test.utils import CaptureQueriesContext

from api.models import Photo
from api.tests.photo_books.fixtures import PhotoBookTestCase, jpeg
from api.tests.utils import create_test_face, create_test_person


class PhotoBookFocusTest(PhotoBookTestCase):
    def thumbnail(self, photo: Photo, size: tuple[int, int]) -> None:
        folder = os.path.join(self.media, "thumbnails_big")
        os.makedirs(folder, exist_ok=True)
        PIL.Image.new("RGB", size).save(
            os.path.join(folder, f"{photo.image_hash}.webp"), "WEBP"
        )

    def face(self, photo: Photo, box: tuple[int, int, int, int], **fields) -> None:
        left, top, right, bottom = box
        create_test_face(
            photo=photo,
            location_left=left,
            location_top=top,
            location_right=right,
            location_bottom=bottom,
            **fields,
        )

    def focus_of(self, *photos: Photo) -> dict[str, object]:
        response = self.client.post(
            "/api/photo-books/photos/",
            {"photo_ids": [str(photo.pk) for photo in photos]},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        return {key: entry["focus"] for key, entry in response.json()["photos"].items()}

    def test_the_focus_is_the_centre_of_the_photos_faces(self):
        photo = self.photo_file(jpeg(), width=4000, height=3000)
        self.thumbnail(photo, (400, 300))
        self.face(photo, (40, 30, 80, 90))
        self.face(photo, (200, 60, 240, 120))
        self.face(photo, (300, 10, 390, 290), deleted=True)
        plain = self.photo_file(jpeg(), width=4000, height=3000)
        self.thumbnail(plain, (400, 300))
        focus = self.focus_of(photo, plain)
        self.assertEqual(focus[str(photo.pk)], {"x": 0.35, "y": 0.25})
        self.assertIsNone(focus[str(plain.pk)])

    def test_a_turned_photo_is_measured_upright_on_its_big_thumbnail(self):
        photo = self.photo_file(jpeg(orientation=6), width=4000, height=3000)
        self.thumbnail(photo, (300, 400))
        self.face(photo, (120, 20, 180, 100))
        self.assertEqual(self.focus_of(photo)[str(photo.pk)], {"x": 0.5, "y": 0.15})

    def test_the_face_of_a_hidden_person_still_keeps_the_head_in_the_crop(self):
        photo = self.photo_file(jpeg(), width=4000, height=3000)
        self.thumbnail(photo, (400, 300))
        hidden = create_test_person(cluster_owner=self.user, hidden=True)
        self.face(photo, (100, 30, 140, 90), person=hidden)
        self.assertEqual(self.focus_of(photo)[str(photo.pk)], {"x": 0.3, "y": 0.2})

    def test_without_a_big_thumbnail_there_is_no_focus(self):
        photo = self.photo_file(jpeg(), width=4000, height=3000)
        self.face(photo, (100, 30, 140, 90))
        self.assertIsNone(self.focus_of(photo)[str(photo.pk)])

    def test_a_face_outside_the_picture_is_left_out(self):
        photo = self.photo_file(jpeg(), width=4000, height=3000)
        self.thumbnail(photo, (400, 300))
        self.face(photo, (500, 400, 600, 500))
        self.assertIsNone(self.focus_of(photo)[str(photo.pk)])

    def test_the_focus_takes_the_same_queries_for_many_photos(self):
        def queries(count: int) -> int:
            photos = []
            for _ in range(count):
                photo = self.photo_file(jpeg(), width=4000, height=3000)
                self.thumbnail(photo, (400, 300))
                self.face(photo, (40, 30, 80, 90))
                photos.append(photo)
            with CaptureQueriesContext(connection) as captured:
                focus = self.focus_of(*photos)
            self.assertTrue(all(value is not None for value in focus.values()))
            return len(captured.captured_queries)

        self.assertEqual(queries(2), queries(12))
