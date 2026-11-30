from datetime import timedelta
from unittest import mock

from django.test import TestCase
from django.utils import timezone

from api.jobs import upload_import
from api.jobs.upload_followups import (
    LEASE,
    FollowupLease,
    request_upload_followups,
    run_upload_followups,
)
from api.jobs.upload_import import (
    LOST_AFTER,
    UPLOAD_STEPS,
    attach_upload,
    import_uploaded_photo,
    seal_upload_imports,
    sweep_upload_imports,
)
from api.models import LongRunningJob, UploadFollowupState
from api.search import similarity
from api.search.embedding_jobs import batch_calculate_clip_embedding
from api.search.semantic import OPENCLIP
from api.tests.utils import create_test_photo, create_test_user

FOLLOWUPS = "api.jobs.upload_import.request_upload_followups"


class KilledError(BaseException):
    pass


def _job(job):
    return LongRunningJob.objects.get(pk=job.pk)


class ImportJobRacesTest(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.photos = [create_test_photo(owner=self.user) for _ in range(2)]
        self.job = attach_upload(self.user)
        attach_upload(self.user)
        seal_upload_imports(LongRunningJob.objects.owned_by(self.user))
        steps = tuple((stage, mock.Mock(name=stage)) for stage, _ in UPLOAD_STEPS)
        self._patch(upload_import, "UPLOAD_STEPS", new=steps)
        self.followups = self._patch(upload_import, "request_upload_followups")
        self._patch(upload_import, "tasks_are_waiting", return_value=False)

    def _patch(self, target, name, **kwargs):
        patcher = mock.patch.object(target, name, **kwargs)
        self.addCleanup(patcher.stop)
        return patcher.start()

    def run_task(self, photo):
        import_uploaded_photo(str(photo.pk), "/up/web/a.jpg", self.job.job_id)

    def test_a_task_delivered_again_counts_its_upload_once(self):
        self.run_task(self.photos[0])

        self.run_task(self.photos[0])

        job = _job(self.job)
        self.assertEqual(1, job.progress_current)
        self.assertFalse(job.finished)
        self.followups.assert_not_called()

    def test_a_kill_while_requesting_the_follow_ups_leaves_them_to_the_rerun(self):
        self.run_task(self.photos[0])
        self.followups.side_effect = KilledError

        with self.assertRaises(KilledError):
            self.run_task(self.photos[1])
        self.followups.side_effect = None
        self.run_task(self.photos[1])

        job = _job(self.job)
        self.assertTrue(job.finished)
        self.assertEqual(2, job.progress_current)
        self.assertEqual(2, self.followups.call_count)
        self.assertTrue(job.result["followups_requested"])

    def test_a_job_counted_to_its_target_whose_task_died_is_finished_by_the_sweep(self):
        self.run_task(self.photos[0])
        with (
            mock.patch.object(
                upload_import, "finish_job_if_complete", side_effect=KilledError
            ),
            self.assertRaises(KilledError),
        ):
            self.run_task(self.photos[1])
        long_ago = timezone.now() - LOST_AFTER - timedelta(minutes=1)
        LongRunningJob.objects.filter(pk=self.job.pk).update(
            last_file_at=long_ago, last_progress_at=long_ago
        )

        sweep_upload_imports()

        job = _job(self.job)
        self.assertTrue(job.finished)
        self.assertNotIn("lost", job.result)
        self.followups.assert_called_once_with(self.user)

    def test_a_kill_while_the_sweep_requests_the_follow_ups_leaves_them_to_the_next_sweep(
        self,
    ):
        self.run_task(self.photos[0])
        long_ago = timezone.now() - LOST_AFTER - timedelta(minutes=1)
        LongRunningJob.objects.filter(pk=self.job.pk).update(
            last_file_at=long_ago, last_progress_at=long_ago
        )
        self.followups.side_effect = KilledError

        with self.assertRaises(KilledError):
            sweep_upload_imports()
        self.followups.side_effect = None
        sweep_upload_imports()

        job = _job(self.job)
        self.assertTrue(job.finished)
        self.assertEqual(1, job.result["lost"])
        self.assertEqual(1, job.result["error_count"])
        self.assertEqual(2, self.followups.call_count)
        self.assertTrue(job.result["followups_requested"])


def _state(user):
    return UploadFollowupState.objects.get_owned(user, pk=user.pk)


class FollowupRacesTest(TestCase):
    def setUp(self):
        self.user = create_test_user()
        for _ in range(3):
            create_test_photo(
                owner=self.user,
                clip_embeddings=[0.1] * 4,
                clip_embeddings_model=OPENCLIP,
            )
        self._patch("api.jobs.upload_followups.generate_face_embeddings")
        self._patch("api.jobs.upload_followups.feature_enabled", return_value=False)
        self._patch("api.jobs.upload_followups.ocr_has_work", return_value=False)

    def _patch(self, name, **kwargs):
        patcher = mock.patch(name, **kwargs)
        self.addCleanup(patcher.stop)
        return patcher.start()

    def expire_the_lease(self):
        UploadFollowupState.objects.owned_by(self.user).update(
            lease_expires_at=timezone.now() - timedelta(seconds=1)
        )

    def test_a_pass_killed_in_its_steps_leaves_photos_added_to_the_rerun(self):
        index = self._patch(
            "api.jobs.upload_followups.build_image_similarity_index",
            side_effect=[KilledError, 0],
        )
        request_upload_followups(self.user)

        with self.assertRaises(KilledError):
            run_upload_followups(self.user.id)
        self.assertTrue(_state(self.user).photos_added)
        self.expire_the_lease()
        run_upload_followups(self.user.id)

        self.assertEqual(2, index.call_count)
        self.assertFalse(_state(self.user).photos_added)

    def test_a_request_during_the_pass_keeps_photos_added_for_the_next_pass(self):
        def request_meanwhile(user, **kwargs):
            if index.call_count == 1:
                request_upload_followups(self.user)
            return 0

        index = self._patch(
            "api.jobs.upload_followups.build_image_similarity_index",
            side_effect=request_meanwhile,
        )
        request_upload_followups(self.user)

        run_upload_followups(self.user.id)

        self.assertEqual(2, index.call_count)
        self.assertFalse(_state(self.user).photos_added)

    def test_a_long_index_rebuild_keeps_its_lease_from_a_second_run(self):
        clock = [timezone.now()]
        taken_meanwhile = []
        pages = []

        def post_page(where, post_data):
            pages.append(where)
            clock[0] += LEASE * 2 / 3
            if len(pages) == 2:
                taken_meanwhile.append(FollowupLease.acquire(self.user))
            return {"status": True, "index_size": len(pages), "rebuild_token": "t"}

        self._patch("django.utils.timezone.now", side_effect=lambda: clock[0])
        self._patch("api.search.similarity._post_build_page", side_effect=post_page)
        self._patch("api.search.similarity.INDEX_PAGE_SIZE", new=1)
        request_upload_followups(self.user)

        run_upload_followups(self.user.id)

        self.assertEqual(3, len(pages))
        self.assertEqual([None], taken_meanwhile)

    def test_the_embedding_job_renews_the_lease_while_it_rebuilds_the_index(self):
        heartbeat = mock.Mock()
        index = self._patch(
            "api.search.embedding_jobs.build_image_similarity_index", return_value=0
        )

        batch_calculate_clip_embedding(self.user, heartbeat=heartbeat)

        index.assert_called_once_with(self.user, heartbeat=heartbeat)

    def test_the_index_rebuild_beats_after_every_page(self):
        heartbeat = mock.Mock()
        self._patch(
            "api.search.similarity._post_build_page",
            return_value={"status": True, "index_size": 1, "rebuild_token": "t"},
        )
        self._patch("api.search.similarity.INDEX_PAGE_SIZE", new=1)

        similarity.build_image_similarity_index(self.user, heartbeat=heartbeat)

        self.assertEqual(3, heartbeat.call_count)
