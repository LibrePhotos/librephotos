import threading
import time
from unittest.mock import patch

from django.db import connection
from django.test import TransactionTestCase

from api.directory_watcher import utils
from api.jobs import upload_import
from api.jobs.upload_import import UploadOutcome, attach_upload, record_upload
from api.models import LongRunningJob
from api.tests.utils import create_test_user

WAIT_SECONDS = 60


def blocked_sessions():
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT count(*) FROM pg_stat_activity"
            " WHERE datname = current_database()"
            " AND cardinality(pg_blocking_pids(pid)) > 0"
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


class UploadCountPostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("the waiter is seen through pg_blocking_pids")
        self.user = create_test_user()
        self.job = attach_upload(self.user)
        attach_upload(self.user)
        LongRunningJob.objects.filter(pk=self.job.pk).update(sealed=True)
        patcher = patch.object(upload_import, "request_upload_followups")
        patcher.start()
        self.addCleanup(patcher.stop)

    def wait_for_a_waiter(self):
        deadline = time.monotonic() + WAIT_SECONDS
        while time.monotonic() < deadline:
            if blocked_sessions() >= 1:
                return True
            time.sleep(0.05)
        return False

    def test_two_deliveries_of_one_upload_count_it_once(self):
        paused = threading.Event()
        release = threading.Event()
        real_update = utils.update_job_result

        def hold_the_commit(job_id, mutate, **kwargs):
            if not paused.is_set():
                paused.set()
                if not release.wait(WAIT_SECONDS):
                    raise TimeoutError("the test never let the commit go")
            return real_update(job_id, mutate, **kwargs)

        def deliver():
            record_upload(self.job.job_id, UploadOutcome("p1", "/up/a.jpg"))
            return True

        with patch.object(upload_import, "update_job_result", hold_the_commit):
            holder, held = in_thread(deliver)
            try:
                self.assertTrue(paused.wait(WAIT_SECONDS))
                waiter, waited = in_thread(deliver)
                try:
                    waiting = self.wait_for_a_waiter()
                finally:
                    release.set()
                    waiter.join(WAIT_SECONDS)
            finally:
                release.set()
                holder.join(WAIT_SECONDS)

        self.assertTrue(waiting, "the second delivery never waited for the first")
        self.assertIn("value", held)
        self.assertIn("value", waited)
        job = LongRunningJob.objects.get(pk=self.job.pk)
        self.assertEqual(1, job.progress_current)
        self.assertFalse(job.finished)
