import hashlib
import io
import os
import tempfile
import time
import zipfile
from collections.abc import Callable, Iterator
from pathlib import Path
from unittest.mock import patch

import requests
from constance import config as site_config
from constance.test import override_config
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone

from api.drf.exceptions import JobAlreadyRunning
from api.jobs import store
from api.jobs.queue import enqueue_job
from api.jobs.worker import run_task
from api.models import LongRunningJob, QueuedTask, User
from api.runtime import ml_models
from api.runtime.ml_models import (
    _is_model_selected,
    _model_target_exists,
    download_model,
    missing_models_prerequisites,
    start_model_download,
)
from api.tests.utils import create_test_user

DOWNLOAD = LongRunningJob.JOB_DOWNLOAD_MODELS
SCANNED: list[str] = []
TWO_DAYS = 2 * 24 * 60 * 60


class KilledError(BaseException):
    pass


def scan(user: User, job_id: str) -> None:
    job = LongRunningJob.claim(user, LongRunningJob.JOB_SCAN_PHOTOS, job_id)
    if job is not None:
        SCANNED.append(job_id)
        job.complete()


def _models_root(case: SimpleTestCase) -> Path:
    temp = tempfile.TemporaryDirectory()
    case.addCleanup(temp.cleanup)
    media_root = Path(temp.name) / "protected_media"
    case.enterContext(override_settings(MEDIA_ROOT=str(media_root)))
    return media_root / "data_models"


class _Response:
    status_code = 200

    def __init__(self, body: bytes, killed: bool = False) -> None:
        self.body = body
        self.killed = killed
        self.headers = {"content-length": str(len(body))}

    def __enter__(self):
        return self

    def __exit__(self, *exc_info):
        return False

    def raise_for_status(self) -> None:
        return None

    def iter_content(self, chunk_size=1):
        yield self.body[:2]
        if self.killed:
            raise KilledError
        yield self.body[2:]


PLAIN: ml_models.MlModel = {
    "id": 960,
    "name": "plain",
    "url": "https://example.invalid/visual.onnx",
    "type": ml_models.MlTypes.CLIP,
    "unpack-command": None,
    "target-dir": "plain/visual.onnx",
}
ZIPPED: ml_models.MlModel = {
    "id": 961,
    "name": "zipped",
    "url": "https://example.invalid/face.zip",
    "type": ml_models.MlTypes.FACE_RECOGNITION,
    "unpack-command": "zip",
    "target-dir": "face_recognition/models/zipped",
}


def _zip(members: dict[str, bytes]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, mode="w") as archive:
        for name, payload in members.items():
            archive.writestr(name, payload)
    return buffer.getvalue()


def _files(root: Path) -> list[str]:
    return sorted(
        path.relative_to(root).as_posix()
        for path in root.rglob("*")
        if path.is_file() and ".locks" not in path.parts
    )


class KilledDownloadTest(SimpleTestCase):
    def setUp(self):
        self.models = _models_root(self)
        self.enterContext(
            patch("api.runtime.ml_models._is_model_selected", return_value=True)
        )
        self.enterContext(patch("api.runtime.ml_models.ML_MODELS", [PLAIN, ZIPPED]))

    def kill_then_retry(
        self, model: ml_models.MlModel, body: bytes, seconds_later: float
    ) -> None:
        with (
            patch("api.runtime.ml_models.shutil.rmtree"),
            patch(
                "api.runtime.ml_models.requests.get",
                return_value=_Response(body, killed=True),
            ),
            self.assertRaises(KilledError),
        ):
            download_model(model)
        left = _files(self.models)
        self.assertEqual(len(left), 1, left)
        written = time.time() - seconds_later
        for path in self.models.rglob("*"):
            os.utime(path, (written, written))
        with patch("api.runtime.ml_models.requests.get", return_value=_Response(body)):
            download_model(model)
        ml_models.remove_abandoned_downloads()

    def test_the_sweep_removes_what_a_killed_download_left(self):
        self.kill_then_retry(PLAIN, b"model", seconds_later=TWO_DAYS)

        self.assertEqual(_files(self.models), ["plain/visual.onnx"])

    def test_the_sweep_removes_a_killed_downloads_staging_folder(self):
        body = _zip({"det.onnx": b"det"})
        self.kill_then_retry(ZIPPED, body, seconds_later=TWO_DAYS)

        self.assertEqual(
            _files(self.models), ["face_recognition/models/zipped/det.onnx"]
        )

    def test_a_download_that_may_still_run_is_left_alone(self):
        self.kill_then_retry(PLAIN, b"model", seconds_later=3600)

        self.assertEqual(len(_files(self.models)), 2)


