import os
import tempfile
from types import SimpleNamespace
from unittest import mock

from django.test import SimpleTestCase

from api.runtime.ml_models import ML_MODELS, MlTypes
from api.tests.sidecar_client import test_client
from api.tests.stubs import load_backend_file
from service.ocr.ppocr import config, detect, engine

sidecar = load_backend_file(
    "service/ocr/main.py",
    name="service_ocr_main_test",
    stubs={
        "ppocr.config": config,
        "ppocr.detect": detect,
        "ppocr.engine": engine,
    },
)


def fake_engine(model_dir):
    name = os.path.basename(model_dir)
    return SimpleNamespace(
        predict=lambda *args, **kwargs: {
            "text": f"read by {name}",
            "resumed": kwargs["resume"],
        }
    )


class OcrSidecarModelsTest(SimpleTestCase):
    def setUp(self):
        models = tempfile.TemporaryDirectory()
        self.addCleanup(models.cleanup)
        self.models = models.name
        self.image = os.path.join(self.models, "photo.jpg")
        with open(self.image, "wb") as handle:
            handle.write(b"jpeg")
        for patcher in (
            mock.patch.object(config, "data_models_root", return_value=self.models),
            mock.patch.object(sidecar, "PPOCREngine", side_effect=fake_engine),
        ):
            started = patcher.start()
            self.addCleanup(patcher.stop)
        self.engine = started
        self.addCleanup(sidecar._unload_engine)
        sidecar._unload_engine()
        self.client = test_client(sidecar.app)

    def install(self, model, files=config.BUNDLE_FILES):
        folder = os.path.join(self.models, "ocr", model)
        os.makedirs(folder)
        for name in files:
            with open(os.path.join(folder, name), "wb"):
                pass

    def read(self, **fields):
        return self.client.post("/ocr", json={"image_path": self.image, **fields})

    def test_it_knows_every_model_an_admin_can_pick(self):
        offered = [m["name"] for m in ML_MODELS if m["type"] == MlTypes.OCR]
        self.assertEqual(sorted(offered), sorted(config.MODELS))

    def test_the_rest_of_a_page_is_handed_to_the_engine(self):
        self.install("ppocrv6_small")
        rest = {"blocks": [], "unread": [[[0, 0]]], "text_area_fraction": 0.5}

        self.assertEqual(rest, self.read(resume=rest).get_json()["resumed"])
        self.assertIsNone(self.read().get_json()["resumed"])

    def test_a_picture_that_keeps_changing_is_an_answer_of_its_own(self):
        self.install("ppocrv6_small")
        changed = mock.Mock(side_effect=engine.PictureChangedError("changed"))
        self.engine.side_effect = lambda model_dir: SimpleNamespace(predict=changed)

        answer = self.read()

        self.assertEqual(409, answer.status_code)
        self.assertEqual({"error": "changed"}, answer.get_json())

    def test_the_text_is_read_by_the_model_asked_for(self):
        for model in config.MODELS:
            self.install(model)
        for model in config.MODELS:
            with self.subTest(model=model):
                answer = self.read(model=model)
                self.assertEqual(200, answer.status_code)
                self.assertEqual(f"read by {model}", answer.get_json()["text"])

    def test_one_model_is_loaded_once(self):
        self.install("ppocrv6_medium")
        self.read(model="ppocrv6_medium")
        self.read(model="ppocrv6_medium")
        self.engine.assert_called_once()

    def test_a_model_not_downloaded_yet_says_so(self):
        self.install("ppocrv6_small")
        answer = self.read(model="ppocrv6_medium")
        self.assertEqual(424, answer.status_code)
        self.assertIn("ppocrv6_medium", answer.get_json()["error"])
        self.engine.assert_not_called()

    def test_a_half_unpacked_model_is_not_downloaded_yet(self):
        self.install("ppocrv6_medium", files=("det.onnx",))
        self.assertEqual(424, self.read(model="ppocrv6_medium").status_code)

    def test_a_name_that_is_no_model_is_refused(self):
        self.assertEqual(400, self.read(model="../ocr/ppocrv6_small").status_code)
