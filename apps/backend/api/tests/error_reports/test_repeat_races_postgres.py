import threading
import time
from unittest.mock import patch

from django.db import connection
from django.test import TransactionTestCase

from api.error_reports import store
from api.error_reports.scrub import SOURCE_SERVER, JsonObject
from api.models import ErrorReport
from api.tests.error_reports.test_store import error_event

WAIT_SECONDS = 60


def blocked_sessions() -> int:
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT count(*) FROM pg_stat_activity"
            " WHERE datname = current_database()"
            " AND cardinality(pg_blocking_pids(pid)) > 0"
        )
        row = cursor.fetchone()
    return int(row[0]) if row else 0


class SameErrorInTwoProcessesPostgresTest(TransactionTestCase):
    def setUp(self) -> None:
        if connection.vendor != "postgresql":
            self.skipTest("the waiter is seen through pg_blocking_pids")

    def wait_for_a_waiter(self) -> bool:
        deadline = time.monotonic() + WAIT_SECONDS
        while time.monotonic() < deadline:
            if blocked_sessions() >= 1:
                return True
            time.sleep(0.05)
        return False

    def test_two_saves_of_one_error_make_one_report(self) -> None:
        paused = threading.Event()
        release = threading.Event()
        real_title = store.title
        created: list[bool] = []

        def title_held_open(scrubbed: JsonObject) -> str:
            if not paused.is_set():
                paused.set()
                if not release.wait(WAIT_SECONDS):
                    raise TimeoutError("the test never let the save go")
            return real_title(scrubbed)

        def save() -> None:
            try:
                created.append(store.save_event(error_event(), SOURCE_SERVER)[1])
            finally:
                connection.close()

        with patch.object(store, "title", title_held_open):
            holder = threading.Thread(target=save)
            holder.start()
            self.assertTrue(paused.wait(WAIT_SECONDS))
            waiter = threading.Thread(target=save)
            waiter.start()
            try:
                waited = self.wait_for_a_waiter()
            finally:
                release.set()
                waiter.join(WAIT_SECONDS)
                holder.join(WAIT_SECONDS)

        self.assertTrue(waited)
        self.assertEqual(sorted(created), [False, True])
        self.assertEqual(
            list(ErrorReport.objects.values_list("occurrences", flat=True)), [2]
        )
