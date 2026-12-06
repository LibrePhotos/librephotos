"""
Tests for thumbnail naming using image_hash instead of UUID.

Also covers what the 0120_rename_thumbnails_uuid_to_hash migration guarantees
after the fact: thumbnails created for a batch of photos all carry the
image_hash (not the UUID) in their stored paths.
"""

import os
from unittest import mock

from django.test import TestCase

from api.models import Thumbnail
from api.tests.photos.staged_writer import placeholder_writer
from api.tests.utils import create_test_photo, create_test_user
from api.thumbnails import render


class ThumbnailNamingTest(TestCase):
    """Test that thumbnails are named using image_hash instead of UUID"""

    def setUp(self):
        self.user = create_test_user()

    def test_thumbnail_uses_image_hash_not_uuid(self):
        """Verify that thumbnails use image_hash for file naming"""
        # Create a photo with thumbnail
        photo = create_test_photo(owner=self.user)

        # Verify photo has both UUID and image_hash
        self.assertIsNotNone(photo.id)  # UUID
        self.assertIsNotNone(photo.image_hash)  # Content hash
        self.assertNotEqual(str(photo.id), photo.image_hash)  # They should be different

        # Check that thumbnail exists
        self.assertTrue(hasattr(photo, "thumbnail"))
        thumbnail = photo.thumbnail

        # Verify thumbnail paths use image_hash, not UUID
        self.assertIn(photo.image_hash, thumbnail.thumbnail_big.name)
        self.assertIn(photo.image_hash, thumbnail.square_thumbnail.name)

        # Verify UUID is NOT in the thumbnail paths
        self.assertNotIn(str(photo.id), thumbnail.thumbnail_big.name)
        self.assertNotIn(str(photo.id), thumbnail.square_thumbnail.name)

    @mock.patch(
        "api.thumbnails.render._write_static_thumbnails",
        side_effect=placeholder_writer(),
    )
    @mock.patch("api.thumbnails.render.does_static_thumbnail_exist")
    def test_generate_thumbnail_uses_image_hash(self, mock_exists, mock_create):
        """Verify that generate_thumbnail uses image_hash.

        The small squares of older releases are no longer made, nor named.
        """
        # Mock to indicate thumbnails don't exist yet
        mock_exists.return_value = False

        # Create a photo
        photo = create_test_photo(owner=self.user, square_thumbnail_small="")
        thumbnail = photo.thumbnail

        # Call generate_thumbnail
        render.generate_thumbnail(thumbnail)

        # One call renders every missing size, named after image_hash, not UUID
        mock_create.assert_called_once()
        targets = mock_create.call_args.args[1]
        self.assertEqual(list(targets), ["thumbnails_big", "square_thumbnails"])
        for path in targets.values():
            self.assertTrue(os.path.basename(path).startswith(photo.image_hash))
            self.assertNotIn(str(photo.id), path)
        thumbnail.refresh_from_db()
        self.assertEqual(
            thumbnail.square_thumbnail.name,
            os.path.join("square_thumbnails", photo.image_hash + ".webp"),
        )
        self.assertEqual(thumbnail.square_thumbnail_small.name, "")

    def test_thumbnail_file_naming_convention(self):
        """Test that thumbnail file names follow the correct pattern"""
        photo = create_test_photo(owner=self.user)
        thumbnail = photo.thumbnail

        # Check naming patterns
        expected_big = f"thumbnails_big/{photo.image_hash}.webp"
        expected_square = f"square_thumbnails/{photo.image_hash}.webp"

        self.assertEqual(thumbnail.thumbnail_big.name.strip(), expected_big)
        self.assertEqual(thumbnail.square_thumbnail.name.strip(), expected_square)

    def test_batch_of_photos_all_use_image_hash_in_paths(self):
        """Every thumbnail in a batch stores image_hash in both paths."""
        photos = [create_test_photo(owner=self.user) for _ in range(5)]

        self.assertEqual(Thumbnail.objects.count(), 5)

        for photo in photos:
            thumbnail = photo.thumbnail
            self.assertIn(photo.image_hash, thumbnail.thumbnail_big.name)
            self.assertIn(photo.image_hash, thumbnail.square_thumbnail.name)

    def test_video_thumbnail_naming(self):
        """Test that video thumbnails use .mp4 extension with image_hash"""
        photo = create_test_photo(owner=self.user, video=True)
        thumbnail = photo.thumbnail

        # Video thumbnails should use .mp4 for square thumbnails
        expected_big = f"thumbnails_big/{photo.image_hash}.webp"
        expected_square = f"square_thumbnails/{photo.image_hash}.mp4"

        self.assertEqual(thumbnail.thumbnail_big.name.strip(), expected_big)
        self.assertEqual(thumbnail.square_thumbnail.name.strip(), expected_square)
