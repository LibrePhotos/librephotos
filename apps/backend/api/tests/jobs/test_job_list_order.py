from datetime import timedelta

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import LongRunningJob
from api.tests.utils import create_test_user


class JobListOrderTest(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def job(self, minutes_ago: int, started: bool) -> LongRunningJob:
        when = timezone.now() - timedelta(minutes=minutes_ago)
        job = LongRunningJob.create_job(
            user=self.user, job_type=LongRunningJob.JOB_SCAN_PHOTOS
        )
        LongRunningJob.objects.filter(pk=job.pk).update(
            queued_at=when, started_at=when if started else None
        )
        return job

    def test_queued_jobs_come_before_started_ones_on_the_first_page(self):
        older_started = self.job(30, started=True)
        newer_started = self.job(10, started=True)
        older_queued = self.job(5, started=False)
        newer_queued = self.job(1, started=False)

        response = self.client.get("/api/jobs/", {"page": 1, "page_size": 3})

        self.assertEqual(response.status_code, 200)
        ids = [row["id"] for row in response.json()["results"]]
        self.assertEqual(ids, [newer_queued.id, older_queued.id, newer_started.id])
        self.assertNotIn(older_started.id, ids)
