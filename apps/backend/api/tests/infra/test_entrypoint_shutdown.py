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
stop() {
    seq "${BURST:-0}"
    echo "last line of $name"
    echo "stopped $name" >> "$MARKER"
    exit 0
}
trap stop TERM
echo "started $name" >> "$MARKER"
if [[ -n "$WEB_EXITS" && "$name" == *web_server* ]]; then
    sleep 0.5
    exit 3
fi
while :; do sleep 0.05; done
"""

SLOW_TEE = """#!/bin/bash
cat > "$1.part"
sleep 0.5
mv "$1.part" "$1"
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
        self, demo_site: str, web_exits: bool = False, burst: int = 0
    ) -> tuple[int, list[str], dict[str, list[str]]]:
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            bin_dir = root / "bin"
            bin_dir.mkdir()
            fake = bin_dir / "python"
            fake.write_text(FAKE_PYTHON, encoding="utf-8")
            fake.chmod(0o755)
            tee = bin_dir / "tee"
            tee.write_text(SLOW_TEE, encoding="utf-8")
            tee.chmod(0o755)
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
                "BURST": str(burst),
            }
            process = subprocess.Popen(
                ["bash", str(script)], env=environment, stdout=subprocess.DEVNULL
            )
            try:
                started = wait_for(lambda: len(lines(marker)) >= expected, seconds=10)
                self.assertTrue(started, lines(marker))
                if not web_exits:
                    process.send_signal(signal.SIGTERM)
                code = process.wait(timeout=10)
                logs = {
                    name: lines(root / name)
                    for name in ("workers.log", "uvicorn_django.log")
                }
            finally:
                if process.poll() is None:
                    process.kill()
                    process.wait()
            return code, lines(marker), logs

    def test_a_stop_reaches_the_workers_and_the_web_server(self):
        code, marker, _ = self.run_until_stopped("false")

        self.assertEqual(143, code)
        stopped = [line for line in marker if line.startswith("stopped ")]
        self.assertTrue(
            any("manage.py run_workers" in line for line in stopped), marker
        )
        self.assertTrue(
            any("-m librephotos.web_server" in line for line in stopped), marker
        )

    def test_a_stop_of_the_demo_site_reaches_the_web_server(self):
        code, marker, _ = self.run_until_stopped("true")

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
        code, marker, _ = self.run_until_stopped("false", web_exits=True)

        self.assertEqual(3, code)
        stopped = [line for line in marker if line.startswith("stopped ")]
        self.assertEqual(1, len(stopped), marker)
        self.assertIn("manage.py run_workers", stopped[0])

    def test_the_last_lines_are_in_the_logs_when_the_backend_ends(self):
        code, _, logs = self.run_until_stopped("false", burst=1000)

        self.assertEqual(143, code)
        workers, web = logs["workers.log"], logs["uvicorn_django.log"]
        self.assertEqual(1001, len(workers))
        self.assertIn("manage.py run_workers", workers[-1])
        self.assertEqual(1001, len(web))
        self.assertIn("-m librephotos.web_server", web[-1])
