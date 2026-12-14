import os
import re
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest import skipIf, skipUnless
from unittest.mock import patch

import yaml
from django.test import SimpleTestCase

from api.runtime import binaries
from api.tests.infra.deploy_files import (
    REPO_ROOT,
    WORKFLOWS_DIR,
    repository_present,
)
from librephotos import file_manager, linux_desktop, release_layout, standalone
from librephotos.autostart import LinuxAutostart
from librephotos.updater import Launch

ODD_FOLDER = '/home/ada/My "Photo" $tuff/100%/a`b\\c/librephotos'


def as_the_desktop_reads_it(exec_value):
    unescaped = exec_value.replace("\\\\", "\\")
    return [
        re.sub(r"\\(.)", r"\1", quoted).replace("%%", "%") if quoted else plain
        for quoted, plain in re.findall(r'"((?:\\.|[^"])*)"|(\S+)', unescaped)
    ]


class HomeFolder(SimpleTestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name)
        self.enterContext(patch.dict(os.environ))
        for name in ("XDG_DATA_HOME", "XDG_CONFIG_HOME"):
            os.environ.pop(name, None)
        self.enterContext(patch.object(Path, "home", return_value=self.home))
        self.program = self.home / ".local" / "opt" / "librephotos" / "librephotos"


class FoldersTest(HomeFolder):
    def test_the_usual_folders_of_a_linux_desktop(self):
        name = "com.librephotos.server.desktop"
        share = self.home / ".local" / "share"
        self.assertEqual(
            linux_desktop.menu_entry(), self.home / share / "applications" / name
        )
        self.assertEqual(
            linux_desktop.autostart_entry(), self.home / ".config" / "autostart" / name
        )

    def test_a_relative_folder_in_the_environment_does_not_count(self):
        os.environ["XDG_CONFIG_HOME"] = "settings"
        self.assertEqual(linux_desktop.config_home(), self.home / ".config")
        os.environ["XDG_CONFIG_HOME"] = str(self.home / "settings")
        self.assertEqual(linux_desktop.config_home(), self.home / "settings")


class ExecLineTest(SimpleTestCase):
    def test_plain_arguments_stay_plain(self):
        self.assertEqual(
            linux_desktop.exec_line(["/opt/librephotos/librephotos", "run"]),
            "/opt/librephotos/librephotos run",
        )

    def test_odd_arguments_come_back_as_they_were(self):
        command = [ODD_FOLDER, "--data-dir", "/mnt/My Disk"]
        self.assertEqual(
            as_the_desktop_reads_it(linux_desktop.exec_line(command)), command
        )


class AutostartTest(HomeFolder):
    def autostart(self, executable=None):
        return LinuxAutostart(
            executable or self.program,
            linux_desktop.autostart_entry(),
            ("--data-dir", "/mnt/My Disk"),
        )

    def test_on_and_off(self):
        starts = self.autostart()
        self.assertFalse(starts.is_on())
        starts.set(True)
        self.assertTrue(starts.is_on())
        text = linux_desktop.autostart_entry().read_text(encoding="utf-8")
        self.assertIn('--data-dir "/mnt/My Disk" run --no-browser\n', text)
        starts.set(False)
        starts.set(False)
        self.assertFalse(starts.is_on())
        self.assertFalse(linux_desktop.autostart_entry().exists())

    def test_switched_off_in_the_settings_of_the_desktop(self):
        starts = self.autostart()
        entry = linux_desktop.autostart_entry()
        for line in ("Hidden=true", "X-GNOME-Autostart-enabled=false"):
            with self.subTest(line=line):
                starts.set(True)
                with entry.open("a", encoding="utf-8") as handle:
                    handle.write(f"{line}\n")
                self.assertFalse(starts.is_on())

    def test_an_entry_of_another_copy_is_not_ours(self):
        self.autostart(self.home / "elsewhere" / "librephotos").set(True)
        self.assertFalse(self.autostart().is_on())

    def test_a_damaged_entry_counts_as_off(self):
        entry = linux_desktop.autostart_entry()
        entry.parent.mkdir(parents=True)
        for damaged in (b"no group\n", b"\xff\xfe", b"[Desktop Entry]\n"):
            with self.subTest(damaged=damaged):
                entry.write_bytes(damaged)
                self.assertFalse(self.autostart().is_on())


