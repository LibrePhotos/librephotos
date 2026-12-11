"""The per-minute watchdog (api.runtime.supervisor.check_services) and process handling.

It used to SIGKILL any sidecar whose last request was more than two minutes
old and start a new one, to get the model's memory back: a kill in the middle
of loading a model, a similarity index thrown away (it lived only in memory)
and a restart per idle sidecar per two minutes. The Popen handle of every
sidecar it started was dropped, so each killed child stayed a zombie of the
worker that started it. Now an idle sidecar is asked to unload its model, a
stopped one is terminated before it is killed, and the handles are kept and
reaped.
"""

import time
from unittest.mock import MagicMock, patch

import psutil
import requests
from django.test import SimpleTestCase, TestCase

from api.runtime import supervisor
from api.tests.ml_services.sidecar_starts import fake_sidecar_starts


def _health(service="tags", **body):
    response = MagicMock()
    response.status_code = 200
    response.json.return_value = {"status": "OK", "service": service, **body}
    return response


class IdleSidecarTest(TestCase):
    def setUp(self):
        # The sidecars these tests turn off are found not running, so a real
        # one on this machine is never stopped.
        self.enterContext(
            patch("api.runtime.supervisor._service_process_running", return_value=False)
        )

    @patch("api.runtime.supervisor.requests.get")
    def test_an_idle_sidecar_is_healthy(self, get):
        get.return_value = _health(last_request_time=time.time() - 3600)

        self.assertTrue(supervisor.is_healthy("tags"))

    @patch("api.runtime.sidecars.http.get")
    @patch("api.runtime.supervisor.requests.get")
    def test_an_idle_model_is_unloaded_not_the_process_killed(self, get, unload):
        get.return_value = _health(
            last_request_time=time.time() - supervisor.IDLE_UNLOAD_SECONDS - 1,
            model_loaded=True,
        )
        unload.return_value = MagicMock(status_code=200)

        with (
            patch("api.runtime.supervisor.stop_service") as stop,
            patch("api.runtime.supervisor.start_service") as start,
            patch(
                "api.runtime.supervisor.is_service_enabled",
                side_effect=lambda s: s == "tags",
            ),
        ):
            supervisor.check_services()

        stop.assert_not_called()
        start.assert_not_called()
        unload.assert_called_once()
        self.assertEqual(unload.call_args.args[0], "http://127.0.0.1:8011/unload-model")

    @patch("api.runtime.sidecars.http.get")
    @patch("api.runtime.supervisor.requests.get")
    def test_an_idle_nature_model_is_unloaded(self, get, unload):
        get.return_value = _health(
            "nature",
            last_request_time=time.time() - supervisor.IDLE_UNLOAD_SECONDS - 1,
            model_loaded=True,
        )
        unload.return_value = MagicMock(status_code=200)

        with (
            patch("api.runtime.supervisor.stop_service") as stop,
            patch("api.runtime.supervisor.start_service") as start,
            patch(
                "api.runtime.supervisor.is_service_enabled",
                side_effect=lambda s: s == "nature",
            ),
        ):
            supervisor.check_services()

        stop.assert_not_called()
        start.assert_not_called()
        unload.assert_called_once()
        self.assertEqual(unload.call_args.args[0], "http://127.0.0.1:8013/unload-model")

    @patch("api.runtime.sidecars.http.get")
    @patch("api.runtime.supervisor.requests.get")
    def test_a_busy_or_empty_sidecar_is_left_alone(self, get, unload):
        cases = {
            "recent": {"last_request_time": time.time(), "model_loaded": True},
            "already unloaded": {
                "last_request_time": time.time() - 3600,
                "model_loaded": False,
            },
            "holds no model": {
                "last_request_time": time.time() - 3600,
                "model_loaded": None,
            },
            "never used": {"last_request_time": None, "model_loaded": False},
            "a long request still running": {
                "last_request_time": time.time() - 3600,
                "model_loaded": True,
                "busy": True,
            },
        }
        for case, body in cases.items():
            with self.subTest(case):
                get.return_value = _health(**body)
                with patch(
                    "api.runtime.supervisor.is_service_enabled",
                    side_effect=lambda s: s == "tags",
                ):
                    supervisor.check_services()
                unload.assert_not_called()

    @patch(
        "api.runtime.sidecars.http.get", side_effect=requests.ConnectionError("gone")
    )
    @patch("api.runtime.supervisor.requests.get")
    def test_a_failed_unload_is_only_logged(self, get, _unload):
        get.return_value = _health("ocr", last_request_time=0.0, model_loaded=True)

        with (
            patch(
                "api.runtime.supervisor.is_service_enabled",
                side_effect=lambda s: s == "ocr",
            ),
            self.assertLogs("api.runtime.supervisor", "WARNING") as logs,
        ):
            supervisor.check_services()

        self.assertTrue(any("unload" in line for line in logs.output), logs.output)


