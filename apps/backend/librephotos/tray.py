from __future__ import annotations

import logging
import os
import sys
import threading
import webbrowser
from collections.abc import Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING

from librephotos.app_texts import Text

if TYPE_CHECKING:
    import pystray
    from PIL import Image

    from librephotos.autostart import Autostart
    from librephotos.macos_app import MainThread, Termination

APP_NAME = "LibrePhotos"
MENU_OPEN = Text("menu.open")
MENU_OPEN_IN_BROWSER = Text("menu.open_in_browser")
MENU_AUTOSTART = Text("menu.start_with_computer")
MENU_HELP = Text("menu.help")
MENU_MORE = Text("menu.more")
MENU_CHECK_UPDATES = Text("menu.check_updates")
MENU_DATA_FOLDER = Text("menu.data_folder")
MENU_LOGS = Text("menu.logs")
MENU_QUIT = Text("menu.quit")
logger = logging.getLogger(__name__)
_TOOLTIP_LIMIT = 127
_SHOWN_TIMEOUT_SECONDS = 5.0
_GONE_TIMEOUT_SECONDS = 2.0


def tray_image(candidates: tuple[str, ...]) -> Image.Image:
    from PIL import Image

    for candidate in candidates:
        if os.path.exists(candidate):
            return Image.open(candidate)
    return Image.new("RGB", (64, 64), (30, 120, 200))


@dataclass(frozen=True)
class MenuBar:
    main_thread: MainThread
    termination: Termination


def _icon_class() -> type[pystray.Icon]:
    if sys.platform == "linux":
        from librephotos.linux_tray import Icon

        return Icon
    import pystray

    return pystray.Icon


def _open_folder(path: str) -> None:
    if sys.platform == "win32":
        os.startfile(path)
    elif sys.platform == "darwin":
        from librephotos.macos_app import open_path

        open_path(path)
    elif sys.platform == "linux":
        from librephotos.linux_desktop import open_path

        open_path(path)


def _in_background(name: str, action: Callable[[], None]) -> None:
    threading.Thread(target=action, daemon=True, name=name).start()


@dataclass(frozen=True)
class TraySetup:
    on_open: Callable[[], None]
    image: Image.Image
    status: Text
    on_quit: Callable[[], None]
    folders: tuple[str, str]
    help_url: str
    autostart: Autostart | None = None
    menu_bar: MenuBar | None = None
    on_open_in_browser: Callable[[], None] | None = None


