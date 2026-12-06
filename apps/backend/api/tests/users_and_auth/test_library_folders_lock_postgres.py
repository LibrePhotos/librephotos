import os
import shutil
import tempfile
import threading
import time
from unittest.mock import patch

from django.db import connection
from django.test import TransactionTestCase, override_settings
from rest_framework.test import APIClient

from api.directory_watcher.file_handlers import (
    LeftLibraryError,
    WalkedLibrary,
    group_files_into_photo,
)
from api.models import Photo, User
from api.photos.paths import library_of
from api.serializers import user as user_serializers
from api.tests.utils import create_test_file, create_test_user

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


class LibraryFoldersLockPostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("the library folders lock is a PostgreSQL advisory lock")
        self.root = tempfile.mkdtemp(prefix="lp-folders-lock-")
        self.addCleanup(shutil.rmtree, self.root, True)
        self.family = os.path.join(self.root, "family")
        self.kids = os.path.join(self.family, "kids")
        self.old = os.path.join(self.root, "old")
        self.new = os.path.join(self.root, "new")
        for folder in (self.kids, self.old, self.new):
            os.makedirs(folder)
        self.admin = create_test_user(is_admin=True)
        self.alice = create_test_user(scan_directory=self.old)
        self.bob = create_test_user()
        settings = override_settings(DATA_ROOT=self.root)
        settings.enable()
        self.addCleanup(settings.disable)
        self.reached = threading.Event()
        self.release = threading.Event()
        real_save = user_serializers.save_user_fields

        def save_then_hold(*args, **kwargs):
            real_save(*args, **kwargs)
            if self.reached.is_set():
                return
            self.reached.set()
            if not self.release.wait(WAIT_SECONDS):
                raise TimeoutError("the test never let the first change commit")

        patcher = patch.object(
            user_serializers, "save_user_fields", side_effect=save_then_hold
        )
        patcher.start()
        self.addCleanup(patcher.stop)
        patcher = patch(
            "api.directory_watcher.file_handlers._attach_embedded_motion_video",
            return_value=None,
        )
        patcher.start()
        self.addCleanup(patcher.stop)

    def set_directory(self, user, path):
        client = APIClient()
        client.force_authenticate(user=self.admin)
        return client.patch(
            f"/api/manage/user/{user.pk}/", {"scan_directory": path}, format="json"
        )

    def while_held(self, first, second):
        holder, held = in_thread(first)
        try:
            self.assertTrue(self.reached.wait(WAIT_SECONDS))
            waiter, waited = in_thread(second)
            try:
                waiting = wait_for_a_blocked_session()
            finally:
                self.release.set()
                waiter.join(WAIT_SECONDS)
        finally:
            self.release.set()
            holder.join(WAIT_SECONDS)
        return waiting, held, waited

    def test_a_second_overlapping_claim_waits_and_is_refused(self):
        waiting, held, waited = self.while_held(
            lambda: self.set_directory(self.alice, self.family),
            lambda: self.set_directory(self.bob, self.kids),
        )

        self.assertTrue(waiting, "the second claim never waited on the lock")
        self.assertEqual(200, held["value"].status_code, held["value"].content)
        self.assertEqual(400, waited["value"].status_code, waited["value"].content)
        self.assertEqual(self.family, User.objects.get(pk=self.alice.pk).scan_directory)
        self.assertEqual("", User.objects.get(pk=self.bob.pk).scan_directory)

    def test_an_import_waits_for_a_library_move_and_skips_the_old_folder(self):
        path = os.path.join(self.old, "img.jpg")
        file = create_test_file(path, self.alice)
        walked = WalkedLibrary(library_of(self.alice).version(), [path])

        def import_group():
            try:
                return group_files_into_photo(self.alice, [file], "job-1", walked)
            except LeftLibraryError:
                return "left"

        waiting, held, waited = self.while_held(
            lambda: self.set_directory(self.alice, self.new), import_group
        )

        self.assertTrue(waiting, "the import never waited on the library move")
        self.assertEqual(200, held["value"].status_code, held["value"].content)
        self.assertEqual("left", waited.get("value"), waited)
        self.assertFalse(Photo.objects.owned_by(self.alice).exists())
