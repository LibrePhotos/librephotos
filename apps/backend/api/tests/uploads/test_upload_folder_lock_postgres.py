import hashlib
import io
import json
import os
import tempfile
import threading
import time
from unittest.mock import patch

from django.db import connection
from django.test import Client, TransactionTestCase

from api.models import Photo
from api.photos.upload_copies import UPLOAD_FOLDER_LOCK
from api.tests.uploads.test_upload_into_album import COMPLETE_URL, UPLOAD_URL, bearer
from api.tests.utils import ONE_PIXEL_PNG, create_test_user
from chunked_upload.constants import UPLOADING
from chunked_upload.models import ChunkedUpload

WAIT_SECONDS = 60


def upload_folder_locks(granted):
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT count(*) FROM pg_locks"
            " WHERE locktype = 'advisory' AND classid::bigint = %s AND granted = %s"
            " AND database = (SELECT oid FROM pg_database"
            " WHERE datname = current_database())",
            [UPLOAD_FOLDER_LOCK, granted],
        )
        return cursor.fetchone()[0]


def in_thread(work):
    outcome = {}

    def run():
        try:
            outcome["value"] = work()
        finally:
            connection.close()

    thread = threading.Thread(target=run)
    thread.start()
    return thread, outcome


class UploadFolderLockPostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("the upload folder lock is a PostgreSQL advisory lock")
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

    def stage(self):
        end = len(ONE_PIXEL_PNG) - 1
        response = self.client.post(
            UPLOAD_URL,
            {"file": io.BytesIO(ONE_PIXEL_PNG)},
            HTTP_CONTENT_RANGE=f"bytes 0-{end}/{len(ONE_PIXEL_PNG)}",
            **bearer(self.user),
        )
        self.assertEqual(200, response.status_code, response.content)
        return json.loads(response.content)["upload_id"]

    def complete(self, upload_id, filename):
        form = {
            "upload_id": upload_id,
            "md5": hashlib.md5(ONE_PIXEL_PNG).hexdigest(),
            "filename": filename,
        }
        client = Client(raise_request_exception=False)
        return client.post(COMPLETE_URL, form, **bearer(self.user))

    def wait_for_a_waiter(self):
        deadline = time.monotonic() + WAIT_SECONDS
        while time.monotonic() < deadline:
            if upload_folder_locks(granted=False) == 1:
                return True
            time.sleep(0.05)
        return False

    def photos(self):
        return list(Photo.objects.owned_by(self.user))

    def test_a_second_completion_waits_for_the_first_ones_commit(self):
        first, second = self.stage(), self.stage()
        paused = threading.Event()
        release = threading.Event()

        def hold_the_commit(*args, **kwargs):
            if paused.is_set():
                return
            paused.set()
            if not release.wait(WAIT_SECONDS):
                raise TimeoutError("the test never let the commit go")

        self.enqueue.side_effect = hold_the_commit
        holder, held = in_thread(lambda: self.complete(first, "one.png"))
        try:
            self.assertTrue(paused.wait(WAIT_SECONDS))
            waiter, waited = in_thread(lambda: self.complete(second, "two.png"))
            try:
                waiting = self.wait_for_a_waiter()
                photos_before_the_commit = len(self.photos())
            finally:
                release.set()
                waiter.join(WAIT_SECONDS)
        finally:
            release.set()
            holder.join(WAIT_SECONDS)

        self.assertTrue(waiting, "the second completion never waited on the lock")
        self.assertEqual(0, photos_before_the_commit)
        self.assertIn("value", held)
        self.assertIn("value", waited)
        self.assertEqual(200, held["value"].status_code, held["value"].content)
        self.assertEqual(200, waited["value"].status_code, waited["value"].content)
        self.enqueue.assert_called_once()
        [photo] = self.photos()
        answer = json.loads(waited["value"].content)
        self.assertEqual("Photo duplicated. No new import performed.", answer["detail"])
        self.assertEqual(str(photo.pk), str(answer["photo_id"]))
        self.assertFalse(os.path.exists(os.path.join(self.upload_dir, "two.png")))
        self.assertEqual(0, upload_folder_locks(granted=True))
        self.assertEqual(0, upload_folder_locks(granted=False))

    def test_a_failed_import_leaves_no_lock_behind(self):
        upload_id = self.stage()

        with patch(
            "api.views.upload.create_new_image",
            side_effect=RuntimeError("database is locked"),
        ):
            answer = self.complete(upload_id, "one.png")

        self.assertEqual(500, answer.status_code)
        self.assertEqual(0, upload_folder_locks(granted=True))
        self.assertEqual(0, upload_folder_locks(granted=False))
        self.assertEqual([], self.photos())
        self.assertFalse(os.path.exists(os.path.join(self.upload_dir, "one.png")))
        upload = ChunkedUpload.objects.get(upload_id=upload_id)
        self.assertEqual(UPLOADING, upload.status)
