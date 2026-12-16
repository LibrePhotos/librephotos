import time

from django.test import TestCase

from api.jobs.pool import START_FAILURES_REPORTED, Pool, PoolSettings


def access_denied() -> PermissionError:
    return PermissionError(13, "Access is denied")


def duplicate_for_child(error: OSError) -> None:
    raise error


class EndsAtStart:
    error: OSError = access_denied()
    handing_over = True
    started = 0

    def __init__(self, **kwargs: object) -> None:
        self.pid = None

    def start(self) -> None:
        type(self).started += 1
        if type(self).handing_over:
            duplicate_for_child(type(self).error)
        raise type(self).error


class WorkerStartFailureTest(TestCase):
    def setUp(self):
        EndsAtStart.started = 0
        EndsAtStart.error = access_denied()
        EndsAtStart.handing_over = True
        self.pool = Pool(PoolSettings(workers=1))
        self.pool.process_class = EndsAtStart

    def start_again(self, times: int) -> list[int]:
        delays = []
        for _ in range(times):
            self.pool.restart_at.clear()
            before = time.monotonic()
            self.pool.start_missing()
            delays.append(round(self.pool.restart_at[0] - before))
        return delays

    def test_a_worker_that_ends_while_starting_does_not_stop_the_pool(self):
        with self.assertLogs("api.jobs.pool", "WARNING") as logs:
            self.pool.tick()

        self.assertEqual(1, EndsAtStart.started)
        self.assertEqual({}, self.pool.processes)
        self.assertIn(0, self.pool.restart_at)
        self.assertIn("trying again in 2 s", logs.output[0])

    def test_a_worker_that_keeps_ending_is_tried_again_less_often(self):
        with self.assertLogs("api.jobs.pool", "WARNING"):
            delays = self.start_again(8)

        self.assertEqual([2, 4, 8, 16, 32, 60, 60, 60], delays)

    def test_a_worker_that_never_starts_is_reported_once(self):
        with self.assertLogs("api.jobs.pool", "WARNING") as logs:
            self.start_again(START_FAILURES_REPORTED + 5)

        levels = [record.levelname for record in logs.records]
        self.assertEqual(["ERROR"], [level for level in levels if level != "WARNING"])
        self.assertEqual("ERROR", levels[START_FAILURES_REPORTED - 1])

    def test_a_worker_waiting_to_be_tried_again_is_not_started_early(self):
        with self.assertLogs("api.jobs.pool", "WARNING"):
            self.pool.tick()
            self.pool.tick()

        self.assertEqual(1, EndsAtStart.started)

    def test_a_worker_program_windows_will_not_start_stops_the_pool(self):
        EndsAtStart.handing_over = False

        with self.assertRaises(PermissionError):
            self.pool.start_missing()

    def test_a_missing_worker_program_still_reaches_the_launcher(self):
        EndsAtStart.error = FileNotFoundError(2, "The system cannot find the file")
        EndsAtStart.handing_over = False

        with self.assertRaises(FileNotFoundError):
            self.pool.start_missing()