@skipIf(os.name == "nt", "symbolic links need privileges on Windows")
class AppMenuTest(HomeFolder):
    def setUp(self):
        super().setUp()
        self.program.parent.mkdir(parents=True)
        self.program.write_bytes(b"ELF")
        self.icons = self.home / "icons"
        self.icons.mkdir()
        for size in linux_desktop.ICON_SIZES:
            (self.icons / f"icon-{size}x{size}.png").write_bytes(b"PNG")
        self.enterContext(
            patch.object(linux_desktop.binaries, "available", return_value=False)
        )

    def test_the_entry_the_icons_and_the_command_come_and_go(self):
        linux_desktop.add_to_menu(self.program, self.icons, "Your photos at home")

        entry = linux_desktop.menu_entry().read_text(encoding="utf-8")
        self.assertIn(f"\nExec={linux_desktop.exec_line([str(self.program)])}\n", entry)
        self.assertIn("\nComment=Your photos at home\n", entry)
        self.assertTrue(linux_desktop.icon_path(512).is_file())
        self.assertEqual(linux_desktop.command_link().readlink(), self.program)

        linux_desktop.remove_from_menu(self.program)
        left = [path for path in (self.home / ".local").rglob("*") if path.is_file()]
        self.assertEqual(left, [self.program])
        self.assertFalse(os.path.lexists(linux_desktop.command_link()))

    def test_a_command_of_somebody_else_stays(self):
        link = linux_desktop.command_link()
        link.parent.mkdir(parents=True)
        link.write_text("my own script")
        linux_desktop.add_to_menu(self.program, self.icons, "")
        linux_desktop.remove_from_menu(self.program)
        self.assertEqual(link.read_text(), "my own script")

    def test_the_command_line_switches_it(self):
        compiled = SimpleNamespace(standalone=True)
        with (
            patch.object(standalone, "__compiled__", compiled, create=True),
            patch.object(standalone, "OWN_PROGRAM", str(self.program)),
            patch.object(standalone.sys, "platform", "linux"),
            patch.object(standalone, "install_root", return_value=str(self.home)),
            patch("builtins.print"),
        ):
            self.icons.parent.joinpath("frontend_build").mkdir()
            self.icons.rename(self.home / "frontend_build" / "icons")
            self.assertEqual(standalone.app_menu("on"), 0)
            self.assertTrue(linux_desktop.menu_entry().is_file())
            self.assertEqual(standalone.app_menu("off"), 0)
        self.assertFalse(linux_desktop.menu_entry().is_file())

    def test_from_source_there_is_nothing_to_put_in_the_menu(self):
        with patch("builtins.print"):
            self.assertEqual(standalone.app_menu("on"), 2)


class StartAtLoginTest(HomeFolder):
    def test_the_command_line_switches_it(self):
        launch = Launch(("--data-dir", "/mnt/LP", "start-at-login", "on"), {}, "/")
        with (
            patch.object(
                standalone.release_layout,
                "current",
                return_value=release_layout.LINUX_X64,
            ),
            patch.object(
                standalone, "standalone_executable", return_value=str(self.program)
            ),
            patch("builtins.print") as printed,
        ):
            for state, said in (("status", "off"), ("on", "on"), ("off", "off")):
                self.assertEqual(standalone.start_at_login(state, launch), 0)
                printed.assert_called_with(said, flush=True)

    def test_from_source_it_is_refused(self):
        with (
            patch.object(
                standalone.release_layout,
                "current",
                return_value=release_layout.LINUX_X64,
            ),
            patch("builtins.print"),
        ):
            launch = Launch(("start-at-login", "on"), {}, "/")
            self.assertEqual(standalone.start_at_login("on", launch), 2)


class ShowFilesTest(SimpleTestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, {"DISPLAY": ":0"}))
        self.enterContext(
            patch.dict(
                "sys.modules",
                {"jeepney": SimpleNamespace(DBusAddress=lambda path, **names: path)},
            )
        )

    def test_the_file_manager_marks_the_file(self):
        with patch.object(linux_desktop, "_ask_desktop") as asked:
            linux_desktop.show_files([os.path.abspath("/photos/a b.jpg")])
        _, method, _, (files, _) = asked.call_args.args
        self.assertEqual(method, "ShowItems")
        self.assertTrue(files[0].startswith("file:///"))
        self.assertTrue(files[0].endswith("/photos/a%20b.jpg"))

    def test_without_such_a_file_manager_the_folder_opens(self):
        with (
            patch.object(linux_desktop, "_ask_desktop", side_effect=OSError),
            patch.object(linux_desktop, "open_path") as opened,
        ):
            linux_desktop.show_files(["/photos/a.jpg"])
        opened.assert_called_once_with("/photos")

    def test_without_a_screen_it_says_so(self):
        for name in ("DISPLAY", "WAYLAND_DISPLAY"):
            os.environ.pop(name, None)
        with self.assertRaises(OSError):
            linux_desktop.show_files(["/photos/a.jpg"])

    def test_the_server_on_linux_goes_this_way(self):
        with (
            patch.object(file_manager.sys, "platform", "linux"),
            patch.object(linux_desktop, "show_files") as shown,
        ):
            file_manager.show_files(["/photos/a.jpg"], None)
        shown.assert_called_once_with(["/photos/a.jpg"])


