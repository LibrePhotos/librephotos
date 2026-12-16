import time

from django.test import TestCase

from api.jobs.pool import Pool, PoolSettings


def ended_before_its_handles_arrived() -> PermissionError:
    error = PermissionError(13, "Access is denied")
    error.add_note("when serializing multiprocessing.synchronize.Event object")
    error.add_note("when serializing multiprocessing.context.SpawnProcess object")
    return error


class EndsAtStart:
    error: OSError = ended_before_its_handles_arrived()
    started = 0

    def __init__(self, **kwargs: object) -> None:
        self.pid = None

    def start(self) -> None:
        type(self).started += 1
        raise type(self).error


class WorkerStartFailureTest(TestCase):
    def setUp(self):
        EndsAtStart.started = 0
        EndsAtStart.error = ended_before_its_handles_arrived()
        self.pool = Pool(PoolSettings(workers=1))
        self.pool.process_class = EndsAtStart

    def test_a_worker_that_ends_while_starting_does_not_stop_the_pool(self):
        with self.assertLogs("api.jobs.pool", "WARNING") as logs:
            self.pool.tick()

        self.assertEqual(1, EndsAtStart.started)
        self.assertEqual({}, self.pool.processes)
        self.assertIn(0, self.pool.restart_at)
        self.assertIn("trying again in 2 s", logs.output[0])

    def test_a_worker_that_keeps_ending_is_tried_again_less_often(self):
        delays = []
        with self.assertLogs("api.jobs.pool", "WARNING"):
            for _ in range(8):
                self.pool.restart_at.clear()
                before = time.monotonic()
                self.pool.start_missing()
                delays.append(round(self.pool.restart_at[0] - before))

        self.assertEqual([2, 4, 8, 16, 32, 60, 60, 60], delays)

    def test_a_worker_waiting_to_be_tried_again_is_not_started_early(self):
        with self.assertLogs("api.jobs.pool", "WARNING"):
            self.pool.tick()
            self.pool.tick()

        self.assertEqual(1, EndsAtStart.started)

    def test_a_missing_worker_program_still_reaches_the_launcher(self):
        EndsAtStart.error = FileNotFoundError(2, "The system cannot find the file")

        with self.assertRaises(FileNotFoundError):
            self.pool.start_missing()
