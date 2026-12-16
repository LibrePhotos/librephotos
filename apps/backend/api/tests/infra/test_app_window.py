import os
import subprocess
import sys
import tempfile
import threading
import time
import types
from pathlib import Path
from unittest.mock import MagicMock, patch

import psutil
from django.test import SimpleTestCase

from api.tests.infra.test_standalone_single_instance import make_tray, menu_item
from api.tests.stubs import stub_modules
from librephotos import app_texts, app_window, macos_window, standalone
from librephotos import tray as tray_module
from librephotos.app_window import (
    AppWindow,
    BrowserLookup,
    BrowserTab,
    Choice,
    ChromiumWindow,
    Record,
)
from librephotos.macos_window import MacWindow

EDGE = Path(r"C:\Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe")
CHROME = Path(r"C:\Program Files", "Google", "Chrome", "Application", "chrome.exe")
KEY_URL = "http://127.0.0.1:8000/#open=1.abc.def"
APP_URL = "http://127.0.0.1:8000/"


def lookup(platform, files, registry=None, folders=()):
    return BrowserLookup(
        platform,
        [Path(folder) for folder in folders],
        app_path=(registry or {}).get,
        is_file=lambda path: path in files,
    )


class OpenInTest(SimpleTestCase):
    def test_the_window_is_the_default(self):
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop(app_window.OPEN_IN_ENV, None)
            self.assertFalse(app_window.wants_browser_tab(False))

    def test_the_flag_or_the_variable_ask_for_a_tab(self):
        self.assertTrue(app_window.wants_browser_tab(True))
        for value in ("browser", "Browser", " browser "):
            with (
                self.subTest(value=value),
                patch.dict(os.environ, {app_window.OPEN_IN_ENV: value}),
            ):
                self.assertTrue(app_window.wants_browser_tab(False))
        with patch.dict(os.environ, {app_window.OPEN_IN_ENV: "window"}):
            self.assertFalse(app_window.wants_browser_tab(False))

    def test_run_takes_browser_tab(self):
        self.assertTrue(standalone.parse_args(["run", "--browser-tab"]).browser_tab)
        self.assertFalse(standalone.parse_args([]).browser_tab)


class BrowserLookupTest(SimpleTestCase):
    folders = (
        r"C:\Program Files (x86)",
        r"C:\Program Files",
        r"C:\Users\u\AppData\Local",
    )

    def test_the_registered_edge_comes_first(self):
        registered = Path(r"D:\Edge\msedge.exe")
        found = lookup(
            "win32", {registered, EDGE}, {"msedge.exe": str(registered)}, self.folders
        ).find()
        self.assertEqual(found, registered)

    def test_without_registry_entry_the_program_folders(self):
        self.assertEqual(lookup("win32", {EDGE}, folders=self.folders).find(), EDGE)

    def test_chrome_without_edge(self):
        found = lookup("win32", {CHROME}, folders=self.folders).find()
        self.assertEqual(found, CHROME)

    def test_a_registry_entry_that_is_gone_is_skipped(self):
        found = lookup(
            "win32", {CHROME}, {"msedge.exe": r"D:\gone\msedge.exe"}, self.folders
        ).find()
        self.assertEqual(found, CHROME)

    def test_nothing_found(self):
        self.assertIsNone(lookup("win32", set(), folders=self.folders).find())
        self.assertIsNone(lookup("linux", {EDGE}, folders=self.folders).find())

    def test_the_mac_applications_folder(self):
        chrome = Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
        found = lookup("darwin", {chrome}, folders=("/Applications",)).find()
        self.assertEqual(found, chrome)

    def test_the_windows_folders_come_from_the_environment(self):
        values = {
            "ProgramFiles": r"C:\PF",
            "ProgramFiles(x86)": "",
            "LOCALAPPDATA": r"C:\L",
        }
        with patch.dict(os.environ, values):
            folders = app_window.browser_folders("win32")
        self.assertEqual(folders, [Path(r"C:\PF"), Path(r"C:\L")])

    def test_the_registry_is_read_per_user_then_per_machine(self):
        opened = []

        class Key:
            def __init__(self, root, path):
                if root == "user":
                    raise FileNotFoundError(path)
                opened.append((root, path))

            def __enter__(self):
                return self

            def __exit__(self, *exc):
                return False

        winreg = types.ModuleType("winreg")
        winreg.HKEY_CURRENT_USER = "user"
        winreg.HKEY_LOCAL_MACHINE = "machine"
        winreg.OpenKey = Key
        winreg.QueryValueEx = lambda key, name: (f'"{EDGE}"', 1)
        with (
            patch.object(app_window.sys, "platform", "win32"),
            stub_modules({"winreg": winreg}),
        ):
            found = app_window.read_app_path("msedge.exe")
        self.assertEqual(found, str(EDGE))
        self.assertEqual(opened, [("machine", app_window.APP_PATHS_KEY + "msedge.exe")])

    def test_no_registry_elsewhere(self):
        with patch.object(app_window.sys, "platform", "linux"):
            self.assertIsNone(app_window.read_app_path("msedge.exe"))


