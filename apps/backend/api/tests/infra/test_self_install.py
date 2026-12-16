import dataclasses
import json
import os
import plistlib
import shutil
import subprocess
import tempfile
from pathlib import Path
from unittest import skipIf
from unittest.mock import patch

from django.test import SimpleTestCase

from api.runtime.binaries import ToolFailedError
from librephotos import (
    instance_lock,
    login_item,
    macos_app,
    release_layout,
    self_install,
    standalone,
    updater,
)
from librephotos.release_layout import MACOS_ARM64
from librephotos.self_install import JUST_INSTALLED_ENV, Place, Step, next_step
from librephotos.updater import Launch

APP = release_layout.APP_BUNDLE
FINDER = {"__CFBundleIdentifier": release_layout.BUNDLE_ID}


def mac_app(folder, version):
    app = folder / APP
    binary = MACOS_ARM64.binary(app)
    binary.parent.mkdir(parents=True)
    binary.write_text(version, encoding="utf-8")
    launcher = MACOS_ARM64.launcher(app)
    launcher.parent.mkdir(parents=True)
    launcher.write_text("launcher", encoding="utf-8")
    info = {"version": version, "files": ["build_info.json", "librephotos"]}
    MACOS_ARM64.build_info(app).write_text(json.dumps(info), encoding="utf-8")
    return app


class FakeMac:
    def __init__(self, fails=None):
        self.fails = fails
        self.ran = []

    def __call__(self, name, args, *, timeout):
        command = [name, *args]
        self.ran.append(command)
        tool = Path(command[0]).name
        if tool == self.fails:
            if tool == "ditto":
                Path(command[-1]).mkdir(parents=True)
            raise ToolFailedError(name, 1, "No space left")
        if tool == "ditto":
            shutil.copytree(command[-2], command[-1])

    def opened(self):
        return [command for command in self.ran if Path(command[0]).name == "open"]


class NextStepTest(SimpleTestCase):
    def test_every_case(self):
        cases = [
            ("1.9.0", None, False, Step.INSTALL),
            ("1.9.0", None, True, Step.RUN_HERE),
            ("1.9.0", "1.7.0", False, Step.REPLACE),
            ("1.9.0", "1.7.0", True, Step.CLOSE_FIRST),
            ("1.9.0", "1.9.0", False, Step.OPEN_INSTALLED),
            ("1.9.0", "1.10.0", True, Step.OPEN_INSTALLED),
            ("1.9.0", "", False, Step.REPLACE),
        ]
        for own, installed, in_use, expected in cases:
            with self.subTest(own=own, installed=installed, in_use=in_use):
                self.assertIs(next_step(own, installed, in_use), expected)


class WhereTest(SimpleTestCase):
    def test_what_counts_as_installed(self):
        home = Path("/Users/oma")
        cases = [
            (Path("/Applications") / APP, True, True),
            (home / "Applications" / APP, True, True),
            (home / "Downloads" / APP, False, False),
            (Path("/Volumes/LibrePhotos Server") / APP, True, False),
            (Path("/Volumes/Photos/Apps") / APP, False, True),
            (Path("/private/var/folders/x/AppTranslocation/1/d") / APP, True, False),
        ]
        for program, read_only, expected in cases:
            with (
                self.subTest(program=program),
                patch.object(
                    self_install, "on_read_only_volume", return_value=read_only
                ),
            ):
                self.assertIs(self_install.is_installed(program, home), expected)

    @skipIf(os.name == "nt", "statvfs is for macOS and Linux")
    def test_a_folder_one_can_write_to_is_not_read_only(self):
        self.assertFalse(self_install.on_read_only_volume(Path(tempfile.gettempdir())))
        self.assertFalse(self_install.on_read_only_volume(Path("/no/such/folder")))

    def test_the_mark_of_a_fresh_install_is_read_once(self):
        environ = {JUST_INSTALLED_ENV: "1", "HOME": "/Users/oma"}
        self.assertTrue(self_install.just_installed(environ))
        self.assertFalse(self_install.just_installed(environ))
        self.assertEqual(environ, {"HOME": "/Users/oma"})


