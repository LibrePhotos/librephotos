import os
import shutil
import tempfile
from datetime import timedelta
from unittest import mock

from django.db import OperationalError
from django.test import TestCase
from django.utils import timezone

from api.directory_watcher.file_handlers import create_new_image
from api.jobs import upload_import
from api.jobs.upload_followups import (
    LEASE,
    FollowupLease,
    FollowupLeaseLostError,
    request_upload_followups,
    run_upload_followups,
)
from api.jobs.upload_import import (
    FINISH_GIVE_UP_AFTER,
    FOLLOWUPS_NOT_REQUESTED,
    LOST_AFTER,
    UPLOAD_STEPS,
    attach_upload,
    import_uploaded_photo,
    seal_upload_imports,
    sweep_upload_imports,
)
from api.models import Face, LongRunningJob, UploadFollowupState
from api.search import similarity
from api.search.embedding_jobs import batch_calculate_clip_embedding
from api.search.semantic import OPENCLIP
from api.tests.utils import create_test_face, create_test_photo, create_test_user

FOLLOWUPS = "api.jobs.upload_import.request_upload_followups"
QUICKTIME_HEADER = b"\x00\x00\x00\x14ftypqt  \x00\x00\x00\x00qt  " + b"\x00" * 64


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


class PairedUploadsTest(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.folder = tempfile.mkdtemp(prefix="uploads-")
        self.addCleanup(shutil.rmtree, self.folder, True)
        steps = tuple((stage, mock.Mock(name=stage)) for stage, _ in UPLOAD_STEPS)
        for patcher in (
            mock.patch.object(upload_import, "UPLOAD_STEPS", new=steps),
            mock.patch.object(upload_import, "request_upload_followups"),
            mock.patch(
                "api.directory_watcher.file_handlers.is_valid_media",
                return_value=True,
            ),
            mock.patch(
                "api.directory_watcher.file_handlers.moves_with", return_value=True
            ),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def publish(self, name, content):
        path = os.path.join(self.folder, name)
        with open(path, "wb") as handle:
            handle.write(content)
        photo = create_new_image(self.user, path)
        return photo, attach_upload(self.user), path

    def import_pair(self, image_name, variant_name, variant_bytes):
        photo, job, image = self.publish(image_name, b"image bytes")
        variant_photo, _, variant = self.publish(variant_name, variant_bytes)
        self.assertEqual(photo.pk, variant_photo.pk)
        seal_upload_imports(LongRunningJob.objects.owned_by(self.user))
        for path in (image, variant):
            import_uploaded_photo(str(photo.pk), path, job.job_id)
        return _job(job)

    def test_a_raw_uploaded_with_its_jpeg_counts_as_its_own_upload(self):
        job = self.import_pair("IMG_1.jpg", "IMG_1.CR2", b"raw bytes")

        self.assertEqual((2, 2), (job.progress_current, job.progress_target))
        self.assertTrue(job.finished)

    def test_a_live_photo_video_uploaded_with_its_image_counts_as_its_own_upload(
        self,
    ):
        job = self.import_pair("IMG_2.HEIC", "IMG_2.MOV", QUICKTIME_HEADER)

        self.assertEqual((2, 2), (job.progress_current, job.progress_target))
        self.assertTrue(job.finished)


class SweepIsolationTest(TestCase):
    def setUp(self):
        self.alice = create_test_user()
        self.bob = create_test_user()
        steps = tuple((stage, mock.Mock(name=stage)) for stage, _ in UPLOAD_STEPS)
        self.followups = mock.patch.object(upload_import, "request_upload_followups")
        for patcher in (
            mock.patch.object(upload_import, "UPLOAD_STEPS", new=steps),
            mock.patch.object(upload_import, "tasks_are_waiting", return_value=False),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        self.request = self.followups.start()
        self.addCleanup(self.followups.stop)
        self.request.side_effect = self.refuse_alice
        self.jobs = {}
        for user in (self.alice, self.bob):
            job = attach_upload(user)
            LongRunningJob.objects.filter(pk=job.pk).update(
                sealed=True, progress_current=1
            )
            self.jobs[user.pk] = job

    def refuse_alice(self, user):
        if user.pk == self.alice.pk:
            raise self.refusal

    refusal: Exception = RuntimeError("the follow-up state row is gone")

    def sweep_at(self, moment):
        with mock.patch("django.utils.timezone.now", return_value=moment):
            sweep_upload_imports()

    def alice_job(self):
        return _job(self.jobs[self.alice.pk])

    def test_one_job_whose_finish_fails_does_not_stop_the_others(self):
        sweep_upload_imports()

        alice, bob = _job(self.jobs[self.alice.pk]), _job(self.jobs[self.bob.pk])
        self.assertFalse(alice.finished)
        self.assertEqual(1, alice.result["finish_failures"])
        self.assertTrue(bob.finished)
        self.assertTrue(bob.result["followups_requested"])

    def test_a_job_the_sweep_seals_is_tried_once_per_sweep(self):
        idle = timezone.now() - timedelta(hours=1)
        LongRunningJob.objects.filter(pk=self.jobs[self.alice.pk].pk).update(
            sealed=False, last_file_at=idle
        )

        sweep_upload_imports()

        alice = self.alice_job()
        self.assertTrue(alice.sealed)
        self.assertEqual(1, alice.result["finish_failures"])

    def test_failures_shorter_than_the_give_up_time_keep_the_job_open(self):
        start = timezone.now()
        for hours in range(6):
            self.sweep_at(start + timedelta(hours=hours))

        alice = self.alice_job()
        self.assertFalse(alice.finished)
        self.assertEqual(6, alice.result["finish_failures"])

    def test_a_job_whose_finish_keeps_failing_ends_with_the_error(self):
        start = timezone.now()
        self.sweep_at(start)
        self.sweep_at(start + FINISH_GIVE_UP_AFTER + timedelta(minutes=1))

        alice = self.alice_job()
        self.assertTrue(alice.finished)
        self.assertIn(FOLLOWUPS_NOT_REQUESTED, alice.result["errors"])
        self.assertEqual("partial_failure", alice.result["status"])
        self.assertNotIn("followups_requested", alice.result)

    def test_a_job_given_up_still_asks_for_its_follow_ups_once_more(self):
        calls = []

        def refuse_twice(user):
            if user.pk == self.alice.pk:
                calls.append(user)
                if len(calls) <= 2:
                    raise self.refusal

        self.request.side_effect = refuse_twice
        start = timezone.now()
        self.sweep_at(start)
        self.sweep_at(start + FINISH_GIVE_UP_AFTER + timedelta(minutes=1))

        alice = self.alice_job()
        self.assertTrue(alice.finished)
        self.assertEqual(3, len(calls))
        self.assertTrue(alice.result["followups_requested"])
        self.assertEqual("partial_failure", alice.result["status"])

    def test_a_lock_conflict_is_retried_and_never_given_up(self):
        self.refusal = OperationalError("database is locked")
        start = timezone.now()
        self.sweep_at(start)
        self.sweep_at(start + FINISH_GIVE_UP_AFTER + timedelta(hours=1))

        alice = self.alice_job()
        self.assertFalse(alice.finished)
        self.assertNotIn("finish_failures", alice.result)
        self.request.side_effect = None
        self.sweep_at(start + FINISH_GIVE_UP_AFTER + timedelta(hours=2))
        self.assertTrue(self.alice_job().finished)

    def test_a_lost_job_whose_finish_fails_does_not_stop_the_others(self):
        long_ago = timezone.now() - LOST_AFTER - timedelta(minutes=1)
        LongRunningJob.objects.filter(
            pk__in=[job.pk for job in self.jobs.values()]
        ).update(
            progress_target=2,
            progress_current=1,
            last_file_at=long_ago,
            last_progress_at=long_ago,
        )

        sweep_upload_imports()

        alice, bob = _job(self.jobs[self.alice.pk]), _job(self.jobs[self.bob.pk])
        self.assertFalse(alice.finished)
        self.assertNotIn("lost", alice.result)
        self.assertTrue(bob.finished)
        self.assertEqual(1, bob.result["lost"])


def _state(user):
    return UploadFollowupState.objects.get_owned(user, pk=user.pk)


def _lose_the_lease():
    raise FollowupLeaseLostError("another run holds the lease")


@mock.patch("api.search.embedding_jobs.search_model_exists", new=lambda: True)
class SupersededJobTest(TestCase):
    def setUp(self):
        self.user = create_test_user()

    def latest_job(self, job_type):
        return (
            LongRunningJob.objects.owned_by(self.user)
            .filter(job_type=job_type)
            .latest("queued_at")
        )

    def test_an_embedding_job_that_lost_the_lease_ends_cancelled(self):
        from api.search import embedding_jobs

        create_test_photo(owner=self.user)
        with (
            mock.patch.object(embedding_jobs, "store_clip_embeddings"),
            mock.patch.object(
                embedding_jobs, "photos_with_existing_thumbnail", return_value=[]
            ),
            self.assertRaises(FollowupLeaseLostError),
        ):
            batch_calculate_clip_embedding(self.user, heartbeat=_lose_the_lease)

        job = self.latest_job(LongRunningJob.JOB_CALCULATE_CLIP_EMBEDDINGS)
        self.assertTrue(job.cancelled)
        self.assertFalse(job.failed)

    def test_a_face_encoding_job_that_lost_the_lease_ends_cancelled(self):
        from api.directory_watcher import processing_jobs

        photo = create_test_photo(owner=self.user)
        for _ in range(2):
            create_test_face(photo=photo)
        Face.objects.filter(photo=photo).update(encoding="")
        with (
            mock.patch.object(processing_jobs.photo_faces, "generate_face_encoding"),
            mock.patch.object(processing_jobs, "feature_enabled", return_value=True),
            self.assertRaises(FollowupLeaseLostError),
        ):
            processing_jobs.generate_face_embeddings(
                self.user, heartbeat=_lose_the_lease
            )

        job = self.latest_job(LongRunningJob.JOB_GENERATE_FACE_EMBEDDINGS)
        self.assertTrue(job.cancelled)
        self.assertFalse(job.failed)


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

        self.assertEqual(4, len(pages))
        self.assertEqual([None], taken_meanwhile)

    def test_a_rebuild_whose_lease_was_taken_stops_at_its_next_page(self):
        pages = []

        def post_page(where, post_data):
            pages.append(where)
            UploadFollowupState.objects.owned_by(self.user).update(
                lease_holder="another-run"
            )
            return {"status": True, "index_size": 1, "rebuild_token": "t"}

        self._patch("api.search.similarity._post_build_page", side_effect=post_page)
        self._patch("api.search.similarity.INDEX_PAGE_SIZE", new=1)
        request_upload_followups(self.user)

        run_upload_followups(self.user.id)

        self.assertEqual(1, len(pages))
        self.assertTrue(_state(self.user).photos_added)

    def test_a_failed_index_rebuild_leaves_photos_added_for_the_next_run(self):
        index = self._patch(
            "api.jobs.upload_followups.build_image_similarity_index",
            side_effect=[RuntimeError("sidecar down"), 0],
        )
        request_upload_followups(self.user)

        run_upload_followups(self.user.id)
        self.assertTrue(_state(self.user).photos_added)
        run_upload_followups(self.user.id)

        self.assertEqual(2, index.call_count)
        self.assertFalse(_state(self.user).photos_added)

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

        self.assertEqual(4, heartbeat.call_count)
