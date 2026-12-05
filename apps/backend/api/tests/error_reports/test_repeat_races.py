from unittest.mock import patch

from django.db import connection
from django.test import TransactionTestCase

from api.error_reports import background, store
from api.error_reports.scrub import SOURCE_SERVER, JsonObject
from api.models import ErrorReport
from api.tests.error_reports.test_store import error_event


class SaveEventIsOneStepTest(TransactionTestCase):
    def test_the_repeat_check_and_the_new_report_share_one_locked_transaction(
        self,
    ) -> None:
        steps: list[tuple[str, bool]] = []
        real_hold = store.hold_fingerprint
        real_title = store.title

        def hold(digest: str) -> None:
            steps.append(("lock", connection.in_atomic_block))
            real_hold(digest)

        def title_while_saving(scrubbed: JsonObject) -> str:
            steps.append(("create", connection.in_atomic_block))
            return real_title(scrubbed)

        with (
            patch.object(store, "hold_fingerprint", hold),
            patch.object(store, "title", title_while_saving),
        ):
            store.save_event(error_event(), SOURCE_SERVER)

        self.assertEqual(steps, [("lock", True), ("create", True)])

    def test_a_repeat_is_counted_on_the_one_report(self) -> None:
        store.save_event(error_event(), SOURCE_SERVER)
        report, created = store.save_event(error_event(), SOURCE_SERVER)

        self.assertFalse(created)
        self.assertEqual(report.occurrences, 2)
        self.assertEqual(ErrorReport.objects.count(), 1)


class ForkedWorkerStartsEmptyTest(TransactionTestCase):
    def test_a_forked_process_gets_a_queue_of_its_own(self) -> None:
        before = background._workers[0]
        self.addCleanup(background._workers.__setitem__, 0, before)

        background.start_empty_after_fork()

        self.assertIsNot(background._workers[0], before)
