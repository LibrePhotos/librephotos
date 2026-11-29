import hashlib
import io
import json
import os
import shutil
import tempfile
from contextlib import contextmanager
from unittest.mock import patch

from django.test import TestCase

from api.models import Photo
from api.tests.uploads.test_upload_into_album import COMPLETE_URL, UPLOAD_URL, bearer
from api.tests.utils import ONE_PIXEL_PNG, create_test_user

FIRST = ONE_PIXEL_PNG
OTHER = ONE_PIXEL_PNG + b"\x00other bytes"
real_copyfile = shutil.copyfile


class ConcurrentCompletionTest(TestCase):
    def setUp(self):
        self.scan_dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.scan_dir.cleanup)
        self.user = create_test_user(scan_directory=self.scan_dir.name)
        self.upload_dir = os.path.join(self.scan_dir.name, "uploads", "web")
        patch("api.views.upload.is_valid_media", return_value=True).start()
        patch(
            "api.directory_watcher.file_handlers.is_valid_media", return_value=True
        ).start()
        self.enqueue = patch("api.views.upload.enqueue_task").start()
        self.addCleanup(patch.stopall)
        self.client.raise_request_exception = False

    def stage(self, payload):
        end = len(payload) - 1
        response = self.client.post(
            UPLOAD_URL,
            {"file": io.BytesIO(payload)},
            HTTP_CONTENT_RANGE=f"bytes 0-{end}/{len(payload)}",
            **bearer(self.user),
        )
        self.assertEqual(200, response.status_code, response.content)
        return json.loads(response.content)["upload_id"], payload

    def complete(self, staged, filename="one.png"):
        upload_id, payload = staged
        form = {
            "upload_id": upload_id,
            "md5": hashlib.md5(payload).hexdigest(),
            "filename": filename,
        }
        return self.client.post(COMPLETE_URL, form, **bearer(self.user))

    def library_path(self, name="one.png"):
        return os.path.join(self.upload_dir, name)

    def hashed_name(self, payload):
        digest = hashlib.md5(payload).hexdigest() + str(self.user.id)
        return f"one_{digest}.png"

    def bytes_at(self, path):
        with open(path, "rb") as handle:
            return handle.read()

    def photos(self):
        return list(Photo.objects.owned_by(self.user).select_related("main_file"))

    def assert_no_temporary_files(self):
        leftovers = [
            name for name in os.listdir(self.upload_dir) if name.startswith(".")
        ]
        self.assertEqual([], leftovers)

    @contextmanager
    def first_copy_runs(self, hook):
        calls = []

        def copy(source, target):
            calls.append(target)
            if len(calls) == 1:
                return hook(source, target)
            return real_copyfile(source, target)

        with patch("shutil.copyfile", side_effect=copy):
            yield

    def test_a_completion_that_sees_a_half_written_copy_makes_no_second_photo(self):
        first, second = self.stage(FIRST), self.stage(FIRST)
        answers = []

        def half_then_second(source, target):
            data = self.bytes_at(source)
            with open(target, "wb") as handle:
                handle.write(data[: len(data) // 2])
                handle.flush()
                answers.append(self.complete(second))
                handle.write(data[len(data) // 2 :])

        with self.first_copy_runs(half_then_second):
            answers.append(self.complete(first))

        self.assertEqual([200, 200], [answer.status_code for answer in answers])
        [photo] = self.photos()
        self.assertEqual(self.library_path(), photo.main_file.path)
        self.assertEqual(FIRST, self.bytes_at(self.library_path()))
        self.assert_no_temporary_files()

    def test_a_failing_completion_leaves_the_file_of_the_photo_another_one_made(self):
        first, second = self.stage(FIRST), self.stage(FIRST)
        queued = []

        def fail_the_second_call(*args, **kwargs):
            queued.append(args)
            if len(queued) == 2:
                raise RuntimeError("database is locked")

        self.enqueue.side_effect = fail_the_second_call

        def second_then_copy(source, target):
            self.assertEqual(200, self.complete(second).status_code)
            return real_copyfile(source, target)

        with self.first_copy_runs(second_then_copy):
            self.complete(first)

        [photo] = self.photos()
        self.assertTrue(os.path.exists(photo.main_file.path))
        self.assert_no_temporary_files()

    def test_a_file_left_by_a_killed_completion_is_imported(self):
        os.makedirs(self.upload_dir)
        with open(self.library_path(), "wb") as handle:
            handle.write(FIRST)

        answer = self.complete(self.stage(FIRST))

        self.assertEqual(200, answer.status_code, answer.content)
        [photo] = self.photos()
        self.assertEqual(str(photo.pk), json.loads(answer.content)["photo_id"])
        self.assertEqual(self.library_path(), photo.main_file.path)
        self.enqueue.assert_called_once()

    def test_an_upload_never_overwrites_the_file_of_another_photo(self):
        first, other = self.stage(FIRST), self.stage(OTHER)

        def other_then_copy(source, target):
            self.assertEqual(200, self.complete(other).status_code)
            return real_copyfile(source, target)

        with self.first_copy_runs(other_then_copy):
            answer = self.complete(first)

        self.assertEqual(200, answer.status_code, answer.content)
        self.assertEqual(OTHER, self.bytes_at(self.library_path()))
        renamed = self.library_path(self.hashed_name(FIRST))
        self.assertEqual(FIRST, self.bytes_at(renamed))
        paths = sorted(photo.main_file.path for photo in self.photos())
        self.assertEqual(sorted([self.library_path(), renamed]), paths)
        self.assert_no_temporary_files()

    def test_a_failed_import_keeps_a_file_it_did_not_put_there(self):
        os.makedirs(self.upload_dir)
        with open(self.library_path(), "wb") as handle:
            handle.write(FIRST)
        self.enqueue.side_effect = RuntimeError("broker down")

        answer = self.complete(self.stage(FIRST))

        self.assertEqual(500, answer.status_code)
        self.assertEqual(FIRST, self.bytes_at(self.library_path()))
        self.assertEqual([], self.photos())
        self.assert_no_temporary_files()

    def test_a_filesystem_without_hard_links_gets_a_copy(self):
        with patch(
            "api.photos.upload_copies.os.link", side_effect=PermissionError("EPERM")
        ):
            answer = self.complete(self.stage(FIRST))

        self.assertEqual(200, answer.status_code, answer.content)
        self.assertEqual(FIRST, self.bytes_at(self.library_path()))
        [photo] = self.photos()
        self.assertEqual(self.library_path(), photo.main_file.path)
        self.assert_no_temporary_files()

    def test_an_upload_whose_names_both_hold_other_files_is_refused(self):
        os.makedirs(self.upload_dir)
        for name in ("one.png", self.hashed_name(FIRST)):
            with open(self.library_path(name), "wb") as handle:
                handle.write(OTHER)

        answer = self.complete(self.stage(FIRST))

        self.assertEqual(409, answer.status_code, answer.content)
        self.assertEqual([], self.photos())
        self.assert_no_temporary_files()
