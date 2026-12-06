"""service.onnx_session: every ML sidecar's providers and thread count.

The sessions all pinned CPUExecutionProvider, so the GPU image installed
onnxruntime-gpu and never used it. Issue #2445: the WebGPU plugin runs them on
any GPU, selected by device because a session asked for it by name silently
runs on the CPU.
"""

import os
import re
import shutil
import tempfile
import threading
import types
from pathlib import Path
from unittest.mock import MagicMock, patch

import numpy as np
from django.test import SimpleTestCase

from api.tests.stubs import stub_modules
from service import onnx_session
from service.onnx_session import (
    execution_providers,
    inference_session,
    intra_op_threads,
    session_options,
    uses_gpu,
)

SERVICE_DIR = Path(onnx_session.__file__).resolve().parent
CPU = "CPUExecutionProvider"
WEBGPU = "WebGpuExecutionProvider"
CPU_ONLY = [CPU]
WITH_CUDA = ["CUDAExecutionProvider", CPU]
WITH_WEBGPU = [WEBGPU, CPU]


def _available(providers):
    return patch.object(
        onnx_session.ort, "get_available_providers", return_value=providers
    )


def _environ(**values):
    patcher = patch.dict(os.environ)
    patcher.start()
    for name in ("ONNX_PROVIDERS", "ONNX_INTRA_OP_THREADS", "ONNX_CPU_ARENA"):
        os.environ.pop(name, None)
    os.environ.update(values)
    return patcher


def _fresh_webgpu_state(test, device=None, probed=True):
    """A clean per-process WebGPU state: probed and found *device* (or not)."""
    state = onnx_session._WebGpuState()
    state.probed = probed
    state.device = device
    patcher = patch.object(onnx_session, "_webgpu", state)
    patcher.start()
    test.addCleanup(patcher.stop)
    return state


class ExecutionProvidersTest(SimpleTestCase):
    def setUp(self):
        self.addCleanup(_environ().stop)
        # No GPU unless a test says so: the runner may have the plugin installed.
        _fresh_webgpu_state(self)

    def test_cuda_comes_first_when_the_build_has_it(self):
        with _available(["TensorrtExecutionProvider", *WITH_CUDA]):
            self.assertEqual(execution_providers(), WITH_CUDA)

    def test_a_cpu_build_runs_on_the_cpu(self):
        with _available(["AzureExecutionProvider", "CPUExecutionProvider"]):
            self.assertEqual(execution_providers(), CPU_ONLY)

    def test_the_environment_overrides_the_order(self):
        os.environ["ONNX_PROVIDERS"] = " CPUExecutionProvider , "
        with _available(WITH_CUDA):
            self.assertEqual(execution_providers(), CPU_ONLY)

    def test_providers_this_build_lacks_are_skipped(self):
        os.environ["ONNX_PROVIDERS"] = "CUDAExecutionProvider,CPUExecutionProvider"
        with _available(CPU_ONLY):
            self.assertEqual(execution_providers(), CPU_ONLY)

    def test_nothing_usable_falls_back_to_the_cpu(self):
        os.environ["ONNX_PROVIDERS"] = "NoSuchExecutionProvider"
        with _available(CPU_ONLY):
            self.assertEqual(execution_providers(), CPU_ONLY)

    def test_uses_gpu(self):
        with _available(WITH_CUDA):
            self.assertTrue(uses_gpu())
        with _available(CPU_ONLY):
            self.assertFalse(uses_gpu())
        self.assertTrue(uses_gpu(WITH_WEBGPU))
        # The first provider decides: CPU first runs every node on the CPU.
        self.assertFalse(uses_gpu([CPU, WEBGPU]))

    def test_webgpu_comes_before_the_cpu_when_it_found_a_gpu(self):
        _fresh_webgpu_state(self, device=MagicMock())
        with _available([*CPU_ONLY, WEBGPU]):
            self.assertEqual(execution_providers(), WITH_WEBGPU)
            self.assertTrue(uses_gpu())

    def test_webgpu_without_a_gpu_is_the_cpu(self):
        with _available([*CPU_ONLY, WEBGPU]):
            self.assertEqual(execution_providers(), CPU_ONLY)
            self.assertFalse(uses_gpu())

    def test_cuda_wins_and_webgpu_is_not_probed(self):
        state = _fresh_webgpu_state(self, probed=False)
        with (
            _available(WITH_CUDA),
            patch.object(onnx_session, "_find_webgpu_device") as find,
        ):
            self.assertEqual(execution_providers(), WITH_CUDA)
        find.assert_not_called()
        self.assertFalse(state.probed)

    def test_the_environment_keeps_webgpu_unprobed(self):
        os.environ["ONNX_PROVIDERS"] = "CPUExecutionProvider"
        _fresh_webgpu_state(self, probed=False)
        with (
            _available(CPU_ONLY),
            patch.object(onnx_session, "_find_webgpu_device") as find,
        ):
            self.assertEqual(execution_providers(), CPU_ONLY)
        find.assert_not_called()

    def test_the_plugin_is_probed_once_per_process(self):
        _fresh_webgpu_state(self, probed=False)
        device = MagicMock()
        with (
            _available(CPU_ONLY),
            patch.object(
                onnx_session, "_find_webgpu_device", return_value=device
            ) as find,
        ):
            self.assertEqual(execution_providers(), WITH_WEBGPU)
            self.assertEqual(execution_providers(), WITH_WEBGPU)
        find.assert_called_once_with()