class Tray:
    def __init__(self, setup: TraySetup) -> None:
        self.menu_bar = setup.menu_bar
        self._setup_with = setup
        self._lock = threading.Lock()
        self._status = setup.status
        self._closing = False
        self._update_label: Text | None = None
        self._update_action: Callable[[], None] | None = None
        self._on_check_updates: Callable[[], None] | None = None
        self._shown = threading.Event()
        self._thread: threading.Thread | None = None
        if self.menu_bar is None:
            self.icon = self._make_icon()
            self._thread = threading.Thread(target=self._run, daemon=True, name="tray")
            self._thread.start()
        else:
            self.icon = self.menu_bar.main_thread.call(self._make_icon)
            self.menu_bar.main_thread.submit(self._run_menu_bar)

    def _make_icon(self) -> pystray.Icon:
        import pystray

        setup = self._setup_with
        data_folder, logs_folder = setup.folders
        more = pystray.Menu(
            pystray.MenuItem(
                MENU_CHECK_UPDATES.shown,
                lambda icon, item: self._check_updates(),
                visible=self._check_shown,
            ),
            pystray.MenuItem(
                MENU_DATA_FOLDER.shown, lambda icon, item: _open_folder(data_folder)
            ),
            pystray.MenuItem(
                MENU_LOGS.shown, lambda icon, item: _open_folder(logs_folder)
            ),
        )
        return _icon_class()(
            "librephotos",
            setup.image,
            self._tooltip(),
            menu=pystray.Menu(
                pystray.MenuItem(
                    lambda item: self._status.shown,
                    lambda icon, item: None,
                    enabled=False,
                ),
                pystray.Menu.SEPARATOR,
                pystray.MenuItem(
                    MENU_OPEN.shown, lambda icon, item: setup.on_open(), default=True
                ),
                pystray.MenuItem(
                    MENU_OPEN_IN_BROWSER.shown,
                    lambda icon, item: self._open_in_browser(),
                    visible=setup.on_open_in_browser is not None,
                ),
                pystray.MenuItem(
                    self._update_text,
                    lambda icon, item: self._run_update(),
                    visible=self._update_shown,
                    enabled=self._update_enabled,
                ),
                pystray.MenuItem(
                    MENU_AUTOSTART.shown,
                    lambda icon, item: self._toggle_autostart(),
                    checked=lambda item: self._starts_with_computer(),
                    visible=setup.autostart is not None,
                ),
                pystray.MenuItem(MENU_HELP.shown, lambda icon, item: self._help()),
                pystray.MenuItem(MENU_MORE.shown, more),
                pystray.Menu.SEPARATOR,
                pystray.MenuItem(
                    MENU_QUIT.shown,
                    lambda icon, item: setup.on_quit(),
                    enabled=lambda item: not self._closing,
                ),
            ),
        )

    def _run(self) -> None:
        try:
            self.icon.run(setup=self._setup)
        except OSError as error:
            logger.warning("No notification area icon: %s", error)
        finally:
            self._shown.set()

    def _run_menu_bar(self) -> None:
        from librephotos.macos_app import install_app_handlers

        if self.menu_bar is None:
            return
        self.menu_bar.main_thread.enter_appkit()
        try:
            install_app_handlers(self.menu_bar.termination, self._setup_with.on_open)
            self.icon.run(setup=self._setup)
        finally:
            self.menu_bar.main_thread.leave_appkit()

    def _ui(self, task: Callable[[], None]) -> None:
        if self.menu_bar is None:
            task()
        else:
            self.menu_bar.main_thread.submit(task)

    def _setup(self, icon: pystray.Icon) -> None:
        def show() -> None:
            icon.visible = True
            self._shown.set()

        self._ui(show)

    def _open_in_browser(self) -> None:
        action = self._setup_with.on_open_in_browser
        if action is not None:
            action()

    def _starts_with_computer(self) -> bool:
        autostart = self._setup_with.autostart
        return autostart is not None and autostart.is_on()

    def _toggle_autostart(self) -> None:
        autostart = self._setup_with.autostart
        if autostart is not None:
            autostart.set(not autostart.is_on())
            self.refresh()

    def refresh(self) -> None:
        self._ui(self.icon.update_menu)

    def _help(self) -> None:
        _in_background("tray-help", lambda: _open_page(self._setup_with.help_url))

    def _tooltip(self) -> str:
        status = self._status.shown
        named = status if status.startswith(APP_NAME) else f"{APP_NAME}: {status}"
        return named[:_TOOLTIP_LIMIT]

    @property
    def status(self) -> Text:
        return self._status

    def set_status(self, status: Text) -> None:
        with self._lock:
            if self._closing:
                return
            self._status = status
        self._ui(self._show_status)

    def close_down(self, status: Text) -> None:
        with self._lock:
            self._closing = True
            self._status = status
            self._update_action = None
        self._ui(self._show_status)

    def _show_status(self) -> None:
        self.icon.title = self._tooltip()
        self.icon.update_menu()

    def _update_text(self, item: object) -> str:
        label = self._update_label
        return label.shown if label is not None else ""

    def _update_shown(self, item: object) -> bool:
        return self._update_label is not None

    def _update_enabled(self, item: object) -> bool:
        return self._update_action is not None

    def _run_update(self) -> None:
        action = self._update_action
        if action is not None:
            _in_background("tray-update", action)

    def _check_shown(self, item: object) -> bool:
        return self._on_check_updates is not None and not self._closing

    def set_update(self, label: Text | None, action: Callable[[], None] | None) -> None:
        with self._lock:
            self._update_label = label
            self._update_action = None if self._closing else action
        self._ui(self.icon.update_menu)

    def confirm(self, title: Text, text: Text) -> bool:
        if sys.platform == "darwin":
            from librephotos.macos_app import confirm

            return confirm(title.shown, text.shown)
        if sys.platform == "linux":
            from librephotos.linux_desktop import confirm

            return confirm(title.shown, text.shown)
        if sys.platform != "win32":
            return False
        import ctypes

        yes, yes_no_question = 6, 0x04 | 0x20
        answer = ctypes.windll.user32.MessageBoxW(
            None, text.shown, title.shown, yes_no_question
        )
        return bool(answer == yes)

    def enable_update_check(self, on_check: Callable[[], None]) -> None:
        self._on_check_updates = on_check
        self._ui(self.icon.update_menu)

    def _check_updates(self) -> None:
        if self._on_check_updates is not None:
            _in_background("tray-check", self._on_check_updates)

    def notify(self, title: Text, message: Text) -> None:
        self._shown.wait(_SHOWN_TIMEOUT_SECONDS)
        if self.menu_bar is not None:
            from librephotos.macos_app import notify

            notify(title.shown, message.shown)
            return
        try:
            self.icon.notify(message.shown, title.shown)
        except OSError as error:
            logger.warning("%s: %s (%s)", title, message, error)

    def stop(self) -> None:
        self._ui(self.icon.stop)
        if self._thread is not None:
            self._thread.join(_GONE_TIMEOUT_SECONDS)


def _open_page(url: str) -> None:
    webbrowser.open(url)
