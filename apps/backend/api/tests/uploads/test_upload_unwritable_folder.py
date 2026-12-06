import errno
import json
import os
from unittest.mock import patch

from api.models import User
from api.tests.uploads.test_upload_into_album import UploadIntoAlbumTestBase
from chunked_upload.constants import UPLOADING
from chunked_upload.models import ChunkedUpload


class UnwritableLibraryFolderTest(UploadIntoAlbumTestBase):
    def error_of(self, response):
        return json.loads(response.content)["errors"][0]

    def assert_kept_for_a_retry(self, upload_id):
        upload = ChunkedUpload.objects.get(upload_id=upload_id)
        self.assertEqual(UPLOADING, upload.status)
        self.assertTrue(os.path.exists(upload.file.path))
        self.assertFalse(self.copied())
        self.enqueue.assert_not_called()

    def test_a_read_only_upload_folder_is_named_to_an_administrator(self):
        User.objects.filter(pk=self.user.pk).update(is_staff=True)
        upload_id = self.stage()
        read_only = OSError(errno.EROFS, "Read-only file system")

        with patch("api.views.upload.os.makedirs", side_effect=read_only):
            response = self.complete(upload_id)

        self.assertEqual(503, response.status_code, response.content)
        error = self.error_of(response)
        self.assertEqual("library_not_writable", error["code"])
        self.assertIn(
            os.path.join(self.scan_dir.name, "uploads", "web"), error["message"]
        )
        self.assert_kept_for_a_retry(upload_id)

    def test_a_copy_without_permission_asks_a_user_to_tell_the_administrator(self):
        upload_id = self.stage()
        denied = PermissionError(errno.EACCES, "Permission denied")

        with patch("api.photos.no_replace.shutil.copyfile", side_effect=denied):
            response = self.complete(upload_id)

        self.assertEqual(503, response.status_code, response.content)
        error = self.error_of(response)
        self.assertEqual("library_not_writable", error["code"])
        self.assertIn("administrator", error["message"])
        self.assertNotIn(self.scan_dir.name, error["message"])
        self.assert_kept_for_a_retry(upload_id)

    def test_a_full_disk_says_so(self):
        upload_id = self.stage()
        full = OSError(errno.ENOSPC, "No space left on device")

        with patch("api.photos.no_replace.shutil.copyfile", side_effect=full):
            response = self.complete(upload_id)

        self.assertEqual(507, response.status_code, response.content)
        error = self.error_of(response)
        self.assertEqual("insufficient_storage", error["code"])
        self.assertIn("Free some space, or ask your administrator.", error["message"])
        self.assertNotIn(self.scan_dir.name, error["message"])
        self.assert_kept_for_a_retry(upload_id)

    def test_a_full_disk_is_named_to_an_administrator(self):
        User.objects.filter(pk=self.user.pk).update(is_staff=True)
        upload_id = self.stage()
        full = OSError(errno.ENOSPC, "No space left on device")

        with patch("api.photos.no_replace.shutil.copyfile", side_effect=full):
            response = self.complete(upload_id)

        self.assertEqual(507, response.status_code, response.content)
        error = self.error_of(response)
        self.assertIn(
            os.path.join(self.scan_dir.name, "uploads", "web"), error["message"]
        )
        self.assertIn("Free some space", error["message"])

    def test_the_retry_after_the_folder_is_fixed_imports_the_file(self):
        upload_id = self.stage()
        denied = PermissionError(errno.EACCES, "Permission denied")
        with patch("api.photos.no_replace.shutil.copyfile", side_effect=denied):
            self.assertEqual(503, self.complete(upload_id).status_code)

        response = self.complete(upload_id)

        self.assertEqual(200, response.status_code, response.content)
        self.assertTrue(self.copied())
        self.assertFalse(ChunkedUpload.objects.filter(upload_id=upload_id).exists())

    def test_another_disk_error_is_not_hidden(self):
        upload_id = self.stage()
        broken = OSError(errno.EIO, "Input/output error")

        with patch("api.photos.no_replace.shutil.copyfile", side_effect=broken):
            with self.assertRaises(OSError):
                self.complete(upload_id)
