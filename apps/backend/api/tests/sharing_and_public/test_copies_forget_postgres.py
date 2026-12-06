import threading
import time

from django.db import connection, transaction
from django.test import TransactionTestCase

from api.models import LibraryShare, QueuedTask
from api.tests.utils import create_test_library_share, create_test_user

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


class CopiesForgetPostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("the owner row lock is a PostgreSQL row lock")
        self.owner = create_test_user()
        self.first = create_test_library_share(
            owner=self.owner, recipient=create_test_user()
        )
        self.second = create_test_library_share(
            owner=self.owner, recipient=create_test_user()
        )

    def forget_tasks(self):
        return QueuedTask.objects.filter(
            func="api.sharing.copies.forget_owner_copies"
        ).count()

    def test_two_last_shares_ending_at_once_queue_the_forget(self):
        deleted = threading.Event()
        release = threading.Event()

        def delete_first_and_hold():
            with transaction.atomic():
                LibraryShare.objects.get(pk=self.first.pk).delete()
                deleted.set()
                if not release.wait(WAIT_SECONDS):
                    raise TimeoutError("the test never let the first delete commit")
            return True

        holder, held = in_thread(delete_first_and_hold)
        try:
            self.assertTrue(deleted.wait(WAIT_SECONDS))
            waiter, waited = in_thread(
                lambda: LibraryShare.objects.get(pk=self.second.pk).delete()
            )
            try:
                waiting = wait_for_a_blocked_session()
            finally:
                release.set()
                waiter.join(WAIT_SECONDS)
        finally:
            release.set()
            holder.join(WAIT_SECONDS)

        self.assertTrue(waiting, "the second delete never waited on the owner row")
        self.assertIn("value", held)
        self.assertIn("value", waited)
        self.assertFalse(LibraryShare.objects.owned_by(self.owner).exists())
        self.assertEqual(1, self.forget_tasks())
