import os
import tempfile
import uuid
from datetime import timedelta
from unittest import mock

from django.conf import settings
from django.core.management import call_command
from django.db import transaction
from django.test import TestCase, override_settings
from django.utils import timezone

from api.directory_watcher import file_handlers
from api.editing import renditions
from api.editing.files import preview_path, rendition_path
from api.models import DerivedFileRemoval, Face, File, Photo, PhotoEdit, Thumbnail
from api.models.task_queue import TaskSchedule
from api.photos import file_removal
from api.photos.retention import cleanup_deleted_photos
from api.sharing.copies import owner_copies_dir
from api.tests.queue_recorder import queued_calls
from api.tests.utils import (
    create_test_face,
    create_test_file,
    create_test_photo,
    create_test_photo_edit,
    create_test_user,
)


def new_hash(user):
    return uuid.uuid4().hex + str(user.id)


class DerivedFilesTestCase(TestCase):
    def setUp(self):
        media = tempfile.TemporaryDirectory()
        self.addCleanup(media.cleanup)
        self.media = media.name
        overridden = override_settings(
            MEDIA_ROOT=self.media,
            TRANSCODE_CACHE_ROOT=os.path.join(self.media, "transcoded"),
        )
        overridden.enable()
        self.addCleanup(overridden.disable)
        self.user = create_test_user()
        self.hash = new_hash(self.user)

    def write(self, path, content=b"derived"):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as handle:
            handle.write(content)
        return path

    def thumbnail(self):
        return self.write(
            os.path.join(self.media, "thumbnails_big", f"{self.hash}.webp")
        )

    def crop(self, content=b"derived"):
        return self.write(
            os.path.join(self.media, "faces", f"{self.hash}_0.jpg"), content
        )

    def photo(self, **fields):
        photo = create_test_photo(owner=self.user, **fields)
        photo.image_hash = self.hash
        photo.save(update_fields=["image_hash"])
        Thumbnail.objects.filter(photo=photo).update(
            thumbnail_big=f"thumbnails_big/{self.hash}.webp",
            square_thumbnail=f"square_thumbnails/{self.hash}.webp",
        )
        return photo

    def delete(self, row):
        with self.captureOnCommitCallbacks(execute=True):
            row.delete()

    def delete_and_die(self, row):
        with self.captureOnCommitCallbacks() as never_run, transaction.atomic():
            row.delete()
        self.assertTrue(never_run)

    def replay(self):
        DerivedFileRemoval.objects.update(replay_at=timezone.now())
        return file_removal.replay_file_removals()


class ReaddedPhotoTest(DerivedFilesTestCase):
    def test_a_photo_added_again_during_the_delete_gets_its_thumbnails_back(self):
        gone = self.photo()
        path = self.thumbnail()
        real_delete = file_removal.delete_thumbnail_files
        added = []

        def add_again_then_delete(photo_hash):
            added.append(self.photo())
            real_delete(photo_hash)

        with mock.patch.object(
            file_removal, "delete_thumbnail_files", add_again_then_delete
        ):
            self.delete(gone)

        self.assertFalse(os.path.exists(path))
        row = Thumbnail.objects.get(photo=added[0])
        self.assertGreater(row.render_version, row.rendered_version)
        repairs = [
            tuple(call.args)
            for call in queued_calls()
            if call.func == "api.thumbnails.render.repair_thumbnails"
        ]
        self.assertIn((added[0].pk, row.render_version), repairs)

    def test_thumbnails_another_photo_uses_stay(self):
        gone = self.photo()
        self.photo()
        path = self.thumbnail()

        self.delete(gone)

        self.assertTrue(os.path.exists(path))
        self.assertFalse(DerivedFileRemoval.objects.exists())

    def test_the_thumbnails_of_the_last_photo_go(self):
        gone = self.photo()
        path = self.thumbnail()

        self.delete(gone)

        self.assertFalse(os.path.exists(path))
        self.assertFalse(DerivedFileRemoval.objects.exists())


