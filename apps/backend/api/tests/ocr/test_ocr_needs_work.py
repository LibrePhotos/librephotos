"""OCR the photos that still need it, after scans and uploads (#2736).

OCR only ran when started by hand, and its incremental run took "photos
added since the last run", so a photo whose thumbnail was not ready or whose
call failed could be skipped for good. Photos are now selected by need, a
failed call is counted, and scans and uploads queue the job while a model is
selected. The OCR sidecar is never contacted: its client is mocked.
"""

import tempfile
import uuid
from datetime import timedelta
from pathlib import Path
from unittest.mock import MagicMock, patch

import requests
from constance.test import override_config
from django.test import TestCase, override_settings
from django.utils import timezone

from api.directory_watcher import processing_jobs
from api.directory_watcher.processing_jobs import (
    OCR_MAX_FAILURES,
    generate_ocr,
    generate_ocr_job,
    photos_needing_ocr,
    queue_ocr_followup,
)
from api.directory_watcher.scan_jobs import _queue_followup_jobs
from api.jobs.upload_followups import (
    FollowupRun,
    extract_text,
    request_upload_followups,
    run_upload_followups,
)
from api.models import LongRunningJob, Photo, PhotoOcr
from api.models.task_queue import QueuedTask
from api.models.task_queue import TaskSchedule as Schedule
from api.runtime import ml_models
from api.tests.ocr.installed_models import every_ocr_model_installed
from api.tests.ocr.test_ocr_job_and_model import (
    ACTIVE_MODEL,
    _error_response,
    _ok_response,
    _run_now,
)
from api.tests.utils import (
    create_test_job,
    create_test_photo,
    create_test_photo_ocr,
    create_test_user,
    queued_pieces,
)


def _ocr_jobs(user):
    return LongRunningJob.objects.owned_by(user).filter(
        job_type=LongRunningJob.JOB_GENERATE_OCR
    )


@override_config(OCR_MODEL=ACTIVE_MODEL)
class PhotosNeedingOcrTest(TestCase):
    def setUp(self):
        self.user = create_test_user()

    def _needing(self):
        return set(photos_needing_ocr(self.user, ACTIVE_MODEL))

    def _read_with(self, photo, engine):
        create_test_photo_ocr(photo, engine=engine)

    def test_a_photo_without_text_needs_it(self):
        photo = create_test_photo(owner=self.user)

        self.assertEqual({photo}, self._needing())

    def test_a_photo_read_by_the_active_model_does_not(self):
        self._read_with(create_test_photo(owner=self.user), ACTIVE_MODEL)

        self.assertEqual(set(), self._needing())

    def test_a_photo_read_by_another_model_does(self):
        photo = create_test_photo(owner=self.user)
        self._read_with(photo, "ppocrv6_mobile")

        self.assertEqual({photo}, self._needing())

    def test_videos_photos_without_a_thumbnail_and_other_users_do_not(self):
        create_test_photo(owner=self.user, video=True)
        create_test_photo(owner=self.user, thumbnail_big="")
        create_test_photo(owner=create_test_user())

        self.assertEqual(set(), self._needing())

    def test_a_photo_stops_needing_it_after_the_failure_limit(self):
        almost = create_test_photo(owner=self.user, ocr_failures=OCR_MAX_FAILURES - 1)
        create_test_photo(owner=self.user, ocr_failures=OCR_MAX_FAILURES)

        self.assertEqual({almost}, self._needing())