def _plugin(path="/plugin/libonnxruntime_providers_webgpu.so"):
    module = types.ModuleType("onnxruntime_ep_webgpu")
    module.get_library_path = lambda: path
    return stub_modules({"onnxruntime_ep_webgpu": module})


def _ep_device(name, description="NVIDIA GeForce GTX 1660 Ti"):
    hardware = MagicMock(vendor="NVIDIA", metadata={"Description": description})
    return MagicMock(ep_name=name, device=hardware)


def _linux_ep_device(vendor_id=0x10DE, device_id=0x1F82, metadata=None):
    """What the plugin reports on Linux: PCI ids, no name."""
    if metadata is None:
        metadata = {"Discrete": "1", "card_idx": "0", "pci_bus_id": "0000:01:00.0"}
    hardware = MagicMock(
        vendor="", vendor_id=vendor_id, device_id=device_id, metadata=metadata
    )
    return MagicMock(ep_name=WEBGPU, device=hardware)


class FindWebGpuDeviceTest(SimpleTestCase):
    """Registering the plugin, and the one log line when there is no GPU."""

    def test_a_missing_plugin_says_nothing(self):
        with (
            stub_modules({"onnxruntime_ep_webgpu": None}),
            patch.object(
                onnx_session.ort, "register_execution_provider_library"
            ) as reg,
            self.assertNoLogs("onnx_session"),
        ):
            self.assertIsNone(onnx_session._find_webgpu_device())
        reg.assert_not_called()

    def _find(self, devices):
        with (
            _plugin(),
            patch.object(
                onnx_session.ort, "register_execution_provider_library"
            ) as reg,
            patch.object(onnx_session.ort, "get_ep_devices", return_value=devices),
        ):
            found = onnx_session._find_webgpu_device()
        return found, reg

    def test_the_gpu_device_is_found_but_not_claimed_yet(self):
        # #2445: a container sees the host's GPU in sysfs without its driver,
        # so "runs on the GPU" waits for a session that started on it.
        gpu = _ep_device(WEBGPU)
        with self.assertNoLogs("onnx_session"):
            found, reg = self._find([_ep_device(CPU), gpu])
        self.assertIs(found, gpu)
        reg.assert_called_once_with(
            "webgpu", "/plugin/libonnxruntime_providers_webgpu.so"
        )

    def test_no_gpu_is_one_info_line_with_the_fix(self):
        with (
            _plugin(),
            patch.object(onnx_session.ort, "register_execution_provider_library"),
            patch.object(
                onnx_session.ort, "get_ep_devices", return_value=[_ep_device(CPU)]
            ),
            self.assertLogs("onnx_session", "INFO") as logs,
        ):
            self.assertIsNone(onnx_session._find_webgpu_device())
        self.assertEqual(len(logs.records), 1)
        self.assertEqual(logs.records[0].levelname, "INFO")
        self.assertIn("/dev/dri", logs.output[0])
        self.assertIn("NVIDIA_DRIVER_CAPABILITIES", logs.output[0])

    def test_a_plugin_that_fails_to_load_is_an_error_not_a_crash(self):
        fail = onnx_session.ort_state.Fail("libvulkan.so.1: cannot open shared object")
        with (
            _plugin(),
            patch.object(
                onnx_session.ort,
                "register_execution_provider_library",
                side_effect=fail,
            ),
            self.assertLogs("onnx_session", "ERROR") as logs,
        ):
            self.assertIsNone(onnx_session._find_webgpu_device())
        self.assertIn("libvulkan.so.1", logs.output[0])

    def test_every_onnxruntime_error_class_is_caught(self):
        names = {error.__name__ for error in onnx_session.ORT_ERRORS}
        self.assertTrue({"Fail", "EPFail", "RuntimeException"} <= names)


