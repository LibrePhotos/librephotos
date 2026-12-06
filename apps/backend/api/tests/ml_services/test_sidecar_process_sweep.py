import os
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import psutil
from django.test import SimpleTestCase

from api.runtime import supervisor


def _process(pid, name, cmdline, rss_mb=100):
    process = MagicMock()
    process.pid = pid
    process.info = {"pid": pid, "name": name}
    process.cmdline.return_value = cmdline
    process.memory_info.return_value = SimpleNamespace(rss=rss_mb << 20)
    return process


def _unrelated(pid, name):
    process = _process(pid, name, [])
    process.cmdline.side_effect = AssertionError("read another program's command line")
    process.memory_info.side_effect = AssertionError("read another program's memory")
    return process


class SweepTest(SimpleTestCase):
    def sweep(self, *processes, executable=None):
        with (
            patch("psutil.process_iter", return_value=list(processes)) as iterate,
            patch.object(supervisor, "standalone_executable", return_value=executable),
        ):
            found = supervisor.sidecar_processes()
        self.assertEqual(iterate.call_args.args[0], ["pid", "name"])
        return found

    def test_reads_command_lines_only_of_python_and_librephotos_processes(self):
        face = _process(
            11, "python3.14", ["python3", "service/face_recognition/main.py"]
        )
        replica = _process(
            12,
            "librephotos-faces.exe",
            ["librephotos-faces.exe", "service", "face_recognition", "--replica", "1"],
        )
        exif = _process(13, "Python", ["python", "service/exif/main.py"])
        found = self.sweep(
            _unrelated(1, "chrome.exe"),
            face,
            _unrelated(2, "postgres"),
            replica,
            exif,
            _unrelated(3, None),
        )
        self.assertEqual(
            found, {"face_recognition": {0: [face], 1: [replica]}, "exif": {0: [exif]}}
        )

    def test_finds_a_renamed_standalone_binary(self):
        binary = os.path.join(os.sep, "P", "Photos.exe")
        tags = _process(21, "Photos.exe", [binary, "service", "tags"])
        found = self.sweep(tags, executable=binary)
        self.assertEqual(found, {"tags": {0: [tags]}})

    def test_skips_itself_and_processes_that_ended_meanwhile(self):
        me = _process(os.getpid(), "python", ["python", "service/tags/main.py"])
        gone = _process(31, "python", [])
        gone.cmdline.side_effect = psutil.NoSuchProcess(31)
        self.assertEqual(self.sweep(me, gone), {})

    def test_sizes_come_from_the_sidecars_alone(self):
        face = _process(
            41, "python", ["python", "service/face_recognition/main.py"], 300
        )
        second = _process(
            42, "python", ["python", "service/face_recognition/main.py"], 50
        )
        gone = _process(43, "python", ["python", "service/tags/main.py"])
        gone.memory_info.side_effect = psutil.NoSuchProcess(43)
        with patch("psutil.process_iter", return_value=[face, second, gone]):
            self.assertEqual(
                supervisor.sidecar_rss_mb(), {"face_recognition": {0: 350}, "tags": {}}
            )
