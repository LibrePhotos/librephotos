import datetime
import os
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone

from api.directory_watcher.utils import item_key, update_scan_counter
from api.jobs import pool as pool_module
from api.jobs import store
from api.jobs.pool import VOUCH_LIMIT, Pool, PoolSettings
from api.jobs.queue import enqueue_task
from api.jobs.worker import EXIT_MEMORY, Worker, run_task
from api.jobs.worker_settings import WorkerSettings
from api.models import LongRunningJob, QueuedTask
from api.models.task_queue import (
    CANCELLED,
    FAILED,
    QUEUED,
    RUNNING,
    WAITING,
    WorkerProcess,
)
from api.tests.utils import (
    create_test_job,
    create_test_user,
    create_test_worker_process,
)

W1 = "hostA:0:100"
W2 = "hostA:1:101"
RUNS: list[str] = []


class KilledError(Exception):
    pass


def noop() -> None:
    RUNS.append("noop")


def _claim(job_id: str) -> LongRunningJob | None:
    job = LongRunningJob.objects.get(job_id=job_id)
    lrj = LongRunningJob.claim(job.started_by, job.job_type, job_id)
    RUNS.append("skipped" if lrj is None else "worked")
    return lrj


def inline_head(job_id: str) -> None:
    lrj = _claim(job_id)
    if lrj is not None:
        lrj.complete()


def piece(number: int, job_id: str) -> None:
    update_scan_counter(job_id, item=item_key("piece", number))


def fan_out_head(job_id: str) -> None:
    lrj = _claim(job_id)
    if lrj is None:
        return
    lrj.update_progress(current=0, target=2)
    for number in (1, 2):
        enqueue_task(piece, number, job_id)


def _make_claimable(task: QueuedTask) -> None:
    QueuedTask.objects.filter(pk=task.pk).update(run_after=timezone.now())


def _expire(task: QueuedTask) -> None:
    QueuedTask.objects.filter(pk=task.pk).update(
        lease_until=timezone.now() - datetime.timedelta(seconds=1)
    )


def _run_next(worker: str) -> QueuedTask:
    task = store.claim(worker, ["default"])
    assert task is not None
    run_task(task)
    return task


def _run_all(worker: str) -> None:
    while QueuedTask.objects.filter(status=QUEUED).exists():
        QueuedTask.objects.update(run_after=timezone.now())
        _run_next(worker)


class Never:
    def is_set(self) -> bool:
        return False


class ExitedForMemory:
    pid = os.getpid()
    exitcode = EXIT_MEMORY

    def is_alive(self) -> bool:
        return False

    def join(self, timeout: float | None = None) -> None:
        return None


class Unkillable:
    pid = os.getpid()

    def is_alive(self) -> bool:
        return True

    def join(self, timeout: float | None = None) -> None:
        return None


class LiveProcess:
    def __init__(self, pid: int) -> None:
        self.pid = pid

    def is_alive(self) -> bool:
        return True


