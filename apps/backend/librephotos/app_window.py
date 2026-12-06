from __future__ import annotations

import importlib.util
import json
import logging
import subprocess
import sys
import threading
import time
import webbrowser
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, Protocol

import psutil

from librephotos.env import env_str

if TYPE_CHECKING:
    from librephotos.macos_app import MainThread

logger = logging.getLogger(__name__)

OPEN_IN_ENV = "LIBREPHOTOS_OPEN_IN"
OPEN_IN_BROWSER = "browser"
PROFILE_NAME = "app-window"
RECORD_NAME = "app-window.json"
CHROMIUM_SWITCHES = ("--no-first-run", "--no-default-browser-check")
HANDOVER_SECONDS = 5.0
CLOSE_SECONDS = 5.0
STARTED_SLACK_SECONDS = 1.0
APP_PATHS_KEY = "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\"
WINDOWS_BROWSERS = (
    ("msedge.exe", Path("Microsoft", "Edge", "Application", "msedge.exe")),
    ("chrome.exe", Path("Google", "Chrome", "Application", "chrome.exe")),
    ("brave.exe", Path("BraveSoftware", "Brave-Browser", "Application", "brave.exe")),
)
MACOS_BROWSERS = (
    Path("Microsoft Edge.app", "Contents", "MacOS", "Microsoft Edge"),
    Path("Google Chrome.app", "Contents", "MacOS", "Google Chrome"),
    Path("Brave Browser.app", "Contents", "MacOS", "Brave Browser"),
)


def wants_browser_tab(flag: bool) -> bool:
    return flag or env_str(OPEN_IN_ENV).strip().lower() == OPEN_IN_BROWSER


def open_tab(url: str) -> bool:
    return webbrowser.open(url)


class Opener(Protocol):
    def show(self, url: str) -> bool: ...

    def load(self, url: str) -> bool: ...

    def close(self) -> None: ...


class BrowserTab:
    def show(self, url: str) -> bool:
        return open_tab(url)

    def load(self, url: str) -> bool:
        return open_tab(url)

    def close(self) -> None:
        return None


def read_app_path(executable: str) -> str | None:
    if sys.platform != "win32":
        return None
    import winreg

    for root in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        try:
            with winreg.OpenKey(root, APP_PATHS_KEY + executable) as key:
                value, _ = winreg.QueryValueEx(key, "")
        except OSError:
            continue
        if isinstance(value, str) and value.strip('" '):
            return value.strip('" ')
    return None


def _is_file(path: Path) -> bool:
    return path.is_file()


@dataclass(frozen=True)
class BrowserLookup:
    platform: str
    folders: Sequence[Path]
    app_path: Callable[[str], str | None] = read_app_path
    is_file: Callable[[Path], bool] = _is_file

    def candidates(self) -> Iterator[Path]:
        if self.platform == "win32":
            for executable, relative in WINDOWS_BROWSERS:
                registered = self.app_path(executable)
                if registered:
                    yield Path(registered)
                yield from (folder / relative for folder in self.folders)
        elif self.platform == "darwin":
            for relative in MACOS_BROWSERS:
                yield from (folder / relative for folder in self.folders)

    def find(self) -> Path | None:
        return next((path for path in self.candidates() if self.is_file(path)), None)


def browser_folders(platform: str) -> list[Path]:
    if platform == "win32":
        found = (
            env_str("ProgramFiles(x86)"),
            env_str("ProgramFiles"),
            env_str("LOCALAPPDATA"),
        )
        return [Path(value) for value in found if value]
    if platform == "darwin":
        return [Path("/Applications"), Path.home() / "Applications"]
    return []


def find_browser(platform: str) -> Path | None:
    return BrowserLookup(platform, browser_folders(platform)).find()


def chromium_arguments(browser: Path, url: str, profile: Path) -> list[str]:
    return [
        str(browser),
        f"--app={url}",
        f"--user-data-dir={profile}",
        *CHROMIUM_SWITCHES,
    ]


def start_detached(command: Sequence[str]) -> subprocess.Popen[bytes]:
    breakaway = getattr(subprocess, "CREATE_BREAKAWAY_FROM_JOB", 0)
    for flags in dict.fromkeys((breakaway, 0)):
        try:
            return subprocess.Popen(
                list(command),
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=flags,
                start_new_session=sys.platform != "win32",
                cwd=Path(command[0]).parent,
            )
        except OSError:
            if flags == 0:
                raise
    raise OSError("the app window did not start")