class GpuNameTest(SimpleTestCase):
    """The name in "ML models run on the GPU through WebGPU: ..."."""

    def test_windows_and_macos_report_a_name(self):
        self.assertEqual(
            onnx_session.gpu_name(_ep_device(WEBGPU)), "NVIDIA GeForce GTX 1660 Ti"
        )

    def test_linux_reports_vendor_ids_and_slot(self):
        self.assertEqual(
            onnx_session.gpu_name(_linux_ep_device()),
            "NVIDIA 10de:1f82 at 0000:01:00.0",
        )

    def test_an_unknown_vendor_without_a_slot(self):
        device = _linux_ep_device(vendor_id=0x1234, device_id=0x1111, metadata={})
        self.assertEqual(onnx_session.gpu_name(device), "GPU 1234:1111")


class WebGpuSessionTest(SimpleTestCase):
    """Sessions go on the WebGPU device, never by provider name."""

    def setUp(self):
        self.addCleanup(_environ().stop)
        self.device = MagicMock()
        self.state = _fresh_webgpu_state(self, device=self.device)
        self.state.announced = True  # the one test of the log line resets it
        available = _available([*CPU_ONLY, WEBGPU])
        available.start()
        self.addCleanup(available.stop)
        # onnxruntime only takes a real OrtEpDevice, which needs a GPU; the
        # options keep their real thread and arena settings.
        real_options = onnx_session.session_options

        def options(variable_shapes=False, mapped=False):
            real = real_options(variable_shapes, mapped)
            return MagicMock(enable_cpu_mem_arena=real.enable_cpu_mem_arena)

        self._patch("session_options", side_effect=options)

    def _patch(self, name, **kwargs):
        patcher = patch.object(onnx_session, name, **kwargs)
        self.addCleanup(patcher.stop)
        return patcher.start()

    def test_the_session_is_created_for_the_device(self):
        webgpu = self._patch("_WebGpuSession")
        webgpu.return_value.get_providers.return_value = WITH_WEBGPU
        by_name = self._patch("ort", wraps=onnx_session.ort)

        session = inference_session("/models/m.onnx", variable_shapes=True)

        self.assertIs(session, webgpu.return_value)
        (path,), kwargs = webgpu.call_args
        self.assertEqual(path, "/models/m.onnx")
        self.assertNotIn("providers", kwargs)
        options = kwargs["sess_options"]
        options.add_provider_for_devices.assert_called_once_with([self.device], {})
        self.assertFalse(options.enable_cpu_mem_arena)
        by_name.InferenceSession.assert_not_called()

    def test_the_first_session_on_the_gpu_says_so_once(self):
        self.state.device = self.device = _linux_ep_device()
        self.state.announced = False
        webgpu = self._patch("_WebGpuSession")
        webgpu.return_value.get_providers.return_value = WITH_WEBGPU

        with self.assertLogs("onnx_session", "INFO") as logs:
            inference_session("/models/a.onnx")
            inference_session("/models/b.onnx")

        self.assertEqual(len(logs.records), 1)
        self.assertIn("through WebGPU: NVIDIA 10de:1f82", logs.output[0])

    def test_a_failed_session_falls_back_to_the_cpu_for_good(self):
        fail = onnx_session.ort_state.Fail("Failed to get a WebGPU adapter")
        self._patch("_WebGpuSession", side_effect=fail)
        cpu = self._patch("ort", wraps=onnx_session.ort)
        cpu.InferenceSession = MagicMock()

        with self.assertLogs("onnx_session", "ERROR") as logs:
            session = inference_session("/models/m.onnx")

        self.assertIs(session, cpu.InferenceSession.return_value)
        self.assertEqual(cpu.InferenceSession.call_args.kwargs["providers"], CPU_ONLY)
        self.assertIn("WebGPU adapter", logs.output[0])
        self.assertTrue(self.state.failed)
        self.assertEqual(execution_providers(), CPU_ONLY)

    def test_a_session_onnxruntime_quietly_put_on_the_cpu_counts_as_failed(self):
        webgpu = self._patch("_WebGpuSession")
        webgpu.return_value.get_providers.return_value = CPU_ONLY
        cpu = self._patch("ort", wraps=onnx_session.ort)
        cpu.InferenceSession = MagicMock()

        with self.assertLogs("onnx_session", "ERROR"):
            session = inference_session("/models/m.onnx")

        self.assertIs(session, cpu.InferenceSession.return_value)
        self.assertTrue(self.state.failed)

    def test_a_broken_model_keeps_webgpu(self):
        broken = onnx_session.ort_state.InvalidProtobuf("not a model")
        self._patch("_WebGpuSession", side_effect=broken)
        cpu = self._patch("ort", wraps=onnx_session.ort)
        cpu.InferenceSession = MagicMock(side_effect=broken)

        with self.assertRaises(onnx_session.ort_state.InvalidProtobuf):
            inference_session("/models/broken.onnx")
        self.assertFalse(self.state.failed)

    def test_run_holds_the_process_lock(self):
        # microsoft/onnxruntime#32561: two WebGPU sessions running at once crash.
        seen = []

        def run(session, output_names, input_feed, run_options=None):
            seen.append(onnx_session._webgpu_run_lock.locked())
            return ["out"]

        session = onnx_session._WebGpuSession.__new__(onnx_session._WebGpuSession)
        with (
            patch.object(onnx_session, "_webgpu_run_lock", threading.Lock()),
            patch.object(onnx_session.ort.InferenceSession, "run", run),
        ):
            self.assertEqual(session.run(None, {"x": 1}), ["out"])
        self.assertEqual(seen, [True])