class ChromiumArgumentsTest(SimpleTestCase):
    def test_an_app_window_with_its_own_profile_and_no_first_run(self):
        profile = Path("C:/data/app-window")
        self.assertEqual(
            app_window.chromium_arguments(EDGE, KEY_URL, profile),
            [
                str(EDGE),
                f"--app={KEY_URL}",
                f"--user-data-dir={profile}",
                "--no-first-run",
                "--no-default-browser-check",
            ],
        )

    def test_a_job_that_forbids_leaving_it_still_gets_a_window(self):
        calls = []

        def popen(command, **kwargs):
            calls.append(kwargs["creationflags"])
            if kwargs["creationflags"]:
                raise PermissionError("no breakaway")
            return "child"

        with (
            patch.object(
                app_window.subprocess,
                "CREATE_BREAKAWAY_FROM_JOB",
                0x01000000,
                create=True,
            ),
            patch.object(app_window.subprocess, "Popen", side_effect=popen),
        ):
            self.assertEqual(app_window.start_detached(["edge"]), "child")
        self.assertEqual(calls, [0x01000000, 0])

    def test_the_browser_runs_in_its_own_folder_not_in_the_program_folder(self):
        with patch.object(app_window.subprocess, "Popen") as popen:
            app_window.start_detached([str(EDGE), "--app=x"])
        self.assertEqual(popen.call_args.kwargs["cwd"], EDGE.parent)


class ChoiceTest(SimpleTestCase):
    def choose(self, platform, browser=EDGE, tab=False, main=None, webkit=True):
        return app_window.choose_opener(
            Choice(
                platform,
                tab,
                main,
                Path("data"),
                find=lambda name: browser,
                webkit=lambda: webkit,
            )
        )

    def test_windows_gets_an_app_window(self):
        opener = self.choose("win32")
        self.assertIsInstance(opener, ChromiumWindow)
        self.assertEqual(opener.browser, EDGE)
        self.assertEqual(opener.profile, Path("data") / "app-window")

    def test_windows_without_chromium_gets_a_tab(self):
        self.assertIsInstance(self.choose("win32", browser=None), BrowserTab)

    def test_the_tab_when_asked(self):
        self.assertIsInstance(self.choose("win32", tab=True), BrowserTab)
        self.assertIsInstance(
            self.choose("darwin", tab=True, main=MagicMock()), BrowserTab
        )

    def test_linux_keeps_the_tab(self):
        self.assertIsInstance(self.choose("linux"), BrowserTab)

    def test_the_mac_gets_its_own_window_with_chromium_behind_it(self):
        opener = self.choose("darwin", main=MagicMock())
        self.assertIsInstance(opener, MacWindow)
        self.assertIsInstance(opener.fallback, ChromiumWindow)

    def test_the_mac_without_webkit_or_menu_bar_gets_chromium(self):
        self.assertIsInstance(
            self.choose("darwin", main=MagicMock(), webkit=False), ChromiumWindow
        )
        self.assertIsInstance(self.choose("darwin"), ChromiumWindow)

    def test_a_startup_without_a_data_folder_opens_tabs(self):
        window = AppWindow()
        with patch("webbrowser.open", return_value=True) as browser:
            self.assertTrue(window.show(KEY_URL))
            self.assertTrue(window.load(KEY_URL))
        self.assertEqual(browser.call_count, 2)

    def test_another_instance_on_the_mac_opens_a_tab(self):
        window = AppWindow(Path("data"), browser_tab=False, platform="darwin")
        with patch("webbrowser.open", return_value=True) as browser:
            window.show_for_other(KEY_URL, lambda: True)
        browser.assert_called_once_with(KEY_URL)


