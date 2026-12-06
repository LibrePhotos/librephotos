import multiprocessing
import sys
import types
from unittest import mock, skipUnless

import uvicorn._subprocess
from django.conf import settings
from django.test import SimpleTestCase

from librephotos import web_server


class WorkerCountTest(SimpleTestCase):
    def test_reads_both_spellings_of_the_option(self):
        self.assertEqual(4, web_server.worker_count(["app", "--workers", "4"]))
        self.assertEqual(3, web_server.worker_count(["app", "--workers=3"]))

    def test_one_without_the_option_or_with_nonsense(self):
        self.assertEqual(1, web_server.worker_count(["app", "--port", "8001"]))
        self.assertEqual(1, web_server.worker_count(["app", "--workers", "many"]))
        self.assertEqual(1, web_server.worker_count(["app", "--workers"]))


class PreloadTest(SimpleTestCase):
    def test_only_several_workers_on_linux_without_reload_are_preloaded(self):
        several = ["app", "--workers", "2"]
        on_linux = sys.platform == "linux"

        self.assertEqual(on_linux, web_server.forks_preloaded(several))
        self.assertFalse(web_server.forks_preloaded(["app", "--workers", "1"]))
        self.assertFalse(web_server.forks_preloaded([*several, "--reload"]))

    def test_uvicorn_still_starts_its_workers_from_a_module_level_context(self):
        self.assertIsInstance(
            uvicorn._subprocess.spawn, multiprocessing.context.BaseContext
        )

    @skipUnless(sys.platform == "linux", "web workers are forked on Linux only")
    def test_the_workers_are_forked_from_the_loaded_app(self):
        module = types.ModuleType("uvicorn_subprocess")
        module.__dict__["spawn"] = multiprocessing.get_context("spawn")

        web_server.fork_workers(module)

        self.assertEqual("fork", module.__dict__["spawn"].get_start_method())


class ParentLoadsTest(SimpleTestCase):
    def test_the_routes_are_loaded_and_indexed(self):
        self.assertGreater(web_server.load_urlconf(), 100)
        self.assertIn(settings.ROOT_URLCONF, sys.modules)

    def test_the_routes_are_loaded_before_the_heap_is_frozen(self):
        calls: list[str] = []
        with (
            mock.patch.object(
                web_server.importlib,
                "import_module",
                side_effect=calls.append,
            ),
            mock.patch.object(
                web_server, "load_urlconf", side_effect=lambda: calls.append("routes")
            ),
            mock.patch.object(
                web_server.gc, "freeze", side_effect=lambda: calls.append("freeze")
            ),
            mock.patch.object(web_server, "fork_workers"),
        ):
            web_server.preload()

        self.assertEqual([web_server.APPLICATION_MODULE, "routes", "freeze"], calls)
