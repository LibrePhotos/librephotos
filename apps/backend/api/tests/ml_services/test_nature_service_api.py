import json
import os
import tempfile
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
from django.test import SimpleTestCase
from PIL import Image

from api.tests.sidecar_client import test_client
from api.tests.stubs import load_backend_file
from service.nature.bioclip import bioclip
from service.tags.openclip.openclip import PreprocessError

nature_main = load_backend_file(
    "service/nature/main.py", name="service_nature_main_test"
)

PREPROCESS = {
    "preprocess_cfg": {
        "size": [224, 224],
        "mode": "RGB",
        "mean": [0.48145466, 0.4578275, 0.40821073],
        "std": [0.26862954, 0.26130258, 0.27577711],
        "interpolation": "bicubic",
        "resize_mode": "shortest",
        "fill_color": 0,
    },
    "transform": "Compose(...)",
}


class FakeSession:
    def __init__(self) -> None:
        self.batches: list[tuple[int, ...]] = []
        self.dtypes: list[np.dtype] = []

    def get_inputs(self) -> list[SimpleNamespace]:
        return [SimpleNamespace(name="pixel_values")]

    def run(self, output_names, feed):
        pixels = feed["pixel_values"]
        self.batches.append(pixels.shape)
        self.dtypes.append(pixels.dtype)
        means = pixels.reshape(len(pixels), -1).mean(axis=1)
        rows = np.arange(bioclip.EMBEDDING_DIM, dtype=np.float32) + 1.0
        return [(means[:, None] + rows[None, :]).astype(np.float32)]