class RetriedJobHeadTest(TestCase):
    def setUp(self) -> None:
        RUNS.clear()
        self.user = create_test_user()
        self.job = create_test_job(self.user, LongRunningJob.JOB_CLUSTER_ALL_FACES)

    def queue_head(self, func: object) -> QueuedTask:
        head = store.add(func, (), {"job_id": self.job.job_id})
        assert head is not None
        self.next = store.add(
            noop, placement=store.Placement(status=WAITING, after=head)
        )
        assert self.next is not None
        return head

    def claim_the_job(self) -> LongRunningJob | None:
        return _claim(self.job.job_id)

    def first_attempt_starts_the_job(self, func: object) -> QueuedTask:
        head = self.queue_head(func)
        first = store.claim(W1, ["default"])
        self.assertEqual(head.pk, first.pk)
        self.assertIsNotNone(self.claim_the_job())
        return first

    def state(self) -> tuple[bool, bool, int, str]:
        self.job.refresh_from_db()
        self.next.refresh_from_db()
        return (
            self.job.finished,
            self.job.failed,
            self.job.progress_current,
            self.next.status,
        )

    def test_a_retry_after_its_worker_was_killed_takes_over_the_job(self) -> None:
        first = self.first_attempt_starts_the_job(inline_head)
        self.job.set_result({"face_count": 7})
        self.job.update_progress(current=1, target=4)
        self.assertEqual([first], store.requeue_worker(W1, "its worker exited"))
        self.job.refresh_from_db()
        self.assertEqual(
            (None, None, 0, 0),
            (
                self.job.started_at,
                self.job.result,
                self.job.progress_current,
                self.job.progress_target,
            ),
        )
        _make_claimable(first)

        _run_next(W2)

        self.assertEqual(["worked", "worked"], RUNS)
        self.assertEqual((True, False, 0, QUEUED), self.state())

    def test_a_head_killed_half_way_through_its_fan_out_fails_the_job(self) -> None:
        first = self.first_attempt_starts_the_job(fan_out_head)
        self.job.update_progress(current=0, target=2)
        enqueue_task(piece, 1, self.job.job_id)

        store.requeue_worker(W1, "its worker exited with -9")
        _make_claimable(first)
        _run_all(W2)

        self.assertEqual(["worked", "skipped"], RUNS)
        self.assertEqual((True, True, 0, CANCELLED), self.state())
        self.assertIn("before it had queued all", self.job.result["error"])

    def test_items_counted_by_pieces_that_are_gone_are_a_trace(self) -> None:
        first = self.first_attempt_starts_the_job(fan_out_head)
        self.job.update_progress(current=0, target=2)
        enqueue_task(piece, 1, self.job.job_id)
        _run_next(W2)
        of_the_job = QueuedTask.objects.filter(job_id=self.job.job_id)
        self.assertEqual([first.pk], list(of_the_job.values_list("pk", flat=True)))

        store.requeue_worker(W1, "its worker exited with -9")

        self.job.refresh_from_db()
        self.assertEqual(
            (True, True, 1),
            (self.job.finished, self.job.failed, self.job.progress_current),
        )
        self.assertIsNone(self.claim_the_job())

    def test_a_head_killed_after_it_returned_leaves_the_job_to_its_pieces(
        self,
    ) -> None:
        head = self.queue_head(fan_out_head)
        first = store.claim(W1, ["default"])
        self.assertEqual(head.pk, first.pk)
        with (
            patch.object(store, "_job_went_through", side_effect=KilledError),
            self.assertRaises(KilledError),
        ):
            run_task(first)

        store.requeue_worker(W1, "its worker exited with -9")
        _make_claimable(first)
        _run_all(W2)

        self.assertEqual(["worked", "skipped", "noop"], RUNS)
        self.job.refresh_from_db()
        self.assertEqual(
            (True, False, 2),
            (self.job.finished, self.job.failed, self.job.progress_current),
        )

    def pool_with_live_worker(self, task_id: int | None) -> Pool:
        pool = Pool(PoolSettings(workers=1))
        pool.host = "hostA"
        pool.processes[0] = LiveProcess(100)
        create_test_worker_process("hostA:0", 100, task_id=task_id)
        return pool

    def test_a_lapsed_lease_of_a_live_worker_of_this_pool_is_renewed(self) -> None:
        first = self.first_attempt_starts_the_job(inline_head)
        _expire(first)
        pool = self.pool_with_live_worker(first.pk)

        self.assertEqual(0, pool.requeue_expired())

        row = QueuedTask.objects.get(pk=first.pk)
        self.assertEqual((RUNNING, W1), (row.status, row.worker))
        self.assertGreater(row.lease_until, timezone.now())
        self.assertEqual((False, False, 0, WAITING), self.state())

    def test_a_live_worker_that_moved_on_no_longer_holds_its_task(self) -> None:
        first = self.first_attempt_starts_the_job(inline_head)
        _expire(first)
        pool = self.pool_with_live_worker(None)

        self.assertEqual(1, pool.requeue_expired())

        self.assertEqual(QUEUED, QueuedTask.objects.get(pk=first.pk).status)
        self.assertTrue(self.state()[1])

    def test_a_worker_that_stopped_renewing_is_vouched_for_only_so_long(
        self,
    ) -> None:
        first = self.first_attempt_starts_the_job(inline_head)
        _expire(first)
        pool = self.pool_with_live_worker(first.pk)
        self.assertEqual(0, pool.requeue_expired())
        _expire(first)
        self.assertEqual(0, pool.requeue_expired())
        since, beat = pool.vouched[first.pk]
        pool.vouched[first.pk] = (
            since - VOUCH_LIMIT - datetime.timedelta(seconds=1),
            beat,
        )
        _expire(first)

        self.assertEqual(1, pool.requeue_expired())

        self.assertEqual(QUEUED, QueuedTask.objects.get(pk=first.pk).status)

    def test_a_worker_whose_heartbeat_moved_is_vouched_for_again(self) -> None:
        first = self.first_attempt_starts_the_job(inline_head)
        _expire(first)
        pool = self.pool_with_live_worker(first.pk)
        self.assertEqual(0, pool.requeue_expired())
        since, beat = pool.vouched[first.pk]
        pool.vouched[first.pk] = (
            since - VOUCH_LIMIT - datetime.timedelta(seconds=1),
            beat,
        )
        WorkerProcess.objects.update(heartbeat_at=beat + datetime.timedelta(minutes=1))
        _expire(first)

        self.assertEqual(0, pool.requeue_expired())

        self.assertEqual(RUNNING, QueuedTask.objects.get(pk=first.pk).status)

    def test_a_worker_that_outlives_its_kill_keeps_its_task(self) -> None:
        first = self.first_attempt_starts_the_job(inline_head)
        pool = Pool(PoolSettings(workers=1))
        QueuedTask.objects.filter(pk=first.pk).update(
            worker=pool.worker_name(0, ExitedForMemory.pid)
        )
        pool.processes[0] = Unkillable()

        with (
            patch.object(pool_module, "kill_tree"),
            patch.object(pool_module, "STOP_GRACE_SECONDS", 0.0),
            patch.object(pool_module.db.connections, "close_all"),
            self.assertLogs("api.jobs.pool", "WARNING"),
        ):
            pool.shutdown()

        self.assertEqual(RUNNING, QueuedTask.objects.get(pk=first.pk).status)
        self.job.refresh_from_db()
        self.assertIsNotNone(self.job.started_at)

    def test_a_worker_that_exited_during_the_shutdown_has_its_task_requeued(
        self,
    ) -> None:
        first = self.first_attempt_starts_the_job(inline_head)
        pool = Pool(PoolSettings(workers=1))
        QueuedTask.objects.filter(pk=first.pk).update(
            worker=pool.worker_name(0, ExitedForMemory.pid)
        )
        pool.processes[0] = ExitedForMemory()

        with patch.object(pool_module.db.connections, "close_all"):
            pool.shutdown()

        self.assertEqual(QUEUED, QueuedTask.objects.get(pk=first.pk).status)
        self.job.refresh_from_db()
        self.assertIsNone(self.job.started_at)

    def test_a_stalled_attempt_is_not_joined_by_its_retry(self) -> None:
        first = self.first_attempt_starts_the_job(inline_head)
        _expire(first)
        self.assertEqual(1, store.requeue_expired())
        _make_claimable(first)

        _run_next(W2)

        self.assertEqual(["worked", "skipped"], RUNS)
        self.assertEqual((True, True, 0, CANCELLED), self.state())
        self.assertFalse(self.job.complete())

    def test_a_stalled_attempts_later_writes_keep_the_failure(self) -> None:
        first = self.first_attempt_starts_the_job(inline_head)
        stalled = LongRunningJob.objects.get(job_id=self.job.job_id)
        _expire(first)
        self.assertEqual(1, store.requeue_expired())

        self.assertFalse(stalled.set_result({"moved": 3}))
        stalled.update_progress(current=3, target=4)

        self.job.refresh_from_db()
        self.assertEqual(
            (True, True, 0, 0),
            (
                self.job.finished,
                self.job.failed,
                self.job.progress_current,
                self.job.progress_target,
            ),
        )
        self.assertIn("lease expired", self.job.result["error"])

    def test_a_stalled_attempt_cannot_start_the_job_after_its_retry_ran(
        self,
    ) -> None:
        head = self.queue_head(inline_head)
        first = store.claim(W1, ["default"])
        _expire(first)
        self.assertEqual(1, store.requeue_expired())
        _make_claimable(head)

        _run_next(W2)
        self.assertIsNone(self.claim_the_job())

        self.assertEqual(["skipped", "skipped"], RUNS)
        self.assertEqual((True, True, 0, CANCELLED), self.state())

    def test_the_last_attempt_fails_a_job_nothing_else_will_end(self) -> None:
        first = self.first_attempt_starts_the_job(inline_head)
        QueuedTask.objects.filter(pk=first.pk).update(attempts=first.max_attempts)

        store.requeue_worker(W1, "its worker exited with -9")

        self.assertEqual(FAILED, QueuedTask.objects.get(pk=first.pk).status)
        self.assertEqual((True, True, 0, CANCELLED), self.state())

    def test_another_task_of_the_job_still_finds_it_started(self) -> None:
        self.first_attempt_starts_the_job(inline_head)
        store.add(noop, (), {"job_id": self.job.job_id})

        self.assertIsNotNone(store.claim(W2, ["default"]))

        self.assertIsNone(self.claim_the_job())

    def test_a_job_ended_meanwhile_is_not_taken_over(self) -> None:
        first = self.first_attempt_starts_the_job(inline_head)
        self.job.fail(error="the user cancelled it")
        store.requeue_worker(W1, "its worker exited with -9")
        _make_claimable(first)

        self.assertIsNotNone(store.claim(W2, ["default"]))

        self.assertIsNone(self.claim_the_job())
        self.job.refresh_from_db()
        self.assertTrue(self.job.failed)


class MemoryWatchdogTest(TestCase):
    def test_the_pool_requeues_the_task_once_the_worker_is_gone(self) -> None:
        store.add(noop)
        exits: list[int] = []
        worker = Worker(
            0,
            Never(),
            [4, 4],
            WorkerSettings(memory_limit_mb=600),
            exit_process=exits.append,
        )
        task = store.claim(worker.name, ["default"])
        assert task is not None

        with self.assertLogs("api.jobs.worker", "WARNING"):
            worker._over_hard_limit(900)

        self.assertEqual([EXIT_MEMORY], exits)
        self.assertEqual(RUNNING, QueuedTask.objects.get(pk=task.pk).status)
        pool = Pool(PoolSettings(workers=1))
        pool.processes[0] = ExitedForMemory()
        pool.replace(0, ExitedForMemory())
        self.assertEqual(QUEUED, QueuedTask.objects.get(pk=task.pk).status)