class SleptThroughADownloadTest(SimpleTestCase):
    body = b"first half, second half"

    def setUp(self):
        self.models = _models_root(self)
        self.model: ml_models.MlModel = {
            **PLAIN,
            "sha256": hashlib.sha256(self.body).hexdigest(),
        }
        self.enterContext(
            patch("api.runtime.ml_models._is_model_selected", return_value=True)
        )
        self.enterContext(patch("api.runtime.ml_models.ML_MODELS", [self.model]))

    def download(self, while_it_waits: Callable[[Path], object]) -> None:
        connections = [self.cut_off(), self.server()]

        def wait(seconds: float) -> None:
            [part] = self.models.glob("plain/.*.part")
            while_it_waits(part)

        with (
            patch(
                "api.runtime.ml_models.requests.get",
                side_effect=lambda *args, **options: connections.pop(0)(options),
            ),
            patch("api.runtime.ml_models.time.sleep", side_effect=wait),
        ):
            download_model(self.model)

    def cut_off(self) -> Callable[[dict], _Response]:
        body = self.body

        class CutOff(_Response):
            def iter_content(self, chunk_size: int = 1) -> Iterator[bytes]:
                yield body[:10]
                raise requests.ConnectionError

        return lambda options: CutOff(body)

    def server(self) -> Callable[[dict], _Response]:
        def answer(options: dict) -> _Response:
            asked = options["headers"].get("Range")
            self.resumed = asked is not None
            response = _Response(self.body[int(asked[6:-1]) :] if asked else self.body)
            response.status_code = 206 if asked else 200
            return response

        return answer

    def assert_whole(self) -> None:
        self.assertEqual(_files(self.models), ["plain/visual.onnx"])
        self.assertEqual(
            (self.models / "plain" / "visual.onnx").read_bytes(), self.body
        )

    def test_the_sweep_leaves_a_download_that_slept_for_two_days_alone(self):
        def wake_up_to_the_overdue_sweep(part: Path) -> None:
            written = time.time() - TWO_DAYS
            os.utime(part, (written, written))
            self.assertEqual(ml_models.remove_abandoned_downloads(), 0)
            self.assertTrue(part.exists())

        self.download(wake_up_to_the_overdue_sweep)

        self.assertTrue(self.resumed)
        self.assert_whole()

    def test_a_partial_file_that_went_away_is_fetched_from_the_start(self):
        self.download(Path.unlink)

        self.assertFalse(self.resumed)
        self.assert_whole()

    def test_a_partial_file_cut_short_at_the_end_is_not_installed(self):
        real_fetch = ml_models._fetch

        def fetch_then_cut(url: str, transfer: ml_models._Transfer, name: str) -> None:
            real_fetch(url, transfer, name)
            os.truncate(transfer.partial_path, 4)

        with (
            patch("api.runtime.ml_models._fetch", side_effect=fetch_then_cut),
            self.assertRaisesRegex(OSError, "4 of 23 bytes"),
        ):
            self.download(lambda part: None)

        self.assertEqual(_files(self.models), [])


class HalfUnwrappedModelTest(SimpleTestCase):
    def setUp(self):
        self.models = _models_root(self)
        self.target = self.models / ZIPPED["target-dir"]
        wrapped = self.target / "zipped"
        wrapped.mkdir(parents=True)
        for name in ("det.onnx", "rec.onnx"):
            (wrapped / name).write_bytes(b"model")

    def test_an_unwrap_cut_short_is_finished_by_the_next_download(self):
        real_rename = Path.rename
        moved: list[str] = []

        def rename_until_killed(path: Path, target: Path) -> Path:
            if path.suffix == ".onnx":
                if moved:
                    raise KilledError
                moved.append(path.name)
            return real_rename(path, target)

        with (
            patch.object(Path, "rename", rename_until_killed),
            self.assertRaises(KilledError),
        ):
            ml_models._install_model(self.models, ZIPPED)

        ml_models._install_model(self.models, ZIPPED)

        self.assertTrue(_model_target_exists(self.models, ZIPPED))
        self.assertEqual(_files(self.target), ["det.onnx", "rec.onnx"])


