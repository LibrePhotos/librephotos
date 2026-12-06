import logging
import tempfile
from pathlib import Path

from django.db import OperationalError, connection, connections
from django.test import TestCase, override_settings

from api.models.error_report import ErrorReport
from api.tests.error_reports.harness import capturing, no_network

logger = logging.getLogger("api.jobs.worker")


def _unreachable_database() -> OperationalError:
    folder = tempfile.TemporaryDirectory()
    default = connections["default"]
    settings = {
        **default.settings_dict,
        "NAME": str(Path(folder.name) / "missing" / "db.sqlite3"),
    }
    unreachable = type(default)(settings, alias="unreachable")
    try:
        unreachable.ensure_connection()
    except OperationalError as error:
        return error
    finally:
        unreachable.close()
        folder.cleanup()
    raise AssertionError("the database opened")


def _failed_query() -> OperationalError:
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT * FROM no_such_table")
    except OperationalError as error:
        return error
    raise AssertionError("the query ran")


@override_settings(SENTRY_DSN="")
class DatabaseUnreachableIsNotAReportTest(TestCase):
    def setUp(self) -> None:
        level = logger.level
        logger.setLevel(logging.ERROR)
        self.addCleanup(logger.setLevel, level)

    def _reports(self, error: OperationalError) -> int:
        with no_network(), capturing():
            logger.error("could not renew its lease", exc_info=error)
        return ErrorReport.objects.count()

    def test_a_database_that_cannot_be_reached_is_not_a_report(self) -> None:
        self.assertEqual(self._reports(_unreachable_database()), 0)

    def test_the_wrapped_driver_error_is_not_a_report_either(self) -> None:
        error = _unreachable_database()
        self.assertIsNotNone(error.__cause__)
        wrapper = RuntimeError("request failed")
        wrapper.__cause__ = error

        with no_network(), capturing():
            logger.error("request failed", exc_info=wrapper)

        self.assertEqual(ErrorReport.objects.count(), 0)

    def test_a_query_that_fails_is_still_a_report(self) -> None:
        self.assertEqual(self._reports(_failed_query()), 1)

    def test_a_bug_while_handling_the_connect_error_is_still_a_report(self) -> None:
        error = _unreachable_database()
        bug = AttributeError("no attribute 'lease'")
        try:
            try:
                raise error
            except OperationalError:
                raise bug
        except AttributeError:
            pass
        self.assertIs(bug.__context__, error)
        self.assertEqual(self._reports(bug), 1)