@override_config(OCR_MODEL=ACTIVE_MODEL)
class OcrFailureCountTest(TestCase):
    def setUp(self):
        every_ocr_model_installed(self)
        self.user = create_test_user()
        self.photo = create_test_photo(owner=self.user)

    def _work(self):
        job = create_test_job(
            started_by=self.user,
            job_type=LongRunningJob.JOB_GENERATE_OCR,
            progress_target=1,
        )
        generate_ocr_job(self.photo.pk, job.job_id)
        self.photo.refresh_from_db()
        return self.photo.ocr_failures

    @patch("api.runtime.sidecars.http.post")
    def test_a_failed_call_is_counted(self, mock_post):
        mock_post.return_value = _error_response(500)

        self.assertEqual(1, self._work())
        self.assertEqual(2, self._work())

    @patch("api.runtime.sidecars.http.post")
    def test_an_unreachable_service_is_not(self, mock_post):
        mock_post.side_effect = requests.ConnectionError("refused")

        self.assertEqual(0, self._work())

    @patch("api.runtime.sidecars.http.post")
    def test_a_call_that_takes_too_long_is_counted(self, mock_post):
        mock_post.side_effect = requests.ReadTimeout("too slow")

        self.assertEqual(1, self._work())

    @patch("api.runtime.sidecars.http.post")
    def test_a_long_page_is_read_in_as_many_calls_as_it_needs(self, mock_post):
        unfinished = [{"unread": [1, 2]}, {"unread": [2]}]
        answers = [MagicMock(), MagicMock(), _ok_response(text="the whole page")]
        for answer, rest in zip(answers, unfinished):
            answer.json.return_value = {"resume": rest}
        mock_post.side_effect = answers

        self.assertEqual(0, self._work())

        self.assertEqual("the whole page", self.photo.ocr.text)
        asked = [call.kwargs["json"] for call in mock_post.call_args_list]
        self.assertEqual([None, *unfinished], [json.get("resume") for json in asked])
        self.assertEqual({ACTIVE_MODEL}, {json["model"] for json in asked})

    @patch("api.runtime.sidecars.http.post")
    def test_a_cancelled_job_does_not_read_the_rest_of_a_page(self, mock_post):
        def cancel(*args, **kwargs):
            LongRunningJob.objects.get().cancel()
            answer = MagicMock()
            answer.json.return_value = {"resume": {"unread": [1]}}
            return answer

        mock_post.side_effect = cancel

        self.assertEqual(0, self._work())
        self.assertEqual(1, mock_post.call_count)
        self.assertFalse(PhotoOcr.objects.exists())
        self.assertNotIn("error_count", LongRunningJob.objects.get().result or {})

    @patch("api.runtime.sidecars.http.post")
    def test_a_success_clears_the_count(self, mock_post):
        Photo.objects.filter(pk=self.photo.pk).update(ocr_failures=2)
        mock_post.return_value = _ok_response()

        self.assertEqual(0, self._work())

    @patch("api.runtime.sidecars.http.post")
    def test_a_photo_that_failed_three_times_is_not_retried(self, mock_post):
        mock_post.return_value = _error_response(500)
        with queued_pieces(_run_now):
            for _ in range(OCR_MAX_FAILURES):
                generate_ocr(self.user, uuid.uuid4())
            last_run = uuid.uuid4()
            generate_ocr(self.user, last_run)

        self.assertEqual(OCR_MAX_FAILURES, mock_post.call_count)
        job = LongRunningJob.objects.get(job_id=str(last_run))
        self.assertEqual(0, job.progress_target)

        # Extract text again for all photos still tries it.
        with queued_pieces(_run_now):
            generate_ocr(self.user, uuid.uuid4(), full_scan=True)
        self.assertEqual(OCR_MAX_FAILURES + 1, mock_post.call_count)


