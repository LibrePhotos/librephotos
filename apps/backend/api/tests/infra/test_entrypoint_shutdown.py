import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

from django.test import SimpleTestCase

from api.tests.infra.deploy_files import BACKEND_ENTRYPOINT, repository_present

SERVING_PART = 'echo "Running backend server..."'

FAKE_PYTHON = """#!/bin/bash
name="$*"
trap 'echo "stopped $name" >> "$MARKER"; exit 0' TERM
echo "started $name" >> "$MARKER"
if [[ -n "$WEB_EXITS" && "$name" == *web_server* ]]; then
    sleep 0.5
    exit 3
fi
while :; do sleep 0.05; done
"""

PREAMBLE = """set -o pipefail
logs_dir="$WORK"
startup_status_file="$WORK/status"
startup_page_pid=""
stop_startup_page() { :; }
"""


def serving_part() -> str:
    text = BACKEND_ENTRYPOINT.read_text(encoding="utf-8")
    return text[text.index(SERVING_PART) :]


def lines(path: Path) -> list[str]:
    if not path.exists():
        return []
    return path.read_text(encoding="utf-8").splitlines()


def wait_for(predicate, seconds: float) -> bool:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if predicate():
            return True
        time.sleep(0.05)
    return predicate()


@unittest.skipUnless(repository_present(), "needs the repository checkout (deploy/)")
@unittest.skipIf(sys.platform == "win32", "sends a POSIX signal to bash")
@unittest.skipUnless(shutil.which("bash"), "needs bash")
class EntrypointShutdownTest(SimpleTestCase):
    def run_until_stopped(
        self, demo_site: str, web_exits: bool = False
    ) -> tuple[int, list[str]]:
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            bin_dir = root / "bin"
            bin_dir.mkdir()
            fake = bin_dir / "python"
            fake.write_text(FAKE_PYTHON, encoding="utf-8")
            fake.chmod(0o755)
            script = root / "serve.sh"
            script.write_text(
                PREAMBLE + f"demo_site={demo_site}\n" + serving_part(),
                encoding="utf-8",
            )
            marker = root / "marker"
            expected = 1 if demo_site == "true" else 2
            environment = {
                **os.environ,
                "PATH": f"{bin_dir}{os.pathsep}{os.environ['PATH']}",
                "WORK": work,
                "MARKER": str(marker),
                "WEB_EXITS": "1" if web_exits else "",
            }
            process = subprocess.Popen(["bash", str(script)], env=environment)
            try:
                started = wait_for(lambda: len(lines(marker)) >= expected, seconds=10)
                self.assertTrue(started, lines(marker))
                if not web_exits:
                    process.send_signal(signal.SIGTERM)
                code = process.wait(timeout=10)
            finally:
                if process.poll() is None:
                    process.kill()
                    process.wait()
            return code, lines(marker)

    def test_a_stop_reaches_the_workers_and_the_web_server(self):
        code, marker = self.run_until_stopped("false")

        self.assertEqual(143, code)
        stopped = [line for line in marker if line.startswith("stopped ")]
        self.assertTrue(
            any("manage.py run_workers" in line for line in stopped), marker
        )
        self.assertTrue(
            any("-m librephotos.web_server" in line for line in stopped), marker
        )

    def test_a_stop_of_the_demo_site_reaches_the_web_server(self):
        code, marker = self.run_until_stopped("true")

        self.assertEqual(143, code)
        self.assertEqual(
            ["-m librephotos.web_server"],
            [
                line.removeprefix("stopped ").split(" librephotos.asgi")[0]
                for line in marker
                if line.startswith("stopped ")
            ],
        )

    def test_the_workers_stop_when_the_web_server_exits(self):
        code, marker = self.run_until_stopped("false", web_exits=True)

        self.assertEqual(3, code)
        stopped = [line for line in marker if line.startswith("stopped ")]
        self.assertEqual(1, len(stopped), marker)
        self.assertIn("manage.py run_workers", stopped[0])
