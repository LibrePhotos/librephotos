import os
import shutil
import tempfile
import time
from unittest.mock import patch

from django.core.management import call_command
from django.test import TestCase

from api.models.task_queue import TaskSchedule
from api.photos.upload_leftovers import (
    LEFTOVER_AGE_SECONDS,
    LEFTOVERS_SWEEP_FUNC,
    remove_upload_leftovers,
)
from api.tests.utils import create_test_file, create_test_user
from chunked_upload.constants import COMPLETE, UPLOADING
from chunked_upload.models import ChunkedUpload

OLD = LEFTOVER_AGE_SECONDS + 60
YOUNG = LEFTOVER_AGE_SECONDS - 60


def put(folder: str, name: str, content: bytes = b"") -> str:
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, name)
    with open(path, "wb") as handle:
        handle.write(content)
    return path


def sweep(after: float = OLD) -> int:
    with patch("api.photos.upload_leftovers.time") as clock:
        clock.time.return_value = time.time() + after
        return remove_upload_leftovers()


def start_completion(user_id: int, status: int = COMPLETE) -> ChunkedUpload:
    upload = ChunkedUpload(user_id=user_id, filename="photo.jpg", status=status)
    upload.save()
    return upload


class UploadLeftoversTest(TestCase):
    def setUp(self) -> None:
        self.scan_directory = tempfile.mkdtemp(prefix="upload-leftovers-")
        self.addCleanup(shutil.rmtree, self.scan_directory, ignore_errors=True)
        self.user = create_test_user(scan_directory=self.scan_directory)
        self.folder = os.path.join(self.scan_directory, "uploads", "web")

    def test_removes_an_old_staged_copy(self) -> None:
        staged = put(self.folder, ".upload-1f2e3d.part", b"half a photo")

        self.assertEqual(sweep(), 1)

        self.assertFalse(os.path.exists(staged))

    def test_removes_an_old_empty_file_no_file_row_holds(self) -> None:
        reserved = put(self.folder, "IMG_0001.jpg")

        self.assertEqual(sweep(), 1)

        self.assertFalse(os.path.exists(reserved))

    def test_keeps_leftovers_younger_than_the_age(self) -> None:
        staged = put(self.folder, ".upload-1f2e3d.part", b"half a photo")
        reserved = put(self.folder, "IMG_0001.jpg")

        self.assertEqual(sweep(after=YOUNG), 0)

        self.assertTrue(os.path.exists(staged))
        self.assertTrue(os.path.exists(reserved))

    def test_age_counts_from_the_copy_not_from_the_modified_time_it_carries(
        self,
    ) -> None:
        staged = put(self.folder, ".upload-1f2e3d.part", b"half a photo")
        two_days_ago = time.time() - 2 * 24 * 60 * 60
        os.utime(staged, (two_days_ago, two_days_ago))

        self.assertEqual(sweep(after=YOUNG), 0)

        self.assertTrue(os.path.exists(staged))

    def test_keeps_an_empty_file_a_file_row_holds(self) -> None:
        held = put(self.folder, "IMG_0001.jpg")
        create_test_file(held, self.user)

        self.assertEqual(sweep(), 0)

        self.assertTrue(os.path.exists(held))

    def test_keeps_what_is_not_a_leftover(self) -> None:
        photo = put(self.folder, "IMG_0002.jpg", b"a photo")
        marker = put(self.folder, ".nomedia")
        other_part = put(self.folder, "video.part", b"someone else's download")
        os.makedirs(os.path.join(self.folder, ".upload-folder.part"))

        self.assertEqual(sweep(), 0)

        for path in (photo, marker, other_part):
            self.assertTrue(os.path.exists(path))
        self.assertTrue(os.path.isdir(os.path.join(self.folder, ".upload-folder.part")))

    def test_keeps_leftovers_while_an_upload_of_the_folder_is_completing(self) -> None:
        staged = put(self.folder, ".upload-1f2e3d.part", b"half a photo")
        completion = start_completion(self.user.pk)

        self.assertEqual(sweep(), 0)
        self.assertTrue(os.path.exists(staged))

        completion.delete()
        self.assertEqual(sweep(), 1)
        self.assertFalse(os.path.exists(staged))

    def test_an_upload_still_taking_chunks_does_not_hold_the_folder(self) -> None:
        staged = put(self.folder, ".upload-1f2e3d.part", b"half a photo")
        start_completion(self.user.pk, status=UPLOADING)

        self.assertEqual(sweep(), 1)

        self.assertFalse(os.path.exists(staged))

    def test_a_completing_upload_of_a_user_sharing_the_folder_holds_it(self) -> None:
        sharing = create_test_user(scan_directory=self.scan_directory)
        staged = put(self.folder, ".upload-1f2e3d.part", b"half a photo")
        start_completion(sharing.pk)

        self.assertEqual(sweep(), 0)

        self.assertTrue(os.path.exists(staged))

    def test_a_completing_upload_in_another_folder_does_not_hold_this_one(self) -> None:
        other_directory = tempfile.mkdtemp(prefix="upload-leftovers-other-")
        self.addCleanup(shutil.rmtree, other_directory, ignore_errors=True)
        other = create_test_user(scan_directory=other_directory)
        staged = put(self.folder, ".upload-1f2e3d.part", b"half a photo")
        start_completion(other.pk)

        self.assertEqual(sweep(), 1)

        self.assertFalse(os.path.exists(staged))

    def test_sweeps_the_upload_folder_an_admin_set(self) -> None:
        upload_directory = tempfile.mkdtemp(prefix="upload-leftovers-set-")
        self.addCleanup(shutil.rmtree, upload_directory, ignore_errors=True)
        create_test_user(upload_directory=upload_directory)
        staged = put(os.path.join(upload_directory, "web"), ".upload-1f2e3d.part")

        self.assertEqual(sweep(), 1)

        self.assertFalse(os.path.exists(staged))

    def test_sweeps_only_the_folder_uploads_go_to(self) -> None:
        elsewhere = put(
            os.path.join(self.scan_directory, "uploads", "phone"), ".upload-1f2e3d.part"
        )
        in_root = put(os.path.join(self.scan_directory, "uploads"), "empty.jpg")

        self.assertEqual(sweep(), 0)

        self.assertTrue(os.path.exists(elsewhere))
        self.assertTrue(os.path.exists(in_root))

    def test_skips_a_user_without_a_photo_folder(self) -> None:
        working_directory = tempfile.mkdtemp(prefix="upload-leftovers-cwd-")
        self.addCleanup(shutil.rmtree, working_directory, ignore_errors=True)
        self.addCleanup(os.chdir, os.getcwd())
        os.chdir(working_directory)
        create_test_user(scan_directory="", upload_directory="")
        relative = put(os.path.join("uploads", "web"), ".upload-1f2e3d.part")

        self.assertEqual(sweep(), 0)

        self.assertTrue(os.path.exists(relative))


class StartJobCleanupServiceLeftoversScheduleTest(TestCase):
    def test_schedules_the_leftovers_sweep_hourly_once(self) -> None:
        call_command("start_job_cleanup_service")
        call_command("start_job_cleanup_service")

        schedule = TaskSchedule.objects.get(func=LEFTOVERS_SWEEP_FUNC)
        self.assertEqual(schedule.schedule_type, TaskSchedule.HOURLY)
