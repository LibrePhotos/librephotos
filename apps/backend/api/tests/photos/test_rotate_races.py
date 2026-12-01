from unittest.mock import patch

from django.db import connection
from django.test import TestCase

from api.metadata import photo_writer
from api.metadata.photo_writer import rotate_photo
from api.models.photo_metadata import PhotoMetadata
from api.models.thumbnail import Thumbnail
from api.models.user import User
from api.tests.photos.rotate_race_support import (
    fake_rendering,
    fresh,
    on_disk,
    staged_files,
)
from api.tests.utils import create_test_photo, create_test_user
from api.thumbnails import render


class RotateRaceTest(TestCase):
    def setUp(self):
        self.thumbnails = fake_rendering(self)
        self.user = create_test_user()

    def half_turn(self):
        photo = fresh(create_test_photo(owner=self.user))
        rotate_photo(photo, 180)
        return fresh(photo).local_orientation

    def test_two_clicks_loaded_before_either_saved_keep_both_turns(self):
        photo = create_test_photo(owner=self.user)
        first, second = fresh(photo), fresh(photo)

        rotate_photo(first, -90)
        rotate_photo(second, -90)

        self.assertEqual(self.half_turn(), fresh(photo).local_orientation)

    def test_the_thumbnails_are_rendered_outside_any_transaction(self):
        photo = fresh(create_test_photo(owner=self.user))
        outside = len(connection.atomic_blocks)

        rotate_photo(photo, -90)

        self.assertEqual([outside], self.thumbnails.atomic_depths)
        row = fresh(photo)
        shown = on_disk(row)
        self.assertEqual(
            f"orientation {row.local_orientation}", shown["thumbnails_big"]
        )
        self.assertEqual(shown["thumbnails_big"], shown["square_thumbnails"])
        self.assertEqual([], staged_files(row))

    def test_a_second_click_during_the_first_render_wins_and_the_first_is_dropped(
        self,
    ):
        photo = create_test_photo(owner=self.user)
        self.thumbnails.after_big = lambda: rotate_photo(fresh(photo), -90)

        rotate_photo(fresh(photo), -90)

        row = fresh(photo)
        self.assertEqual(self.half_turn(), row.local_orientation)
        shown = on_disk(row)
        self.assertEqual(
            f"orientation {row.local_orientation}", shown["thumbnails_big"]
        )
        self.assertEqual(shown["thumbnails_big"], shown["square_thumbnails"])
        self.assertEqual([], staged_files(row))

    def test_a_render_that_fails_leaves_the_thumbnails_as_they_were(self):
        photo = fresh(create_test_photo(owner=self.user))
        rotate_photo(photo, -90)
        before = on_disk(fresh(photo))
        self.thumbnails.fail = True

        with self.assertRaises(OSError):
            rotate_photo(fresh(photo), -90)

        self.assertEqual(before, on_disk(fresh(photo)))
        self.assertEqual([], staged_files(photo))

    def test_a_publish_after_a_newer_change_is_dropped(self):
        photo = fresh(create_test_photo(owner=self.user))
        thumbnail = photo.thumbnail
        revision = render.bump_revision(thumbnail.pk)
        staged = render.stage_static_thumbnails(thumbnail, 3, revision)
        render.bump_revision(thumbnail.pk)

        self.assertFalse(render.publish_static_thumbnails(thumbnail, staged))
        self.assertEqual([], staged_files(photo))
        self.assertIsNone(on_disk(photo)["thumbnails_big"])

    def test_two_quarter_turns_from_stale_rows_keep_the_shown_size(self):
        photo = create_test_photo(owner=self.user, width=400, height=300)
        first, second = fresh(photo), fresh(photo)

        rotate_photo(first, -90)
        rotate_photo(second, -90)

        size = PhotoMetadata.objects.values_list("width", "height").get(photo=photo)
        self.assertEqual((400, 300), size)

    def test_a_turn_moves_the_thumbnail_revision(self):
        photo = fresh(create_test_photo(owner=self.user))
        before = Thumbnail.objects.get(pk=photo.pk).revision

        rotate_photo(photo, -90)

        self.assertEqual(before + 2, Thumbnail.objects.get(pk=photo.pk).revision)


class RotateFoldRaceTest(TestCase):
    def setUp(self):
        self.thumbnails = fake_rendering(self, write_back=True)
        self.user = create_test_user()
        self.user.save_metadata_to_disk = User.SaveMetadata.MEDIA_FILE
        self.user.save()
        self.on_disk = {}
        for target, replacement in (
            ("api.metadata.writer.read_orientation", self.read),
            ("api.metadata.photo_writer.write_metadata", self.write),
        ):
            patcher = patch(target, side_effect=replacement)
            patcher.start()
            self.addCleanup(patcher.stop)

    def read(self, path):
        return self.on_disk.get(path, 1)

    def write(self, path, tags, use_sidecar=True):
        self.on_disk[path] = next(iter(tags.values()))

    def shown(self, photo):
        row = fresh(photo)
        return render.exif_orientation_showing(
            self.read(row.main_file.path), row.local_orientation
        )

    def half_turned(self):
        photo = create_test_photo(owner=self.user, width=4, height=3)
        rotate_photo(fresh(photo), 180)
        return self.shown(photo)

    def test_two_turns_then_two_folds_show_both_turns_once(self):
        photo = create_test_photo(owner=self.user, width=4, height=3)
        first, second = fresh(photo), fresh(photo)

        photo_writer._turn(first, 270, False)
        photo_writer._turn(second, 270, False)
        photo_writer.write_orientation_to_disk(first)
        photo_writer.write_orientation_to_disk(second)

        self.assertEqual(self.half_turned(), self.shown(photo))
        self.assertEqual(1, fresh(photo).local_orientation)

    def test_a_turn_between_the_fold_and_its_reset_is_kept(self):
        photo = create_test_photo(owner=self.user, width=4, height=3)
        real_write = self.write

        def turn_while_the_file_is_written(path, tags, use_sidecar=True):
            real_write(path, tags, use_sidecar)
            photo_writer._turn(fresh(photo), 270, False)

        first = fresh(photo)
        photo_writer._turn(first, 270, False)
        with patch(
            "api.metadata.photo_writer.write_metadata",
            side_effect=turn_while_the_file_is_written,
        ):
            photo_writer.write_orientation_to_disk(first)

        self.assertEqual(self.half_turned(), self.shown(photo))

    def test_two_quick_rotations_with_write_back_show_both_turns_in_the_thumbnails(
        self,
    ):
        photo = create_test_photo(owner=self.user, width=4, height=3)
        first, second = fresh(photo), fresh(photo)

        rotate_photo(first, -90)
        rotate_photo(second, -90)

        self.assertEqual(self.half_turned(), self.shown(photo))
        row = fresh(photo)
        thumbnails = on_disk(row)
        self.assertEqual(
            f"orientation {row.local_orientation}", thumbnails["thumbnails_big"]
        )
        self.assertEqual(thumbnails["thumbnails_big"], thumbnails["square_thumbnails"])
