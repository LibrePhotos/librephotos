import tempfile
import uuid
from unittest.mock import Mock, patch

import numpy as np
import requests
from django.test import SimpleTestCase, TestCase, override_settings

from api.directory_watcher import processing_jobs
from api.directory_watcher.processing_jobs import generate_face_embeddings, scan_faces
from api.faces import recognition
from api.faces.recognition import FaceModelMissingError
from api.jobs import upload_import
from api.models import Face, LongRunningJob
from api.tests.queue_recorder import run_queued
from api.tests.sidecar_client import test_client
from api.tests.utils import (
    create_test_face,
    create_test_photo,
    create_test_user,
)
from service.face_recognition import main as face_main

MISSING = "no face model pack at /data/models/face_recognition/models/buffalo_sc"


def _reply(status, body):
    response = requests.Response()
    response.status_code = status
    response._content = body.encode()
    response.headers["Content-Type"] = "application/json"
    return response


def _missing_pack():
    reply = _reply(424, f'{{"error": "{MISSING}"}}')
    return FaceModelMissingError(MISSING, response=reply)


class SidecarWithoutPackTest(SimpleTestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        for patcher in (
            patch.object(face_main, "FACE_MODEL_ROOT", root.name),
            patch.dict(face_main.face_analysis_models, clear=True),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        face_main.app.config["TESTING"] = True
        self.client = test_client(face_main.app)

    def test_both_endpoints_answer_424_with_the_reason(self):
        with patch.object(face_main.Image, "open") as open_image:
            open_image.return_value.convert.return_value = np.zeros((4, 4, 3))
            locations = self.client.post(
                "/face-locations", json={"source": "/tmp/p.jpg"}
            )
            encodings = self.client.post(
                "/face-encodings",
                json={"source": "/tmp/p.jpg", "face_locations": [[0, 1, 1, 0]]},
            )

        for response in (locations, encodings):
            self.assertEqual(response.status_code, 424)
            self.assertIn("no face model pack", response.get_json()["error"])


class ClientTest(SimpleTestCase):
    def test_a_424_is_a_missing_model_pack(self):
        failed = requests.HTTPError(
            "424", response=_reply(424, f'{{"error": "{MISSING}"}}')
        )
        with (
            patch.object(recognition.sidecars, "post", side_effect=failed),
            self.assertRaises(FaceModelMissingError) as caught,
        ):
            recognition._post_to_face_service("/face-encodings", {})

        self.assertIn(MISSING, str(caught.exception))
        self.assertIsInstance(caught.exception, requests.HTTPError)

    def test_a_500_stays_an_http_error(self):
        failed = requests.HTTPError("500", response=_reply(500, '{"error": "boom"}'))
        with (
            patch.object(recognition.sidecars, "post", side_effect=failed),
            self.assertRaises(requests.HTTPError) as caught,
        ):
            recognition._post_to_face_service("/face-encodings", {})

        self.assertNotIsInstance(caught.exception, FaceModelMissingError)


class EmbeddingsWithoutPackTest(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.job_id = uuid.uuid4()
        for _ in range(3):
            face = create_test_face(photo=create_test_photo(owner=self.user))
            Face.objects.filter(pk=face.pk).update(encoding="")

    def test_the_job_fails_once_with_a_warning_instead_of_an_error_per_face(self):
        with (
            patch(
                "api.faces.photo_faces.generate_face_encoding",
                side_effect=_missing_pack(),
            ) as encode,
            patch.object(processing_jobs.logger, "exception") as error,
            self.assertLogs(processing_jobs.logger, "WARNING") as logs,
        ):
            generate_face_embeddings(self.user, self.job_id)

        self.assertEqual(encode.call_count, 1)
        error.assert_not_called()
        self.assertEqual(len(logs.output), 1)
        job = LongRunningJob.objects.get(job_id=str(self.job_id))
        self.assertTrue(job.failed)
        self.assertIn(MISSING, job.result["error"])
        self.assertEqual(Face.objects.filter(encoding="").count(), 3)


@override_settings(FEATURE_FACE_DETECTION=True)
class ScanWithoutPackTest(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.job_id = str(uuid.uuid4())
        for patcher in (
            patch.object(processing_jobs, "FACE_SCAN_CHUNK", 4),
            patch.object(processing_jobs.photo_faces, "restore_missing_crops"),
            patch.object(processing_jobs, "_queue_face_followups"),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_the_scan_stops_at_the_first_photo_with_one_warning(self):
        for _ in range(6):
            create_test_photo(owner=self.user)

        with (
            patch.object(
                processing_jobs, "extract_faces", side_effect=_missing_pack()
            ) as extract,
            patch.object(processing_jobs.logger, "exception") as error,
        ):
            scan_faces(self.user, self.job_id)
            run_queued()

        self.assertEqual(extract.call_count, 1)
        error.assert_not_called()
        job = LongRunningJob.objects.get(job_id=self.job_id)
        self.assertTrue(job.failed)
        self.assertIn(MISSING, job.result["error"])


class UploadWithoutPackTest(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.job = upload_import.attach_upload(self.user)
        steps = []
        for stage, _step in upload_import.UPLOAD_STEPS:
            failing = stage == "faces"
            steps.append(
                (stage, Mock(side_effect=_missing_pack() if failing else None))
            )
        patcher = patch.object(upload_import, "UPLOAD_STEPS", tuple(steps))
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_each_upload_fails_its_faces_step_with_one_warning_per_job(self):
        photos = [create_test_photo(owner=self.user) for _ in range(3)]
        LongRunningJob.objects.filter(pk=self.job.pk).update(progress_target=3)

        with (
            patch.object(upload_import.logger, "exception") as error,
            self.assertLogs(upload_import.logger, "WARNING") as logs,
        ):
            for photo in photos:
                upload_import.import_uploaded_photo(
                    str(photo.pk), "/up/IMG.jpg", self.job.job_id
                )

        error.assert_not_called()
        self.assertEqual(len(logs.output), 1)
        job = LongRunningJob.objects.get(pk=self.job.pk)
        self.assertEqual(
            {"faces"}, {failed["stage"] for failed in job.result["failed_files"]}
        )
        self.assertEqual(3, len(job.result["failed_files"]))
        self.assertIn(MISSING, job.result["failed_files"][0]["error"])
