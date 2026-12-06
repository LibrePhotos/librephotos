import os
import plistlib
import sys
import tempfile
import uuid
from pathlib import Path
from unittest import skipUnless
from unittest.mock import patch

from django.test import SimpleTestCase

from api.tests.infra.deploy_files import BACKEND_ROOT
from librephotos import autostart, release_layout, standalone, ways_to_open
from librephotos.autostart import RegistryKeys, WindowsAutostart, run_command
from librephotos.updater import Launch

PROGRAM = Path("C:\\Users\\me\\AppData\\Local\\Programs\\LibrePhotos\\librephotos")
EXE = PROGRAM / "librephotos.exe"


class FakeKeys:
    def __init__(self, command=None, approval=None):
        self.value, self.approved = command, approval

    def command(self):
        return self.value

    def approval(self):
        return self.approved

    def write(self, command):
        self.value, self.approved = command, None

    def delete(self):
        self.value = self.approved = None


class WindowsAutostartTest(SimpleTestCase):
    def test_on_and_off(self):
        keys = FakeKeys()
        starts = WindowsAutostart(EXE, ("--data-dir", "D:\\My Photos\\"), keys)
        self.assertFalse(starts.is_on())
        starts.set(True)
        self.assertTrue(starts.is_on())
        self.assertEqual(
            keys.value,
            f'"{EXE}" --data-dir "D:\\My Photos\\\\" run --no-browser',
        )
        starts.set(False)
        self.assertFalse(starts.is_on())
        self.assertIsNone(keys.value)

    def test_what_the_installer_writes_counts(self):
        keys = FakeKeys(f'"{str(EXE).upper()}" run --no-browser')
        self.assertTrue(WindowsAutostart(EXE, (), keys).is_on())

    def test_another_copys_entry_is_not_ours(self):
        keys = FakeKeys('"C:\\Old\\librephotos.exe" run --no-browser')
        self.assertFalse(WindowsAutostart(EXE, (), keys).is_on())

    def test_switched_off_in_the_task_manager_is_off_and_can_be_switched_on(self):
        keys = FakeKeys(run_command(EXE, ()), b"\x03\0\0\0")
        starts = WindowsAutostart(EXE, (), keys)
        self.assertFalse(starts.is_on())
        starts.set(True)
        self.assertTrue(starts.is_on())
        keys.approved = b"\x02\0\0\0"
        self.assertTrue(starts.is_on())
        keys.approved = b""
        self.assertTrue(starts.is_on())

    def test_the_installer_uses_the_same_key_and_command(self):
        script = (BACKEND_ROOT / "installer" / "librephotos.iss").read_text(
            encoding="utf-8"
        )
        self.assertIn(f'#define RunKey "{autostart.RUN_KEY}"', script)
        self.assertIn(f'#define ApprovedKey "{autostart.APPROVED_KEY}"', script)
        self.assertIn(f'ValueName: "{autostart.VALUE_NAME}"', script)
        self.assertIn("' run --no-browser'", script)

    @skipUnless(sys.platform == "win32", "the Windows registry")
    def test_the_real_registry_in_a_key_of_its_own(self):
        import winreg

        base = f"Software\\LibrePhotosTest-{uuid.uuid4().hex}"
        run, approved = f"{base}\\Run", f"{base}\\Approved"
        self.addCleanup(winreg.DeleteKey, winreg.HKEY_CURRENT_USER, base)
        for name in (run, approved):
            winreg.CreateKey(winreg.HKEY_CURRENT_USER, name).Close()
            self.addCleanup(winreg.DeleteKey, winreg.HKEY_CURRENT_USER, name)
        with (
            patch.object(autostart, "RUN_KEY", run),
            patch.object(autostart, "APPROVED_KEY", approved),
        ):
            starts = WindowsAutostart(EXE, (), RegistryKeys())
            self.assertFalse(starts.is_on())
            starts.set(True)
            self.assertTrue(starts.is_on())
            with winreg.OpenKey(
                winreg.HKEY_CURRENT_USER, approved, 0, winreg.KEY_SET_VALUE
            ) as key:
                winreg.SetValueEx(
                    key, autostart.VALUE_NAME, 0, winreg.REG_BINARY, b"\x03" + bytes(11)
                )
            self.assertFalse(starts.is_on())
            starts.set(True)
            self.assertTrue(starts.is_on())
            starts.set(False)
            starts.set(False)
            self.assertFalse(starts.is_on())

    def test_only_the_compiled_program_offers_it(self):
        launch = Launch(("--data-dir", "/data/LP"), {}, "/")
        self.assertIsNone(standalone.autostart(launch))
        with (
            patch.object(
                standalone.release_layout,
                "current",
                return_value=release_layout.WINDOWS,
            ),
            patch.object(standalone, "standalone_executable", return_value=str(EXE)),
        ):
            starts = standalone.autostart(launch)
        assert isinstance(starts, WindowsAutostart)
        self.assertEqual(starts.executable, EXE)
        self.assertEqual(
            starts.where, ("--data-dir", os.path.abspath(os.path.join("/", "data/LP")))
        )


