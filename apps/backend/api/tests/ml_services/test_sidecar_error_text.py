import importlib
import os
import tempfile
from unittest.mock import patch

from django.test import SimpleTestCase

from api.tests.sidecar_client import test_client
from api.tests.stubs import load_backend_file
from service.exif import main as exif_main

retrieval_index = importlib.import_module("image_similarity.retrieval_index")

POINTS = {"points": [{"lat": 1, "lon": 2}]}


def tags_of(path):
    return {"files_by_reverse_priority": [path], "tags": ["T"], "struct": False}


class ExifErrorTextTest(SimpleTestCase):
    def setUp(self):
        exif_main.app.config["TESTING"] = True
        self.client = test_client(exif_main.app)
        patcher = patch.object(exif_main, "running_exiftool", return_value=object())
        patcher.start()
        self.addCleanup(patcher.stop)

    def answer(self, route, body, target):
        with (
            patch.object(exif_main, target, side_effect=MemoryError()),
            self.assertLogs(exif_main.log, level="ERROR"),
        ):
            response = self.client.post(route, json=body)
        self.assertEqual(response.status_code, 500)
        return response.get_json()

    def test_an_error_without_a_message_still_names_itself(self):
        with tempfile.NamedTemporaryFile(suffix=".jpg") as photo:
            for route, body, target in (
                ("/get-tags", tags_of(photo.name), "values_with_origins"),
                ("/all-tags", {"path": photo.name}, "read_all_tags"),
                ("/geolocate", POINTS, "geolocate"),
                ("/time-zones", POINTS, "time_zone_at"),
            ):
                with self.subTest(route=route):
                    self.assertEqual(
                        self.answer(route, body, target), {"error": "MemoryError"}
                    )


class SimilarityErrorTextTest(SimpleTestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        with patch.dict(os.environ, {"BASE_DATA": directory.name}):
            self.main = load_backend_file(
                "image_similarity/main.py",
                name="image_similarity_main_error_text_under_test",
                stubs={"retrieval_index": retrieval_index},
            )
        self.addCleanup(self.main.index.close)
        self.main.app.config["TESTING"] = True
        self.client = test_client(self.main.app)

    def test_a_search_error_without_a_message_still_names_itself(self):
        with (
            patch.object(
                self.main.index, "search_similar_scored", side_effect=MemoryError()
            ),
            self.assertLogs(self.main.log, level="ERROR"),
        ):
            response = self.client.post(
                "/search/",
                json={"user_id": 2, "image_embedding": [1.0], "with_scores": True},
            )
        self.assertEqual(response.status_code, 500)
        self.assertEqual(response.get_json()["error"], "MemoryError")
