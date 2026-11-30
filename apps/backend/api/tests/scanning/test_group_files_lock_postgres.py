import threading
import time
from unittest.mock import patch

from django.db import connection
from django.test import TransactionTestCase

from api.directory_watcher import file_handlers
from api.directory_watcher.file_handlers import group_files_into_photo
from api.models import File, Photo
from api.models.photo import trash_photos
from api.photos import files
from api.tests.utils import create_test_file, create_test_photo, create_test_user

MODULE = "api.directory_watcher.file_handlers"
WAIT_SECONDS = 60


def blocked_sessions():
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT count(*) FROM pg_stat_activity"
            " WHERE datname = current_database()"
            " AND cardinality(pg_blocking_pids(pid)) > 0"
        )
        return cursor.fetchone()[0]


def wait_for_a_blocked_session():
    deadline = time.monotonic() + WAIT_SECONDS
    while time.monotonic() < deadline:
        if blocked_sessions() >= 1:
            return True
        time.sleep(0.05)
    return False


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


class GroupFilesLockPostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("the File row lock is a PostgreSQL row lock")
        self.user = create_test_user()
        self.file = create_test_file(None, self.user)
        patcher = patch(f"{MODULE}._attach_embedded_motion_video", return_value=None)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_a_second_task_for_the_same_file_waits_and_takes_the_photo(self):
        real_insert = file_handlers._insert_photo
        reached = threading.Event()
        release = threading.Event()
        inserts = []

        def insert_then_hold(*args, **kwargs):
            photo = real_insert(*args, **kwargs)
            inserts.append(photo.pk)
            reached.set()
            if not release.wait(WAIT_SECONDS):
                raise TimeoutError("the test never let the first task go")
            return photo

        with patch(f"{MODULE}._insert_photo", side_effect=insert_then_hold):
            first, made = in_thread(
                lambda: group_files_into_photo(self.user, [self.file], "job-1")
            )
            try:
                self.assertTrue(reached.wait(WAIT_SECONDS))
                second, took = in_thread(
                    lambda: group_files_into_photo(self.user, [self.file], "job-2")
                )
                try:
                    waiting = wait_for_a_blocked_session()
                    photos_while_waiting = Photo.objects.owned_by(self.user).count()
                finally:
                    release.set()
                    second.join(WAIT_SECONDS)
            finally:
                release.set()
                first.join(WAIT_SECONDS)

        self.assertTrue(waiting, "the second task never waited on the File row")
        self.assertEqual(0, photos_while_waiting)
        self.assertEqual(1, len(inserts))
        [photo] = Photo.objects.owned_by(self.user)
        self.assertEqual(self.file.pk, photo.main_file_id)
        self.assertEqual(photo.pk, made["value"].pk)
        self.assertEqual(photo.pk, took["value"].pk)

    def test_a_rescan_and_a_permanent_delete_of_its_photo_do_not_deadlock(self):
        raw = create_test_file(None, self.user, file_type=File.RAW_FILE)
        jpeg = create_test_file(None, self.user)
        trashed = create_test_photo(owner=self.user, main_file=raw)
        trashed.files.add(raw, jpeg)
        trash_photos(Photo.objects.filter(pk=trashed.pk))
        others = create_test_photo(owner=create_test_user(), main_file=jpeg)
        others.files.add(raw, jpeg)
        real_dissolve = files._dissolve_groups
        reached = threading.Event()
        release = threading.Event()

        def hold_after_marking_removed(photo):
            reached.set()
            if not release.wait(WAIT_SECONDS):
                raise TimeoutError("the test never let the removal go")
            real_dissolve(photo)

        with patch.object(files, "_dissolve_groups", hold_after_marking_removed):
            remover, removed = in_thread(
                lambda: files.remove_photo(Photo.objects.get(pk=trashed.pk))
            )
            try:
                self.assertTrue(reached.wait(WAIT_SECONDS))
                scanner, grouped = in_thread(
                    lambda: group_files_into_photo(self.user, [raw, jpeg], "job-1")
                )
                try:
                    waiting = wait_for_a_blocked_session()
                finally:
                    release.set()
                    scanner.join(WAIT_SECONDS)
            finally:
                release.set()
                remover.join(WAIT_SECONDS)

        self.assertTrue(waiting, "the rescan never waited on the removal")
        self.assertIn("value", removed, "the removal raised")
        self.assertIn("value", grouped, "the rescan raised")
        self.assertTrue(removed["value"])
        photo = grouped["value"]
        self.assertNotEqual(trashed.pk, photo.pk)
        self.assertEqual(jpeg.pk, photo.main_file_id)
        self.assertTrue(Photo.objects.get(pk=trashed.pk).removed)
