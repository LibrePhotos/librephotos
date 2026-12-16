import os
import tempfile
from unittest.mock import patch

import rawpy
import requests
from django.test import SimpleTestCase, TestCase

from api.directory_watcher import file_handlers
from api.tests.sidecar_client import test_client
from api.tests.utils import create_test_photo, create_test_user
from api.thumbnails import render
from api.thumbnails.unreadable import UnreadableImageError
from service.thumbnail import main as thumbnail_service
from service.thumbnail.main import app

UNPROCESSABLE = 422
SERVER_ERROR = 500


class _ThroughTheSidecar:
    def __init__(self) -> None:
        self.client = test_client(app)

    def __call__(self, method: str, url: str, **kwargs: object) -> requests.Response:
        answer = self.client.post("/", json=kwargs["json"])
        response = requests.Response()
        response.status_code = answer.status_code
        response._content = answer.data
        response.headers.update(answer.headers)
        response.url = url
        response.reason = (
            "Unprocessable Entity" if answer.status_code == UNPROCESSABLE else ""
        )
        return response


class UndecodableRawTest(SimpleTestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.source = os.path.join(folder.name, "IMG_0001.dng")
        with open(self.source, "wb") as handle:
            handle.write(b"not a raw file" * 100)
        self.destination = os.path.join(folder.name, "big.webp")
        root = patch("service.thumbnail.main.MEDIA_ROOT", folder.name)
        root.start()
        self.addCleanup(root.stop)

    def test_the_sidecar_answers_unprocessable_for_a_file_libraw_cannot_decode(
        self,
    ) -> None:
        answer = test_client(app).post(
            "/",
            json={
                "source": self.source,
                "destination": self.destination,
                "height": 100,
            },
        )

        self.assertEqual(UNPROCESSABLE, answer.status_code)
        self.assertIn("LibRawFileUnsupportedError", answer.get_data(as_text=True))

    def test_a_file_the_sidecar_cannot_open_is_still_a_server_error(self) -> None:
        gone = self.source + ".gone"

        answer = test_client(app).post(
            "/",
            json={"source": gone, "destination": self.destination, "height": 100},
        )

        self.assertFalse(thumbnail_service._readable(gone))
        self.assertEqual(SERVER_ERROR, answer.status_code)
        self.assertIn('"error"', answer.get_data(as_text=True))

    def test_an_image_too_big_for_libraw_is_a_decode_failure(self) -> None:
        too_big = rawpy.LibRawTooBigError(b"Image too big for processing")

        with patch("service.thumbnail.main.render_raw", side_effect=too_big):
            answer = test_client(app).post(
                "/",
                json={
                    "source": self.source,
                    "destination": self.destination,
                    "height": 100,
                },
            )

        self.assertEqual(UNPROCESSABLE, answer.status_code)
        self.assertIn("LibRawTooBigError", answer.get_data(as_text=True))

    def test_an_unreadable_file_is_still_a_server_error(self) -> None:
        with patch("service.thumbnail.main._readable", return_value=False):
            answer = test_client(app).post(
                "/",
                json={
                    "source": self.source,
                    "destination": self.destination,
                    "height": 100,
                },
            )

        self.assertEqual(SERVER_ERROR, answer.status_code)

    def test_another_failure_of_the_sidecar_is_still_a_server_error(self) -> None:
        with patch(
            "service.thumbnail.main.render_raw", side_effect=RuntimeError("bug")
        ):
            answer = test_client(app).post(
                "/",
                json={
                    "source": self.source,
                    "destination": self.destination,
                    "height": 100,
                },
            )

        self.assertEqual(SERVER_ERROR, answer.status_code)

    def test_the_backend_takes_it_for_an_unreadable_picture(self) -> None:
        with (
            patch.object(requests.Session, "request", _ThroughTheSidecar()),
            self.assertRaises(UnreadableImageError) as raised,
        ):
            render._request_raw_thumbnail(self.source, 100, self.destination, 1)

        self.assertIn("LibRawFileUnsupportedError", str(raised.exception))
        self.assertIn(self.source, str(raised.exception))


class ThumbnailFailureWarningTest(TestCase):
    def test_the_warning_says_why_the_thumbnail_failed(self) -> None:
        photo = create_test_photo(owner=create_test_user())
        error = UnreadableImageError(
            "the RAW service cannot decode a.dng: LibRawFileUnsupportedError"
        )

        with (
            patch.object(render, "_is_complete", return_value=False),
            patch.object(render, "stage_thumbnails", side_effect=error),
            self.assertLogs("api.thumbnails.render", "WARNING") as logs,
            self.assertRaises(UnreadableImageError),
        ):
            render.generate_thumbnail(photo.thumbnail)

        (line,) = logs.output
        self.assertTrue(line.startswith("WARNING:"), line)
        self.assertIn("LibRawFileUnsupportedError", line)


class ChangeCheckOfAnUndecodableRawTest(SimpleTestCase):
    def test_it_is_a_warning(self) -> None:
        error = UnreadableImageError(
            "the RAW service cannot decode a.dng: LibRawFileUnsupportedError"
        )

        with (
            patch.object(file_handlers, "render_big_thumbnail_to", side_effect=error),
            self.assertLogs("api.directory_watcher.file_handlers", "WARNING") as logs,
        ):
            self.assertIsNone(file_handlers._rendered_perceptual_hash("a.dng", 1))

        (line,) = logs.output
        self.assertTrue(line.startswith("WARNING:"), line)
        self.assertIn("LibRawFileUnsupportedError", line)

    def test_another_failure_is_still_an_error(self) -> None:
        with (
            patch.object(
                file_handlers,
                "render_big_thumbnail_to",
                side_effect=RuntimeError("bug"),
            ),
            self.assertLogs("api.directory_watcher.file_handlers", "ERROR"),
        ):
            self.assertIsNone(file_handlers._rendered_perceptual_hash("a.dng", 1))
