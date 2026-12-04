import tempfile
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

from constance.test import override_config
from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import LongRunningJob, User
from api.runtime.ml_models import ML_MODELS, download_progress
from api.tests.queue_recorder import queued_calls
from api.tests.utils import create_test_job, create_test_photo, create_test_user

J = LongRunningJob
URL = "/api/library/preparation/"
MODELS = "api.jobs.preparation.do_all_models_exist"
SEARCH_MODEL = "api.jobs.preparation.search_model_exists"


class PreparationTest(TestCase):
    def setUp(self):
        self.library = tempfile.TemporaryDirectory()
        self.addCleanup(self.library.cleanup)
        self.user = create_test_user(scan_directory=self.library.name)
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def status(self, models_exist=True, search_model=None):
        found = models_exist if search_model is None else search_model
        with (
            patch(MODELS, return_value=models_exist),
            patch(SEARCH_MODEL, return_value=found),
        ):
            response = self.client.get(URL)
        self.assertEqual(200, response.status_code, response.content)
        return response.json()

    def started(self, job_type, **kwargs):
        return create_test_job(
            self.user, job_type=job_type, started_at=timezone.now(), **kwargs
        )

    def test_nothing_is_left_to_prepare(self):
        self.assertEqual(
            {
                "scan": {
                    "state": "idle",
                    "current": 0,
                    "target": 0,
                    "last_finished_job": None,
                },
                "folder_missing": False,
                "recognition": {"state": "ready", "current": 0, "target": 0},
                "download": None,
            },
            self.status(),
        )

    def test_a_scan_is_queued_then_runs_then_ends(self):
        job = create_test_job(self.user)
        self.assertEqual("waiting", self.status()["scan"]["state"])

        J.objects.filter(pk=job.pk).update(
            started_at=timezone.now(), progress_current=3, progress_target=12
        )
        self.assertEqual(
            {"state": "running", "current": 3, "target": 12, "last_finished_job": None},
            self.status()["scan"],
        )

        job.refresh_from_db()
        job.complete()
        self.assertEqual(
            {
                "state": "idle",
                "current": 0,
                "target": 0,
                "last_finished_job": job.job_id,
            },
            self.status()["scan"],
        )

    def test_a_failed_scan_stays_failed_until_the_next_one(self):
        self.started(J.JOB_SCAN_PHOTOS).fail("gone")
        self.assertEqual("failed", self.status()["scan"]["state"])

        create_test_job(self.user)
        self.assertEqual("waiting", self.status()["scan"]["state"])

    def test_a_cancelled_scan_is_not_a_failed_one(self):
        self.started(J.JOB_SCAN_PHOTOS).cancel()

        self.assertEqual("idle", self.status()["scan"]["state"])

    def test_a_missing_folder_is_only_looked_for_without_photos(self):
        User.objects.filter(pk=self.user.pk).update(
            scan_directory=str(Path(self.library.name) / "unplugged")
        )
        self.client.force_authenticate(user=User.objects.get(pk=self.user.pk))
        self.assertTrue(self.status()["folder_missing"])

        create_test_photo(owner=self.user)
        self.assertFalse(self.status()["folder_missing"])

    def test_the_models_are_downloaded_by_any_admins_job(self):
        admin = create_test_user(is_admin=True)
        create_test_job(admin, job_type=J.JOB_DOWNLOAD_MODELS)

        status = self.status(models_exist=False)

        self.assertEqual("waiting", status["recognition"]["state"])
        self.assertGreater(status["download"]["total_bytes"], 0)

    def test_the_models_are_missing_once_the_download_ended(self):
        self.started(J.JOB_DOWNLOAD_MODELS).fail("no internet")

        status = self.status(models_exist=False)

        self.assertEqual("models_missing", status["recognition"]["state"])
        self.assertIsNone(status["download"])

    def test_search_is_ready_while_another_model_downloads(self):
        create_test_job(self.user, job_type=J.JOB_DOWNLOAD_MODELS)

        status = self.status(models_exist=False, search_model=True)

        self.assertEqual("ready", status["recognition"]["state"])
        self.assertIsNotNone(status["download"])

    def test_recognition_counts_the_running_job(self):
        create_test_job(self.user, job_type=J.JOB_CALCULATE_CLIP_EMBEDDINGS)
        self.assertEqual("waiting", self.status()["recognition"]["state"])

        self.started(J.JOB_GENERATE_TAGS, progress_current=40, progress_target=200)
        self.assertEqual(
            {"state": "running", "current": 40, "target": 200},
            self.status()["recognition"],
        )

    def test_other_peoples_jobs_do_not_count(self):
        other = create_test_user()
        create_test_job(other)
        create_test_job(other, job_type=J.JOB_GENERATE_TAGS)

        status = self.status()

        self.assertEqual("idle", status["scan"]["state"])
        self.assertEqual("ready", status["recognition"]["state"])

    def test_it_costs_the_same_however_big_the_library_is(self):
        def queries():
            with CaptureQueriesContext(connection) as captured:
                self.status()
            return len(captured)

        create_test_photo(owner=self.user)
        few = queries()
        for minutes in range(20):
            create_test_photo(owner=self.user)
            self.started(
                J.JOB_SCAN_PHOTOS,
                finished=True,
                finished_at=timezone.now() - timedelta(minutes=minutes),
            )

        self.assertEqual(few, queries())
        self.assertLessEqual(few, 6)

    def test_try_again_downloads_then_recognises(self):
        with (
            patch("api.runtime.ml_models.do_all_models_exist", return_value=False),
            override_settings(
                FEATURE_FACE_DETECTION=True, FEATURE_SCENE_CLASSIFICATION=True
            ),
        ):
            response = self.client.post(URL)

        self.assertEqual(200, response.status_code, response.content)
        self.assertEqual(
            [
                ("download_models", "queued"),
                ("generate_tags", "waiting"),
                ("batch_calculate_clip_embedding", "waiting"),
                ("scan_faces", "waiting"),
            ],
            [(call.func.rsplit(".", 1)[1], call.status) for call in queued_calls()],
        )
        self.assertEqual(409, self.client.post(URL).status_code)

    def test_it_needs_a_sign_in(self):
        self.assertEqual(401, APIClient().get(URL).status_code)


