import hashlib
import io
import json
import os
import shutil
import tempfile
import threading
from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import patch

from django.db import DEFAULT_DB_ALIAS, connections, transaction
from django.test import Client, TestCase

from api.directory_watcher import file_handlers
from api.models import Photo
from api.photos import upload_copies
from api.photos.media_files import is_valid_media
from api.photos.upload_copies import folder_lock_key
from api.tests.uploads.test_upload_into_album import COMPLETE_URL, UPLOAD_URL, bearer
from api.tests.utils import ONE_PIXEL_PNG, create_test_user
from chunked_upload.models import ChunkedUpload

FIRST = ONE_PIXEL_PNG
OTHER = ONE_PIXEL_PNG + b"\x00other bytes"
real_copyfile = shutil.copyfile
real_atomic = transaction.atomic


class CompletionTestBase(TestCase):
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

    def temporary_copy(self, payload):
        path = os.path.join(self.upload_dir, ".upload-test.part")
        with open(path, "wb") as handle:
            handle.write(payload)
        return path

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


class ConcurrentCompletionTest(CompletionTestBase):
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

    def test_a_filesystem_without_hard_links_gets_the_copy_renamed_in(self):
        replace = patch("api.photos.upload_copies.os.replace", wraps=os.replace)
        with (
            patch("api.photos.upload_copies.os.link", side_effect=PermissionError),
            patch("shutil.copyfile", wraps=real_copyfile) as copies,
            replace as renames,
        ):
            answer = self.complete(self.stage(FIRST))

        self.assertEqual(200, answer.status_code, answer.content)
        self.assertEqual(FIRST, self.bytes_at(self.library_path()))
        [photo] = self.photos()
        self.assertEqual(self.library_path(), photo.main_file.path)
        self.assertEqual(1, copies.call_count)
        [(source, target)] = [call.args for call in renames.call_args_list]
        self.assertEqual(copies.call_args.args[1], source)
        self.assertEqual(self.library_path(), target)
        self.assert_no_temporary_files()

    def test_a_filesystem_without_hard_links_never_replaces_a_taken_name(self):
        os.makedirs(self.upload_dir)
        with open(self.library_path(), "wb") as handle:
            handle.write(OTHER)

        with patch("api.photos.upload_copies.os.link", side_effect=PermissionError):
            answer = self.complete(self.stage(FIRST))

        self.assertEqual(200, answer.status_code, answer.content)
        self.assertEqual(OTHER, self.bytes_at(self.library_path()))
        renamed = self.library_path(self.hashed_name(FIRST))
        self.assertEqual(FIRST, self.bytes_at(renamed))
        self.assert_no_temporary_files()

    def test_an_upload_whose_names_hold_other_files_takes_a_numbered_name(self):
        os.makedirs(self.upload_dir)
        for name in ("one.png", self.hashed_name(FIRST)):
            with open(self.library_path(name), "wb") as handle:
                handle.write(OTHER)

        answer = self.complete(self.stage(FIRST))

        self.assertEqual(200, answer.status_code, answer.content)
        numbered = self.library_path(self.hashed_name(FIRST).replace(".png", "_1.png"))
        self.assertEqual(FIRST, self.bytes_at(numbered))
        [photo] = self.photos()
        self.assertEqual(numbered, photo.main_file.path)
        self.assert_no_temporary_files()

    def test_a_folder_without_a_free_name_refuses_the_upload_for_good(self):
        os.makedirs(self.upload_dir)
        for name in ("one.png", self.hashed_name(FIRST)):
            with open(self.library_path(name), "wb") as handle:
                handle.write(OTHER)
        numbered = self.hashed_name(FIRST).replace(".png", "_1.png")
        with open(self.library_path(numbered), "wb") as handle:
            handle.write(OTHER)
        upload_id, payload = self.stage(FIRST)

        with open(
            self.library_path(numbered.replace("_1.png", "_taken.png")), "wb"
        ) as handle:
            handle.write(OTHER)

        with (
            patch("api.photos.upload_copies.NUMBERED_NAMES", 1),
            patch("api.photos.upload_copies.secrets.token_hex", return_value="taken"),
        ):
            answer = self.complete((upload_id, payload))

        self.assertEqual(409, answer.status_code, answer.content)
        self.assertFalse(ChunkedUpload.objects.filter(upload_id=upload_id).exists())
        self.assertEqual([], self.photos())
        self.assert_no_temporary_files()

    def test_a_folder_past_its_numbered_names_takes_a_random_one(self):
        os.makedirs(self.upload_dir)
        numbered = self.hashed_name(FIRST).replace(".png", "_1.png")
        for name in ("one.png", self.hashed_name(FIRST), numbered):
            with open(self.library_path(name), "wb") as handle:
                handle.write(OTHER)

        with (
            patch("api.photos.upload_copies.NUMBERED_NAMES", 1),
            patch("api.photos.upload_copies.secrets.token_hex", return_value="5eed"),
        ):
            answer = self.complete(self.stage(FIRST))

        self.assertEqual(200, answer.status_code, answer.content)
        [photo] = self.photos()
        self.assertEqual(
            self.library_path(numbered.replace("_1.png", "_5eed.png")),
            photo.main_file.path,
        )
        self.assert_no_temporary_files()

    def test_a_name_holding_a_file_of_another_size_is_not_hashed(self):
        os.makedirs(self.upload_dir)
        with open(self.library_path(), "wb") as handle:
            handle.write(OTHER)

        with patch(
            "api.photos.upload_copies.calculate_hash",
            wraps=upload_copies.calculate_hash,
        ) as hashes:
            answer = self.complete(self.stage(FIRST))

        self.assertEqual(200, answer.status_code, answer.content)
        hashed = [call.args[1] for call in hashes.call_args_list]
        self.assertNotIn(self.library_path(), hashed)

    def test_a_rename_refused_by_an_open_handle_keeps_its_error(self):
        os.makedirs(self.upload_dir)
        refused = PermissionError("the reserved name is open elsewhere")
        with (
            patch("api.photos.upload_copies.os.link", side_effect=PermissionError),
            patch("api.photos.upload_copies.os.replace", side_effect=refused),
            patch("api.photos.upload_copies.os.remove", side_effect=PermissionError),
        ):
            with self.assertRaises(PermissionError) as raised:
                upload_copies.publish(
                    self.user,
                    self.temporary_copy(FIRST),
                    [self.library_path()],
                    hashlib.md5(FIRST).hexdigest() + str(self.user.id),
                )

        self.assertIs(refused, raised.exception)
        self.assertEqual(b"", self.bytes_at(self.library_path()))
        answer = self.complete(self.stage(FIRST))
        self.assertEqual(200, answer.status_code, answer.content)
        renamed = self.library_path(self.hashed_name(FIRST))
        self.assertEqual(FIRST, self.bytes_at(renamed))

    def test_an_empty_file_is_no_media(self):
        os.makedirs(self.upload_dir)
        for name in ("empty.dng", "empty.cr3", "empty.xmp", "empty.jpg"):
            open(self.library_path(name), "wb").close()

            self.assertFalse(is_valid_media(self.library_path(name), self.user))

    def test_one_folder_is_one_lock_however_it_is_spelled(self):
        os.makedirs(self.upload_dir)
        spelled = os.path.join(self.upload_dir, "..", "web") + os.sep

        self.assertEqual(folder_lock_key(self.upload_dir), folder_lock_key(spelled))
        self.assertNotEqual(
            folder_lock_key(self.upload_dir), folder_lock_key(self.scan_dir.name)
        )


