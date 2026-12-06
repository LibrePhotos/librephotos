from unittest.mock import patch

from django.db import connection
from django.test import TestCase
from django.utils import timezone

from api.jobs import payload, store
from api.jobs.queue import JobStep, enqueue_chain
from api.jobs.worker import Worker
from api.jobs.worker_settings import WorkerSettings
from api.models import LongRunningJob, QueuedTask, User
from api.models.task_queue import CANCELLED, FAILED, QUEUED
from api.tests.utils import create_test_user

RAN: list[str] = []
NEW_FUNCTION = f"{__name__}.from_the_newer_release"


class Never:
    def is_set(self) -> bool:
        return False


def _worker() -> Worker:
    return Worker(0, Never(), [1, 1], WorkerSettings())


def _migrate_to_a_newer_release() -> None:
    with connection.cursor() as cursor:
        cursor.execute(
            "INSERT INTO django_migrations (app, name, applied) VALUES (%s, %s, %s)",
            ["api", "9999_from_a_newer_release", timezone.now()],
        )


def job_of_the_newer_release(user: User, job_id: str) -> None:
    job = LongRunningJob.claim(user, LongRunningJob.JOB_SCAN_PHOTOS, job_id)
    if job is not None:
        RAN.append(job_id)
        job.complete()


def follows(user: User, job_id: str) -> None:
    job_of_the_newer_release(user, job_id)


def raises_before_it_claims(user: User, job_id: str) -> None:
    raise TypeError("got an unexpected keyword argument")


class RollingDeployTest(TestCase):
    def setUp(self):
        RAN.clear()
        self.user = create_test_user()
        self.worker = _worker()

    def enqueue(self, func=job_of_the_newer_release) -> list[LongRunningJob]:
        return enqueue_chain(
            self.user,
            [
                JobStep(LongRunningJob.JOB_SCAN_PHOTOS, func, (self.user,)),
                JobStep(LongRunningJob.JOB_TRAIN_FACES, follows, (self.user,)),
            ],
        )

    def take_turns(self, turns: int) -> None:
        for _ in range(turns):
            QueuedTask.objects.update(run_after=timezone.now())
            self.worker.run_one()

    def hide_the_function(self) -> None:
        QueuedTask.objects.filter(func__endswith="job_of_the_newer_release").update(
            func=NEW_FUNCTION
        )

    def test_a_task_claimed_as_the_newer_release_migrates_is_put_back(self):
        self.worker.run_one()
        self.enqueue()
        real_claim = store.claim

        def migrate_then_claim(*args, **kwargs) -> QueuedTask | None:
            _migrate_to_a_newer_release()
            return real_claim(*args, **kwargs)

        with (
            patch("api.jobs.store.claim", migrate_then_claim),
            self.assertLogs("api.jobs.release_guard", "WARNING"),
        ):
            self.assertFalse(self.worker.run_one())

        task = QueuedTask.objects.order_by("pk").first()
        assert task is not None
        self.assertEqual((task.status, task.attempts), (QUEUED, 0))
        self.assertEqual(RAN, [])
        self.assertFalse(self.worker.run_one())

    def test_a_function_only_the_newer_release_has_waits_for_its_worker(self):
        jobs = self.enqueue()
        self.hide_the_function()

        with self.assertLogs("api.jobs.worker", "WARNING"):
            self.worker.run_one()

        task = QueuedTask.objects.order_by("pk").first()
        assert task is not None
        self.assertEqual(task.status, QUEUED)
        self.assertGreater(task.run_after, timezone.now())
        with patch(f"{NEW_FUNCTION}", job_of_the_newer_release, create=True):
            self.take_turns(2)
        self.assertEqual(RAN, [job.job_id for job in jobs])
        self.assertFalse(LongRunningJob.objects.filter(finished=False).exists())

    def waits_for_the_newer_release(self, **changed: object) -> None:
        [job, _] = self.enqueue()
        task = QueuedTask.objects.order_by("pk").first()
        assert task is not None
        QueuedTask.objects.filter(pk=task.pk).update(kwargs={**task.kwargs, **changed})

        with self.assertLogs("api.jobs.worker", "WARNING"):
            self.worker.run_one()

        task.refresh_from_db()
        job.refresh_from_db()
        self.assertEqual(task.status, QUEUED)
        self.assertGreater(task.run_after, timezone.now())
        self.assertFalse(job.finished)

        with self.assertLogs("api.jobs.worker", "WARNING"):
            self.take_turns(10)
        task.refresh_from_db()
        job.refresh_from_db()
        self.assertEqual((task.status, RAN), (FAILED, []))
        self.assertTrue(job.failed)

    def test_a_parameter_only_the_newer_release_has_waits_for_its_worker(self):
        self.waits_for_the_newer_release(chunk_size=5)

    def test_a_model_only_the_newer_release_has_waits_for_its_worker(self):
        self.waits_for_the_newer_release(
            user={payload.MODEL: "api.fromthenewerrelease", "pk": 1}
        )

    def test_an_encoding_only_the_newer_release_has_waits_for_its_worker(self):
        self.waits_for_the_newer_release(user={"__decimal__": "1.5"})

    def test_a_deleted_argument_fails_at_once(self):
        [job, _] = self.enqueue()
        task = QueuedTask.objects.order_by("pk").first()
        assert task is not None
        QueuedTask.objects.filter(pk=task.pk).update(
            args=[{payload.MODEL: "api.user", "pk": 0}]
        )

        with self.assertLogs("api.jobs.worker", "WARNING"):
            self.worker.run_one()

        task.refresh_from_db()
        job.refresh_from_db()
        self.assertEqual(task.status, FAILED)
        self.assertTrue(job.failed)

    def test_a_function_no_release_has_fails_with_its_job(self):
        first, second = self.enqueue()
        self.hide_the_function()

        with self.assertLogs("api.jobs.worker", "WARNING"):
            self.take_turns(10)

        self.assertEqual(
            list(QueuedTask.objects.order_by("pk").values_list("status", flat=True)),
            [FAILED, CANCELLED],
        )
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertTrue(first.failed)
        self.assertIn(NEW_FUNCTION, str((first.result or {})["error"]))
        self.assertTrue(second.cancelled)

    def test_a_job_whose_task_raises_before_it_starts_is_not_left_running(self):
        job = self.enqueue(raises_before_it_claims)[0]

        with self.assertLogs("api.jobs.worker", "ERROR"):
            self.worker.run_one()

        job.refresh_from_db()
        self.assertTrue(job.finished and job.failed)
        self.assertIn("unexpected keyword", str((job.result or {})["error"]))
