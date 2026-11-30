import glob
import os
import shutil
import tempfile
import threading
import time
from datetime import timedelta
from unittest import mock

from django.db import connection, transaction
from django.db.models.functions import Now
from django.test import TransactionTestCase

from api.albums import auto_albums
from api.models import File, LongRunningJob, Photo, PhotoStack, StagedDeletion
from api.models.photo import trash_photos
from api.models.staged_deletion import STAGING_LEASE
from api.photos import files
from api.tests.utils import (
    create_test_file,
    create_test_job,
    create_test_photo,
    create_test_stack,
    create_test_user,
)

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


class Pause:
    def __init__(self):
        self.reached = threading.Event()
        self.release = threading.Event()

    def hold(self):
        if self.reached.is_set():
            return
        self.reached.set()
        if not self.release.wait(WAIT_SECONDS):
            raise TimeoutError("the test never let the first transaction go")


class TrashRacesPostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("the removal's row locks are PostgreSQL row locks")
        self.root = tempfile.mkdtemp(prefix="librephotos-trash-pg-")
        self.addCleanup(shutil.rmtree, self.root, ignore_errors=True)
        self.user = create_test_user(scan_directory=self.root)

    def run_held(self, first, second, pause):
        holder, held = in_thread(first)
        try:
            self.assertTrue(pause.reached.wait(WAIT_SECONDS))
            waiter, waited = in_thread(second)
            try:
                blocked = wait_for_a_blocked_session()
            finally:
                pause.release.set()
                waiter.join(WAIT_SECONDS)
        finally:
            pause.release.set()
            holder.join(WAIT_SECONDS)
        self.assertIn("value", held)
        self.assertIn("value", waited)
        return blocked, held, waited

    def held_after_staging(self, pause):
        real_stage = files._stage_for_deletion

        def stage_then_hold(paths, journal):
            staged = real_stage(paths, journal)
            pause.hold()
            return staged

        return mock.patch.object(files, "_stage_for_deletion", stage_then_hold)

    def test_two_removals_of_the_photos_sharing_a_file_delete_it(self):
        path = os.path.join(self.root, "IMG_1.png")
        shared = create_test_file(path, self.user, on_disk=True)
        first, second = (
            create_test_photo(owner=owner, main_file=shared)
            for owner in (self.user, create_test_user())
        )
        for photo in (first, second):
            photo.files.add(shared)
        trash_photos(Photo.objects.filter(pk__in=[first.pk, second.pk]))
        pause = Pause()

        with self.held_after_staging(pause):
            blocked, held, waited = self.run_held(
                lambda: files.remove_photo(Photo.objects.get(pk=first.pk)),
                lambda: files.remove_photo(Photo.objects.get(pk=second.pk)),
                pause,
            )

        self.assertTrue(blocked, "the second removal never waited on the file row")
        self.assertTrue(held["value"])
        self.assertTrue(waited["value"])
        self.assertFalse(File.objects.filter(pk=shared.pk).exists())
        self.assertEqual(os.listdir(self.root), [])
        self.assertFalse(StagedDeletion.objects.exists())

    def test_removing_the_last_two_photos_of_a_stack_dissolves_it(self):
        keep, first, second = (create_test_photo(owner=self.user) for _ in range(3))
        stack = create_test_stack(
            owner=self.user,
            stack_type=PhotoStack.StackType.MANUAL,
            primary_photo=keep,
        )
        stack.photos.add(keep, first, second)
        trash_photos(Photo.objects.filter(pk__in=[first.pk, second.pk]))
        pause = Pause()

        with self.held_after_staging(pause):
            blocked, held, waited = self.run_held(
                lambda: files.remove_photo(Photo.objects.get(pk=first.pk)),
                lambda: files.remove_photo(Photo.objects.get(pk=second.pk)),
                pause,
            )

        self.assertTrue(blocked, "the second removal never waited on the stack row")
        self.assertTrue(held["value"])
        self.assertTrue(waited["value"])
        self.assertFalse(PhotoStack.objects.filter(pk=stack.pk).exists())

    def test_delete_missing_keeps_a_photo_a_scan_relinks_meanwhile(self):
        photo = create_test_photo(owner=self.user)
        file = photo.main_file
        photo.files.remove(file)
        File.objects.filter(pk=file.pk).update(missing=True)
        os.remove(file.path)
        job = create_test_job(self.user, LongRunningJob.JOB_DELETE_MISSING_PHOTOS)
        pause = Pause()

        def relink():
            with transaction.atomic():
                File.objects.filter(pk=file.pk).update(missing=False)
                Photo.objects.get(pk=photo.pk).files.add(file)
                pause.hold()

        blocked, _held, _waited = self.run_held(
            relink,
            lambda: auto_albums.delete_missing_photos(self.user, job.job_id),
            pause,
        )

        self.assertTrue(blocked, "the batch never waited on the relinked photo")
        self.assertTrue(Photo.objects.filter(pk=photo.pk).exists())
        self.assertEqual(list(File.objects.get(pk=file.pk).photo_set.all()), [photo])

    def test_the_sweep_skips_a_removal_that_is_still_running(self):
        path = os.path.join(self.root, "IMG_1.png")
        file = create_test_file(path, self.user, on_disk=True)
        photo = create_test_photo(owner=self.user, main_file=file, in_trashcan=True)
        photo.files.add(file)
        real_journal = files._journal_staging
        pause = Pause()

        def journal_with_an_expired_lease(photo, token):
            journal = real_journal(photo, token)
            StagedDeletion.objects.update(
                staged_at=Now() - STAGING_LEASE - timedelta(minutes=1)
            )
            return journal

        with (
            mock.patch.object(files, "_journal_staging", journal_with_an_expired_lease),
            self.held_after_staging(pause),
        ):
            holder, held = in_thread(lambda: files.remove_photo(photo))
            try:
                self.assertTrue(pause.reached.wait(WAIT_SECONDS))
                sweeper, swept = in_thread(files.sweep_staged_deletions)
                sweeper.join(WAIT_SECONDS)
                on_disk_during_the_removal = glob.glob(path + "*")
            finally:
                pause.release.set()
                holder.join(WAIT_SECONDS)

        self.assertEqual(swept["value"], files.StagedSweep(0, 0, 0, 0))
        self.assertEqual(len(on_disk_during_the_removal), 1)
        self.assertNotEqual(on_disk_during_the_removal, [path])
        self.assertTrue(held["value"])
        self.assertEqual(os.listdir(self.root), [])
        self.assertFalse(File.objects.filter(pk=file.pk).exists())
        self.assertFalse(StagedDeletion.objects.exists())