@override_config(FACE_RECOGNITION_MODEL="buffalo_sc", OCR_MODEL="None")
@override_settings(FEATURE_IMAGE_CAPTIONING=False, FEATURE_FACE_DETECTION=True)
class DownloadProgressTest(TestCase):
    def setUp(self):
        self.media_root = tempfile.TemporaryDirectory()
        self.addCleanup(self.media_root.cleanup)
        self.folder = Path(self.media_root.name) / "data_models"
        self.clip = next(m for m in ML_MODELS if m["name"] == "openclip_vitb32")
        self.faces = next(m for m in ML_MODELS if m["name"] == "buffalo_sc")

    def write(self, path, size):
        target = self.folder / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(b"x" * size)

    def progress(self):
        with override_settings(MEDIA_ROOT=self.media_root.name):
            return download_progress()

    def test_every_model_file_has_its_size(self):
        for model in ML_MODELS:
            with self.subTest(model["name"]):
                self.assertGreater(model["size"], 0)
                for additional in model.get("additional_files") or []:
                    self.assertGreater(additional["size"], 0)

    def test_the_total_is_every_needed_model(self):
        additional = sum(each["size"] for each in self.clip["additional_files"])

        self.assertEqual(
            (0, self.clip["size"] + additional + self.faces["size"]), self.progress()
        )

    def test_a_file_counts_while_it_arrives_and_in_full_once_installed(self):
        self.write("openclip_vitb32/.visual.onnx.abc.part", 1000)
        self.assertEqual(1000, self.progress().received_bytes)

        self.write("openclip_vitb32/visual.onnx", 1)
        self.assertEqual(self.clip["size"], self.progress().received_bytes)

    def test_an_archive_counts_while_it_arrives(self):
        self.write(".buffalo_sc.x1/archive/face/.buffalo_sc.zip.abc.part", 700)
        self.assertEqual(700, self.progress().received_bytes)

        self.write("face_recognition/models/buffalo_sc/det.onnx", 1)
        self.assertEqual(self.faces["size"], self.progress().received_bytes)

    def test_more_than_the_pinned_size_is_never_reported(self):
        self.write("openclip_vitb32/.preprocess.json.abc.part", 5000)

        self.assertEqual(396, self.progress().received_bytes)