class PickedWhileDownloadingTest(TestCase):
    def setUp(self):
        _models_root(self)
        self.user = create_test_user(is_admin=True)

    def run_queue(self, fetch) -> None:
        with patch("api.runtime.ml_models.download_model", side_effect=fetch):
            while (task := store.claim("w", ["default"])) is not None:
                run_task(task)
        self.assertFalse(LongRunningJob.objects.filter(finished=False).exists())

    @override_config(OCR_MODEL="ppocrv6_medium")
    def test_a_model_picked_while_a_picked_one_downloads_is_fetched(self):
        fetched: list[str] = []
        picks = {"ppocrv6_medium": "ppocrv6_small", "ppocrv6_small": "ppocrv6_tiny"}

        def fetch(model: ml_models.MlModel) -> None:
            if not _is_model_selected(model):
                return
            fetched.append(model["name"])
            picked = picks.pop(model["name"], None)
            if picked is not None:
                site_config.OCR_MODEL = picked
                self.assertTrue(start_model_download(self.user))

        self.assertTrue(start_model_download(self.user))
        self.run_queue(fetch)

        self.assertEqual(fetched[-1], "ppocrv6_tiny")

    @override_config(OCR_MODEL="none")
    def test_a_model_picked_just_before_the_job_ends_is_fetched(self):
        fetched: list[str] = []
        real_end = LongRunningJob._end
        picks = ["ppocrv6_small"]

        def pick_then_end(job: LongRunningJob, *args, **kwargs) -> bool:
            if picks:
                site_config.OCR_MODEL = picks.pop()
                self.assertTrue(start_model_download(self.user))
            return real_end(job, *args, **kwargs)

        self.assertTrue(start_model_download(self.user))
        with patch.object(LongRunningJob, "_end", pick_then_end):
            self.run_queue(lambda model: fetched.append(model["name"]))

        self.assertIn("ppocrv6_small", fetched)

    @override_config(OCR_MODEL="none")
    def test_a_model_that_cannot_be_fetched_is_not_tried_again_by_itself(self):
        tried: list[str] = []

        def fail(model: ml_models.MlModel) -> None:
            tried.append(model["name"])
            raise OSError("no such host")

        self.assertTrue(start_model_download(self.user))
        self.run_queue(fail)

        self.assertEqual(len(tried), len(set(tried)))
        job = LongRunningJob.objects.get(job_type=DOWNLOAD)
        self.assertTrue(job.failed)


class ChainedDownloadTest(TestCase):
    def setUp(self):
        SCANNED.clear()
        _models_root(self)
        self.user = create_test_user(is_admin=True)

    def start_scan(self) -> LongRunningJob:
        return enqueue_job(
            self.user,
            LongRunningJob.JOB_SCAN_PHOTOS,
            scan,
            self.user,
            prerequisites=missing_models_prerequisites(self.user),
        )

    def next_task(self) -> QueuedTask:
        QueuedTask.objects.update(run_after=timezone.now())
        task = store.claim("host:0:1", ["default"])
        assert task is not None
        return task

    def test_a_download_killed_in_front_of_a_scan_leaves_no_running_job(self):
        self.start_scan()
        task = self.next_task()
        with (
            patch("api.runtime.ml_models.download_model", side_effect=KilledError),
            self.assertRaises(KilledError),
        ):
            run_task(task)
        store.requeue_worker("host:0:1", "its worker exited with -9")

        with patch("api.runtime.ml_models.download_model") as fetched:
            run_task(self.next_task())
            run_task(self.next_task())

        fetched.assert_called()
        self.assertEqual(len(SCANNED), 1)
        self.assertFalse(LongRunningJob.objects.filter(finished=False).exists())
        self.assertFalse(ml_models.model_download_running())

    def test_a_refused_scan_leaves_no_second_download_behind(self):
        self.start_scan()
        before = LongRunningJob.objects.count()

        with self.assertRaises(JobAlreadyRunning):
            self.start_scan()

        self.assertEqual(LongRunningJob.objects.count(), before)
        self.assertEqual(QueuedTask.objects.count(), 2)