class ImmediateWriteLock:
    def __init__(self):
        self.lock = threading.RLock()
        self.settled = threading.Event()
        self.resume = threading.Event()

    @contextmanager
    def atomic(self, *args, **kwargs):
        if not self.lock.acquire(blocking=False):
            self.settled.set()
            self.lock.acquire()
            self.resume.wait()
        try:
            with real_atomic(*args, **kwargs):
                yield
        finally:
            self.lock.release()


class CompletionInsideTheLockTest(CompletionTestBase):
    def setUp(self):
        super().setUp()
        self.folder_lock = ImmediateWriteLock()
        patch(
            "api.views.upload.transaction",
            SimpleNamespace(atomic=self.folder_lock.atomic),
        ).start()
        self.copies = []
        self.beside = None
        real_publish = upload_copies.publish

        def publish_then_let_the_other_in(*args):
            copy = real_publish(*args)
            self.copies.append((threading.current_thread().name, copy))
            if self.beside is not None and in_main_thread():
                staged, filename = self.beside
                self.beside = None
                self.start_beside(staged, filename)
            return copy

        patch("api.views.upload.publish", publish_then_let_the_other_in).start()

    def start_beside(self, staged, filename):
        shared = connections[DEFAULT_DB_ALIAS]
        shared.inc_thread_sharing()
        self.addCleanup(shared.dec_thread_sharing)
        upload_id, payload = staged
        form = {
            "upload_id": upload_id,
            "md5": hashlib.md5(payload).hexdigest(),
            "filename": filename,
        }

        def run():
            connections[DEFAULT_DB_ALIAS] = shared
            try:
                client = Client(raise_request_exception=False)
                self.beside_answers.append(
                    client.post(COMPLETE_URL, form, **bearer(self.user))
                )
            finally:
                self.folder_lock.settled.set()

        self.beside_answers = []
        self.beside_thread = threading.Thread(target=run, name="beside")
        self.beside_thread.start()
        self.folder_lock.settled.wait()

    def complete_with_one_beside(self, first, beside, filename):
        self.beside = (beside, filename)
        answer = self.complete(first)
        self.folder_lock.resume.set()
        self.beside_thread.join()
        [beside_answer] = self.beside_answers
        return answer, beside_answer

    def test_a_completion_under_the_lock_keeps_the_other_out_until_it_commits(self):
        first, second = self.stage(FIRST), self.stage(FIRST)

        answer, beside = self.complete_with_one_beside(first, second, "two.png")

        self.assertEqual(200, answer.status_code, answer.content)
        self.assertEqual(200, beside.status_code, beside.content)
        [photo] = self.photos()
        self.assertEqual(self.library_path(), photo.main_file.path)
        self.assertEqual(str(photo.pk), json.loads(beside.content)["photo_id"])
        self.assertFalse(os.path.exists(self.library_path("two.png")))
        self.assert_no_temporary_files()

    def test_a_failed_import_under_the_lock_removes_only_its_own_copy(self):
        first, second = self.stage(FIRST), self.stage(FIRST)
        real_create = file_handlers.create_new_image

        def fail_in_the_first(user, path):
            if in_main_thread():
                raise RuntimeError("database is locked")
            return real_create(user, path)

        patch("api.views.upload.create_new_image", fail_in_the_first).start()

        answer, beside = self.complete_with_one_beside(first, second, "one.png")

        self.assertEqual(500, answer.status_code)
        self.assertEqual(200, beside.status_code, beside.content)
        [photo] = self.photos()
        self.assertEqual(self.library_path(), photo.main_file.path)
        self.assertEqual(FIRST, self.bytes_at(self.library_path()))
        made = [(thread, copy.created) for thread, copy in self.copies]
        self.assertEqual([("MainThread", True), ("beside", True)], made)
        self.assert_no_temporary_files()


def in_main_thread():
    return threading.current_thread() is threading.main_thread()
