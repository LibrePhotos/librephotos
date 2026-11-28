import sys
from unittest import mock, skipUnless

from django.test import SimpleTestCase

from api.jobs import worker as worker_module
from api.jobs.worker import Worker
from api.jobs.worker_settings import WorkerSettings
from api.runtime import heap


class Never:
    def is_set(self) -> bool:
        return False


def _worker(seconds: float = 10.0) -> Worker:
    return Worker(0, Never(), [1, 1], WorkerSettings(heap_release_seconds=seconds))


class ReleaseFreeMemoryTest(SimpleTestCase):
    @skipUnless(sys.platform == "linux", "glibc's malloc_trim exists on Linux only")
    def test_the_free_heap_goes_back_to_the_system_on_linux(self):
        self.assertTrue(heap.release_free_memory())

    @skipUnless(sys.platform != "linux", "the other platforms have no malloc_trim")
    def test_nothing_happens_elsewhere(self):
        self.assertFalse(heap.release_free_memory())


class WorkerHeapReleaseTest(SimpleTestCase):
    def test_nothing_is_released_before_a_task_ran(self):
        worker = _worker()
        with mock.patch.object(worker_module.heap, "release_free_memory") as release:
            worker.release_heap(force=True)

        release.assert_not_called()

    def test_after_a_task_the_heap_is_released_at_most_once_per_interval(self):
        worker = _worker()
        with mock.patch.object(worker_module.heap, "release_free_memory") as release:
            worker.heap_released_at -= 11
            worker.heap_dirty = True
            worker.release_heap(force=False)
            worker.heap_dirty = True
            worker.release_heap(force=False)

        self.assertEqual(1, release.call_count)

    def test_a_worker_that_found_no_task_releases_what_its_last_tasks_left(self):
        worker = _worker()
        with mock.patch.object(worker_module.heap, "release_free_memory") as release:
            worker.heap_dirty = True
            worker.release_heap(force=True)
            worker.release_heap(force=True)

        self.assertEqual(1, release.call_count)

    def test_zero_seconds_turns_it_off(self):
        worker = _worker(seconds=0)
        with mock.patch.object(worker_module.heap, "release_free_memory") as release:
            worker.heap_dirty = True
            worker.release_heap(force=True)

        release.assert_not_called()

    def test_the_loop_releases_after_tasks_and_when_it_runs_dry(self):
        worker = _worker()
        with (
            mock.patch.object(worker, "run_one", side_effect=[True, False]),
            mock.patch.object(worker, "idle_too_long", return_value=True),
            mock.patch.object(worker, "_park"),
            mock.patch.object(worker_module.heap, "release_free_memory") as release,
        ):
            self.assertEqual(worker_module.EXIT_IDLE, worker._loop())

        self.assertEqual(1, release.call_count)
