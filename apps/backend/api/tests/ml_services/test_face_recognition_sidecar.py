import os
import tempfile
from types import SimpleNamespace
from unittest.mock import Mock, patch

import numpy as np
from django.test import SimpleTestCase
from PIL import Image

from api.tests.sidecar_client import test_client
from service.face_recognition import main as face_main
from service.face_recognition.face_analysis import Detector, FaceAnalysis
from service.face_recognition.main import (
    MIN_FACE_MATCH_IOU,
    _find_best_face_match,
    _normalize_model_name,
)


def _detector_session():
    """An SCRFD session of any input size whose model must not run."""
    port = SimpleNamespace(name="in", shape=[1, 3, "?", "?"])
    return SimpleNamespace(
        get_inputs=lambda: [port],
        get_outputs=lambda: [SimpleNamespace(name=f"out{i}") for i in range(9)],
        run=Mock(side_effect=AssertionError("ran the detector")),
    )


def _detected(bbox, embedding):
    """A face as FaceAnalysis.get returns it: bbox is (left, top, right, bottom)."""
    return SimpleNamespace(bbox=bbox, embedding=np.array(embedding))


class FaceRecognitionServiceTest(SimpleTestCase):
    def test_find_best_face_match_uses_requested_order(self):
        face_one = _detected((0, 10, 20, 30), [1.0, 2.0])
        face_two = _detected((40, 50, 70, 80), [3.0, 4.0])

        matches = _find_best_face_match(
            [(10, 20, 30, 0), (50, 70, 80, 40)],
            [face_two, face_one],
        )

        self.assertEqual(matches, [face_one, face_two])

    def test_normalize_model_name_falls_back_to_default(self):
        self.assertEqual(_normalize_model_name("not-a-model"), "buffalo_sc")


