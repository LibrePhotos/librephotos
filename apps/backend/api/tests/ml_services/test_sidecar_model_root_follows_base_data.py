r"""The ML sidecars find their models under ``BASE_DATA``, not ``/``.

``api.runtime.ml_models`` downloads every model to ``MEDIA_ROOT/data_models``, which
is ``BASE_DATA/protected_media/data_models``. The sidecars never load Django,
so they cannot read ``settings.MEDIA_ROOT``; they used to hard-code the Docker
layout (``/protected_media/data_models``) instead, which on a native Windows
run with ``BASE_DATA=C:\...\lpdata`` resolved to ``C:\protected_media`` and
failed with ONNX ``NO_SUCHFILE`` (face_recognition even downloaded its model
there). ``api.runtime.supervisor._service_environment`` now hands ``BASE_DATA`` to the
spawned services, and each service derives its model directory from it.

Each service module is executed afresh from its file under a controlled
environment, so the assertions cover the import-time constants the services
actually use, without reloading the registered module the other tests hold.
"""

import os
import subprocess
import sys
import tempfile
from unittest.mock import patch

from django.conf import settings
from django.test import SimpleTestCase, override_settings

from api.runtime.supervisor import _service_environment
from api.tests.stubs import BACKEND_ROOT, load_backend_file, unique_module_name

BACKEND_DIR = str(BACKEND_ROOT)

DOCKER_MODELS_ROOT = os.path.join(os.sep, "protected_media", "data_models")


def _load_fresh(relative_path, environ):
    """Execute a service module from its file with ``environ`` as os.environ.

    ``BASE_DATA`` (and the OpenCLIP override) is removed first, so passing an
    environment without it exercises the fallback rather than whatever the
    test runner inherited.
    """
    with patch.dict(os.environ, environ, clear=False):
        os.environ.pop("BASE_DATA", None)
        os.environ.pop("OPENCLIP_MODEL_DIR", None)
        os.environ.pop("OPENCLIP_CUSTOM_TAGS", None)
        os.environ.update(environ)
        return load_backend_file(
            f"service/{relative_path}",
            name=unique_module_name("sidecar_probe"),
        )