@dataclass(frozen=True)
class Record:
    pid: int
    started: float


def read_records(path: Path) -> list[Record]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return [Record(int(item["pid"]), float(item["started"])) for item in data]
    except OSError, ValueError, KeyError, TypeError:
        return []


def write_records(path: Path, records: Sequence[Record]) -> None:
    if not records:
        path.unlink(missing_ok=True)
        return
    partial = path.with_name(f"{path.name}.partial")
    partial.write_text(
        json.dumps([{"pid": item.pid, "started": item.started} for item in records]),
        encoding="utf-8",
    )
    partial.replace(path)


def is_app_window(process: psutil.Process, record: Record, profile: Path) -> bool:
    try:
        started = process.create_time()
        command = process.cmdline()
    except psutil.Error:
        return False
    return (
        abs(started - record.started) <= STARTED_SLACK_SECONDS
        and f"--user-data-dir={profile}" in command
    )


def _top_level_windows(pid: int) -> list[int]:
    if sys.platform != "win32":
        return []
    import ctypes
    from ctypes import wintypes

    user32 = ctypes.WinDLL("user32", use_last_error=True)
    found: list[int] = []
    enum_proc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def visit(hwnd: int, _: int) -> bool:
        owner = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(owner))
        if owner.value == pid and user32.IsWindowVisible(hwnd):
            found.append(hwnd)
        return True

    user32.EnumWindows(enum_proc(visit), 0)
    return found


def bring_to_front(pid: int) -> bool:
    if sys.platform != "win32":
        return False
    import ctypes

    windows = _top_level_windows(pid)
    if not windows:
        return False
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    restore = 9
    for hwnd in windows:
        if user32.IsIconic(hwnd):
            user32.ShowWindow(hwnd, restore)
    user32.SetForegroundWindow(windows[0])
    return True


def ask_to_close(pid: int) -> None:
    if sys.platform != "win32":
        return
    import ctypes

    user32 = ctypes.WinDLL("user32", use_last_error=True)
    close_message = 0x0010
    for hwnd in _top_level_windows(pid):
        user32.PostMessageW(hwnd, close_message, 0, 0)


@dataclass
class ChromiumWindow:
    browser: Path
    data_dir: Path
    fallback: Callable[[str], bool] = open_tab
    closed: bool = False
    launched: list[int] = field(default_factory=list)
    settling: list[threading.Thread] = field(default_factory=list, repr=False)
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    @classmethod
    def noted(cls, data_dir: Path) -> ChromiumWindow:
        return cls(Path(), data_dir)

    @property
    def profile(self) -> Path:
        return self.data_dir / PROFILE_NAME

    @property
    def record_path(self) -> Path:
        return self.data_dir / RECORD_NAME

    def started_windows(self) -> list[tuple[Record, psutil.Process]]:
        found = []
        for record in read_records(self.record_path):
            try:
                process = psutil.Process(record.pid)
            except psutil.Error:
                continue
            if is_app_window(process, record, self.profile):
                found.append((record, process))
        return found

    def show(self, url: str) -> bool:
        for _, process in self.started_windows():
            if bring_to_front(process.pid):
                return True
        return self.load(url)

    def load(self, url: str) -> bool:
        with self._lock:
            if self.closed:
                return False
            try:
                child = start_detached(
                    chromium_arguments(self.browser, url, self.profile)
                )
            except OSError as error:
                logger.warning(
                    "The app window did not start (%s): opening a tab", error
                )
                return self.fallback(url)
            self.remember(child.pid)
            self.launched.append(child.pid)
        settling = threading.Thread(
            target=self.settle, args=(child, url), daemon=True, name="app-window"
        )
        self.settling.append(settling)
        settling.start()
        return True

    def wait_settled(self, seconds: float) -> None:
        deadline = time.monotonic() + seconds
        for thread in list(self.settling):
            thread.join(max(0.0, deadline - time.monotonic()))

    def remember(self, pid: int) -> None:
        try:
            started = psutil.Process(pid).create_time()
        except psutil.Error:
            return
        kept = [record for record, _ in self.started_windows()]
        try:
            write_records(self.record_path, [*kept, Record(pid, started)])
        except OSError as error:
            logger.warning("Could not note the app window: %s", error)

    def settle(self, child: subprocess.Popen[bytes], url: str) -> None:
        try:
            code = child.wait(HANDOVER_SECONDS)
        except subprocess.TimeoutExpired:
            return
        with self._lock:
            kept = [record for record, _ in self.started_windows()]
            try:
                write_records(self.record_path, kept)
            except OSError as error:
                logger.warning("Could not note the app window: %s", error)
        if code != 0:
            logger.warning(
                "The app window ended at once (exit %s): opening a tab", code
            )
            self.fallback(url)

    def close(self) -> None:
        with self._lock:
            self.closed = True
            for _, process in self.started_windows():
                end_process(process)
            self.record_path.unlink(missing_ok=True)

    def end_launched(self) -> None:
        with self._lock:
            kept = []
            for record, process in self.started_windows():
                if record.pid in self.launched:
                    end_process(process)
                else:
                    kept.append(record)
            self.launched.clear()
            try:
                write_records(self.record_path, kept)
            except OSError as error:
                logger.warning("Could not note the app window: %s", error)