class OfferTest(SimpleTestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name).resolve()
        self.home = self.root / "home"
        self.applications = self.root / "Applications"
        self.applications.mkdir()
        self.image = self.root / "Volumes" / "LibrePhotos Server"
        self.program = mac_app(self.image, "1.9.0")
        self.data_dir = self.root / "data"
        self.asked = []
        self.told = []
        self.mac = FakeMac()
        for target, name, value in (
            (self_install, "APPLICATIONS", self.applications),
            (self_install, "VOLUMES", self.root / "Volumes"),
            (self_install, "on_read_only_volume", self.is_on_the_image),
            (self_install, "tell", self.told.append),
            (updater, "LAYOUT", MACOS_ARM64),
        ):
            self.start(patch.object(target, name, value))
        self.start(patch.object(macos_app, "notify"))
        self.start(patch.object(self_install, "run_tool", self.run_tool))
        self.popen = self.start(patch.object(macos_app.subprocess, "Popen"))
        self.in_folder = self.start(
            patch.object(updater, "processes_in", return_value=[])
        )

    def start(self, patcher):
        self.addCleanup(patcher.stop)
        return patcher.start()

    def is_on_the_image(self, path):
        return path.is_relative_to(self.image)

    def run_tool(self, name, args, *, timeout):
        return self.mac(name, args, timeout=timeout)

    def offer(self, answer=True, arguments=()):
        def ask(question, program):
            self.asked.append(question.text.in_language("de"))
            return answer

        place = Place(self.program, self.home, str(self.data_dir), arguments, ask)
        return self_install.offer(place)

    def version_in(self, folder):
        return self_install.version_of(folder / APP)

    def test_it_installs_opens_and_ejects(self):
        step = self.offer(arguments=("--data-dir", "/Volumes/LP"))
        self.assertIs(step, Step.OPEN_INSTALLED)
        self.assertEqual(self.version_in(self.applications), "1.9.0")
        self.assertEqual([path.name for path in self.applications.iterdir()], [APP])
        self.assertIn("im Ordner Programme", self.asked[0])
        self.assertEqual(
            self.mac.opened(),
            [
                [
                    "/usr/bin/open",
                    "-n",
                    "-a",
                    str(self.applications / APP),
                    "--env",
                    f"{JUST_INSTALLED_ENV}=1",
                    "--args",
                    "--data-dir",
                    "/Volumes/LP",
                ]
            ],
        )
        staged = str(self.applications / f"{APP}-installing")
        self.assertEqual(
            self.mac.ran[1],
            ["/usr/bin/xattr", "-dr", "com.apple.quarantine", staged],
        )
        self.assertEqual(self.popen.call_args.args[0][-1], str(self.image))
        self.assertEqual(self.popen.call_args.kwargs["cwd"], "/")

    def test_the_library_is_free_when_the_installed_app_opens(self):
        free = []

        def run_tool(name, args, *, timeout):
            if name == self_install.OPEN:
                lock = instance_lock.acquire(str(self.data_dir))
                free.append(lock is not None)
                if lock is not None:
                    lock.release()
            else:
                free.append(instance_lock.acquire(str(self.data_dir)) is not None)
            return self.mac(name, args, timeout=timeout)

        with patch.object(self_install, "run_tool", run_tool):
            self.offer()
        self.assertEqual(free, [False, False, False, True])

    def test_just_this_once_runs_from_the_image(self):
        self.assertIs(self.offer(answer=False), Step.RUN_HERE)
        self.assertEqual(list(self.applications.iterdir()), [])
        self.assertEqual(self.mac.ran, [])
        lock = instance_lock.acquire(str(self.data_dir))
        assert lock is not None
        lock.release()

    def test_an_older_one_is_replaced_and_kept(self):
        mac_app(self.applications, "1.7.0")
        self.assertIs(self.offer(), Step.OPEN_INSTALLED)
        self.assertIn("1.7.0 durch 1.9.0", self.asked[0])
        self.assertEqual(self.version_in(self.applications), "1.9.0")
        old = self.applications / f"{APP}-old"
        self.assertEqual(self_install.version_of(old), "1.7.0")

    def test_an_older_one_stays_when_the_answer_is_no(self):
        mac_app(self.applications, "1.7.0")
        self.assertIs(self.offer(answer=False), Step.CANCELLED)
        self.assertEqual(self.version_in(self.applications), "1.7.0")
        self.assertEqual(self.mac.ran, [])

    def test_the_same_or_a_newer_one_opens_without_a_question(self):
        mac_app(self.applications, "1.10.0")
        self.assertIs(self.offer(), Step.OPEN_INSTALLED)
        self.assertEqual(self.asked, [])
        self.assertEqual(len(self.mac.ran), 1)
        self.assertEqual(len(self.mac.opened()), 1)

    def test_an_older_one_that_is_open_is_not_touched(self):
        mac_app(self.applications, "1.7.0")
        self.in_folder.return_value = [object()]
        self.assertIs(self.offer(), Step.CLOSE_FIRST)
        self.assertEqual(self.told, [self_install.CLOSE_FIRST])
        self.assertEqual(self.asked, [])
        self.assertEqual(self.version_in(self.applications), "1.7.0")

    def test_a_library_in_use_is_left_to_the_usual_start(self):
        holder = instance_lock.acquire(str(self.data_dir))
        assert holder is not None
        self.addCleanup(holder.release)
        self.assertIs(self.offer(), Step.RUN_HERE)
        self.assertEqual(self.asked, [])

    def test_a_failed_copy_leaves_everything_as_it_was(self):
        for tool in ("ditto", "xattr", "codesign"):
            with self.subTest(tool=tool):
                shutil.rmtree(self.applications / APP, ignore_errors=True)
                mac_app(self.applications, "1.7.0")
                self.told.clear()
                self.mac = FakeMac(fails=tool)
                self.assertIs(self.offer(), Step.FAILED)
                self.assertIn("No space left", str(self.told[0]))
                self.assertEqual(self.version_in(self.applications), "1.7.0")
                names = [path.name for path in self.applications.iterdir()]
                self.assertEqual(names, [APP])

    def test_without_rights_it_goes_to_the_own_applications_folder(self):
        def writable(path, mode):
            return Path(path) != self.applications

        with patch.object(self_install.os, "access", writable):
            self.assertIs(self.offer(), Step.OPEN_INSTALLED)
        self.assertEqual(self.version_in(self.home / "Applications"), "1.9.0")

    def test_the_newest_of_two_installed_ones_counts(self):
        mac_app(self.applications, "1.7.0")
        mac_app(self.home / "Applications", "1.9.0")
        self.assertIs(self.offer(), Step.OPEN_INSTALLED)
        self.assertIn(str(self.home / "Applications" / APP), self.mac.opened()[0])

    def test_a_data_folder_that_cannot_be_locked_is_reported_by_the_usual_start(self):
        with patch.object(self_install.instance_lock, "acquire", side_effect=OSError):
            self.assertIs(self.offer(), Step.RUN_HERE)

    def test_the_login_item_follows_the_app(self):
        login_item.enable(self.program, self.home, ("--photos", "/Volumes/P"))
        self.offer()
        with open(login_item.agent_path(self.home), "rb") as handle:
            arguments = plistlib.load(handle)["ProgramArguments"]
        self.assertEqual(arguments[3], str(self.applications / APP))
        self.assertIn("/Volumes/P", arguments)
        self.assertFalse(
            login_item.follow(self.applications / APP, self.home), "it moved twice"
        )