class ProcessHandleTest(TestCase):
    def setUp(self):
        supervisor._processes.clear()
        self.addCleanup(supervisor._processes.clear)

    @fake_sidecar_starts
    @patch("api.runtime.supervisor.subprocess.Popen")
    def test_start_keeps_the_handle(self, popen):
        supervisor.start_service("thumbnail")

        self.assertIs(supervisor._processes["thumbnail"], popen.return_value)

    def test_the_watchdog_reaps_a_sidecar_that_exited(self):
        exited = MagicMock(pid=41)
        exited.poll.return_value = -9
        running = MagicMock(pid=42)
        running.poll.return_value = None
        supervisor._processes.update({"exif": exited, "tags": running})

        with (
            patch("api.runtime.supervisor.is_service_enabled", return_value=False),
            patch(
                "api.runtime.supervisor._service_process_running", return_value=False
            ),
        ):
            supervisor.check_services()

        exited.poll.assert_called()
        self.assertEqual(supervisor._processes, {"tags": running})


class StopServiceTest(SimpleTestCase):
    def setUp(self):
        supervisor._processes.clear()
        self.addCleanup(supervisor._processes.clear)

    def _process(self, pid, cmdline):
        process = MagicMock()
        process.info = {"pid": pid, "name": cmdline[0]}
        process.cmdline.return_value = cmdline
        return process

    def test_terminates_first_and_kills_only_what_outlives_the_grace(self):
        polite = self._process(41, ["python", "service/exif/main.py"])
        stubborn = self._process(43, ["librephotos.exe", "service", "exif"])
        other = self._process(42, ["python", "service/tags/main.py"])
        handle = MagicMock()
        supervisor._processes["exif"] = handle

        with (
            patch("psutil.process_iter", return_value=[polite, stubborn, other]),
            patch(
                "psutil.wait_procs", side_effect=[([polite], [stubborn]), ([], [])]
            ) as wait,
        ):
            self.assertTrue(supervisor.stop_service("exif"))

        polite.terminate.assert_called_once_with()
        stubborn.terminate.assert_called_once_with()
        other.terminate.assert_not_called()
        polite.kill.assert_not_called()
        stubborn.kill.assert_called_once_with()
        self.assertEqual(
            wait.call_args_list[0].kwargs["timeout"], supervisor.STOP_GRACE_SECONDS
        )
        # Its own child is reaped, not left a zombie.
        handle.poll.assert_called()
        self.assertNotIn("exif", supervisor._processes)

    def test_a_process_that_is_already_gone_is_fine(self):
        gone = self._process(41, ["python", "service/exif/main.py"])
        gone.terminate.side_effect = psutil.NoSuchProcess(41)

        with (
            patch("psutil.process_iter", return_value=[gone]),
            patch("psutil.wait_procs", return_value=([], [])),
        ):
            supervisor.stop_service("exif")

    def test_never_itself(self):
        import os

        me = self._process(os.getpid(), ["librephotos.exe", "service", "exif"])
        with (
            patch("psutil.process_iter", return_value=[me]),
            patch("psutil.wait_procs", return_value=([], [])),
        ):
            self.assertFalse(supervisor.stop_service("exif"))

    def test_a_process_table_it_cannot_read_is_reported_not_raised(self):
        handle = MagicMock()
        supervisor._processes["exif"] = handle

        with (
            patch("psutil.process_iter", side_effect=psutil.AccessDenied()),
            self.assertLogs("api.runtime.supervisor", level="ERROR"),
        ):
            self.assertFalse(supervisor.stop_service("exif"))

        handle.poll.assert_called()
        self.assertNotIn("exif", supervisor._processes)

    def test_a_bug_is_not_swallowed(self):
        with (
            patch("psutil.process_iter", side_effect=RuntimeError("bug")),
            self.assertRaises(RuntimeError),
        ):
            supervisor.stop_service("exif")


class HealthCheckErrorsTest(SimpleTestCase):
    def test_an_unknown_sidecar_is_unhealthy(self):
        with self.assertLogs("api.runtime.supervisor", level="ERROR"):
            self.assertFalse(supervisor.is_healthy("no_such_sidecar"))

    @patch("api.runtime.supervisor.requests.get", side_effect=RuntimeError("bug"))
    def test_a_bug_is_not_swallowed(self, _get):
        with self.assertRaises(RuntimeError):
            supervisor.is_healthy("tags")
