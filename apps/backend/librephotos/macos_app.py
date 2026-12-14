from __future__ import annotations

import logging
import os
import signal
import subprocess
import sys
import threading
from collections import deque
from collections.abc import Callable
from pathlib import Path
from typing import TYPE_CHECKING

from librephotos import release_layout
from librephotos.app_texts import Text

if TYPE_CHECKING:
    from types import FrameType

logger = logging.getLogger(__name__)

OSASCRIPT = "/usr/bin/osascript"
OPEN = "/usr/bin/open"
APP_TITLE = "LibrePhotos"
CONFIRM_BUTTON = Text("button.restart")
CANCEL_BUTTON = Text("button.cancel")
EJECT_SCRIPT = (
    'n=0; while kill -0 "$1" 2>/dev/null && [ $n -lt 60 ]; do sleep 1; n=$((n+1)); done; '
    'for n in 1 2 3 4 5; do /usr/bin/hdiutil detach "$2" && exit 0; sleep 2; done'
)
SERVE_POLL_SECONDS = 0.2
TERMINATE_WAIT_SECONDS = 60.0
APPLICATION_SHOULD_TERMINATE = "applicationShouldTerminate_"
APPLICATION_SHOULD_HANDLE_REOPEN = "applicationShouldHandleReopen_hasVisibleWindows_"

Task = Callable[[], None]


