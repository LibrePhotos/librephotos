import threading
import time
from unittest import mock

from django.db import connection
from django.test import TransactionTestCase
from rest_framework.exceptions import APIException

from api.jobs import upgrade_tasks
from api.jobs.upgrade_tasks import TASKS_BY_KEY, start_automatic_tasks
from api.models import LongRunningJob, UpgradeTaskState
from api.tests.queue_recorder import QueueRecorder
from api.tests.utils import create_test_upgrade_task_state, create_test_user

WAIT_SECONDS = 60
STRIP = "strip_thumbnail_metadata"


def blocked_sessions() -> int:
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT count(*) FROM pg_stat_activity"
            " WHERE datname = current_database()"
            " AND cardinality(pg_blocking_pids(pid)) > 0"
        )
        row = cursor.fetchone()
    return int(row[0]) if row else 0


def in_thread(work, outcome):
    def run():
        try:
            outcome["value"] = work()
        except APIException as error:
            outcome["error"] = error
        finally:
            connection.close()

    thread = threading.Thread(target=run)
    thread.start()
    return thread


class StartupAndAdminStartPostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("the deadlock needs PostgreSQL's row locks")
        self.admin = create_test_user(is_admin=True)
        create_test_upgrade_task_state(STRIP)
        for patcher in (
            mock.patch.object(upgrade_tasks.color, "can_probe", return_value=True),
            mock.patch.object(
                upgrade_tasks, "legacy_squares_exist", return_value=False
            ),
            mock.patch("api.jobs.store.add", new_callable=QueueRecorder),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def wait_for_a_waiter(self):
        deadline = time.monotonic() + WAIT_SECONDS
        while time.monotonic() < deadline:
            if blocked_sessions() >= 1:
                return True
            time.sleep(0.05)
        return False

    def test_a_startup_and_an_admin_start_do_not_deadlock(self):
        paused = threading.Event()
        release = threading.Event()
        real_record = upgrade_tasks._record_start

        def record_then_hold(state: UpgradeTaskState) -> bool:
            recorded = real_record(state)
            if not paused.is_set():
                paused.set()
                if not release.wait(WAIT_SECONDS):
                    raise TimeoutError("the test never let the startup go")
            return recorded

        startup: dict[str, object] = {}
        admin: dict[str, object] = {}
        with mock.patch.object(upgrade_tasks, "_record_start", record_then_hold):
            holder = in_thread(start_automatic_tasks, startup)
            try:
                self.assertTrue(paused.wait(WAIT_SECONDS))
                waiter = in_thread(
                    lambda: upgrade_tasks.start_task(TASKS_BY_KEY[STRIP], self.admin),
                    admin,
                )
                try:
                    waited = self.wait_for_a_waiter()
                finally:
                    release.set()
                    waiter.join(WAIT_SECONDS)
            finally:
                release.set()
                holder.join(WAIT_SECONDS)

        self.assertTrue(waited)
        self.assertEqual(startup.get("value"), [STRIP])
        refused = admin.get("error")
        self.assertIsInstance(refused, APIException)
        assert isinstance(refused, APIException)
        self.assertEqual(refused.status_code, 409)
        self.assertEqual(
            LongRunningJob.objects.filter(
                job_type=LongRunningJob.JOB_STRIP_THUMBNAIL_METADATA
            ).count(),
            1,
        )