class OcrFollowupTriggerTest(TestCase):
    def setUp(self):
        self.user = create_test_user()
        create_test_photo(owner=self.user)

    @override_config(OCR_MODEL=ACTIVE_MODEL)
    def test_a_finished_scan_queues_ocr(self):
        _queue_followup_jobs(self.user, full_scan=False, scan_missing=False)

        self.assertEqual(1, _ocr_jobs(self.user).count())

    @override_config(OCR_MODEL=ACTIVE_MODEL)
    def test_a_missing_model_is_downloaded_before_the_text_is_read(self):
        with tempfile.TemporaryDirectory() as no_models:
            with override_settings(MEDIA_ROOT=no_models):
                self.assertTrue(queue_ocr_followup(self.user))

        downloads = LongRunningJob.objects.filter(
            started_by=self.user, job_type=LongRunningJob.JOB_DOWNLOAD_MODELS
        )
        self.assertEqual(1, downloads.count())
        self.assertEqual(1, _ocr_jobs(self.user).count())

    def _without_the_ocr_model(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        others = patch(
            "api.runtime.ml_models._model_target_exists",
            side_effect=lambda root, model: model["type"] != ml_models.MlTypes.OCR,
        )
        others.start()
        self.addCleanup(others.stop)
        media = override_settings(MEDIA_ROOT=folder.name)
        media.enable()
        self.addCleanup(media.disable)

    def _download_that_failed(self, ago):
        create_test_job(
            started_by=self.user,
            job_type=LongRunningJob.JOB_DOWNLOAD_MODELS,
            finished=True,
            failed=True,
            finished_at=timezone.now() - ago,
        )

    @override_config(OCR_MODEL=ACTIVE_MODEL)
    def test_nothing_but_the_text_waits_for_its_model(self):
        self._without_the_ocr_model()

        self.assertEqual([], ml_models.missing_models_prerequisites(self.user))
        _queue_followup_jobs(self.user, full_scan=False, scan_missing=False)

        behind = QueuedTask.objects.filter(after__func__endswith=".download_models")
        self.assertEqual(
            ["generate_ocr"], [task.func.rsplit(".", 1)[-1] for task in behind]
        )

    @override_config(OCR_MODEL=ACTIVE_MODEL)
    def test_a_server_without_the_internet_does_not_try_again_at_every_scan(self):
        self._without_the_ocr_model()
        self._download_that_failed(timedelta(hours=1))

        _queue_followup_jobs(self.user, full_scan=False, scan_missing=False)
        extract_text(FollowupRun(self.user, photos_added=True, heartbeat=MagicMock()))

        self.assertFalse(_ocr_jobs(self.user).exists())
        self.assertFalse(
            QueuedTask.objects.filter(func__endswith=".download_models").exists()
        )

    @override_config(OCR_MODEL=ACTIVE_MODEL)
    def test_the_download_is_tried_again_later(self):
        self._without_the_ocr_model()
        self._download_that_failed(
            ml_models.MODEL_DOWNLOAD_PAUSE + timedelta(minutes=1)
        )

        _queue_followup_jobs(self.user, full_scan=False, scan_missing=False)

        self.assertEqual(1, _ocr_jobs(self.user).count())

    @override_config(OCR_MODEL=ACTIVE_MODEL)
    def test_a_model_put_in_place_by_hand_is_used_at_once(self):
        self._download_that_failed(timedelta(hours=1))
        with patch("api.runtime.ml_models.ocr_model_exists", return_value=True):
            _queue_followup_jobs(self.user, full_scan=False, scan_missing=False)

        self.assertEqual(1, _ocr_jobs(self.user).count())

    @override_config(OCR_MODEL="None")
    def test_no_model_queues_nothing(self):
        _queue_followup_jobs(self.user, full_scan=False, scan_missing=False)
        extract_text(FollowupRun(self.user, photos_added=True, heartbeat=MagicMock()))

        self.assertFalse(_ocr_jobs(self.user).exists())

    @override_config(OCR_MODEL=ACTIVE_MODEL)
    def test_nothing_left_to_read_queues_nothing(self):
        Photo.objects.owned_by(self.user).update(ocr_failures=OCR_MAX_FAILURES)

        _queue_followup_jobs(self.user, full_scan=False, scan_missing=False)

        self.assertFalse(_ocr_jobs(self.user).exists())

    @override_config(OCR_MODEL=ACTIVE_MODEL)
    def test_the_upload_follow_ups_queue_ocr(self):
        extract_text(FollowupRun(self.user, photos_added=True, heartbeat=MagicMock()))

        self.assertEqual(1, _ocr_jobs(self.user).count())

    @override_config(OCR_MODEL=ACTIVE_MODEL)
    def test_a_follow_up_run_after_an_upload_queues_ocr(self):
        request_upload_followups(self.user)
        with (
            patch("api.jobs.upload_followups.batch_calculate_clip_embedding"),
            patch("api.jobs.upload_followups.build_image_similarity_index"),
            patch("api.jobs.upload_followups.generate_face_embeddings"),
        ):
            run_upload_followups(self.user.id)

        self.assertEqual(1, _ocr_jobs(self.user).count())

    @override_config(OCR_MODEL=ACTIVE_MODEL)
    def test_a_running_ocr_job_is_not_doubled_and_re_arms_the_upload_run(self):
        create_test_job(
            started_by=self.user,
            job_type=LongRunningJob.JOB_GENERATE_OCR,
            started_at=timezone.now(),
        )

        self.assertFalse(queue_ocr_followup(self.user))
        before = timezone.now()
        extract_text(FollowupRun(self.user, photos_added=True, heartbeat=MagicMock()))

        self.assertEqual(1, _ocr_jobs(self.user).count())
        [schedule] = Schedule.objects.filter(name=f"upload-followups-{self.user.id}")
        self.assertGreater(schedule.next_run, before + timedelta(minutes=5))


@override_config(OCR_MODEL="ppocrv6_medium")
class OcrModelNotDownloadedTest(TestCase):
    def test_the_job_fails_at_once_and_asks_the_service_nothing(self):
        user = create_test_user()
        create_test_photo(owner=user)
        job = create_test_job(user, LongRunningJob.JOB_GENERATE_OCR)

        with (
            patch.object(processing_jobs, "ocr_model_exists", return_value=False),
            queued_pieces() as enqueue,
        ):
            generate_ocr(user, job.job_id)

        enqueue.assert_not_called()
        job.refresh_from_db()
        self.assertTrue(job.failed)
        self.assertIn("ppocrv6_medium is not downloaded", str(job.result))
        self.assertEqual(0, Photo.objects.get(owner=user).ocr_failures)

    def test_only_the_whole_bundle_of_that_model_counts(self):
        with tempfile.TemporaryDirectory() as folder:
            with patch.object(ml_models, "_models_folder", return_value=Path(folder)):
                self.assertFalse(ml_models.ocr_model_exists("ppocrv6_medium"))
                bundle = Path(folder) / "ocr" / "ppocrv6_medium"
                bundle.mkdir(parents=True)
                for name in ("det.onnx", "rec.onnx", "charset.txt"):
                    (bundle / name).write_bytes(b"x")
                self.assertFalse(ml_models.ocr_model_exists("ppocrv6_medium"))
                (bundle / "config.json").write_bytes(b"x")
                self.assertTrue(ml_models.ocr_model_exists("ppocrv6_medium"))
                self.assertFalse(ml_models.ocr_model_exists("ppocrv6_small"))