class QuestionTest(SimpleTestCase):
    def test_the_dialog(self):
        script = macos_app.ask_script("Installieren?", "Ja?", "Ja", "Nein", "/a.icns")
        self.assertIn('buttons {"Nein", "Ja"} default button "Ja"', script)
        self.assertIn('with icon POSIX file "/a.icns"', script)

    def test_the_answer(self):
        question = self_install.question_for(Step.INSTALL, "", "1.9.0")
        for code, expected in ((0, True), (1, False)):
            done = subprocess.CompletedProcess([], code)
            with patch.object(macos_app.subprocess, "run", return_value=done):
                self.assertIs(question.ask(Path("/Volumes/x") / APP), expected)


class StandaloneTest(SimpleTestCase):
    def setUp(self):
        self.program = Path("/Volumes/LibrePhotos Server") / APP
        for name, value in (
            ("is_mac_app", True),
            ("program_folder", self.program),
            ("login_item_home", Path("/Users/oma")),
        ):
            patcher = patch.object(standalone, name, return_value=value)
            patcher.start()
            self.addCleanup(patcher.stop)
        patcher = patch.object(self_install, "is_installed", return_value=False)
        self.is_installed = patcher.start()
        self.addCleanup(patcher.stop)

    def handed_over(self, step, argv=("run",), environ=FINDER):
        args = standalone.parse_args(list(argv))
        launch = Launch(tuple(argv), dict(environ), "/")
        with patch.object(self_install, "offer", return_value=step) as offer:
            return standalone.handed_over(args, launch), offer.called

    def test_only_a_click_is_asked(self):
        self.assertEqual(self.handed_over(Step.OPEN_INSTALLED), (True, True))
        self.assertEqual(self.handed_over(Step.CANCELLED), (True, True))
        self.assertEqual(self.handed_over(Step.RUN_HERE), (False, True))
        self.assertEqual(
            self.handed_over(Step.RUN_HERE, ("run", "--no-browser")), (False, False)
        )
        self.assertEqual(self.handed_over(Step.RUN_HERE, environ={}), (False, False))
        self.is_installed.return_value = True
        self.assertEqual(self.handed_over(Step.RUN_HERE), (False, False))

    def test_a_failure_ends_with_an_error(self):
        with self.assertRaises(SystemExit):
            self.handed_over(Step.FAILED)

    def test_the_command_for_the_terminal(self):
        launch = Launch(("--data-dir", "/Volumes/LP", "install"), {}, "/")
        for step, code in (
            (Step.OPEN_INSTALLED, 0),
            (Step.RUN_HERE, 1),
            (Step.CLOSE_FIRST, 1),
        ):
            with patch.object(self_install, "offer", return_value=step) as offer:
                self.assertEqual(standalone.install_mac_app(launch), code)
        place = offer.call_args.args[0]
        self.assertEqual(place.arguments, ("--data-dir", "/Volumes/LP"))
        self.assertTrue(place.ask(None, self.program))
        self.is_installed.return_value = True
        self.assertEqual(standalone.install_mac_app(launch), 0)
        with patch.object(standalone, "is_mac_app", return_value=False):
            self.assertEqual(standalone.install_mac_app(launch), 2)

    def test_no_start_at_login_from_the_disk_image(self):
        launch = Launch(("run",), FINDER, "/")
        with (
            patch.object(
                standalone.release_layout, "current", return_value=MACOS_ARM64
            ),
            patch.object(standalone, "standalone_executable", return_value="/x"),
        ):
            self.assertIsNone(standalone.autostart(launch))
            self.assertEqual(standalone.start_at_login("on", launch), 1)

    def test_main_stops_after_handing_over(self):
        with (
            patch.object(standalone, "handed_over", return_value=True),
            patch.object(standalone, "prepare_environment") as prepare,
        ):
            standalone.main(["run"])
        prepare.assert_not_called()

    def test_main_never_asks_a_fresh_install(self):
        with (
            patch.dict(os.environ, {JUST_INSTALLED_ENV: "1"}),
            patch.object(standalone, "handed_over") as handed_over,
            patch.object(
                standalone, "prepare_environment", side_effect=KeyboardInterrupt
            ),
            self.assertRaises(KeyboardInterrupt),
        ):
            standalone.main(["run"])
        handed_over.assert_not_called()


class PlaceTest(SimpleTestCase):
    def test_a_place_asks_unless_told_otherwise(self):
        place = Place(Path("/x"), Path("/Users/oma"), "/data")
        self.assertIs(place.ask, self_install.Question.ask)
        quiet = dataclasses.replace(place, ask=self_install.always_yes)
        self.assertTrue(
            quiet.ask(self_install.question_for(Step.INSTALL, "", ""), Path("/x"))
        )