class NatureServiceTestCase(SimpleTestCase):
    def setUp(self):
        self.folder = self.enterContext(tempfile.TemporaryDirectory())
        preprocess_path = os.path.join(self.folder, "preprocess.json")
        with open(preprocess_path, "w", encoding="utf-8") as f:
            json.dump(PREPROCESS, f)
        self.enterContext(patch.object(bioclip, "PREPROCESS_PATH", preprocess_path))
        self.session = FakeSession()
        self.sessions_made: list[str] = []

        def make_session(path):
            self.sessions_made.append(path)
            return self.session

        self.enterContext(
            patch.object(bioclip, "inference_session", side_effect=make_session)
        )
        nature_main.encoders.clear()
        self.addCleanup(nature_main.encoders.clear)
        self.client = test_client(nature_main.app)

    def image(self, name, size=(320, 240), color=(30, 120, 60)):
        path = os.path.join(self.folder, name)
        Image.new("RGB", size, color).save(path)
        return path

    def embed(self, imgs):
        return self.client.post("/embed", json={"imgs": imgs})

    def test_one_raw_768_vector_per_image(self):
        paths = [self.image("a.jpg"), self.image("b.png", (200, 400), (250, 5, 5))]

        response = self.embed(paths)

        self.assertEqual(response.status_code, 200)
        vectors = response.get_json()["imgs_emb"]
        self.assertEqual(len(vectors), 2)
        for vector in vectors:
            self.assertEqual(len(vector), bioclip.EMBEDDING_DIM)
        self.assertGreater(np.linalg.norm(vectors[0]), 1.5)
        self.assertNotEqual(vectors[0], vectors[1])

    def test_the_tower_gets_clip_sized_float32_pixels(self):
        self.embed([self.image("a.jpg", (1000, 300))])

        self.assertEqual(self.session.batches, [(1, 3, 224, 224)])
        self.assertEqual(self.session.dtypes, [np.float32])
        self.assertEqual(self.sessions_made, [bioclip.VISUAL_PATH])

    def test_an_unreadable_path_keeps_its_slot_as_null(self):
        broken = os.path.join(self.folder, "broken.jpg")
        with open(broken, "wb") as f:
            f.write(b"not an image")
        good = self.image("good.jpg")
        imgs = [os.path.join(self.folder, "missing.jpg"), good, broken, 7, good]

        response = self.embed(imgs)

        vectors = response.get_json()["imgs_emb"]
        self.assertEqual(len(vectors), 5)
        self.assertIsNone(vectors[0])
        self.assertIsNone(vectors[2])
        self.assertIsNone(vectors[3])
        self.assertEqual(len(vectors[1]), bioclip.EMBEDDING_DIM)
        self.assertEqual(vectors[1], vectors[4])
        self.assertEqual(self.session.batches, [(2, 3, 224, 224)])

    def test_images_go_through_the_tower_16_at_a_time(self):
        paths = [self.image(f"{i}.jpg", color=(i * 10, 0, 0)) for i in range(20)]

        vectors = self.embed(paths).get_json()["imgs_emb"]

        self.assertEqual([shape[0] for shape in self.session.batches], [16, 4])
        self.assertEqual(len(vectors), 20)
        self.assertTrue(all(len(vector) == 768 for vector in vectors))
        firsts = [vector[0] for vector in vectors]
        self.assertEqual(firsts, sorted(firsts))

    def test_nothing_readable_runs_no_batch(self):
        response = self.embed([os.path.join(self.folder, "missing.jpg")])

        self.assertEqual(response.get_json(), {"imgs_emb": [None]})
        self.assertEqual(self.session.batches, [])

    def test_a_request_without_a_list_of_images_is_a_400(self):
        for body in ({}, {"imgs": "a.jpg"}, {"imgs": None}):
            with self.subTest(body=body):
                response = self.client.post("/embed", json=body)
                self.assertEqual(response.status_code, 400)
        self.assertEqual(self.sessions_made, [])

    def test_the_model_loads_once_and_unloads_on_request(self):
        path = self.image("a.jpg")
        self.assertFalse(self.client.get("/health").get_json()["model_loaded"])

        self.embed([path])
        self.embed([path])

        self.assertEqual(len(self.sessions_made), 1)
        health = self.client.get("/health").get_json()
        self.assertTrue(health["model_loaded"])
        self.assertEqual(health["service"], "nature")

        self.assertEqual(self.client.post("/unload-model").status_code, 200)
        self.assertFalse(self.client.get("/health").get_json()["model_loaded"])

    def test_a_missing_model_is_a_500_and_nothing_stays_loaded(self):
        self.sessions_made.clear()
        with patch.object(
            bioclip, "inference_session", side_effect=FileNotFoundError("no model")
        ):
            response = self.embed([self.image("a.jpg")])

        self.assertEqual(response.status_code, 500)
        self.assertFalse(self.client.get("/health").get_json()["model_loaded"])


class NaturePreprocessTestCase(SimpleTestCase):
    def test_the_open_clip_config_becomes_the_openclip_preprocess(self):
        preprocess = bioclip.preprocess_from_config(PREPROCESS["preprocess_cfg"])

        self.assertEqual(preprocess.size, 224)
        self.assertEqual(preprocess.interpolation, "bicubic")
        self.assertEqual(preprocess.resize_mode, "shortest")
        np.testing.assert_allclose(
            preprocess.mean, PREPROCESS["preprocess_cfg"]["mean"], rtol=1e-6
        )
        np.testing.assert_allclose(
            preprocess.std, PREPROCESS["preprocess_cfg"]["std"], rtol=1e-6
        )

    def test_inputs_it_cannot_produce_are_refused(self):
        config = PREPROCESS["preprocess_cfg"]
        for change in (
            {"size": [224, 256]},
            {"mode": "L"},
            {"resize_mode": "squash"},
            {"interpolation": "lanczos"},
        ):
            with self.subTest(change=change), self.assertRaises(PreprocessError):
                bioclip.preprocess_from_config({**config, **change})

    def test_a_file_without_preprocess_cfg_is_refused(self):
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "preprocess.json")
            with open(path, "w", encoding="utf-8") as f:
                json.dump({"image_size": 224}, f)
            with self.assertRaises(PreprocessError):
                bioclip.read_preprocess(path)
