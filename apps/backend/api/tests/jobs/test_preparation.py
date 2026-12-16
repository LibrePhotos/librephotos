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

from api.jobs import store
from api.jobs.preparation import start_recognition
from api.models import LibraryLook, LongRunningJob, QueuedTask, User
from api.runtime.ml_models import (
    ML_MODELS,
    SEARCH_MODEL_MISSING,
    download_models,
    download_progress,
    start_model_download,
)
from api.search.semantic import OPENCLIP
from api.tests.infra.any_drive import AnyDriveComputer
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
                "folder_problem": None,
                "recognition": {"state": "ready", "current": 0, "target": 0},
                "download": None,
                "watch": {
                    "on": False,
                    "network": False,
                    "limited": False,
                    "looked_at": None,
                },
            },
            self.status(),
        )

    @override_config(LIBRARY_WATCH=True)
    def test_it_says_whether_new_photos_appear_by_themselves(self):
        self.assertEqual(
            {"on": True, "network": False, "limited": False, "looked_at": None},
            self.status()["watch"],
        )

        looked_at = timezone.now()
        LibraryLook.objects.create(
            owner=self.user,
            looked_at=looked_at,
            places={self.library.name: "local", "/mnt/nas": "network"},
        )
        watch = self.status()["watch"]

        self.assertTrue(watch["network"])
        self.assertFalse(watch["limited"])
        self.assertEqual(
            looked_at.isoformat(), watch["looked_at"].replace("Z", "+00:00")
        )

        with override_config(LIBRARY_WATCH=False):
            self.assertFalse(self.status()["watch"]["on"])

    @override_config(LIBRARY_WATCH=True)
    def test_it_says_when_too_few_folders_can_be_watched(self):
        LibraryLook.objects.create(
            owner=self.user, places={self.library.name: "limited"}
        )

        watch = self.status()["watch"]

        self.assertTrue(watch["limited"])
        self.assertFalse(watch["network"])

    @override_config(LIBRARY_WATCH=True)
    def test_the_watch_of_another_user_says_nothing_about_mine(self):
        other = create_test_user()
        LibraryLook.objects.create(
            owner=other, looked_at=timezone.now(), places={"/mnt/nas": "network"}
        )

        self.assertEqual(
            {"on": True, "network": False, "limited": False, "looked_at": None},
            self.status()["watch"],
        )

    @override_config(LIBRARY_WATCH=True)
    def test_without_a_scan_directory_nothing_appears_by_itself(self):
        self.user.scan_directory = ""
        self.user.save()

        self.assertFalse(self.status()["watch"]["on"])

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

    def library_is(self, folder):
        User.objects.filter(pk=self.user.pk).update(scan_directory=str(folder))
        self.client.force_authenticate(user=User.objects.get(pk=self.user.pk))

    def test_a_missing_folder_is_only_looked_for_without_photos(self):
        self.library_is(Path(self.library.name) / "gone")
        self.assertEqual("folder_missing", self.status()["folder_problem"])

        create_test_photo(owner=self.user)
        self.assertIsNone(self.status()["folder_problem"])

    def test_a_folder_the_picker_would_not_offer_but_can_be_read_is_no_problem(self):
        with override_settings(DATA_ROOT=str(Path(self.library.name) / "data")):
            self.assertIsNone(self.status()["folder_problem"])

    def test_each_reason_a_folder_cannot_be_read_is_told_apart(self):
        computer = AnyDriveComputer(self)
        self.library_is(computer.on_usb("Fotos"))
        self.assertIsNone(self.status()["folder_problem"])
        computer.unplug()
        self.assertEqual("drive_not_connected", self.status()["folder_problem"])

        locked = computer.in_home("Desktop")
        computer.denied.add(locked)
        self.library_is(locked)
        for platform, problem in (
            ("linux", "folder_unreadable"),
            ("darwin", "folder_blocked_by_macos"),
        ):
            with patch("api.photos.allowed_folders.sys.platform", platform):
                self.assertEqual(problem, self.status()["folder_problem"])

    def test_the_models_are_downloaded_by_any_admins_job(self):
        admin = create_test_user(is_admin=True)
        create_test_job(admin, job_type=J.JOB_DOWNLOAD_MODELS)

        status = self.status(models_exist=False)

        self.assertEqual("waiting", status["recognition"]["state"])
        self.assertGreater(status["download"]["total_bytes"], 0)

    def test_a_download_that_failed_is_not_one_that_never_began(self):
        self.assertEqual(
            "models_missing", self.status(models_exist=False)["recognition"]["state"]
        )

        self.started(J.JOB_DOWNLOAD_MODELS).fail("no internet")
        status = self.status(models_exist=False)
        self.assertEqual("download_failed", status["recognition"]["state"])
        self.assertIsNone(status["download"])

        self.started(J.JOB_DOWNLOAD_MODELS).cancel()
        self.assertEqual(
            "models_missing", self.status(models_exist=False)["recognition"]["state"]
        )

    def test_search_is_ready_while_another_model_downloads(self):
        create_test_job(self.user, job_type=J.JOB_DOWNLOAD_MODELS)

        status = self.status(models_exist=False, search_model=True)

        self.assertEqual("ready", status["recognition"]["state"])
        self.assertIsNotNone(status["download"])

    def test_recognition_counts_the_running_job(self):
        create_test_photo(owner=self.user)
        create_test_job(self.user, job_type=J.JOB_CALCULATE_CLIP_EMBEDDINGS)
        self.assertEqual("waiting", self.status()["recognition"]["state"])

        self.started(J.JOB_GENERATE_TAGS, progress_current=40, progress_target=200)
        self.assertEqual(
            {"state": "running", "current": 40, "target": 200},
            self.status()["recognition"],
        )

    def test_a_run_over_recognised_photos_hides_none_of_them(self):
        create_test_photo(
            owner=self.user, clip_embeddings=[0.1], clip_embeddings_model=OPENCLIP
        )
        job = create_test_job(self.user, job_type=J.JOB_GENERATE_TAGS)
        self.assertEqual("ready", self.status()["recognition"]["state"])

        J.objects.filter(pk=job.pk).update(started_at=timezone.now(), progress_target=5)
        self.assertEqual(
            {"state": "ready", "current": 0, "target": 0},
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

        self.status()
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
            patch("api.runtime.ml_models._model_target_exists", return_value=False),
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


@override_settings(FEATURE_FACE_DETECTION=False, FEATURE_SCENE_CLASSIFICATION=True)
class RecognitionAndDownloadTest(TestCase):
    def setUp(self):
        self.admin = create_test_user(is_admin=True)
        self.user = create_test_user()

    def queued(self):
        return [
            (call.func.rsplit(".", 1)[1], call.args[0], call.status)
            for call in queued_calls()
        ]

    def download(self, search_model=True):
        with (
            patch("api.runtime.ml_models.download_model"),
            patch(
                "api.runtime.ml_models.search_model_exists", return_value=search_model
            ),
        ):
            download_models(self.admin)

    def stopped(self, user, job_type=J.JOB_GENERATE_TAGS):
        create_test_job(user, job_type=job_type).fail(SEARCH_MODEL_MISSING)

    def test_the_search_model_brings_back_the_recognition_that_lacked_it(self):
        self.stopped(self.user)
        create_test_job(self.user, job_type=J.JOB_CALCULATE_CLIP_EMBEDDINGS).complete()

        self.download(search_model=False)
        self.assertEqual([], self.queued())

        self.download()
        expected = [
            ("generate_tags", self.user, "queued"),
            ("batch_calculate_clip_embedding", self.user, "waiting"),
        ]
        self.assertEqual(expected, self.queued())

        self.download()
        self.assertEqual(expected, self.queued())

    def test_nothing_comes_back_for_who_lacks_nothing(self):
        self.stopped(self.user)
        create_test_job(self.user, job_type=J.JOB_GENERATE_TAGS).complete()
        create_test_job(self.admin, job_type=J.JOB_GENERATE_TAGS).fail("disk full")

        self.download()

        self.assertEqual([], self.queued())

    @patch("api.runtime.ml_models._model_target_exists", new=lambda *_: False)
    def test_the_recognition_waits_behind_the_open_download(self):
        start_model_download(self.admin)
        download = QueuedTask.objects.get()
        start_recognition(self.user)
        start_recognition(self.admin)

        downloads = [each for each in self.queued() if each[0] == "download_models"]
        self.assertEqual(1, len(downloads))
        behind = QueuedTask.objects.filter(after=download, status="waiting")
        self.assertEqual(2, behind.count())

        store.claim("w", ["default", "heavy"])
        store.fail(QueuedTask.objects.get(pk=download.pk), "no internet")
        self.assertEqual(
            {"queued"},
            {each[2] for each in self.queued() if each[0] == "generate_tags"},
        )

    @patch("api.runtime.ml_models._model_target_exists", new=lambda *_: False)
    def test_a_cancelled_download_lets_go_of_a_recognition_queued_meanwhile(self):
        start_model_download(self.admin)
        download = QueuedTask.objects.get()
        start_recognition(self.user)
        QueuedTask.objects.filter(pk=download.pk).update(status="cancelled")

        store.cancel_job_tasks(download.job_id)

        self.assertIn(("generate_tags", self.user, "queued"), self.queued())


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