class SessionOptionsTest(SimpleTestCase):
    def setUp(self):
        self.addCleanup(_environ().stop)
        _fresh_webgpu_state(self)

    def test_unset_leaves_the_onnxruntime_default(self):
        self.assertIsNone(intra_op_threads())
        self.assertEqual(session_options().intra_op_num_threads, 0)

    def test_a_thread_count_is_applied(self):
        os.environ["ONNX_INTRA_OP_THREADS"] = "3"
        self.assertEqual(session_options().intra_op_num_threads, 3)

    def test_nonsense_is_ignored(self):
        for value in ("zero", "-2", "0", ""):
            with self.subTest(value=value):
                os.environ["ONNX_INTRA_OP_THREADS"] = value
                self.assertIsNone(intra_op_threads())

    def test_the_session_gets_both(self):
        os.environ["ONNX_INTRA_OP_THREADS"] = "2"
        with (
            _available(WITH_CUDA),
            patch.object(onnx_session.ort, "InferenceSession") as session,
        ):
            inference_session("/models/m.onnx")
        args, kwargs = session.call_args
        self.assertEqual(args, ("/models/m.onnx",))
        self.assertEqual(kwargs["providers"], WITH_CUDA)
        self.assertEqual(kwargs["sess_options"].intra_op_num_threads, 2)


class CpuArenaTest(SimpleTestCase):
    """The variable-shape models run without the CPU arena unless told."""

    def setUp(self):
        self.addCleanup(_environ().stop)

    def test_default_follows_the_model(self):
        self.assertTrue(session_options().enable_cpu_mem_arena)
        self.assertFalse(session_options(variable_shapes=True).enable_cpu_mem_arena)

    def test_the_environment_forces_it(self):
        for value, expected in (("1", True), ("on", True), ("0", False)):
            with self.subTest(value=value):
                os.environ["ONNX_CPU_ARENA"] = value
                self.assertEqual(session_options().enable_cpu_mem_arena, expected)
                self.assertEqual(
                    session_options(variable_shapes=True).enable_cpu_mem_arena,
                    expected,
                )

    def test_ocr_and_captions_ask_for_variable_shapes(self):
        for path in ("ocr/ppocr/engine.py", "image_captioning/lfm2_vl.py"):
            with self.subTest(path=path):
                source = (SERVICE_DIR / path).read_text(encoding="utf-8")
                self.assertIn("variable_shapes=True", source)


