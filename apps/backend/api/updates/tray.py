from __future__ import annotations

import functools
import logging
import sys
import threading
import webbrowser
from collections.abc import Callable
from typing import Protocol

from constance import config as site_config
from django.db import close_old_connections

from librephotos.app_texts import Notice, Text, notice

from .check import (
    AVAILABLE,
    DEVELOPMENT,
    FAILED,
    LOCKED,
    NOT_CHECKED,
    OFF,
    SKIPPED,
    UP_TO_DATE,
    UpdateStatus,
    check_for_updates,
    current_version,
    update_status,
)
from .install import (
    BUSY,
    DOWNLOADING,
    MOVE,
    READY,
    RESTARTING,
    Installer,
    InstallError,
    InstallState,
    installer,
    running_job,
)
from .install import FAILED as INSTALL_FAILED
from .stage import EXTRACTING, VERIFYING

logger = logging.getLogger(__name__)

# How often the tray reads the stored result: the daily check runs in the job
# cluster, a site setting may change in the browser.
POLL_SECONDS = 60 * 60

MENU_LABEL = Text("update.menu.available")
MENU_DOWNLOAD = Text("update.menu.download")
MENU_DOWNLOADING = Text("update.menu.downloading")
MENU_DOWNLOADING_UNSIZED = Text("update.menu.downloading_unsized")
MENU_PREPARING = Text("update.menu.preparing")
MENU_RESTART = Text("update.menu.restart")
MENU_RESTARTING = Text("update.menu.restarting")
MENU_MOVE = Text("update.menu.move")
MENU_MOVE_DOWNLOADING = Text("update.menu.move_downloading")
MENU_MOVE_DOWNLOADING_UNSIZED = Text("update.menu.move_downloading_unsized")
MENU_MOVE_PREPARING = Text("update.menu.move_preparing")
MENU_MOVE_RESTART = Text("update.menu.move_restart")
MENU_MOVING = Text("update.menu.moving")
# What choosing the update item does.
OPEN_DOCS, DOWNLOAD, RESTART = "docs", "download", "restart"
START_MOVE = "move"

ON_LINUX = "_linux" if sys.platform == "linux" else ""
NOTICE_AVAILABLE = notice(f"update.notice.available{ON_LINUX}")
NOTICE_DOWNLOADING = notice("update.notice.downloading")
NOTICE_READY = notice(f"update.notice.ready{ON_LINUX}")
NOTICE_MOVE_READY = notice("update.notice.move_ready")
NOTICE_MOVING = notice("update.notice.moving")
NOTICE_MOVE_FAILED = Text("update.failed.move")
NOTICE_FAILED = Text("update.failed.version")
NOTICE_FAILED_UNNAMED = Text("update.failed.unnamed")
CONFIRM_RESTART = notice("update.notice.confirm_restart")
FAILURES = {
    code: Text(f"update.failure.{code}")
    for code in (
        "checksum_mismatch",
        "missing_sha256sums",
        "no_checksum",
        "bad_signature",
        "disk_full",
        "disk_error",
        "folder_in_the_way",
        "restart_failed",
        "already_installed",
        "not_a_release",
    )
}
FAILURE_DEFAULT = Text("update.failure.other")
CHECK_ANSWERS: dict[str, Notice] = {
    UP_TO_DATE: notice("update.check.up_to_date"),
    FAILED: notice("update.check.failed"),
    NOT_CHECKED: notice("update.check.failed"),
    OFF: notice("update.check.off"),
    LOCKED: notice("update.check.locked"),
    DEVELOPMENT: notice("update.check.development"),
}

Action = Callable[[], None]


def _open_page(url: str) -> None:
    webbrowser.open(url)


class UpdateTray(Protocol):
    def set_update(self, label: Text | None, action: Action | None) -> None: ...

    def notify(self, title: Text, message: Text) -> None: ...

    def confirm(self, title: Text, text: Text) -> bool: ...

    def enable_update_check(self, on_check: Callable[[], None]) -> None: ...


