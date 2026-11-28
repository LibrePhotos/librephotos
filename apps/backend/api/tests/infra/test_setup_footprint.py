import json
import os
import subprocess
import sys
import unittest

from api.tests.stubs import BACKEND_ROOT

WEB_ONLY = ("librephotos.urls", "api.admin", "api.views.sso")
SCAN_ONLY = ("api.directory_watcher", "api.jobs.upload_import", "numpy", "pyvips")

_PROBE = """
import json
import sys

import django

django.setup()
print("PROBE_JSON:" + json.dumps(sorted(sys.modules)))
"""


def modules_after_setup() -> set[str]:
    result = subprocess.run(
        [sys.executable, "-c", _PROBE],
        cwd=str(BACKEND_ROOT),
        env={
            **os.environ,
            "DJANGO_SETTINGS_MODULE": "librephotos.settings.test_sqlite",
        },
        capture_output=True,
        text=True,
        timeout=300,
        check=False,
    )
    for line in result.stdout.splitlines():
        if line.startswith("PROBE_JSON:"):
            return set(json.loads(line[len("PROBE_JSON:") :]))
    raise AssertionError(f"the probe failed\n{result.stdout}\n{result.stderr}")


class SetupFootprintTest(unittest.TestCase):
    loaded: set[str] = set()

    @classmethod
    def setUpClass(cls) -> None:
        cls.loaded = modules_after_setup()

    def test_django_setup_loads_no_web_only_module(self) -> None:
        self.assertEqual(set(), self.loaded & set(WEB_ONLY))

    def test_django_setup_loads_no_scan_pipeline_module(self) -> None:
        self.assertEqual(set(), self.loaded & set(SCAN_ONLY))