class SidecarModelRootFollowsBaseDataTest(SimpleTestCase):
    base_data = os.path.join("C:\\", "lpdata") if os.name == "nt" else "/srv/lpdata"
    models_root = os.path.join(base_data, "protected_media", "data_models")

    def test_face_recognition_model_root(self):
        module = _load_fresh("face_recognition/main.py", {"BASE_DATA": self.base_data})
        self.assertEqual(
            module.FACE_MODEL_ROOT, os.path.join(self.models_root, "face_recognition")
        )

    def test_face_recognition_defaults_to_docker_layout(self):
        module = _load_fresh("face_recognition/main.py", {})
        self.assertEqual(
            module.FACE_MODEL_ROOT, os.path.join(DOCKER_MODELS_ROOT, "face_recognition")
        )

    def test_image_captioning_model_dir(self):
        module = _load_fresh(
            "image_captioning/lfm2_vl.py", {"BASE_DATA": self.base_data}
        )
        self.assertEqual(module.MODELS_ROOT, self.models_root)
        self.assertEqual(
            module.MODEL_DIR, os.path.join(self.models_root, module.MODEL_NAME)
        )
        # The captioner's default model_dir is the module constant.
        self.assertEqual(module.Lfm2VlCaptioner().model_dir, module.MODEL_DIR)

    def test_image_captioning_defaults_to_docker_layout(self):
        module = _load_fresh("image_captioning/lfm2_vl.py", {})
        self.assertEqual(module.MODELS_ROOT, DOCKER_MODELS_ROOT)

    def test_openclip_model_dir(self):
        module = _load_fresh("tags/openclip/openclip.py", {"BASE_DATA": self.base_data})
        expected = os.path.join(self.models_root, "openclip_vitb32")
        self.assertEqual(module.MODEL_DIR, expected)
        self.assertEqual(module.VISUAL_PATH, os.path.join(expected, "visual.onnx"))
        self.assertEqual(module.TEXTUAL_PATH, os.path.join(expected, "textual.onnx"))
        self.assertEqual(
            module.PREPROCESS_PATH, os.path.join(expected, "preprocess.json")
        )
        self.assertEqual(
            module.EMBEDDINGS_CACHE, os.path.join(expected, "tag_embeddings.npy")
        )
        self.assertEqual(
            module.CUSTOM_TAGS_FILE, os.path.join(expected, "custom_tags.txt")
        )

    def test_openclip_custom_tags_override_wins(self):
        module = _load_fresh(
            "tags/openclip/openclip.py",
            {"BASE_DATA": self.base_data, "OPENCLIP_CUSTOM_TAGS": "/config/words.txt"},
        )
        self.assertEqual(module.CUSTOM_TAGS_FILE, "/config/words.txt")
        self.assertEqual(
            module.MODEL_DIR, os.path.join(self.models_root, "openclip_vitb32")
        )

    def test_openclip_defaults_to_docker_layout(self):
        module = _load_fresh("tags/openclip/openclip.py", {})
        self.assertEqual(
            module.MODEL_DIR, os.path.join(DOCKER_MODELS_ROOT, "openclip_vitb32")
        )

    def test_openclip_model_dir_override_wins(self):
        module = _load_fresh(
            "tags/openclip/openclip.py",
            {"BASE_DATA": self.base_data, "OPENCLIP_MODEL_DIR": "/exports/openclip"},
        )
        self.assertEqual(module.MODEL_DIR, "/exports/openclip")
        self.assertEqual(
            module.VISUAL_PATH, os.path.join("/exports/openclip", "visual.onnx")
        )

    def test_ocr_default_bundle_dir(self):
        module = _load_fresh("ocr/ppocr/config.py", {"BASE_DATA": self.base_data})
        self.assertEqual(
            module.DEFAULT_MODEL_DIR,
            os.path.join(self.models_root, "ocr", "ppocrv6_small"),
        )
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("OCR_MODEL_DIR", None)
            self.assertEqual(module.resolve_model_dir(), module.DEFAULT_MODEL_DIR)

    def test_ocr_explicit_model_dir_still_wins(self):
        module = _load_fresh("ocr/ppocr/config.py", {"BASE_DATA": self.base_data})
        with patch.dict(os.environ, {"OCR_MODEL_DIR": "/bundles/large"}):
            self.assertEqual(module.resolve_model_dir(), "/bundles/large")
        self.assertEqual(module.resolve_model_dir("/explicit"), "/explicit")

    def test_ocr_defaults_to_docker_layout(self):
        module = _load_fresh("ocr/ppocr/config.py", {})
        self.assertEqual(
            module.DEFAULT_MODEL_DIR,
            os.path.join(DOCKER_MODELS_ROOT, "ocr", "ppocrv6_small"),
        )

    def test_nature_model_dir(self):
        module = _load_fresh("nature/bioclip/bioclip.py", {"BASE_DATA": self.base_data})
        expected = os.path.join(self.models_root, "bioclip2_nature")
        self.assertEqual(module.MODEL_DIR, expected)
        self.assertEqual(module.VISUAL_PATH, os.path.join(expected, "visual_int8.onnx"))
        self.assertEqual(
            module.PREPROCESS_PATH, os.path.join(expected, "preprocess.json")
        )

    def test_nature_loads_what_the_downloader_writes(self):
        from api.runtime.ml_models import ML_MODELS

        module = _load_fresh("nature/bioclip/bioclip.py", {"BASE_DATA": self.base_data})
        model = next(m for m in ML_MODELS if m["name"] == module.MODEL_NAME)
        targets = [model["target-dir"]] + [
            extra["target"] for extra in model.get("additional_files", [])
        ]
        paths = {os.path.join(self.models_root, *t.split("/")) for t in targets}
        self.assertIn(module.VISUAL_PATH, paths)
        self.assertIn(module.PREPROCESS_PATH, paths)

    def test_nature_defaults_to_docker_layout(self):
        module = _load_fresh("nature/bioclip/bioclip.py", {})
        self.assertEqual(
            module.MODEL_DIR, os.path.join(DOCKER_MODELS_ROOT, "bioclip2_nature")
        )

    def test_thumbnail_media_root(self):
        # Where the RAW thumbnail sidecar is allowed to write.
        module = _load_fresh("thumbnail/main.py", {"BASE_DATA": self.base_data})
        self.assertEqual(
            module.MEDIA_ROOT, os.path.join(self.base_data, "protected_media")
        )

    def test_thumbnail_defaults_to_docker_layout(self):
        module = _load_fresh("thumbnail/main.py", {})
        self.assertEqual(module.MEDIA_ROOT, os.path.join(os.sep, "protected_media"))


