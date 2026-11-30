import threading
import time
from unittest.mock import patch

from django.db import connection
from django.test import TransactionTestCase

from api.models import Photo
from api.models.duplicate import Duplicate, KeptPhotoInTrashError
from api.tests.utils import create_test_duplicate, create_test_photo, create_test_user

WAIT_SECONDS = 60


def lock_waiters():
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT count(*) FROM pg_stat_activity"
            " WHERE wait_event_type = 'Lock' AND datname = current_database()"
        )
        return cursor.fetchone()[0]


def in_thread(work):
    outcome = {}

    def run():
        try:
            outcome["value"] = work()
        except KeptPhotoInTrashError as error:
            outcome["error"] = error
        finally:
            connection.close()

    thread = threading.Thread(target=run)
    thread.start()
    return thread, outcome


class ConcurrentResolvePostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("the photo row locks are PostgreSQL row locks")
        self.user = create_test_user()
        self.p, self.q, self.r = sorted(
            (create_test_photo(owner=self.user) for _ in range(3)),
            key=lambda photo: photo.pk,
        )
        self.exact = create_test_duplicate(
            owner=self.user, duplicate_type=Duplicate.DuplicateType.EXACT_COPY
        )
        self.exact.photos.add(self.p, self.q)
        self.visual = create_test_duplicate(
            owner=self.user, duplicate_type=Duplicate.DuplicateType.VISUAL_DUPLICATE
        )
        self.visual.photos.add(self.p, self.q, self.r)

    def wait_for_a_waiter(self):
        deadline = time.monotonic() + WAIT_SECONDS
        while time.monotonic() < deadline:
            if lock_waiters() >= 1:
                return True
            time.sleep(0.05)
        return False

    def live(self):
        photos = Photo.objects.filter(pk__in=[self.p.pk, self.q.pk, self.r.pk])
        return set(photos.filter(in_trashcan=False).values_list("pk", flat=True))

    def resolve_both(self, first, first_keep, second, second_keep):
        first_group = Duplicate.objects.get(pk=first.pk)
        second_group = Duplicate.objects.get(pk=second.pk)
        first_kept = Photo.objects.get(pk=first_keep.pk)
        second_kept = Photo.objects.get(pk=second_keep.pk)
        locked = threading.Event()
        release = threading.Event()
        real_undo = Duplicate._undo_resolution

        def hold_after_the_lock(group):
            if group.pk == first.pk and not locked.is_set():
                locked.set()
                if not release.wait(WAIT_SECONDS):
                    raise TimeoutError("the test never let the first resolve go")
            return real_undo(group)

        with patch.object(Duplicate, "_undo_resolution", hold_after_the_lock):
            holder, held = in_thread(lambda: first_group.resolve(first_kept))
            try:
                self.assertTrue(locked.wait(WAIT_SECONDS))
                waiter, waited = in_thread(lambda: second_group.resolve(second_kept))
                try:
                    waiting = self.wait_for_a_waiter()
                finally:
                    release.set()
                    waiter.join(WAIT_SECONDS)
            finally:
                release.set()
                holder.join(WAIT_SECONDS)

        self.assertTrue(waiting, "the second resolve never waited on the photos")
        return held, waited

    def test_the_visual_resolve_waits_and_refuses_the_photo_the_exact_one_trashed(
        self,
    ):
        held, waited = self.resolve_both(self.exact, self.p, self.visual, self.q)

        self.assertIn("value", held, held)
        self.assertIsInstance(waited.get("error"), KeptPhotoInTrashError)
        self.assertEqual(self.live(), {self.p.pk, self.r.pk})
        self.assertEqual(
            Duplicate.objects.get(pk=self.visual.pk).review_status,
            Duplicate.ReviewStatus.PENDING,
        )

    def test_the_exact_resolve_waits_and_refuses_the_photo_the_visual_one_trashed(
        self,
    ):
        held, waited = self.resolve_both(self.visual, self.q, self.exact, self.p)

        self.assertIn("value", held, held)
        self.assertIsInstance(waited.get("error"), KeptPhotoInTrashError)
        self.assertEqual(self.live(), {self.q.pk})
        self.assertEqual(
            Duplicate.objects.get(pk=self.exact.pk).review_status,
            Duplicate.ReviewStatus.PENDING,
        )
