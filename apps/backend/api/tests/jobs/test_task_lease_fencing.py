import datetime
import os
import socket
from collections.abc import Callable
from unittest.mock import patch

from django.db.models import QuerySet
from django.test import TestCase
from django.utils import timezone

from api.jobs import store
from api.jobs import worker as worker_module
from api.jobs.queue import Task, enqueue_group
from api.jobs.worker import Worker, checkpoint
from api.jobs.worker_settings import WorkerSettings
from api.models import QueuedTask, TaskGroup
from api.models.task_queue import FAILED, QUEUED, RUNNING, WAITING, WorkerProcess
from api.tests.utils import create_test_worker_process

W1 = "hostA:0:100"
W2 = "hostA:1:101"
RUNS: list[str] = []


def noop() -> None:
    RUNS.append("noop")


def loses_its_lease() -> None:
    RUNS.append("started")
    assert worker_module._state is not None
    worker_module._state.lease_lost = True
    checkpoint()
    RUNS.append("finished")


class Never:
    def is_set(self) -> bool:
        return False


def _worker(slot: int) -> Worker:
    return Worker(slot, Never(), [4, 4], WorkerSettings())


def _run_one(worker: Worker) -> bool:
    with patch.object(worker_module, "_state", worker.running):
        return worker.run_one()


def _expire(task: QueuedTask) -> None:
    QueuedTask.objects.filter(pk=task.pk).update(
        lease_until=timezone.now() - datetime.timedelta(seconds=1)
    )


def _make_claimable(task: QueuedTask) -> None:
    QueuedTask.objects.filter(pk=task.pk).update(run_after=timezone.now())


class StaleWorkerTest(TestCase):
    def setUp(self) -> None:
        RUNS.clear()
        enqueue_group("", [Task(noop), Task(noop)], then=Task(noop))
        self.group = TaskGroup.objects.get()
        self.stale = store.claim(W1, ["default"])
        _expire(self.stale)
        self.assertEqual(1, store.requeue_expired())
        _make_claimable(self.stale)
        self.current = store.claim(W2, ["default"])
        self.assertEqual(self.stale.pk, self.current.pk)

    def assert_second_worker_still_holds_it(self) -> None:
        row = QueuedTask.objects.get(pk=self.current.pk)
        self.assertEqual((RUNNING, W2), (row.status, row.worker))
        self.group.refresh_from_db()
        self.assertEqual(0, self.group.ended)

    def test_a_stale_success_leaves_the_new_holders_run_alone(self) -> None:
        self.assertFalse(store.renew(self.stale.pk, W1))
        with self.assertLogs("api.jobs.store", "WARNING"):
            store.succeed(self.stale)

        self.assert_second_worker_still_holds_it()

    def test_the_follow_up_waits_for_every_member(self) -> None:
        with self.assertLogs("api.jobs.store", "WARNING"):
            store.succeed(self.stale)
        store.succeed(self.current)

        self.group.refresh_from_db()
        self.assertEqual((1, False), (self.group.ended, self.group.fired))
        self.assertEqual(WAITING, QueuedTask.objects.get(is_group_followup=True).status)

    def test_a_stale_failure_leaves_the_new_holders_run_alone(self) -> None:
        with self.assertLogs("api.jobs.store", "WARNING"):
            store.fail(self.stale, "boom")

        self.assert_second_worker_still_holds_it()

    def test_a_stale_release_leaves_the_new_holders_run_alone(self) -> None:
        store.release(self.stale, count_attempt=False)

        self.assert_second_worker_still_holds_it()

    def test_a_stale_dead_worker_requeue_leaves_the_new_holders_run_alone(
        self,
    ) -> None:
        QueuedTask.objects.filter(pk=self.current.pk).update(worker=W1)
        self.current.refresh_from_db()

        with patch.object(store, "_lost", _after(self._requeue_and_take)):
            store.requeue_worker(W1, "its worker exited")

        row = QueuedTask.objects.get(pk=self.current.pk)
        self.assertEqual((RUNNING, W2), (row.status, row.worker))

    def _requeue_and_take(self) -> None:
        QueuedTask.objects.filter(pk=self.current.pk).update(
            status=QUEUED, worker="", run_after=timezone.now()
        )
        self.assertEqual(self.current.pk, store.claim(W2, ["default"]).pk)


