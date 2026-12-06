import ctypes
import os
import subprocess
import sys
import tempfile
import time
from unittest import TestCase, skipUnless
from unittest.mock import patch

from api.runtime import folder_events
from api.runtime.windows_eject import (
    CUSTOM_EVENT,
    QUERY_REMOVE,
    REMOVE_COMPLETE,
    VOLUME_LOCK,
    asks_for_the_drive,
)

READ_AND_WRITE = 0xC0000000
SHARE_ALL = 0x7
OPEN_EXISTING = 3
LOCK_VOLUME = 0x00090018
LETTERS = "VUTSRQPONM"


def may_attach_disks():
    return sys.platform == "win32" and bool(ctypes.windll.shell32.IsUserAnAdmin())


class AskedForTheDriveTest(TestCase):
    def test_it_lets_go_when_the_drive_is_ejected_or_locked(self):
        for action in (QUERY_REMOVE, REMOVE_COMPLETE):
            self.assertTrue(asks_for_the_drive(action, b""))
        self.assertTrue(asks_for_the_drive(CUSTOM_EVENT, VOLUME_LOCK))

    def test_other_news_about_the_drive_change_nothing(self):
        self.assertFalse(asks_for_the_drive(CUSTOM_EVENT, bytes(16)))
        self.assertFalse(asks_for_the_drive(0, b""))


@skipUnless(may_attach_disks(), "only an administrator on Windows attaches a disk")
class EjectTest(TestCase):
    def setUp(self):
        folder = tempfile.mkdtemp()
        self.disk = os.path.join(folder, "drive.vhdx")
        self.letter = next(x for x in LETTERS if not os.path.exists(f"{x}:\\"))
        self.addCleanup(self.diskpart, "detach vdisk", check=False)
        self.diskpart(
            "attach vdisk",
            "create partition primary",
            "format fs=ntfs quick",
            f"assign letter={self.letter}",
            create=True,
        )
        self.library = rf"{self.letter}:\photos"
        os.mkdir(self.library)

    def diskpart(self, *commands, create=False, check=True):
        script = [f'select vdisk file="{self.disk}"', *commands]
        if create:
            script.insert(0, f'create vdisk file="{self.disk}" maximum=100')
        commands_file = f"{self.disk}.txt"
        with open(commands_file, "w", encoding="ascii") as file:
            file.write("\n".join(script))
        done = subprocess.run(
            ["diskpart", "/s", commands_file],
            text=True,
            capture_output=True,
            check=False,
        )
        if check:
            self.assertEqual(done.returncode, 0, done.stdout)

    def can_be_locked(self):
        for _ in range(20):
            if self.locked():
                return True
            time.sleep(0.5)
        return False

    def why_not_locked(self):
        there = os.path.exists(self.library)
        return f"error {ctypes.get_last_error()}, library there: {there}"

    def locked(self):
        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel.CreateFileW.restype = ctypes.c_void_p
        volume = ctypes.c_void_p(
            kernel.CreateFileW(
                *(f"\\\\.\\{self.letter}:", READ_AND_WRITE, SHARE_ALL, None),
                *(OPEN_EXISTING, 0, None),
            )
        )
        answered = ctypes.c_uint32()
        try:
            return bool(
                kernel.DeviceIoControl(
                    *(volume, LOCK_VOLUME, None, 0, None, 0),
                    *(ctypes.byref(answered), None),
                )
            )
        finally:
            kernel.CloseHandle(volume)

    def watch(self):
        events = folder_events.watch_folder(self.library, HintsNobodyReads())
        self.addCleanup(events.stop)
        return events

    def test_a_watched_drive_can_be_ejected(self):
        events = self.watch()
        self.assertTrue(events.alive())

        self.assertTrue(self.can_be_locked(), self.why_not_locked())

        self.assertFalse(events.alive())

    def test_a_watch_that_does_not_let_go_blocks_the_drive(self):
        with patch.object(folder_events, "on_another_drive", return_value=False):
            events = self.watch()

        self.assertFalse(self.can_be_locked())

        events.stop()
        self.assertTrue(self.can_be_locked(), self.why_not_locked())


class HintsNobodyReads:
    def changed(self, path):
        pass

    def came_or_went(self, path):
        pass

    def lost(self):
        pass