def _downloading(install: InstallState, version: str) -> Text:
    total = install["total_bytes"]
    if not total:
        return MENU_DOWNLOADING_UNSIZED.format(version=version)
    percent = min(100, install["received_bytes"] * 100 // total)
    return MENU_DOWNLOADING.format(version=version, percent=percent)


def _move_downloading(install: InstallState) -> Text:
    total = install["total_bytes"]
    if not total:
        return MENU_MOVE_DOWNLOADING_UNSIZED
    percent = min(100, install["received_bytes"] * 100 // total)
    return MENU_MOVE_DOWNLOADING.format(percent=percent)


def _move_entry(install: InstallState) -> tuple[Text | None, str | None]:
    state = install["state"]
    if install["kind"] == MOVE and state == READY:
        return MENU_MOVE_RESTART, RESTART
    if install["kind"] == MOVE and state == DOWNLOADING:
        return _move_downloading(install), None
    if install["kind"] == MOVE and state == RESTARTING:
        return MENU_MOVING, None
    if install["kind"] == MOVE and state in BUSY:
        return MENU_MOVE_PREPARING, None
    if install["move_supported"] and state not in BUSY:
        return MENU_MOVE, START_MOVE
    return None, None


def _moving(install: InstallState) -> bool:
    return install["kind"] == MOVE and (
        install["state"] in BUSY or install["state"] == READY
    )


def _install_entry(install: InstallState, latest: str) -> tuple[Text, str | None]:
    version = install["version"] or latest
    state = install["state"]
    if state == READY:
        return MENU_RESTART.format(version=version), RESTART
    if state == DOWNLOADING:
        return _downloading(install, version), None
    if state in (VERIFYING, EXTRACTING):
        return MENU_PREPARING.format(version=version), None
    if state == RESTARTING:
        return MENU_RESTARTING, None
    return MENU_DOWNLOAD.format(version=latest), DOWNLOAD


def menu_entry(status: UpdateStatus) -> tuple[Text | None, str | None]:
    """The update item's label (None hides it) and what choosing it does:
    OPEN_DOCS, DOWNLOAD, RESTART, or None (greyed out)."""
    latest = status["latest"]
    install = status["install"]
    if _moving(install) or not status["update_available"] or latest is None:
        return _move_entry(install)
    if not status["install"]["supported"]:
        return MENU_LABEL.format(version=latest), OPEN_DOCS
    return _install_entry(status["install"], latest)


def release_to_announce(status: UpdateStatus) -> str | None:
    """The release a notification should announce now: newer, not skipped,
    and not announced before."""
    latest = status["latest"]
    if status["status"] != AVAILABLE or latest is None:
        return None
    if latest == str(site_config.UPDATE_CHECK_NOTIFIED_RELEASE):
        return None
    return latest


def available_notice(version: str) -> Notice:
    title, text = NOTICE_AVAILABLE
    return title.format(version=version), text


def check_answer(status: UpdateStatus) -> Notice:
    """What Check for updates says after asking GitHub."""
    if status["status"] in (AVAILABLE, SKIPPED) and status["latest"] is not None:
        return available_notice(status["latest"])
    title, text = CHECK_ANSWERS.get(status["status"], CHECK_ANSWERS[FAILED])
    return title, text.format(current=status["current"])


def failure_notice(version: str | None, code: str | None) -> Notice:
    title = NOTICE_FAILED.format(version=version) if version else NOTICE_FAILED_UNNAMED
    return title, FAILURES.get(code or "", FAILURE_DEFAULT)


def install_notice(install: InstallState) -> Notice | None:
    """What the end of a download says: ready, or failed and why."""
    version = install["version"]
    if install["kind"] == MOVE and install["state"] == READY:
        return NOTICE_MOVE_READY
    if install["kind"] == MOVE and install["state"] == INSTALL_FAILED:
        return NOTICE_MOVE_FAILED, FAILURES.get(install["error"] or "", FAILURE_DEFAULT)
    if install["state"] == READY:
        title, text = NOTICE_READY
        return title.format(version=version), text.format(version=version)
    if install["state"] == INSTALL_FAILED:
        return failure_notice(version, install["error"])
    return None


class TrayUpdates:
    """Keeps the tray's update item current, announces new releases and
    drives the updater from the menu."""

    def __init__(self, tray: UpdateTray, updater: Installer | None = None) -> None:
        self.tray = tray
        self.updater = updater
        self._lock = threading.Lock()
        self._status: UpdateStatus | None = None
        self._entry: tuple[Text | None, str | None] | None = None
        self._install_state: str | None = None
        if updater is not None:
            updater.subscribe(self._install_changed)

    def _action(self, kind: str | None, status: UpdateStatus) -> Action | None:
        if kind == OPEN_DOCS:
            return functools.partial(_open_page, status["how_to_update_url"])
        if kind == DOWNLOAD and status["latest"] is not None:
            return functools.partial(self.download, status["latest"])
        if kind == START_MOVE:
            return self.move
        return self.restart if kind == RESTART else None

    def _show_menu(self, status: UpdateStatus) -> None:
        """Called with the lock held; the menu changes only when the item does
        (not on every downloaded megabyte)."""
        self._status = status
        entry = menu_entry(status)
        if entry != self._entry:
            self._entry = entry
            self.tray.set_update(entry[0], self._action(entry[1], status))

    def show(self, status: UpdateStatus) -> None:
        """Bring the menu up to date and announce a new release once."""
        with self._lock:
            self._show_menu(status)
            version = release_to_announce(status)
            if version is not None:
                site_config.UPDATE_CHECK_NOTIFIED_RELEASE = version
                self.tray.notify(*available_notice(version))

    def _install_changed(self, install: InstallState) -> None:
        """The updater's listener: progress, and the end of a download."""
        with self._lock:
            if self._status is not None:
                status = self._status.copy()
                status["install"] = install
                self._show_menu(status)
            previous, self._install_state = self._install_state, install["state"]
        ended = install_notice(install) if previous != install["state"] else None
        if ended is not None:
            self.tray.notify(*ended)

    def refresh(self) -> None:
        """Read the stored result (the hourly poll)."""
        try:
            self.show(update_status())
        except Exception:
            logger.exception("Update check: the tray could not read the result")

    def check_now(self) -> None:
        """Check for updates in the tray menu: ask GitHub, then say what it found."""
        try:
            status = check_for_updates()
            version = release_to_announce(status)
            if version is not None:
                # The answer below is that release's announcement.
                site_config.UPDATE_CHECK_NOTIFIED_RELEASE = version
            with self._lock:
                self._show_menu(status)
            self.tray.notify(*check_answer(status))
        except Exception:
            logger.exception("Update check: Check for updates failed")

    def check_in_thread(self) -> None:
        """Check for updates on a thread of its own, which then lets its
        database connection go."""
        try:
            self.check_now()
        finally:
            close_old_connections()

    def download(self, version: str) -> None:
        if self.updater is None:
            return
        title, text = NOTICE_DOWNLOADING
        say_so = functools.partial(
            self.tray.notify, title.format(version=version), text
        )
        try:
            self.updater.start(version, say_so)
        except InstallError as error:
            self.tray.notify(*failure_notice(version, error.code))

    def move(self) -> None:
        if self.updater is None:
            return
        say_so = functools.partial(self.tray.notify, *NOTICE_MOVING)
        try:
            self.updater.start_move(current_version(), say_so)
        except InstallError as error:
            self.tray.notify(
                NOTICE_MOVE_FAILED, FAILURES.get(error.code, FAILURE_DEFAULT)
            )

    def restart(self) -> None:
        """Restart to update; asks first while a job runs."""
        if self.updater is None:
            return
        try:
            job = running_job()
        finally:
            close_old_connections()
        if job is not None:
            title, text = CONFIRM_RESTART
            if not self.tray.confirm(title, text.format(job=job)):
                return
        try:
            self.updater.restart()
        except InstallError as error:
            self.tray.notify(*failure_notice(None, error.code))

    def poll(self, stop: threading.Event) -> None:
        """Refresh now and every hour until ``stop`` is set."""
        while True:
            self.refresh()
            close_old_connections()
            if stop.wait(POLL_SECONDS):
                return


def watch_updates(tray: UpdateTray, stop: threading.Event) -> TrayUpdates:
    """Add Check for updates to the tray and keep its update item current."""
    updates = TrayUpdates(tray, installer())
    tray.enable_update_check(updates.check_in_thread)
    threading.Thread(
        target=updates.poll, args=(stop,), daemon=True, name="tray-updates"
    ).start()
    return updates
