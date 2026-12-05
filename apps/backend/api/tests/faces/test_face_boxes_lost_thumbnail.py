from __future__ import annotations

import os
import shutil
import tempfile
from unittest.mock import patch

from django.test import TestCase, override_settings

from api.editing.recipe import recipe_from_json
from api.editing.renditions import save_edit
from api.metadata.photo_writer import rotate_photo
from api.models import Face, File, Photo
from api.runtime import binaries
from api.tests.faces.face_race_support import FaceBox, FaceRaceTestCase, Size, box_of
from api.tests.utils import (
    create_test_face,
    create_test_file,
    create_test_photo,
    create_test_user,
)
from api.thumbnails import render
from api.thumbnails.face_boxes import FACE_BOX_FIELDS

TURNS = (
    {"angle": -90},
    {"angle": 90},
    {"angle": 180},
    {"angle": 0, "flip_horizontal": True},
    {"angle": -90, "flip_horizontal": True},
)
CROPPED = {
    "version": 1,
    "geometry": {"crop": {"cx": 0.5, "cy": 0.5, "w": 0.8, "h": 0.8}},
}
BRIGHTER = {"version": 1, "light": {"exposure": 0.2}}


class LostThumbnailOfALargePhotoTest(FaceRaceTestCase):
    size = (2400, 1600)
    first_face = (240, 1040, 720, 560)

    def the_box(self) -> FaceBox:
        (face,) = self.faces()
        return box_of(face)

    def test_the_faces_of_a_turned_photo_stay_when_its_thumbnail_is_made_again(self):
        for turn in TURNS:
            for make in (render.generate_thumbnail, render.regenerate_thumbnails):
                with self.subTest(turn=turn, make=make.__name__):
                    Face.objects.all().delete()
                    rotate_photo(self.fresh(), **turn)
                    self.scan_faces()
                    self.assert_one_face_of_the_picture()
                    before = self.the_box()
                    self.lose_the_thumbnail()

                    make(self.fresh().thumbnail)

                    self.assertEqual(before, self.the_box())
                    self.assert_one_face_of_the_picture()

    def test_faces_turn_when_the_thumbnail_was_lost_before_the_turn(self):
        self.scan_faces()
        for turn in TURNS:
            with self.subTest(turn=turn):
                self.lose_the_thumbnail()

                rotate_photo(self.fresh(), **turn)

                self.assert_one_face_of_the_picture()

    def test_an_edit_made_without_the_old_thumbnail_moves_no_box(self):
        for recipe in (CROPPED, BRIGHTER):
            for turned_first in (False, True):
                with self.subTest(recipe=recipe, turned_first=turned_first):
                    Face.objects.all().delete()
                    save_edit(self.fresh(), recipe_from_json({"version": 1}), [], -1)
                    rotate_photo(self.fresh(), angle=-90)
                    self.scan_faces()
                    before = self.the_box()
                    self.lose_the_thumbnail()
                    if turned_first:
                        self.turn_unrendered()

                    save_edit(self.fresh(), recipe_from_json(recipe), [], -1)

                    self.assertEqual(before, self.the_box())
                    self.assertIsNone(self.fresh().thumbnail.unrendered_turn)

    def turn_unrendered(self) -> None:
        with patch("api.thumbnails.render.rotate_thumbnails", side_effect=OSError):
            rotate_photo(self.fresh(), angle=-90)


class LostThumbnailOfAVideoTest(TestCase):
    def setUp(self) -> None:
        self.media_root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.media_root, True)
        override = override_settings(
            MEDIA_ROOT=self.media_root, FEATURE_VIDEO_PREVIEWS=False
        )
        override.enable()
        self.addCleanup(override.disable)
        self.user = create_test_user()

    def video(self, size: Size) -> Photo:
        path = os.path.join(self.media_root, f"{size[0]}.mp4")
        source = f"testsrc=size={size[0]}x{size[1]}:rate=5:duration=0.2"
        command = ["-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", source]
        command += ["-pix_fmt", "yuv420p", path]
        binaries.run_tool("ffmpeg", command, timeout=120)
        file = create_test_file(path, self.user, type=File.VIDEO)
        return create_test_photo(owner=self.user, video=True, main_file=file)

    def test_its_faces_stay_when_its_thumbnail_is_made_again(self) -> None:
        for size in ((1080, 1920), (3840, 2160), (640, 360)):
            photo = self.video(size)
            render.generate_thumbnail(photo.thumbnail)
            face = create_test_face(
                photo=photo, **dict(zip(FACE_BOX_FIELDS, (500, 900, 300, 700)))
            )
            before = box_of(face)
            for make in (render.generate_thumbnail, render.regenerate_thumbnails):
                with self.subTest(size=size, make=make.__name__):
                    os.remove(photo.thumbnail.thumbnail_big.path)

                    make(photo.thumbnail)

                    self.assertEqual(size, render.big_thumbnail_size(photo.image_hash))
                    face.refresh_from_db(fields=FACE_BOX_FIELDS)
                    self.assertEqual(before, box_of(face))