class ConfirmTest(SimpleTestCase):
    def test_the_first_program_there_is_asks(self):
        no = binaries.ToolFailedError("kdialog", 1, "")
        for outcome, answer in ((None, True), (no, False)):
            with (
                self.subTest(answer=answer),
                patch.object(binaries, "available", side_effect="kdialog".__eq__),
                patch.object(binaries, "run_tool", side_effect=[outcome]) as run,
            ):
                self.assertIs(linux_desktop.confirm("Restart", "A scan runs"), answer)
                self.assertEqual(
                    run.call_args.args,
                    ("kdialog", ["--title", "Restart", "--yesno", "A scan runs"]),
                )

    def test_nobody_to_ask_means_go_on(self):
        with patch.object(binaries, "available", return_value=False):
            self.assertTrue(linux_desktop.confirm("Restart", "A scan runs"))


class TrayMenuTest(SimpleTestCase):
    def test_open_in_browser_needs_a_window_to_differ_from_open(self):
        for platform, offered in (("linux", False), ("win32", True)):
            startup = standalone.Startup()
            with (
                self.subTest(platform=platform),
                patch.object(standalone.sys, "platform", platform),
                patch.object(standalone, "autostart"),
                patch.dict(os.environ, {"BASE_DATA": "data", "BASE_LOGS": "logs"}),
                patch("librephotos.tray.Tray") as tray,
            ):
                startup.show_tray()
                [setup] = tray.call_args.args
                self.assertIs(setup.on_open_in_browser is not None, offered)


class LinuxSessionTest(SimpleTestCase):
    def fitted(self, **environment):
        args = standalone.parse_args(["run"])
        with (
            patch.dict(os.environ, environment, clear=True),
            patch.object(standalone.sys, "platform", "linux"),
            patch("librephotos.quit_signals.quit_on_signal"),
        ):
            standalone.fit_the_linux_session(args, standalone.Startup())
        return args.no_browser, args.no_tray

    def test_a_desktop_gets_the_browser_and_the_icon(self):
        self.assertEqual(self.fitted(DISPLAY=":0"), (False, False))
        self.assertEqual(self.fitted(WAYLAND_DISPLAY="wayland-0"), (False, False))

    def test_a_server_without_a_screen_gets_neither(self):
        self.assertEqual(self.fitted(), (True, True))


@skipUnless(repository_present(), "needs the repository checkout (.github/workflows)")
class LinuxWorkflowTest(SimpleTestCase):
    def setUp(self):
        path = WORKFLOWS_DIR / "standalone-linux.yml"
        self.text = path.read_text(encoding="utf-8")
        self.jobs = yaml.safe_load(self.text)["jobs"]

    def run_of(self, job):
        return "\n".join(step.get("run", "") for step in self.jobs[job]["steps"])

    def test_it_uses_the_names_the_build_and_the_updater_use(self):
        for entry in self.jobs["build"]["strategy"]["matrix"]["include"]:
            layout = release_layout.linux(entry["architecture"])
            steps = self.run_of("build").replace(
                "${{ matrix.architecture }}", entry["architecture"]
            )
            self.assertIn(f"sha256sum -c {layout.checksums_name}", steps)
            smoke = self.run_of("smoke").replace(
                "${{ matrix.architecture }}", entry["architecture"]
            )
            self.assertIn(f"release/{layout.archive_name}", smoke)

    def test_the_release_gets_every_file_only_after_the_tests(self):
        self.assertEqual(
            self.jobs["release"]["needs"], ["build", "smoke", "distributions"]
        )
        upload = self.run_of("release")
        self.assertIn('cp ../apps/backend/linux/install.sh "$INSTALL_SCRIPT"', upload)
        self.assertIn("SHA256SUMS-linux-*", upload)

    def test_the_old_tools_of_the_build_system_are_not_used(self):
        steps = self.run_of("build")
        self.assertIn("llvm-strip", steps)
        self.assertNotIn("patchelf", steps)
        self.assertIn("-r requirements.standalone.txt", steps)
        requirements = Path(standalone.__file__).parents[1]
        self.assertIn(
            "patchelf==",
            (requirements / "requirements.standalone.txt").read_text(encoding="utf-8"),
        )

    def test_it_never_moves_latest(self):
        self.assertNotIn("--latest", self.text)

    def test_the_docs_name_the_script_the_release_has(self):
        name = yaml.safe_load(self.text)["env"]["INSTALL_SCRIPT"]
        page = REPO_ROOT / "apps" / "docs" / "docs" / "installation" / "linux.md"
        self.assertIn(
            f"releases/latest/download/{name} | sh", page.read_text(encoding="utf-8")
        )