class InterruptedRemovalTest(DerivedFilesTestCase):
    def every_file(self):
        copies = owner_copies_dir(self.user.id)
        paths = [
            os.path.join(self.media, "thumbnails_big", f"{self.hash}.webp"),
            os.path.join(self.media, "square_thumbnails", f"{self.hash}.mp4"),
            os.path.join(self.media, "transcoded", f"{self.hash}.mp4"),
            os.path.join(copies, f"{self.hash}.jpg"),
            rendition_path(self.hash),
            preview_path(self.hash),
        ]
        return [self.write(path) for path in paths]

    def test_a_kill_after_the_commit_is_made_good_by_the_replay(self):
        photo = self.photo()
        create_test_photo_edit(photo, rendition=PhotoEdit.Rendition.READY)
        create_test_face(photo=photo, image=f"faces/{self.hash}_0.jpg")
        paths = [*self.every_file(), self.crop()]

        self.delete_and_die(photo)
        self.assertEqual(0, file_removal.replay_file_removals())
        self.assertTrue(all(os.path.exists(path) for path in paths))

        self.assertGreater(self.replay(), 0)

        self.assertEqual([], [path for path in paths if os.path.exists(path)])
        self.assertFalse(DerivedFileRemoval.objects.exists())

    def test_the_cleaning_service_schedules_the_replay(self):
        call_command("start_cleaning_service")

        schedule = TaskSchedule.objects.get(func=file_removal.REPLAY_FUNC)
        self.assertEqual(schedule.schedule_type, TaskSchedule.MINUTES)
        self.assertEqual(schedule.minutes, 10)

    def test_a_rolled_back_delete_leaves_no_record(self):
        photo = self.photo()
        with self.assertRaises(RuntimeError), transaction.atomic():
            photo.delete()
            raise RuntimeError
        self.assertFalse(DerivedFileRemoval.objects.exists())

    def test_files_no_record_names_stay_whatever_the_database_knows(self):
        paths = [*self.every_file(), self.crop()]
        self.assertFalse(Photo.objects.exists())

        cleanup_deleted_photos()
        self.replay()

        self.assertTrue(all(os.path.exists(path) for path in paths))

    def test_a_replay_does_nothing_when_the_photo_is_back(self):
        photo = self.photo()
        create_test_photo_edit(photo, rendition=PhotoEdit.Rendition.READY)
        paths = self.every_file()
        self.delete_and_die(photo)
        back = self.photo()
        create_test_photo_edit(back, rendition=PhotoEdit.Rendition.READY)

        self.replay()

        self.assertTrue(all(os.path.exists(path) for path in paths))
        row = Thumbnail.objects.get(photo=back)
        self.assertEqual(row.render_version, row.rendered_version)
        self.assertFalse(DerivedFileRemoval.objects.exists())

    def test_a_kill_after_the_unlink_has_the_photo_added_meanwhile_rendered(self):
        gone = self.photo()
        path = self.thumbnail()
        real_delete = file_removal.delete_thumbnail_files
        added = []

        def add_again_then_die(photo_hash):
            added.append(self.photo())
            real_delete(photo_hash)
            raise SystemExit

        with (
            mock.patch.object(
                file_removal, "delete_thumbnail_files", add_again_then_die
            ),
            self.assertRaises(SystemExit),
        ):
            self.delete(gone)
        self.assertFalse(os.path.exists(path))

        self.replay()

        row = Thumbnail.objects.get(photo=added[0])
        self.assertGreater(row.render_version, row.rendered_version)

    def test_a_crop_whose_face_is_back_stays(self):
        photo = self.photo()
        face = create_test_face(photo=photo, image=f"faces/{self.hash}_0.jpg")
        path = self.crop()
        self.delete_and_die(face)
        create_test_face(photo=photo, image=f"faces/{self.hash}_0.jpg")

        self.replay()

        self.assertTrue(os.path.exists(path))
        self.assertFalse(DerivedFileRemoval.objects.exists())

    def test_a_crop_written_under_the_same_name_since_stays(self):
        photo = self.photo()
        face = create_test_face(photo=photo, image=f"faces/{self.hash}_0.jpg")
        path = self.crop()
        self.delete_and_die(face)
        self.assertFalse(Face.objects.exists())
        self.crop(b"the crop of another face, its row not saved yet")

        self.replay()

        self.assertTrue(os.path.exists(path))

    def test_a_motion_video_whose_file_row_is_back_stays(self):
        path = self.write(os.path.join(self.media, "embedded_media", "x_motion.mp4"))
        with self.captureOnCommitCallbacks():
            file_removal.remove_file(path)
        row = create_test_file(path, self.user)

        self.replay()
        self.assertTrue(os.path.exists(path))

        File.objects.filter(pk=row.pk).delete()
        with self.captureOnCommitCallbacks():
            file_removal.remove_file(path)
        self.replay()
        self.assertFalse(os.path.exists(path))

    def test_a_file_that_cannot_be_removed_is_tried_again_the_next_day(self):
        photo = self.photo()
        face = create_test_face(photo=photo, image=f"faces/{self.hash}_0.jpg")
        path = self.crop()
        with mock.patch.object(
            file_removal.os, "remove", side_effect=PermissionError("in use")
        ):
            self.delete(face)

        removal = DerivedFileRemoval.objects.get()
        self.assertGreater(removal.replay_at, timezone.now() + timedelta(hours=23))
        self.replay()
        self.assertFalse(os.path.exists(path))

    def test_one_failing_record_does_not_stop_the_others(self):
        first = self.photo()
        path = self.thumbnail()
        self.delete_and_die(first)
        DerivedFileRemoval.objects.create(
            image_hash="../not a hash", replay_at=timezone.now()
        )

        with self.assertLogs("api.photos.file_removal", "ERROR"):
            self.replay()

        self.assertFalse(os.path.exists(path))

    def test_paths_are_kept_relative_to_the_media_folder(self):
        with self.captureOnCommitCallbacks():
            file_removal.remove_file(self.crop())
        self.assertEqual(
            f"faces/{self.hash}_0.jpg", DerivedFileRemoval.objects.get().path
        )


