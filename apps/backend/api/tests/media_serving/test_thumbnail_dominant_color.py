"""A grid tile's placeholder colour is read from a still thumbnail.

The colour came from a square thumbnail, which for a video is an mp4 clip PIL
cannot open, so no video ever got one. A rebuilt thumbnail -- Probe
Videos replacing a washed-out HDR one -- kept the colour of the old one.
"""

import os
import shutil
import tempfile
from unittest import mock

from django.test import TestCase, override_settings
from PIL import Image

from api.tests.photos.static_thumbnails import fake_clip
from api.tests.utils import create_test_photo, create_test_user
from api.thumbnails import render

RED = (200, 40, 20)
BLUE = (20, 40, 200)


class DominantColorTest(TestCase):
    def setUp(self):
        self.media_root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.media_root, ignore_errors=True)
        media = override_settings(MEDIA_ROOT=self.media_root)
        media.enable()
        self.addCleanup(media.disable)
        self.user = create_test_user()

    def _path(self, field_file):
        path = os.path.join(self.media_root, field_file.name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        return path

    def _still(self, field_file, color):
        self._save_still(self._path(field_file), color)

    @staticmethod
    def _save_still(path, color):
        Image.new("RGB", (64, 48), color).save(path, "WEBP", lossless=True)

    @staticmethod
    def _rgb(thumbnail):
        thumbnail.refresh_from_db()
        return tuple(int(c) for c in thumbnail.dominant_color[1:-1].split(", "))

    def test_a_video_gets_the_colour_of_its_big_thumbnail(self):
        thumbnail = create_test_photo(owner=self.user, video=True).thumbnail
        self._still(thumbnail.thumbnail_big, RED)
        # Not a picture: what a video's square thumbnails are to PIL.
        with open(self._path(thumbnail.square_thumbnail), "wb") as clip:
            clip.write(b"\x00\x00\x00\x18ftypmp42")

        render.calculate_dominant_color(thumbnail)

        self.assertEqual(RED, self._rgb(thumbnail))

    def test_a_photo_gets_the_colour_of_its_square(self):
        """The small square of older releases is no longer read, even when a
        photo's row still names one."""
        thumbnail = create_test_photo(owner=self.user).thumbnail
        self._still(thumbnail.thumbnail_big, BLUE)
        self._still(thumbnail.square_thumbnail, RED)
        self._still(thumbnail.square_thumbnail_small, BLUE)

        render.calculate_dominant_color(thumbnail)

        self.assertEqual(RED, self._rgb(thumbnail))

    def _rebuild_with(self, thumbnail, make=None):
        def first_frame(output_path, hash, **kwargs):
            if make is None:
                raise RuntimeError("ffmpeg failed")
            make(os.path.join(self.media_root, output_path, hash + ".webp"))

        with (
            mock.patch.object(
                render, "create_thumbnail_for_video", side_effect=first_frame
            ),
            mock.patch.object(
                render, "create_animated_thumbnail", side_effect=fake_clip
            ),
        ):
            render.regenerate_thumbnails(thumbnail, new_colors=True)

    def test_a_rebuilt_video_samples_its_colour_again(self):
        thumbnail = create_test_photo(
            owner=self.user, video=True, dominant_color=str(list(BLUE))
        ).thumbnail
        self._still(thumbnail.thumbnail_big, BLUE)

        self._rebuild_with(thumbnail, lambda big: self._save_still(big, RED))

        self.assertEqual(RED, self._rgb(thumbnail))

    def test_a_failed_rebuild_keeps_the_colour_of_the_thumbnail_put_back(self):
        thumbnail = create_test_photo(
            owner=self.user, video=True, dominant_color=str(list(BLUE))
        ).thumbnail
        self._still(thumbnail.thumbnail_big, BLUE)

        with self.assertRaises(RuntimeError):
            self._rebuild_with(thumbnail)

        self.assertEqual(BLUE, self._rgb(thumbnail))

    def test_a_rebuild_that_cannot_be_sampled_clears_the_old_colour(self):
        """The neutral placeholder, not one sampled from another picture."""
        thumbnail = create_test_photo(
            owner=self.user, video=True, dominant_color=str(list(BLUE))
        ).thumbnail
        self._still(thumbnail.thumbnail_big, BLUE)

        def unreadable(big):
            with open(big, "wb") as poster:
                poster.write(b"not a picture")

        self._rebuild_with(thumbnail, unreadable)

        thumbnail.refresh_from_db()
        self.assertIsNone(thumbnail.dominant_color)


class DominantColorFailuresTest(TestCase):
    """A thumbnail that cannot be sampled leaves the colour unset, logged at
    INFO, and never fails the scan step."""

    def setUp(self):
        self.media_root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.media_root, ignore_errors=True)
        media = override_settings(MEDIA_ROOT=self.media_root)
        media.enable()
        self.addCleanup(media.disable)
        self.thumbnail = create_test_photo(owner=create_test_user()).thumbnail

    def _sample(self):
        with self.assertLogs("api.thumbnails.render", "INFO") as logs:
            render.calculate_dominant_color(self.thumbnail)
        self.assertIn("Cannot calculate dominant color", logs.output[0])
        self.thumbnail.refresh_from_db()
        self.assertIsNone(self.thumbnail.dominant_color)

    def test_a_missing_file(self):
        self._sample()

    def test_a_file_that_is_not_a_picture(self):
        path = os.path.join(self.media_root, self.thumbnail.square_thumbnail.name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as handle:
            handle.write(b"not a picture")
        self._sample()

    def test_a_truncated_picture(self):
        path = os.path.join(self.media_root, self.thumbnail.square_thumbnail.name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        Image.new("RGB", (64, 48), RED).save(path, "PNG")
        with open(path, "rb") as handle:
            data = handle.read()
        with open(path, "wb") as handle:
            handle.write(data[: len(data) // 2])
        self._sample()

    def test_no_thumbnail_file_name(self):
        self.thumbnail.square_thumbnail.name = ""
        self._sample()