class FakeChild:
    def __init__(self, code=None, pid=4321):
        self.code = code
        self.pid = pid

    def wait(self, timeout):
        if self.code is None:
            raise subprocess.TimeoutExpired("edge", timeout)
        return self.code


class SlowChild(FakeChild):
    def wait(self, timeout):
        time.sleep(0.3)
        return super().wait(timeout)


class ChromiumWindowTest(SimpleTestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(folder.cleanup)
        self.data = Path(folder.name)
        self.fallback = MagicMock(return_value=True)
        self.window = ChromiumWindow(EDGE, self.data, self.fallback)
        self.processes = {}

    def own_command(self):
        return app_window.chromium_arguments(EDGE, APP_URL, self.data / "app-window")

    def add_process(self, pid, command=None, started=1000.0):
        process = MagicMock()
        process.pid = pid
        process.create_time.return_value = started
        process.cmdline.return_value = command or self.own_command()
        self.processes[pid] = process
        return process

    def find_process(self, pid):
        if pid not in self.processes:
            raise psutil.NoSuchProcess(pid)
        return self.processes[pid]

    def processes_patched(self):
        return patch.object(app_window.psutil, "Process", side_effect=self.find_process)

    def records(self):
        return app_window.read_records(self.data / app_window.RECORD_NAME)

    def note(self, *pids):
        app_window.write_records(
            self.data / app_window.RECORD_NAME,
            [Record(pid, self.processes[pid].create_time()) for pid in pids],
        )

    def launch(self, child):
        self.add_process(child.pid)
        with (
            patch.object(app_window, "start_detached", return_value=child) as start,
            self.processes_patched(),
            patch.object(app_window.threading, "Thread"),
        ):
            self.assertTrue(self.window.load(KEY_URL))
            noted = self.records()
            if child.code is not None:
                del self.processes[child.pid]
            self.window.settle(child, KEY_URL)
        return start, noted

    def test_a_started_window_is_noted_at_once_and_kept(self):
        start, noted = self.launch(FakeChild(None))
        self.assertEqual(
            start.call_args.args[0],
            app_window.chromium_arguments(EDGE, KEY_URL, self.data / "app-window"),
        )
        self.assertEqual(noted, [Record(4321, 1000.0)])
        self.assertEqual(self.records(), [Record(4321, 1000.0)])
        self.fallback.assert_not_called()

    def test_a_window_handed_to_the_running_one_is_forgotten(self):
        self.add_process(1111)
        self.note(1111)
        _, noted = self.launch(FakeChild(0))
        self.assertEqual(noted, [Record(1111, 1000.0), Record(4321, 1000.0)])
        self.assertEqual(self.records(), [Record(1111, 1000.0)])
        self.fallback.assert_not_called()

    def test_a_browser_that_fails_falls_back_to_a_tab(self):
        self.launch(FakeChild(21))
        self.fallback.assert_called_once_with(KEY_URL)
        self.assertEqual(self.records(), [])

    def test_a_browser_that_does_not_start_falls_back_to_a_tab(self):
        with patch.object(
            app_window, "start_detached", side_effect=FileNotFoundError()
        ):
            self.assertTrue(self.window.load(KEY_URL))
        self.fallback.assert_called_once_with(KEY_URL)

    def test_open_brings_the_window_to_the_front(self):
        self.add_process(4321)
        self.note(4321)
        with (
            self.processes_patched(),
            patch.object(app_window, "bring_to_front", return_value=True) as front,
            patch.object(app_window, "start_detached") as start,
        ):
            self.assertTrue(self.window.show(KEY_URL))
        front.assert_called_once_with(4321)
        start.assert_not_called()

    def test_open_without_a_window_starts_one(self):
        self.add_process(4321)
        self.note(4321)
        with (
            self.processes_patched(),
            patch.object(app_window, "bring_to_front", return_value=False),
            patch.object(
                app_window, "start_detached", return_value=FakeChild(0, pid=4322)
            ) as start,
            patch.object(app_window.threading, "Thread"),
        ):
            self.window.show(KEY_URL)
        start.assert_called_once()

    def test_quit_ends_every_window_it_started(self):
        first, second = self.add_process(4321), self.add_process(4322)
        self.note(4321, 4322)
        with (
            self.processes_patched(),
            patch.object(app_window, "ask_to_close") as ask,
            patch.object(app_window.sys, "platform", "win32"),
        ):
            self.window.close()
        self.assertEqual([call.args[0] for call in ask.call_args_list], [4321, 4322])
        first.wait.assert_called_once_with(app_window.CLOSE_SECONDS)
        second.kill.assert_not_called()
        self.assertEqual(self.records(), [])

    def test_quit_kills_a_window_that_does_not_close(self):
        process = self.add_process(4321)
        process.wait.side_effect = [psutil.TimeoutExpired(5), None]
        self.note(4321)
        with (
            self.processes_patched(),
            patch.object(app_window.sys, "platform", "darwin"),
        ):
            self.window.close()
        process.terminate.assert_called_once_with()
        process.kill.assert_called_once_with()

    def test_quit_leaves_a_process_that_took_the_number(self):
        for process in (
            self.add_process(4321, ["msedge.exe", "--user-data-dir=C:/Users/u/Edge"]),
            self.add_process(4322, started=2000.0),
        ):
            app_window.write_records(
                self.data / app_window.RECORD_NAME, [Record(process.pid, 1000.0)]
            )
            with (
                self.subTest(pid=process.pid),
                self.processes_patched(),
                patch.object(app_window, "ask_to_close") as ask,
            ):
                self.window.close()
            ask.assert_not_called()
            process.terminate.assert_not_called()
            process.kill.assert_not_called()

    def test_nothing_opens_after_quit(self):
        with self.processes_patched():
            self.window.close()
        with patch.object(app_window, "start_detached") as start:
            self.assertFalse(self.window.load(KEY_URL))
        start.assert_not_called()

    def test_a_second_start_ends_its_window_when_the_program_stopped_meanwhile(self):
        self.add_process(1111)
        self.note(1111)
        child = FakeChild(None, pid=4321)
        self.add_process(4321)
        with (
            patch.object(app_window, "start_detached", return_value=child),
            self.processes_patched(),
            patch.object(app_window.threading, "Thread"),
            patch.object(app_window, "bring_to_front", return_value=False),
            patch.object(app_window, "ask_to_close") as ask,
            patch.object(app_window.sys, "platform", "win32"),
        ):
            self.window.load(KEY_URL)
            self.window.end_launched()
        self.assertEqual([call.args[0] for call in ask.call_args_list], [4321])
        self.assertEqual(self.records(), [Record(1111, 1000.0)])

    def test_quit_ends_a_window_this_program_never_opened(self):
        self.add_process(4321)
        self.note(4321)
        for browser_tab in (False, True):
            program = AppWindow(self.data, browser_tab=browser_tab, platform="win32")
            with (
                self.subTest(browser_tab=browser_tab),
                self.processes_patched(),
                patch.object(app_window, "ask_to_close") as ask,
                patch.object(app_window.sys, "platform", "win32"),
            ):
                program.close()
            self.assertEqual([call.args[0] for call in ask.call_args_list], [4321])
            self.assertEqual(self.records(), [])
            self.note(4321)
        with patch.object(app_window, "start_detached") as start:
            self.assertFalse(program.load(KEY_URL))
        start.assert_not_called()

    def test_a_second_start_waits_for_its_window_before_it_exits(self):
        self.add_process(4321)
        program = AppWindow(self.data, browser_tab=False, platform="win32")
        with (
            patch.object(app_window, "chromium_or_tab", return_value=self.window),
            patch.object(app_window, "start_detached", return_value=SlowChild(21)),
            self.processes_patched(),
        ):
            program.show_for_other(KEY_URL, lambda: True)
        self.fallback.assert_called_once_with(KEY_URL)

    def test_quit_without_a_window_does_nothing(self):
        (self.data / app_window.RECORD_NAME).write_text("not json")
        with self.processes_patched() as process:
            self.window.close()
        process.assert_not_called()


class ImmediateThread:
    def submit(self, task):
        task()


class FakeScreen:
    def __init__(self, controller):
        self.controller = controller
        self.loaded = []
        self.url = None
        self.regular = []
        self.fronts = 0

    def open(self, url):
        self.loaded.append(url)
        self.url = url

    def load(self, url):
        self.open(url)

    def shown_url(self):
        return self.url

    def front(self):
        self.fronts += 1

    def close(self):
        self.url = None
        self.controller.closed()

    def set_regular(self, regular):
        self.regular.append(regular)


class MacWindowTest(SimpleTestCase):
    def setUp(self):
        self.fallback = MagicMock()
        self.screens = []
        self.window = MacWindow(ImmediateThread(), self.fallback, self.make_screen)

    def make_screen(self, controller):
        screen = FakeScreen(controller)
        self.screens.append(screen)
        return screen

    def test_the_first_open_shows_one_window_in_the_dock(self):
        self.window.show(KEY_URL)
        (screen,) = self.screens
        self.assertEqual(screen.loaded, [KEY_URL])
        self.assertEqual(screen.regular, [True])
        self.assertEqual(screen.fronts, 1)

    def test_open_again_shows_the_same_window_without_reloading(self):
        self.window.show(KEY_URL)
        self.screens[0].url = APP_URL + "photos"
        self.window.show("http://127.0.0.1:8000/#open=2.x.y")
        (screen,) = self.screens
        self.assertEqual(screen.loaded, [KEY_URL])
        self.assertEqual(screen.fronts, 2)

    def test_a_signed_out_window_takes_the_new_key(self):
        self.window.show(KEY_URL)
        self.screens[0].url = APP_URL + "login"
        self.window.show("http://127.0.0.1:8000/#open=2.x.y")
        self.assertEqual(
            self.screens[0].loaded[-1], "http://127.0.0.1:8000/#open=2.x.y"
        )

    def test_a_window_the_web_app_asked_for_always_loads(self):
        self.window.show(KEY_URL)
        self.screens[0].url = APP_URL + "photos"
        self.window.load(APP_URL + "#password=t")
        self.assertEqual(self.screens[0].loaded[-1], APP_URL + "#password=t")

    def test_closing_the_window_leaves_the_dock_and_open_brings_it_back(self):
        self.window.show(KEY_URL)
        self.screens[0].close()
        self.assertFalse(self.window.is_open)
        self.window.show(KEY_URL)
        (screen,) = self.screens
        self.assertEqual(screen.regular, [True, False, True])
        self.assertEqual(screen.loaded, [KEY_URL, KEY_URL])

    def test_quit_closes_the_window_and_nothing_opens_after_it(self):
        self.window.show(KEY_URL)
        self.window.close()
        self.window.show(KEY_URL)
        (screen,) = self.screens
        self.assertFalse(self.window.is_open)
        self.assertEqual(screen.regular, [True, False])
        self.fallback.close.assert_called_once_with()

    def test_a_window_that_cannot_be_made_hands_over_to_the_fallback(self):
        done = threading.Event()
        self.fallback.load.side_effect = lambda url: done.set()
        window = MacWindow(
            ImmediateThread(), self.fallback, MagicMock(side_effect=ImportError)
        )
        window.show(KEY_URL)
        self.assertTrue(done.wait(5))
        self.fallback.load.assert_called_once_with(KEY_URL)
        self.assertTrue(window.broken)

    def test_a_refused_load_closes_the_window_and_uses_the_fallback(self):
        done = threading.Event()
        self.fallback.load.side_effect = lambda url: done.set()
        self.window.show(KEY_URL)
        self.window.refused(KEY_URL)
        self.assertTrue(done.wait(5))
        self.assertFalse(self.window.is_open)


class MacWindowRulesTest(SimpleTestCase):
    def test_every_completion_handler_has_a_block_signature(self):
        objc = MagicMock()
        macos_window.register_block_arguments(objc)
        calls = objc.registerMetaDataForSelector.call_args_list
        self.assertEqual(len(calls), len(macos_window.BLOCK_ARGUMENTS))
        for (owner, selector, metadata), _ in calls:
            self.assertIn(owner, (b"NSObject", b"WKWebView"))
            self.assertTrue(selector.endswith(b"Handler:"))
            ((place, argument),) = metadata["arguments"].items()
            self.assertEqual(place, selector.count(b":") + 1)
            self.assertEqual(argument["type"], b"@?")
            block = argument["callable"]
            self.assertEqual(block["retval"], {"type": b"v"})
            self.assertEqual(block["arguments"][0], {"type": b"^v"})
        decide = macos_window.block_metadata(b"a:b:decisionHandler:", (b"q",))
        self.assertEqual(
            decide["arguments"][4]["callable"]["arguments"],
            {0: {"type": b"^v"}, 1: {"type": b"q"}},
        )

    def test_a_failing_callback_falls_back_instead_of_ending_the_app(self):
        controller = MacWindow(MagicMock(), MagicMock(), lambda window: MagicMock())
        controller.show(KEY_URL)
        controller.main_thread.submit.call_args.args[0]()
        controller.refused = MagicMock()
        screen = types.SimpleNamespace(controller=controller)

        def broken(handler):
            raise TypeError("cannot call block without a signature")

        with self.assertLogs("librephotos.macos_window", "ERROR"):
            macos_window.CocoaScreen.safely(screen, broken, print)
        controller.refused.assert_called_once_with(KEY_URL)

    def test_what_needs_a_load(self):
        self.assertTrue(macos_window.needs_load(None, KEY_URL))
        self.assertTrue(macos_window.needs_load("about:blank", KEY_URL))
        self.assertTrue(macos_window.needs_load("http://127.0.0.1:8001/", KEY_URL))
        self.assertTrue(macos_window.needs_load(APP_URL + "login?next=/", KEY_URL))
        self.assertFalse(macos_window.needs_load(APP_URL + "people", KEY_URL))

    def test_what_stays_inside(self):
        self.assertTrue(macos_window.stays_inside(APP_URL + "x", APP_URL))
        self.assertTrue(
            macos_window.stays_inside("blob:http://127.0.0.1:8000/1", APP_URL)
        )
        self.assertFalse(
            macos_window.stays_inside("https://docs.librephotos.com/", APP_URL)
        )
        self.assertFalse(macos_window.stays_inside("http://127.0.0.1:9000/", APP_URL))
        self.assertFalse(macos_window.stays_inside(APP_URL, None))

    def test_new_windows(self):
        target = macos_window.new_window_target
        self.assertEqual(target("https://docs.librephotos.com/", APP_URL), "browser")
        self.assertEqual(target(APP_URL + "media/photos/abc", APP_URL), "download")
        self.assertEqual(target("blob:http://127.0.0.1:8000/1", APP_URL), "download")
        self.assertEqual(target(APP_URL + "photo/1", APP_URL), "here")
        self.assertEqual(target("about:blank", APP_URL), "none")

    def test_downloads_get_a_free_name(self):
        with tempfile.TemporaryDirectory() as folder:
            downloads = Path(folder)
            self.assertEqual(
                macos_window.download_path(downloads, "IMG_1.jpg"),
                downloads / "IMG_1.jpg",
            )
            (downloads / "IMG_1.jpg").write_text("x")
            (downloads / "IMG_1 (2).jpg").write_text("x")
            self.assertEqual(
                macos_window.download_path(downloads, "IMG_1.jpg"),
                downloads / "IMG_1 (3).jpg",
            )
            self.assertEqual(
                macos_window.download_path(downloads, "../../etc/passwd"),
                downloads / "passwd",
            )
            self.assertEqual(
                macos_window.download_path(downloads, ".."), downloads / "download"
            )

    def test_every_menu_entry_has_its_text_in_both_languages(self):
        keys = [
            entry.text.key
            for title, entries in macos_window.MAIN_MENU
            for entry in entries
            if entry.text is not None
        ] + [title.key for title, _ in macos_window.MAIN_MENU if title is not None]
        self.assertEqual(len(keys), len(set(keys)))
        for language in ("en", "de"):
            for key in keys:
                with self.subTest(language=language, key=key):
                    self.assertIn(key, app_texts.catalog(language))

    def test_the_window_keys(self):
        entries = {
            entry.action: entry
            for _, entries in macos_window.MAIN_MENU
            for entry in entries
        }
        self.assertEqual(entries["terminate:"].key, "q")
        self.assertEqual(entries["performClose:"].key, "w")
        self.assertEqual(entries["copy:"].key, "c")
        self.assertEqual(entries["paste:"].key, "v")
        self.assertTrue(entries["toggleFullScreen:"].control)


class MacPasswordsTest(SimpleTestCase):
    def setUp(self):
        self.later = []
        helper = types.ModuleType("PyObjCTools.AppHelper")
        helper.callLater = lambda delay, *task: self.later.append(task)
        tools = types.ModuleType("PyObjCTools")
        tools.AppHelper = helper
        patcher = patch.dict(
            sys.modules, {"PyObjCTools": tools, "PyObjCTools.AppHelper": helper}
        )
        patcher.start()
        self.addCleanup(patcher.stop)
        self.screen = macos_window.CocoaScreen.__new__(macos_window.CocoaScreen)
        self.screen.controller = MacWindow(MagicMock(), MagicMock(), MagicMock())
        self.screen.controller.home = KEY_URL
        self.screen.passwords_due = False
        self.screen.appkit = MagicMock()
        self.screen.web_view = MagicMock()
        self.show(APP_URL + "login")
        self.screen.window = MagicMock()
        self.screen.window.firstResponder.return_value = self.screen.web_view
        self.application = (
            self.screen.appkit.NSApplication.sharedApplication.return_value
        )

    def show(self, url):
        address = self.screen.web_view.URL.return_value
        address.absoluteString.return_value = url

    def press_the_key(self, main_frame=True):
        message = MagicMock()
        message.frameInfo.return_value.isMainFrame.return_value = main_frame
        self.screen.quietly(self.screen.passwords_wanted, message)

    def run_later(self):
        while self.later:
            task, *arguments = self.later.pop(0)
            task(*arguments)

    def test_the_key_opens_the_passwords_list_once(self):
        self.press_the_key()
        self.press_the_key()
        self.application.sendAction_to_from_.assert_not_called()
        self.run_later()
        self.application.sendAction_to_from_.assert_called_once_with(
            macos_window.PASSWORDS_COMMAND, self.application, None
        )
        self.press_the_key()
        self.run_later()
        self.assertEqual(self.application.sendAction_to_from_.call_count, 2)

    def test_nothing_opens_once_the_window_moved_on(self):
        for name, change in {
            "another app": lambda: self.application.isActive.configure_mock(
                return_value=False
            ),
            "another window": lambda: self.screen.window.isKeyWindow.configure_mock(
                return_value=False
            ),
            "another view": lambda: self.screen.window.firstResponder.configure_mock(
                return_value=MagicMock()
            ),
            "another website": lambda: self.show("http://127.0.0.1:9000/login"),
        }.items():
            with self.subTest(name):
                self.setUp()
                self.press_the_key()
                change()
                self.run_later()
                self.application.sendAction_to_from_.assert_not_called()

    def test_a_frame_in_the_page_cannot_ask(self):
        self.press_the_key(main_frame=False)
        self.assertEqual(self.later, [])

    def test_a_failure_leaves_the_window_open(self):
        self.application.sendAction_to_from_.side_effect = ValueError
        self.press_the_key()
        with self.assertLogs("librephotos.macos_window", "ERROR"):
            self.run_later()
        self.assertFalse(self.screen.controller.broken)
        self.assertFalse(self.screen.passwords_due)


class TrayOpenInBrowserTest(SimpleTestCase):
    def test_open_in_browser_sits_under_open_and_calls_back(self):
        opened = MagicMock()
        tray = make_tray(self, on_open_in_browser=opened)
        item = menu_item(tray, tray_module.MENU_OPEN_IN_BROWSER)
        self.assertTrue(item.visible)
        item.action(None, None)
        opened.assert_called_once_with()
        texts = [
            item.text for item in tray.icon.menu if item and isinstance(item.text, str)
        ]
        self.assertEqual(texts[:2], ["Open my photos", "Open in browser"])

    def test_without_a_callback_it_is_hidden(self):
        tray = make_tray(self)
        self.assertFalse(menu_item(tray, tray_module.MENU_OPEN_IN_BROWSER).visible)


class StartupWindowTest(SimpleTestCase):
    def startup(self):
        startup = standalone.Startup()
        startup.window = MagicMock()
        startup.url = APP_URL
        startup.lock = MagicMock()
        return startup

    def test_a_second_start_never_closes_the_window_it_opened(self):
        startup = self.startup()
        startup.lock = None
        startup.stopped()
        startup.close()
        startup.quit()
        startup.window.close.assert_not_called()

    def test_open_shows_the_window_and_open_in_browser_a_tab(self):
        startup = self.startup()
        startup._open_browser(APP_URL)
        startup._open_tab(APP_URL)
        startup.window.show.assert_called_once_with(APP_URL)
        startup.window.show_tab.assert_called_once_with(APP_URL)

    def test_the_web_app_asks_for_a_new_window(self):
        startup = self.startup()
        startup.open_window(APP_URL)
        startup.window.load.assert_called_once_with(APP_URL)

    def test_quit_closes_the_window_once(self):
        startup = self.startup()
        startup.quit()
        startup.quit()
        for thread in threading.enumerate():
            if thread.name == "close-window":
                thread.join(5)
        startup.window.close.assert_called_once_with()

    def test_the_end_of_a_quit_closes_the_window_again(self):
        startup = self.startup()
        startup._cancelled.set()
        startup.close()
        startup.window.close.assert_called_once_with()

    def test_a_server_that_stops_by_itself_closes_the_window(self):
        startup = self.startup()
        args = standalone.parse_args(["run"])
        with patch.object(standalone, "run_server"):
            standalone.run_app(args, startup)
        startup.window.close.assert_called_once_with()

    def test_a_failed_start_keeps_the_window_with_its_page(self):
        startup = self.startup()
        startup.close()
        startup.window.close.assert_not_called()

    def test_a_second_start_hands_its_check_to_the_window(self):
        startup = self.startup()
        with (
            patch.object(standalone.instance_lock, "acquire", return_value=None),
            patch.object(standalone.instance_lock, "holder_url", return_value=APP_URL),
            patch.object(standalone, "_already_running", return_value=True) as check,
            patch.object(
                standalone.open_key, "key_of_running_program", return_value=None
            ),
        ):
            standalone._wait_for_other_instance("data", True, False, startup)
            url, running = startup.window.show_for_other.call_args.args
            check.reset_mock()
            self.assertTrue(running())
        self.assertEqual(url, APP_URL)
        check.assert_called_once_with(APP_URL)

    def test_a_restart_to_update_keeps_the_window(self):
        startup = self.startup()
        startup.handed_over = True
        startup.quit()
        startup.window.close.assert_not_called()

    def test_main_gives_the_run_its_window(self):
        with (
            patch.object(standalone, "prepare_environment", return_value="D:/LP"),
            patch.object(standalone, "forward_to_installed", return_value=False),
            patch.object(standalone, "run_app") as run_app,
            patch.object(standalone, "start_again_if_asked"),
            patch.object(standalone.sys, "platform", "win32"),
        ):
            standalone.main(["run", "--browser-tab"])
        startup = run_app.call_args.args[1]
        self.assertEqual(startup.window.data_dir, Path("D:/LP"))
        self.assertTrue(startup.window.browser_tab)