class EditFilesOfAReaddedPhotoTest(DerivedFilesTestCase):
    def setUp(self):
        super().setUp()
        self.gone = self.photo(removed=True)
        create_test_photo_edit(self.gone)
        self.readded = self.photo()

    def test_an_edit_saved_before_the_delete_commits_keeps_its_files(self):
        with self.captureOnCommitCallbacks() as after_commit, transaction.atomic():
            self.gone.delete()
        create_test_photo_edit(self.readded, rendition=PhotoEdit.Rendition.READY)
        paths = [
            self.write(rendition_path(self.hash)),
            self.write(preview_path(self.hash)),
        ]

        for callback in after_commit:
            callback()

        self.assertTrue(all(os.path.exists(path) for path in paths))

    def test_without_another_edit_the_files_go(self):
        path = self.write(preview_path(self.hash))

        self.delete(self.gone)

        self.assertFalse(os.path.exists(path))

    def test_the_files_go_only_in_a_transaction(self):
        self.write(preview_path(self.hash))
        depths = []
        outside = len(transaction.get_connection().savepoint_ids)

        def remove(image_hash):
            depths.append(len(transaction.get_connection().savepoint_ids) - outside)

        with mock.patch.object(file_removal, "remove_edit_files", remove):
            self.delete(self.gone)

        self.assertEqual([1], depths[:1])


class EditFilesOfAReplacedPhotoTest(DerivedFilesTestCase):
    def setUp(self):
        super().setUp()
        self.photos = [self.edited_photo(), self.edited_photo()]
        self.rendition = self.write(rendition_path(self.hash))
        self.preview = self.write(preview_path(self.hash))

    def edited_photo(self):
        photo = self.photo()
        create_test_photo_edit(photo, rendition=PhotoEdit.Rendition.READY)
        return photo

    def replace(self, photo):
        replaced = Photo.objects.get(pk=photo.pk)
        with self.captureOnCommitCallbacks(execute=True), transaction.atomic():
            file_handlers._become_new_picture(replaced, uuid.uuid4().hex)

    def become_a_video(self, photo):
        Photo.objects.filter(pk=photo.pk).update(video=True)
        with self.captureOnCommitCallbacks(execute=True):
            with mock.patch.object(renditions.thumbnails, "regenerate_thumbnails"):
                renditions.follow_main_file(Photo.objects.get(pk=photo.pk))

    def revert(self, photo):
        with self.captureOnCommitCallbacks(execute=True):
            with mock.patch.object(renditions, "_show"):
                renditions.reset_edit(Photo.objects.get(pk=photo.pk))

    def assert_edit_files(self, there):
        paths = [self.rendition, self.preview]
        self.assertEqual([there, there], [os.path.exists(path) for path in paths])

    def test_the_other_edited_photo_keeps_them_until_it_is_replaced_too(self):
        first, second = self.photos

        self.replace(first)
        self.assert_edit_files(True)

        self.replace(second)
        self.assert_edit_files(False)

    def test_the_other_edited_photo_keeps_them_until_it_is_reverted_too(self):
        first, second = self.photos

        self.revert(first)
        self.assert_edit_files(True)

        self.revert(second)
        self.assert_edit_files(False)

    def test_the_other_edited_photo_keeps_them_until_both_are_videos(self):
        first, second = self.photos

        self.become_a_video(first)
        self.assert_edit_files(True)

        self.become_a_video(second)
        self.assert_edit_files(False)


class MediaFolderTest(DerivedFilesTestCase):
    def test_a_file_outside_the_media_folder_keeps_its_whole_path(self):
        with tempfile.TemporaryDirectory() as elsewhere:
            path = self.write(os.path.join(elsewhere, "clip.mp4"))
            with self.captureOnCommitCallbacks():
                file_removal.remove_file(path)
            self.replay()
            self.assertFalse(os.path.exists(path))
        self.assertTrue(settings.MEDIA_ROOT.startswith(self.media))
