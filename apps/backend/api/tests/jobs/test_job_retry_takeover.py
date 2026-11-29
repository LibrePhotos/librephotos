from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone

from api.jobs import store
from api.jobs import worker as worker_module
from api.jobs.worker import Worker, checkpoint
from api.jobs.worker_settings import WorkerSettings
from api.models import LongRunningJob, QueuedTask
from api.models.task_queue import QUEUED, WAITING
from api.tests.utils import create_test_job, create_test_user

W1 = "hostA:0:100"
W2 = "hostA:1:101"
RUNS: list[str] = []


def noop() -> None:
    RUNS.append("noop")


def claim_job(job_id: str) -> None:
    job = LongRunningJob.objects.get(job_id=job_id)
    lrj = LongRunningJob.claim(job.started_by, job.job_type, job_id)
    if lrj is None:
        RUNS.append("skipped")
        return
    RUNS.append("worked")
    if RUNS.count("worked") == 1:
        assert worker_module._state is not None
        worker_module._state.drain = "the workers are stopping"
        checkpoint()
    lrj.complete()


class Never:
    def is_set(self) -> bool:
        return False


def _worker(slot: int) -> Worker:
    return Worker(slot, Never(), [4, 4], WorkerSettings())


def _run_one(worker: Worker) -> bool:
    with patch.object(worker_module, "_state", worker.running):
        return worker.run_one()


def _make_claimable(task: QueuedTask) -> None:
    QueuedTask.objects.filter(pk=task.pk).update(run_after=timezone.now())


class RetriedJobHeadTest(TestCase):
    def setUp(self) -> None:
        RUNS.clear()
        self.user = create_test_user()
        self.job = create_test_job(self.user, LongRunningJob.JOB_CLUSTER_ALL_FACES)
        self.head = store.add(claim_job, (), {"job_id": self.job.job_id})
        self.next = store.add(
            noop, placement=store.Placement(status=WAITING, after=self.head)
        )

    def assert_the_job_ran_and_finished(self) -> None:
        self.job.refresh_from_db()
        self.next.refresh_from_db()
        self.assertTrue(self.job.finished)
        self.assertFalse(LongRunningJob.objects.running().filter(pk=self.job.pk))
        self.assertEqual(QUEUED, self.next.status)

    def claim_the_job(self) -> LongRunningJob | None:
        return LongRunningJob.claim(self.user, self.job.job_type, self.job.job_id)

    def test_a_retry_after_a_kill_takes_over_the_job(self) -> None:
        first = store.claim(W1, ["default"])
        self.assertIsNotNone(self.claim_the_job())
        RUNS.append("worked")
        store.requeue_worker(W1, "its worker exited with -9")
        _make_claimable(first)

        self.assertTrue(_run_one(_worker(1)))

        self.assertEqual(["worked", "worked"], RUNS)
        self.assert_the_job_ran_and_finished()

    def test_a_task_paused_at_a_checkpoint_takes_over_its_job(self) -> None:
        with self.assertLogs("api.jobs.worker", "INFO"):
            self.assertTrue(_run_one(_worker(0)))
        self.assertEqual(QUEUED, QueuedTask.objects.get(pk=self.head.pk).status)

        self.assertTrue(_run_one(_worker(1)))

        self.assertEqual(["worked", "worked"], RUNS)
        self.assert_the_job_ran_and_finished()

    def test_another_task_of_the_job_still_finds_it_started(self) -> None:
        store.claim(W1, ["default"])
        self.assertIsNotNone(self.claim_the_job())
        store.add(noop, (), {"job_id": self.job.job_id})

        self.assertIsNotNone(store.claim(W2, ["default"]))

        self.assertIsNone(self.claim_the_job())

    def test_a_job_ended_meanwhile_is_not_taken_over(self) -> None:
        first = store.claim(W1, ["default"])
        self.assertIsNotNone(self.claim_the_job())
        self.job.fail(error="the user cancelled it")
        store.requeue_worker(W1, "its worker exited with -9")
        _make_claimable(first)

        self.assertIsNotNone(store.claim(W2, ["default"]))

        self.assertIsNone(self.claim_the_job())
        self.job.refresh_from_db()
        self.assertTrue(self.job.failed)