class NoPinnedProvidersTest(SimpleTestCase):
    """Every sidecar session goes through service.onnx_session."""

    def test_no_sidecar_pins_a_provider_or_builds_its_own_session(self):
        pinned = re.compile(r"CPUExecutionProvider|InferenceSession\(")
        offenders = [
            str(path.relative_to(SERVICE_DIR))
            for path in SERVICE_DIR.rglob("*.py")
            if path.name != "onnx_session.py"
            and pinned.search(path.read_text(encoding="utf-8"))
        ]
        self.assertEqual(offenders, [])


class QuietTelemetryTest(SimpleTestCase):
    """ORT's own switch, for the Windows ETW events ORT_DISABLE_TELEMETRY misses."""

    def _quiet(self, value):
        with (
            patch.dict(os.environ),
            patch.object(onnx_session.ort, "disable_telemetry_events") as disable,
        ):
            os.environ.pop("ORT_DISABLE_TELEMETRY", None)
            if value is not None:
                os.environ["ORT_DISABLE_TELEMETRY"] = value
            onnx_session.quiet_telemetry()
        return disable.called

    def test_off_unless_opted_in(self):
        for value in (None, "", "1", "true"):
            with self.subTest(value=value):
                self.assertTrue(self._quiet(value))

    def test_zero_leaves_onnxruntime_alone(self):
        self.assertFalse(self._quiet("0"))

    def test_the_real_api_exists(self):
        # A rename in an onnxruntime bump must fail here, not in every sidecar.
        self.assertTrue(callable(onnx_session.ort.disable_telemetry_events))


TINY_MODEL = Path(__file__).resolve().parents[1] / "fixtures" / "tiny_matmul.onnx"


class MappedModelTest(SimpleTestCase):
    def setUp(self):
        self.addCleanup(_environ().stop)
        folder = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, folder, True)
        self.model = os.path.join(folder, "tiny.onnx")
        shutil.copyfile(TINY_MODEL, self.model)

    def _run(self, path, mapped=False):
        session = onnx_session.ort.InferenceSession(
            path, sess_options=session_options(mapped=mapped), providers=[CPU]
        )
        x = np.arange(128, dtype=np.float32).reshape(2, 64) / 100
        return session.run(None, {"x": x})[0]

    def test_the_weights_move_to_a_file_next_to_the_model(self):
        mapped = onnx_session.mapped_model(self.model)

        folder = os.path.join(os.path.dirname(self.model), onnx_session.MAPPED_DIR)
        self.assertEqual(os.path.join(folder, "tiny.onnx"), mapped)
        self.assertGreaterEqual(os.path.getsize(f"{mapped}.data"), 64 * 16 * 4)
        self.assertLess(os.path.getsize(mapped), 1024)
        np.testing.assert_allclose(
            self._run(self.model), self._run(mapped, mapped=True), rtol=1e-6
        )

    def test_the_copy_is_made_once(self):
        first = onnx_session.mapped_model(self.model)
        with patch.object(onnx_session, "_write_mapped") as write:
            second = onnx_session.mapped_model(self.model)

        self.assertEqual(first, second)
        write.assert_not_called()

    def test_a_changed_model_is_mapped_again(self):
        onnx_session.mapped_model(self.model)
        changed = os.stat(self.model).st_mtime_ns + 10**9
        os.utime(self.model, ns=(changed, changed))

        with patch.object(
            onnx_session, "_write_mapped", wraps=onnx_session._write_mapped
        ) as write:
            onnx_session.mapped_model(self.model)

        write.assert_called_once()

    def test_a_model_it_cannot_map_stays_in_memory(self):
        with (
            patch.object(onnx_session, "_write_mapped", side_effect=PermissionError),
            self.assertLogs("onnx_session", "WARNING"),
        ):
            self.assertEqual(self.model, onnx_session.mapped_model(self.model))

    def test_a_mapped_session_skips_prepacking(self):
        entry = "session.disable_prepacking"

        self.assertEqual(
            "1", session_options(mapped=True).get_session_config_entry(entry)
        )
        with self.assertRaises(RuntimeError):
            session_options().get_session_config_entry(entry)

    def test_the_cpu_session_opens_the_mapped_copy(self):
        with (
            _available(CPU_ONLY),
            patch.object(onnx_session, "webgpu_device", return_value=None),
        ):
            session = inference_session(self.model, mapped=True)

        self.assertEqual(CPU_ONLY, session.get_providers())
        self.assertTrue(
            os.path.exists(
                os.path.join(os.path.dirname(self.model), "mapped", "tiny.onnx.data")
            )
        )