class WaysToOpenTest(SimpleTestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.home = Path(directory.name)

    def on_windows(self):
        folders = {name: self.home / name for name in ("Desktop", "Programs")}
        with patch.object(ways_to_open, "shell_folder", folders.get):
            return ways_to_open.on_windows()

    def test_windows_says_only_what_is_there(self):
        self.assertEqual(self.on_windows(), ways_to_open.SAME_WAY)
        for folder, way in (
            ("Programs", ways_to_open.START_MENU),
            ("Desktop", ways_to_open.DESKTOP_ICON),
        ):
            (self.home / folder).mkdir()
            (self.home / folder / "LibrePhotos.lnk").touch()
            self.assertEqual(self.on_windows(), way)

    @skipUnless(sys.platform == "win32", "Windows' own folders")
    def test_windows_knows_its_desktop_folder(self):
        folder = ways_to_open.shell_folder("Desktop")
        assert folder is not None
        self.assertTrue(folder.is_absolute())
        self.assertIsNone(ways_to_open.shell_folder("No such folder"))

    def write_dock(self, preferences):
        path = self.home.joinpath(*ways_to_open.DOCK_PREFERENCES)
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(path, "wb") as handle:
            plistlib.dump(preferences, handle, fmt=plistlib.FMT_BINARY)

    def test_the_mac_says_dock_only_when_it_is_there(self):
        app = Path("/Applications") / release_layout.APP_BUNDLE
        self.assertEqual(ways_to_open.on_mac(app, self.home), ways_to_open.APPLICATIONS)
        own = self.home / "Applications" / release_layout.APP_BUNDLE
        self.assertEqual(ways_to_open.on_mac(own, self.home), ways_to_open.APPLICATIONS)
        elsewhere = self.home / "Downloads" / release_layout.APP_BUNDLE
        self.assertEqual(
            ways_to_open.on_mac(elsewhere, self.home), ways_to_open.SAME_WAY
        )
        for broken in ({}, {"persistent-apps": 1}, {"persistent-apps": [{"x": 1}]}):
            self.write_dock(broken)
            self.assertFalse(ways_to_open.in_dock(self.home))
        tiles = [{"tile-data": {"bundle-identifier": "com.apple.Safari"}}]
        self.write_dock({"persistent-apps": tiles})
        self.assertFalse(ways_to_open.in_dock(self.home))
        tiles.append({"tile-data": {"bundle-identifier": release_layout.BUNDLE_ID}})
        self.write_dock({"persistent-apps": tiles})
        self.assertEqual(ways_to_open.on_mac(app, self.home), ways_to_open.DOCK)

    def test_from_source_nothing_is_promised(self):
        self.assertEqual(ways_to_open.best(None), ways_to_open.SAME_WAY)
        with (
            patch.object(
                ways_to_open.release_layout,
                "current",
                return_value=release_layout.MACOS_ARM64,
            ),
            patch.object(ways_to_open, "on_mac", return_value="dock"),
        ):
            self.assertEqual(ways_to_open.best(Path("/x")), "dock")
        with (
            patch.object(
                ways_to_open.release_layout,
                "current",
                return_value=release_layout.WINDOWS,
            ),
            patch.object(ways_to_open, "on_windows", return_value="start_menu"),
        ):
            self.assertEqual(ways_to_open.best(Path("/x")), "start_menu")