def end_process(process: psutil.Process) -> None:
    try:
        if sys.platform == "win32":
            ask_to_close(process.pid)
        else:
            process.terminate()
        process.wait(CLOSE_SECONDS)
        return
    except psutil.TimeoutExpired:
        pass
    except psutil.Error:
        return
    try:
        process.kill()
        process.wait(CLOSE_SECONDS)
    except psutil.Error:
        return


def webkit_available() -> bool:
    try:
        return importlib.util.find_spec("WebKit") is not None
    except ImportError, ValueError:
        return False


@dataclass(frozen=True)
class Choice:
    platform: str
    browser_tab: bool
    main_thread: MainThread | None
    data_dir: Path | None
    find: Callable[[str], Path | None] = find_browser
    webkit: Callable[[], bool] = webkit_available


def chromium_or_tab(choice: Choice) -> Opener:
    if choice.browser_tab or choice.data_dir is None:
        return BrowserTab()
    if choice.platform not in ("win32", "darwin"):
        return BrowserTab()
    browser = choice.find(choice.platform)
    if browser is None:
        return BrowserTab()
    return ChromiumWindow(browser, choice.data_dir)


def choose_opener(choice: Choice) -> Opener:
    if (
        not choice.browser_tab
        and choice.platform == "darwin"
        and choice.main_thread is not None
        and choice.webkit()
    ):
        from librephotos.macos_window import MacWindow

        return MacWindow(choice.main_thread, chromium_or_tab(choice))
    return chromium_or_tab(choice)


class AppWindow:
    def __init__(
        self,
        data_dir: Path | None = None,
        browser_tab: bool = True,
        platform: str = sys.platform,
    ) -> None:
        self.data_dir = data_dir
        self.browser_tab = browser_tab
        self.platform = platform
        self.main_thread: MainThread | None = None
        self._opener: Opener | None = None
        self._lock = threading.Lock()

    def choice(self, main_thread: MainThread | None) -> Choice:
        return Choice(self.platform, self.browser_tab, main_thread, self.data_dir)

    def opener(self) -> Opener:
        with self._lock:
            if self._opener is None:
                self._opener = choose_opener(self.choice(self.main_thread))
            return self._opener

    def show(self, url: str) -> bool:
        return self.opener().show(url)

    def load(self, url: str) -> bool:
        return self.opener().load(url)

    def show_tab(self, url: str) -> bool:
        return open_tab(url)

    def show_for_other(self, url: str, running: Callable[[], bool]) -> bool:
        if self.platform != "win32":
            return open_tab(url)
        opener = chromium_or_tab(self.choice(None))
        shown = opener.show(url)
        if isinstance(opener, ChromiumWindow):
            opener.wait_settled(HANDOVER_SECONDS + STARTED_SLACK_SECONDS)
            if not running():
                opener.end_launched()
        return shown

    def close(self) -> None:
        with self._lock:
            if self._opener is None:
                self._opener = self._closed_opener()
            opener = self._opener
        opener.close()
        if self.data_dir is not None and not isinstance(opener, ChromiumWindow):
            ChromiumWindow.noted(self.data_dir).close()

    def _closed_opener(self) -> Opener:
        if self.data_dir is None:
            return BrowserTab()
        return ChromiumWindow.noted(self.data_dir)