def applescript_text(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def alert_script(message: str, title: str = APP_TITLE) -> str:
    return (
        f"display alert {applescript_text(title)} "
        f"message {applescript_text(message)} as critical"
    )


def confirm_script(title: str, text: str) -> str:
    confirm_button = applescript_text(CONFIRM_BUTTON.shown)
    cancel_button = applescript_text(CANCEL_BUTTON.shown)
    return (
        f"display dialog {applescript_text(text)} "
        f"with title {applescript_text(title)} "
        f"buttons {{{cancel_button}, {confirm_button}}} "
        f"default button {confirm_button} cancel button {cancel_button}"
    )


def ask_script(title: str, text: str, yes: str, no: str, icon: str) -> str:
    yes_button, no_button = applescript_text(yes), applescript_text(no)
    return (
        "activate\n"
        f"display dialog {applescript_text(text)} "
        f"with title {applescript_text(title)} "
        f"buttons {{{no_button}, {yes_button}}} "
        f"default button {yes_button} cancel button {no_button} "
        f"with icon POSIX file {applescript_text(icon)}"
    )


def launched_by_launch_services(environ: dict[str, str] | None = None) -> bool:
    values = os.environ if environ is None else environ
    return values.get("__CFBundleIdentifier") == release_layout.BUNDLE_ID


def notification_script(title: str, message: str) -> str:
    return (
        f"display notification {applescript_text(message)} "
        f"with title {applescript_text(title)}"
    )


def _osascript(script: str) -> None:
    try:
        subprocess.Popen([OSASCRIPT, "-e", script])
    except OSError:
        logger.warning("osascript could not show a message")


def alert(message: str) -> None:
    _osascript(alert_script(message))


def notify(title: str, message: str) -> None:
    _osascript(notification_script(title, message))


def _chose_default(script: str) -> bool:
    completed = subprocess.run(
        [OSASCRIPT, "-e", script], capture_output=True, check=False
    )
    return completed.returncode == 0


def confirm(title: str, text: str) -> bool:
    return _chose_default(confirm_script(title, text))


def ask(title: str, text: str, yes: str, no: str, icon: str) -> bool:
    return _chose_default(ask_script(title, text, yes, no, icon))


def open_path(path: str) -> None:
    subprocess.Popen([OPEN, path])


def eject_after_exit(image: Path) -> None:
    subprocess.Popen(
        ["/bin/sh", "-c", EJECT_SCRIPT, "sh", str(os.getpid()), str(image)],
        cwd="/",
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )


class MainThread:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._pending: deque[Task] = deque()
        self._wake = threading.Event()
        self._appkit = False
        self.finished = threading.Event()

    def submit(self, task: Task) -> None:
        with self._lock:
            if not self._appkit:
                self._pending.append(task)
                self._wake.set()
                return
        _call_after(task)

    def call[T](self, task: Callable[[], T]) -> T:
        if threading.current_thread() is threading.main_thread():
            return task()
        results: list[T] = []
        done = threading.Event()

        def run() -> None:
            try:
                results.append(task())
            finally:
                done.set()

        self.submit(run)
        done.wait()
        if not results:
            raise RuntimeError("a menu bar task failed on the main thread")
        return results[0]

    def _take_pending(self) -> list[Task]:
        with self._lock:
            tasks = list(self._pending)
            self._pending.clear()
            self._wake.clear()
        return tasks

    def serve(self) -> None:
        while not self.finished.is_set():
            self._wake.wait(SERVE_POLL_SECONDS)
            for task in self._take_pending():
                try:
                    task()
                except Exception:
                    logger.exception("A menu bar task failed")

    def enter_appkit(self) -> None:
        with self._lock:
            self._appkit = True
            tasks = list(self._pending)
            self._pending.clear()
        for task in tasks:
            _call_after(task)

    def leave_appkit(self) -> None:
        with self._lock:
            self._appkit = False

    def finish(self) -> None:
        self.finished.set()
        self._wake.set()


def _call_after(task: Task) -> None:
    from PyObjCTools import AppHelper

    AppHelper.callAfter(task)


class Termination:
    def __init__(self, on_quit: Task, finished: threading.Event) -> None:
        self.on_quit = on_quit
        self.finished = finished
        self.requested = False

    def request(self) -> bool:
        if self.requested:
            return False
        self.requested = True
        self.on_quit()
        return True

    def reply_when_finished(self, reply: Task) -> None:
        self.finished.wait(TERMINATE_WAIT_SECONDS)
        _call_after(reply)


def install_app_handlers(termination: Termination, on_reopen: Task) -> None:
    import AppKit
    import Foundation

    def should_terminate(delegate: object, sender: object) -> int:
        if not termination.request():
            return int(AppKit.NSTerminateNow)
        application = AppKit.NSApplication.sharedApplication()
        threading.Thread(
            target=termination.reply_when_finished,
            args=(lambda: application.replyToApplicationShouldTerminate_(True),),
            daemon=True,
            name="terminate",
        ).start()
        return int(AppKit.NSTerminateLater)

    def should_handle_reopen(
        delegate: object, sender: object, has_visible_windows: bool
    ) -> bool:
        on_reopen()
        return False

    delegate_class = type(Foundation.NSObject)(
        "LibrePhotosAppDelegate",
        (Foundation.NSObject,),
        {
            APPLICATION_SHOULD_TERMINATE: should_terminate,
            APPLICATION_SHOULD_HANDLE_REOPEN: should_handle_reopen,
        },
    )
    delegate = delegate_class.alloc().init()
    application = AppKit.NSApplication.sharedApplication()
    application.setDelegate_(delegate)
    application.setActivationPolicy_(AppKit.NSApplicationActivationPolicyAccessory)
    _delegates.append(delegate)


_delegates: list[object] = []


def end_process(code: int) -> None:
    logging.shutdown()
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.flush()
        except OSError, ValueError:
            continue
    os._exit(code)


QUIT_SIGNALS = (signal.SIGTERM, signal.SIGINT)


def leave_to_the_relay(signum: int, frame: FrameType | None) -> None:
    return


def quit_on_signal(on_quit: Task) -> threading.Thread:
    read_end, write_end = os.pipe()
    os.set_blocking(write_end, False)
    signal.set_wakeup_fd(write_end, warn_on_full_buffer=False)
    relay = threading.Thread(
        target=relay_signals, args=(read_end, on_quit), daemon=True, name="signals"
    )
    relay.start()
    for number in QUIT_SIGNALS:
        signal.signal(number, leave_to_the_relay)
    return relay


def relay_signals(read_end: int, on_quit: Task) -> None:
    while True:
        received = os.read(read_end, 64)
        if not received:
            return
        if any(number in QUIT_SIGNALS for number in received):
            on_quit()
