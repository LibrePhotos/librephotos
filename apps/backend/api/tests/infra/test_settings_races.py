from collections.abc import Callable
from datetime import timedelta
from unittest.mock import patch

from constance import config as site_config
from constance.backends.database import DatabaseBackend
from constance.models import Constance
from constance.test import override_config
from django.db import connection
from django.test import TestCase, TransactionTestCase, override_settings
from django.utils import timezone

from api.directory_watcher import scan_schedule
from api.directory_watcher.scan_schedule import SCHEDULED_SCANS, sync_scan_schedule
from api.jobs import queue
from api.jobs.queue import ensure_schedule
from api.models import TaskSchedule
from api.runtime import features
from api.runtime.features import feature_enabled, forget_site_switches
from api.tests.derived_race_threads import HOLDER, WAITER, HeldRace
from api.updates import check
from api.updates.check import CheckFailedError, CheckResult, check_for_updates

CLEANUP = "api.photos.retention.cleanup_deleted_photos"


def first_time_only(work: Callable[[], object]) -> Callable[..., None]:
    left = [work]

    def run(*args: object) -> None:
        if left:
            left.pop()()

    return run


def save_auto_scan(frequency: str) -> None:
    site_config.AUTO_SCAN = frequency
    sync_scan_schedule()


class ScheduleFollowsTheSettingTest(TestCase):
    def save_after_the_other(self, mine: str, other: str) -> None:
        site_config.AUTO_SCAN = mine
        with patch.object(
            scan_schedule,
            "hold_schedules",
            first_time_only(lambda: save_auto_scan(other)),
        ):
            sync_scan_schedule()

    def scheduled(self) -> list[str]:
        return list(
            TaskSchedule.objects.filter(func=SCHEDULED_SCANS).values_list(
                "name", flat=True
            )
        )

    @override_config(AUTO_SCAN="daily")
    def test_turning_it_off_does_not_remove_a_schedule_turned_on_meanwhile(self):
        self.save_after_the_other(mine="off", other="daily")

        self.assertEqual(self.scheduled(), ["Library scan: every day at 03:00"])

    @override_config(AUTO_SCAN="off")
    def test_the_last_saved_frequency_is_the_one_scheduled(self):
        self.save_after_the_other(mine="daily", other="hourly")

        self.assertEqual(self.scheduled(), ["Library scan: every hour"])

    def test_two_servers_starting_at_once_make_one_schedule(self):
        with patch.object(
            queue,
            "hold_schedules",
            first_time_only(
                lambda: ensure_schedule(CLEANUP, schedule_type=TaskSchedule.DAILY)
            ),
        ):
            made = ensure_schedule(CLEANUP, schedule_type=TaskSchedule.DAILY)

        self.assertFalse(made)
        self.assertEqual(TaskSchedule.objects.filter(func=CLEANUP).count(), 1)


class ExtraSchedulesTest(TestCase):
    def setUp(self):
        TaskSchedule.objects.all().delete()

    def test_extra_rows_of_one_schedule_are_removed(self):
        now = timezone.now()
        for hours in (5, 2, 9):
            TaskSchedule.objects.create(
                func=CLEANUP,
                schedule_type=TaskSchedule.DAILY,
                next_run=now + timedelta(hours=hours),
            )
        other = TaskSchedule.objects.create(
            func="api.photos.zip_downloads.delete_zip_file",
            schedule_type=TaskSchedule.ONCE,
        )

        self.assertFalse(ensure_schedule(CLEANUP, schedule_type=TaskSchedule.DAILY))

        kept = TaskSchedule.objects.get(func=CLEANUP)
        self.assertEqual(kept.next_run, now + timedelta(hours=2))
        self.assertTrue(TaskSchedule.objects.filter(pk=other.pk).exists())


class SchedulesPostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("SQLite lets one writer in at a time")
        TaskSchedule.objects.all().delete()

    def test_a_second_save_waits_for_the_first_and_wins(self):
        race = HeldRace()
        site_config.AUTO_SCAN = "off"
        real_remove = scan_schedule.remove_schedule

        def remove_then_hold(func: str) -> bool:
            removed = real_remove(func)
            race.hold_once()
            return removed

        with patch.object(scan_schedule, "remove_schedule", remove_then_hold):
            race.run(
                hold=sync_scan_schedule,
                wait=lambda: save_auto_scan("daily"),
            )

        self.assertEqual({HOLDER, WAITER}, race.finished)
        self.assertTrue(race.blocked)
        self.assertEqual(TaskSchedule.objects.filter(func=SCHEDULED_SCANS).count(), 1)

    def test_two_servers_starting_at_once_make_one_schedule(self):
        race = HeldRace()
        real_create = TaskSchedule.objects.create

        def create_then_hold(**fields: object) -> TaskSchedule:
            schedule = real_create(**fields)
            race.hold_once()
            return schedule

        def start() -> bool:
            return ensure_schedule(CLEANUP, schedule_type=TaskSchedule.DAILY)

        with patch.object(TaskSchedule.objects, "create", create_then_hold):
            race.run(hold=start, wait=start)

        self.assertTrue(race.blocked)
        self.assertEqual(race.answers, {HOLDER: True, WAITER: False})
        self.assertEqual(TaskSchedule.objects.filter(func=CLEANUP).count(), 1)


class FirstSaveDuringAReadTest(TestCase):
    def test_the_default_is_not_written_over_the_saved_value(self):
        Constance.objects.all().delete()
        real_get = DatabaseBackend.get
        save = first_time_only(lambda: setattr(site_config, "UPDATE_CHECK", False))

        def get_then_save(backend: DatabaseBackend, key: str) -> object:
            value = real_get(backend, key)
            save()
            return value

        with patch.object(DatabaseBackend, "get", get_then_save):
            seen = site_config.UPDATE_CHECK

        self.assertFalse(seen)
        self.assertFalse(site_config.UPDATE_CHECK)

    def test_a_setting_nobody_saved_reads_as_its_default(self):
        Constance.objects.all().delete()

        self.assertTrue(site_config.UPDATE_CHECK)
        self.assertEqual(site_config.AUTO_SCAN_TIME, "03:00")


class SwitchSavedDuringAReadTest(TestCase):
    def setUp(self):
        forget_site_switches()
        self.addCleanup(forget_site_switches)

    def test_the_old_values_are_not_kept(self):
        real_read = features._read_site_switches

        def read_then_save() -> dict[str, bool]:
            values = real_read()
            site_config.FACE_DETECTION_ENABLED = False
            return values

        with patch.object(features, "_read_site_switches", read_then_save):
            feature_enabled("FACE_DETECTION")

        self.assertFalse(feature_enabled("FACE_DETECTION"))


@override_settings(IMAGE_TAG="1.3.0", INSTALL_TYPE="docker", UPDATE_CHECK_ALLOWED=True)
class UpdateFoundDuringAFailedCheckTest(TestCase):
    def test_a_failed_check_keeps_the_release_another_check_just_found(self):
        site_config.UPDATE_CHECK_RESULT = CheckResult("", latest="1.4.0").to_json()

        def other_check_finds_one() -> None:
            site_config.UPDATE_CHECK_RESULT = CheckResult("", latest="1.5.0").to_json()

        with (
            patch.object(
                check, "hold_until_commit", first_time_only(other_check_finds_one)
            ),
            patch.object(check, "fetch_releases", side_effect=CheckFailedError("down")),
        ):
            status = check_for_updates()

        self.assertEqual(status["latest"], "1.5.0")
        self.assertEqual(status["error"], "down")