def _after(
    competing: Callable[[], None],
) -> Callable[..., bool]:
    real = store._lost

    def lost(
        task: QueuedTask, reason: str, rows: QuerySet[QueuedTask], *, worker_gone: bool
    ) -> bool:
        competing()
        return real(task, reason, rows, worker_gone=worker_gone)

    return lost


class ReaperTest(TestCase):
    def setUp(self) -> None:
        store.add(noop)
        self.task = store.claim(W1, ["default"])
        _expire(self.task)

    def test_a_lease_renewed_after_the_reaper_read_it_is_kept(self) -> None:
        def renew() -> None:
            self.assertTrue(store.renew(self.task.pk, W1))

        with patch.object(store, "_lost", _after(renew)):
            self.assertEqual(0, store.requeue_expired())

        row = QueuedTask.objects.get()
        self.assertEqual((RUNNING, W1), (row.status, row.worker))

    def test_a_second_pools_stale_list_leaves_the_reclaimed_run_alone(
        self,
    ) -> None:
        real_lost = store._lost

        def other_pool_requeues_and_a_worker_takes_it() -> None:
            with patch.object(store, "_lost", real_lost):
                self.assertEqual(1, store.requeue_expired())
            _make_claimable(self.task)
            self.assertEqual(self.task.pk, store.claim(W2, ["default"]).pk)

        with patch.object(
            store, "_lost", _after(other_pool_requeues_and_a_worker_takes_it)
        ):
            self.assertEqual(0, store.requeue_expired())

        row = QueuedTask.objects.get()
        self.assertEqual((RUNNING, W2, 2), (row.status, row.worker, row.attempts))

    def test_the_last_attempt_still_fails_when_its_lease_expired(self) -> None:
        QueuedTask.objects.filter(pk=self.task.pk).update(attempts=3)

        self.assertEqual(1, store.requeue_expired())

        self.assertEqual(FAILED, QueuedTask.objects.get().status)


class LeaseLostWorkerTest(TestCase):
    def setUp(self) -> None:
        RUNS.clear()

    def test_a_failed_renewal_stops_the_task_at_its_next_checkpoint(self) -> None:
        store.add(loses_its_lease)
        worker = _worker(0)

        with self.assertLogs("api.jobs.worker", "WARNING"):
            self.assertTrue(_run_one(worker))

        self.assertEqual(["started"], RUNS)
        self.assertEqual("", worker.running.drain)
        self.assertEqual(RUNNING, QueuedTask.objects.get().status)

    def test_a_renewal_refused_by_the_store_marks_the_lease_lost(self) -> None:
        store.add(noop)
        worker = _worker(0)
        task = store.claim("someone else", ["default"])
        worker.running.task = task

        worker._renew()

        self.assertTrue(worker.running.lease_lost)

    def test_a_worker_without_a_task_marks_nothing_and_names_no_task(
        self,
    ) -> None:
        worker = _worker(0)
        create_test_worker_process(f"{socket.gethostname()}:0", 1, task_id=42)

        worker._renew()

        self.assertFalse(worker.running.lease_lost)
        self.assertIsNone(WorkerProcess.objects.get().task_id)

    def test_a_restarted_worker_does_not_inherit_its_slots_task(self) -> None:
        create_test_worker_process(
            f"{socket.gethostname()}:0", 1, task_id=42, active=False
        )

        with patch.object(worker_module.db.connections, "close_all"):
            _worker(0)._register()

        row = WorkerProcess.objects.get()
        self.assertEqual((None, True, os.getpid()), (row.task_id, row.active, row.pid))