class UnmatchedRegionTest(SimpleTestCase):
    """A region no detected face overlaps gets no embedding, not a stranger's.

    Manually drawn and XMP-imported regions are encoded by asking the sidecar
    to detect every face and pick the one at the region. When the detector
    finds nothing there (a profile, a face it cannot see at this size) any
    other face in the picture used to win with an IoU of 0, and its embedding
    was stored for the region - clustering then put the person with someone
    else.
    """

    def test_a_region_nothing_overlaps_is_left_unmatched(self):
        elsewhere = _detected((100, 100, 140, 140), [9.0, 9.0])

        matches = _find_best_face_match([(0, 30, 30, 0)], [elsewhere])

        self.assertEqual(matches, [None])

    def test_a_barely_overlapping_face_is_not_a_match(self):
        # A 100x100 region and a 100x100 face sharing a 20x100 strip: IoU 1/9.
        neighbour = _detected((80, 0, 180, 100), [9.0, 9.0])

        matches = _find_best_face_match([(0, 100, 100, 0)], [neighbour])

        self.assertEqual(matches, [None])

    def test_a_loosely_drawn_box_still_matches(self):
        # The detector's box sits inside a generously drawn region.
        face = _detected((10, 10, 90, 90), [1.0, 2.0])

        matches = _find_best_face_match([(0, 100, 100, 0)], [face])

        self.assertEqual(matches, [face])

    def test_the_threshold_is_a_real_overlap(self):
        self.assertGreater(MIN_FACE_MATCH_IOU, 0.0)
        self.assertLess(MIN_FACE_MATCH_IOU, 1.0)

    def test_slots_stay_aligned_with_the_requested_regions(self):
        face = _detected((40, 50, 70, 80), [3.0, 4.0])

        matches = _find_best_face_match(
            [(0, 10, 10, 0), (50, 70, 80, 40)],
            [face],
        )

        self.assertEqual(matches, [None, face])

    def test_the_endpoint_answers_null_for_an_unmatched_region(self):
        face = _detected((40, 50, 70, 80), [3.0, 4.0])
        analysis = SimpleNamespace(get=lambda image: [face])
        face_main.app.config["TESTING"] = True
        with (
            patch.object(face_main, "_get_face_analysis", return_value=analysis),
            patch.object(face_main.Image, "open") as open_image,
        ):
            open_image.return_value.convert.return_value = np.zeros((4, 4, 3))
            response = test_client(face_main.app).post(
                "/face-encodings",
                json={
                    "source": "/tmp/p.jpg",
                    "face_locations": [[0, 10, 10, 0], [50, 70, 80, 40]],
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["encodings"], [None, [3.0, 4.0]])


class FaceLocationsDetScoreTest(SimpleTestCase):
    def test_each_face_comes_with_the_detectors_confidence(self):
        faces = [
            SimpleNamespace(
                bbox=(0, 10, 20, 30), embedding=np.array([1.0]), det_score=0.875
            ),
            SimpleNamespace(
                bbox=(40, 50, 70, 80),
                embedding=np.array([2.0]),
                det_score=np.float32(0.5),
            ),
        ]
        analysis = SimpleNamespace(get=lambda image: faces)
        face_main.app.config["TESTING"] = True
        with (
            patch.object(face_main, "_get_face_analysis", return_value=analysis),
            patch.object(face_main.Image, "open") as open_image,
        ):
            open_image.return_value.convert.return_value = np.zeros((4, 4, 3))
            response = test_client(face_main.app).post(
                "/face-locations", json={"source": "/tmp/p.jpg"}
            )

        self.assertEqual(response.status_code, 200)
        answer = response.get_json()
        self.assertEqual(answer["face_locations"], [[10, 20, 30, 0], [50, 70, 80, 40]])
        self.assertEqual(answer["det_scores"], [0.875, 0.5])


class FaceLocationsErrorStatusTest(SimpleTestCase):
    """422 for a picture that cannot be read, 500 for a failure worth retrying (#2199)."""

    def setUp(self):
        face_main.app.config["TESTING"] = True
        self.client = test_client(face_main.app)

    def test_a_file_that_is_not_a_picture_answers_422(self):
        with tempfile.NamedTemporaryFile(suffix=".jpg", delete=False) as handle:
            handle.write(b"not a picture")
        self.addCleanup(os.remove, handle.name)

        with patch.object(face_main, "_get_face_analysis") as get_analysis:
            response = self.client.post("/face-locations", json={"source": handle.name})

        self.assertEqual(response.status_code, 422)
        self.assertIn("error", response.get_json())
        get_analysis.assert_not_called()

    def test_a_picture_too_thin_to_detect_on_has_no_faces(self):
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as handle:
            Image.new("RGB", (1, 1000), "white").save(handle, format="PNG")
        self.addCleanup(os.remove, handle.name)
        analysis = FaceAnalysis.__new__(FaceAnalysis)
        analysis.detector = Detector(_detector_session())
        analysis.recognizer = SimpleNamespace(embedding=None)

        with patch.object(face_main, "_get_face_analysis", return_value=analysis):
            response = self.client.post("/face-locations", json={"source": handle.name})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.get_json(),
            {"face_locations": [], "encodings": [], "det_scores": []},
        )

    def test_a_model_failure_answers_500(self):
        with (
            patch.object(
                face_main, "_get_face_analysis", side_effect=MemoryError("no memory")
            ),
            patch.object(face_main.Image, "open") as open_image,
        ):
            open_image.return_value.convert.return_value = np.zeros((4, 4, 3))
            response = self.client.post(
                "/face-locations", json={"source": "/tmp/p.jpg"}
            )

        self.assertEqual(response.status_code, 500)

    def test_an_error_without_a_message_still_names_itself(self):
        with patch.object(face_main.Image, "open") as open_image:
            open_image.return_value.convert.side_effect = MemoryError()
            locations = self.client.post(
                "/face-locations", json={"source": "/tmp/p.jpg"}
            )
            open_image.side_effect = MemoryError()
            encodings = self.client.post(
                "/face-encodings",
                json={"source": "/tmp/p.jpg", "face_locations": [[0, 1, 1, 0]]},
            )

        for response in (locations, encodings):
            self.assertEqual(response.status_code, 500)
            self.assertEqual(response.get_json(), {"error": "MemoryError"})


class FaceAnalysisCacheTest(SimpleTestCase):
    """Each model pack is loaded once, from its directory under the model root."""

    def setUp(self):
        cache = patch.dict(face_main.face_analysis_models, clear=True)
        cache.start()
        self.addCleanup(cache.stop)

    def test_a_pack_loads_once_from_its_directory(self):
        with patch.object(face_main, "FaceAnalysis") as analysis:
            first = face_main._get_face_analysis("buffalo_l")
            second = face_main._get_face_analysis("buffalo_l")

        analysis.assert_called_once_with(
            os.path.join(face_main.FACE_MODEL_ROOT, "models", "buffalo_l")
        )
        self.assertIs(first, second)

    def test_an_unknown_pack_loads_the_default(self):
        with patch.object(face_main, "FaceAnalysis") as analysis:
            face_main._get_face_analysis("not-a-model")

        analysis.assert_called_once_with(
            os.path.join(face_main.FACE_MODEL_ROOT, "models", "buffalo_sc")
        )