class ServiceEnvironmentPassesBaseDataTest(SimpleTestCase):
    def test_base_data_comes_from_settings_not_the_ambient_environment(self):
        with (
            override_settings(BASE_DATA="/configured/root"),
            patch.dict(os.environ, {"BASE_DATA": "/ambient/root"}),
        ):
            env = _service_environment()
        self.assertEqual(env["BASE_DATA"], "/configured/root")
        self.assertEqual(env["BASE_LOGS"], settings.LOGS_ROOT)

    def test_docker_default_is_the_filesystem_root(self):
        """Docker leaves BASE_DATA unset, so the services see "/" as before."""
        with override_settings(BASE_DATA="/"):
            env = _service_environment()
        self.assertEqual(env["BASE_DATA"], "/")


class ServiceEnvironmentPythonPathTest(SimpleTestCase):
    """The sidecars import service.onnx_session although they run as scripts.

    ``python service/<name>/main.py`` puts only the script's own directory on
    sys.path, so the backend root has to come in through PYTHONPATH.
    """

    def test_the_backend_root_comes_first(self):
        with patch.dict(os.environ, {"PYTHONPATH": "/somewhere/else"}):
            env = _service_environment()
        self.assertEqual(
            env["PYTHONPATH"].split(os.pathsep), [BACKEND_DIR, "/somewhere/else"]
        )

    def test_without_an_ambient_pythonpath(self):
        with patch.dict(os.environ):
            os.environ.pop("PYTHONPATH", None)
            env = _service_environment()
        self.assertEqual(env["PYTHONPATH"], BACKEND_DIR)

    def test_a_script_context_can_import_the_shared_helper(self):
        # -c from another directory: like a script, the backend root is not on
        # sys.path unless the environment puts it there.
        with tempfile.TemporaryDirectory() as elsewhere:
            result = subprocess.run(
                [sys.executable, "-c", "import service.onnx_session, service._common"],
                cwd=elsewhere,
                env=_service_environment(),
                capture_output=True,
                text=True,
            )
        self.assertEqual(result.returncode, 0, result.stderr)


class ServiceEnvironmentOpenBlasTest(SimpleTestCase):
    """The sidecars get a one-thread OpenBLAS unless the host chose otherwise."""

    def test_one_thread_by_default(self):
        with patch.dict(os.environ):
            os.environ.pop("OPENBLAS_NUM_THREADS", None)
            env = _service_environment()
        self.assertEqual(env["OPENBLAS_NUM_THREADS"], "1")

    def test_an_explicit_setting_wins(self):
        with patch.dict(os.environ, {"OPENBLAS_NUM_THREADS": "4"}):
            env = _service_environment()
        self.assertEqual(env["OPENBLAS_NUM_THREADS"], "4")


class ServiceEnvironmentVulkanTest(SimpleTestCase):
    """#2445: WebGPU in a container without the GPU's driver ran on lavapipe,
    Mesa's CPU renderer, 20 times slower than the CPU provider. The sidecars'
    Vulkan loader skips it unless the host chose otherwise."""

    def test_lavapipe_is_skipped_by_default(self):
        with patch.dict(os.environ):
            os.environ.pop("VK_LOADER_DRIVERS_DISABLE", None)
            env = _service_environment()
        self.assertEqual(env["VK_LOADER_DRIVERS_DISABLE"], "*lvp*")

    def test_an_explicit_setting_wins(self):
        for value in ("", "*nouveau*"):
            with (
                self.subTest(value=value),
                patch.dict(os.environ, {"VK_LOADER_DRIVERS_DISABLE": value}),
            ):
                env = _service_environment()
                self.assertEqual(env["VK_LOADER_DRIVERS_DISABLE"], value)


class ServiceEnvironmentOnnxTelemetryTest(SimpleTestCase):
    """ONNX Runtime 1.29+ sends Microsoft telemetry unless ORT_DISABLE_TELEMETRY
    is set before it loads, and three sidecars import it before our code runs.
    Off unless the host chose otherwise."""

    def test_off_by_default(self):
        with patch.dict(os.environ):
            os.environ.pop("ORT_DISABLE_TELEMETRY", None)
            env = _service_environment()
        self.assertEqual(env["ORT_DISABLE_TELEMETRY"], "1")

    def test_an_explicit_setting_wins(self):
        with patch.dict(os.environ, {"ORT_DISABLE_TELEMETRY": "0"}):
            env = _service_environment()
        self.assertEqual(env["ORT_DISABLE_TELEMETRY"], "0")
