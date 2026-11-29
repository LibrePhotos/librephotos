import datetime

from django.test import TestCase
from django.utils import timezone

from api.directory_watcher.utils import item_key, update_scan_counter
from api.jobs import store
from api.jobs.queue import enqueue_task
from api.jobs.worker import run_task
from api.models import LongRunningJob, QueuedTask
from api.models.task_queue import CANCELLED, FAILED, QUEUED, WAITING
from api.tests.utils import create_test_job, create_test_user

W1 = "hostA:0:100"
W2 = "hostA:1:101"
RUNS: list[str] = []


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
        store.requeue_worker(W1, "its worker exited with -9")
        _make_claimable(first)

        _run_next(W2)

        self.assertEqual(["worked", "worked"], RUNS)
        self.assertEqual((True, False, 0, QUEUED), self.state())

    def test_a_retry_after_the_fan_out_leaves_the_job_to_its_pieces(self) -> None:
        head = self.queue_head(fan_out_head)
        first = store.claim(W1, ["default"])
        self.assertEqual(head.pk, first.pk)
        fan_out_head(self.job.job_id)
        _run_next(W2)
        store.requeue_worker(W1, "its worker exited with -9")
        _make_claimable(first)

        self.assertEqual(first.pk, _run_next(W2).pk)
        while QueuedTask.objects.exists():
            _run_next(W2)

        self.assertEqual(["worked", "skipped", "noop"], RUNS)
        self.job.refresh_from_db()
        self.assertEqual(
            (True, False, 2),
            (self.job.finished, self.job.failed, self.job.progress_current),
        )

    def test_a_stalled_attempt_is_not_joined_by_its_retry(self) -> None:
        first = self.first_attempt_starts_the_job(inline_head)
        _expire(first)
        self.assertEqual(1, store.requeue_expired())
        _make_claimable(first)

        _run_next(W2)

        self.assertEqual(["worked", "skipped"], RUNS)
        self.assertEqual((True, True, 0, CANCELLED), self.state())
        self.assertFalse(self.job.complete())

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

    def test_a_stalled_attempt_after_the_fan_out_keeps_the_job(self) -> None:
        first = self.first_attempt_starts_the_job(fan_out_head)
        enqueue_task(piece, 1, self.job.job_id)
        _expire(first)

        self.assertEqual(1, store.requeue_expired())

        self.job.refresh_from_db()
        self.assertFalse(self.job.finished)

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
