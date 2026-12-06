import os
import tempfile
import uuid
from unittest import mock

from django.test import TestCase, override_settings
from PIL import Image

from api.directory_watcher import file_handlers
from api.metadata.reader import MetadataReadError
from api.models import LongRunningJob, Photo
from api.tests.utils import create_test_job, create_test_user


class FilesGoneDuringScanTest(TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.media = os.path.join(folder.name, "media")
        for directory in ("thumbnails_big", "square_thumbnails"):
            os.makedirs(os.path.join(self.media, directory))
        settings = override_settings(MEDIA_ROOT=self.media)
        settings.enable()
        self.addCleanup(settings.disable)
        self.photo = os.path.join(folder.name, "IMG_1.jpg")
        Image.new("RGB", (32, 24), "teal").save(self.photo)
        self.user = create_test_user()
        self.job_id = str(uuid.uuid4())
        self.job = create_test_job(
            started_by=self.user,
            job_id=self.job_id,
            job_type=LongRunningJob.JOB_SCAN_PHOTOS,
            progress_target=1,
        )

    def _delete_then_raise(self, error: Exception) -> mock.Mock:
        def gone(*args: object) -> None:
            os.remove(self.photo)
            raise error

        return mock.Mock(side_effect=gone)

    def _scan(self) -> list[str]:
        with self.assertLogs("api", "WARNING") as logs:
            file_handlers.handle_file_group(self.user, [self.photo], self.job_id)
        self.job.refresh_from_db()
        self.assertEqual(self.job.progress_current, 1)
        self.assertEqual((self.job.result or {}).get("error_count"), 1)
        return [record.levelname for record in logs.records]

    def test_a_file_deleted_before_its_hash_is_one_warning(self) -> None:
        missing = FileNotFoundError(2, "No such file or directory", self.photo)
        with mock.patch.object(
            file_handlers, "calculate_hash", self._delete_then_raise(missing)
        ):
            levels = self._scan()

        self.assertEqual(levels, ["WARNING"])
        self.assertFalse(Photo.objects.filter(owner=self.user).exists())

    def test_a_file_deleted_before_its_metadata_is_one_warning(self) -> None:
        unread = MetadataReadError("exif service could not read the metadata")
        with mock.patch.object(
            file_handlers, "_read_metadata", self._delete_then_raise(unread)
        ):
            levels = self._scan()

        self.assertEqual(levels, ["WARNING"])

    def test_a_bug_while_the_file_vanished_is_still_an_error(self) -> None:
        with (
            mock.patch.object(
                file_handlers,
                "_read_metadata",
                self._delete_then_raise(KeyError("missing")),
            ),
            self.assertLogs("api", "ERROR"),
        ):
            file_handlers.handle_file_group(self.user, [self.photo], self.job_id)

    def test_a_failure_of_a_file_still_there_is_an_error(self) -> None:
        unread = MetadataReadError("exif service could not read the metadata")
        with (
            mock.patch.object(
                file_handlers, "_read_metadata", mock.Mock(side_effect=unread)
            ),
            self.assertLogs("api", "ERROR"),
        ):
            file_handlers.handle_file_group(self.user, [self.photo], self.job_id)
