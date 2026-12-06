import os
import time
from unittest.mock import patch

from django.db import connection
from django.test import TestCase
from rest_framework.test import APIClient

from api.metadata import photo_writer
from api.metadata.photo_writer import rotate_photo
from api.models.photo_metadata import PhotoMetadata
from api.models.thumbnail import STAGED_THUMBNAIL_DIR, Thumbnail
from api.models.user import User
from api.photos.file_cleanup import (
    delete_thumbnail_files,
    remove_abandoned_staged_thumbnails,
)
from api.tests.photos.rotate_race_support import (
    fake_rendering,
    fresh,
    on_disk,
    run_repairs,
    staged_files,
)
from api.tests.queue_recorder import queued_calls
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

    def test_a_render_that_fails_leaves_the_thumbnails_and_the_repair_renders_them(
        self,
    ):
        photo = fresh(create_test_photo(owner=self.user))
        rotate_photo(photo, -90)
        before = on_disk(fresh(photo))
        public_before = Thumbnail.objects.get(pk=photo.pk).revision
        self.thumbnails.fail = True

        rotate_photo(fresh(photo), -90)

        self.assertEqual(before, on_disk(fresh(photo)))
        self.assertEqual([], staged_files(photo))
        self.assertEqual(public_before, Thumbnail.objects.get(pk=photo.pk).revision)
        self.thumbnails.fail = False
        run_repairs()
        self.assertShowsItsOrientation(photo)

    def test_a_worker_killed_after_the_turn_is_repaired(self):
        photo = fresh(create_test_photo(owner=self.user))

        photo_writer._turn(photo, 270, False)

        self.assertIsNone(on_disk(fresh(photo))["thumbnails_big"])
        run_repairs()
        self.assertShowsItsOrientation(photo)
        thumbnail = Thumbnail.objects.get(pk=photo.pk)
        self.assertEqual(thumbnail.render_version, thumbnail.rendered_version)

    def test_a_repair_of_a_published_version_does_nothing(self):
        photo = fresh(create_test_photo(owner=self.user))
        rotate_photo(photo, -90)
        revision = Thumbnail.objects.get(pk=photo.pk).revision
        calls = len(self.thumbnails.atomic_depths)

        run_repairs()

        self.assertEqual(calls, len(self.thumbnails.atomic_depths))
        self.assertEqual(revision, Thumbnail.objects.get(pk=photo.pk).revision)

    def test_a_rebuild_overtaken_by_a_rotation_is_dropped(self):
        photo = fresh(create_test_photo(owner=self.user))
        self.thumbnails.after_big = lambda: rotate_photo(fresh(photo), -90)

        render.regenerate_thumbnails(fresh(photo).thumbnail)

        self.assertShowsItsOrientation(photo)
        self.assertEqual([], staged_files(photo))

    def test_a_publish_that_cannot_replace_the_square_puts_the_big_one_back(self):
        photo = fresh(create_test_photo(owner=self.user))
        rotate_photo(photo, -90)
        before = on_disk(fresh(photo))
        thumbnail = Thumbnail.objects.get(pk=photo.pk)
        real_replace = os.replace

        def square_is_busy(source, target):
            if "square_thumbnails" in target and source.endswith(".webp"):
                raise PermissionError("the square is being served")
            real_replace(source, target)

        with patch("api.thumbnails.render.os.replace", side_effect=square_is_busy):
            rotate_photo(fresh(photo), -90)

        self.assertEqual(before, on_disk(fresh(photo)))
        self.assertEqual([], staged_files(photo))
        unchanged = Thumbnail.objects.get(pk=photo.pk)
        self.assertEqual(thumbnail.rendered_version, unchanged.rendered_version)
        run_repairs()
        self.assertShowsItsOrientation(photo)

    def assertShowsItsOrientation(self, photo):
        row = fresh(photo)
        shown = on_disk(row)
        self.assertEqual(
            f"orientation {row.local_orientation}", shown["thumbnails_big"]
        )
        self.assertEqual(shown["thumbnails_big"], shown["square_thumbnails"])

    def test_a_publish_after_a_newer_change_is_dropped(self):
        photo = fresh(create_test_photo(owner=self.user))
        thumbnail = photo.thumbnail
        revision = render.request_thumbnails(photo, thumbnail.pk)
        staged = render.stage_thumbnails(thumbnail, render.RenderTicket(3, revision))
        render.request_thumbnails(photo, thumbnail.pk)

        self.assertFalse(render.publish_thumbnails(thumbnail, staged))
        self.assertEqual([], staged_files(photo))
        self.assertIsNone(on_disk(photo)["thumbnails_big"])

    def test_two_quarter_turns_from_stale_rows_keep_the_shown_size(self):
        photo = create_test_photo(owner=self.user, width=400, height=300)
        first, second = fresh(photo), fresh(photo)

        rotate_photo(first, -90)
        rotate_photo(second, -90)

        size = PhotoMetadata.objects.values_list("width", "height").get(photo=photo)
        self.assertEqual((400, 300), size)

    def test_the_public_version_moves_only_when_new_thumbnails_are_published(self):
        photo = fresh(create_test_photo(owner=self.user))
        before = Thumbnail.objects.get(pk=photo.pk).revision

        photo_writer._turn(photo, 270, False)
        self.assertEqual(before, Thumbnail.objects.get(pk=photo.pk).revision)
        run_repairs()

        self.assertEqual(before + 1, Thumbnail.objects.get(pk=photo.pk).revision)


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


class RotateViewAfterAFailedRenderTest(TestCase):
    def setUp(self):
        self.thumbnails = fake_rendering(self)
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def test_the_turn_is_answered_200_and_the_repair_is_queued(self):
        photo = create_test_photo(owner=self.user)
        self.thumbnails.fail = True

        response = self.client.post(
            "/api/photosedit/rotate/",
            {"image_hash": photo.image_hash, "angle": -90},
            format="json",
        )

        self.assertEqual(200, response.status_code, response.content)
        self.assertNotEqual(1, response.json()["local_orientation"])
        self.assertIn(
            "api.thumbnails.render.repair_thumbnails",
            [call.func for call in queued_calls()],
        )


class StagedThumbnailCleanupTest(TestCase):
    def setUp(self):
        fake_rendering(self)
        self.folder = os.path.dirname(render._media_path(STAGED_THUMBNAIL_DIR, "x", ""))
        os.makedirs(self.folder, exist_ok=True)

    def staged(self, name, age_seconds=0):
        path = os.path.join(self.folder, name)
        with open(path, "w", encoding="utf-8") as handle:
            handle.write("x")
        if age_seconds:
            moment = time.time() - age_seconds
            os.utime(path, (moment, moment))
        return path

    def test_deleting_a_photos_thumbnails_takes_its_staged_files(self):
        mine = self.staged("abc.token.thumbnails_big.webp")
        other = self.staged("def.token.thumbnails_big.webp")

        delete_thumbnail_files("abc")

        self.assertFalse(os.path.exists(mine))
        self.assertTrue(os.path.exists(other))

    def test_staged_files_older_than_an_hour_are_swept(self):
        old = self.staged("abc.old.thumbnails_big.webp", age_seconds=2 * 60 * 60)
        young = self.staged("abc.young.thumbnails_big.webp")

        remove_abandoned_staged_thumbnails()

        self.assertFalse(os.path.exists(old))
        self.assertTrue(os.path.exists(young))
