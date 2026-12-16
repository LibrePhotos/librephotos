from __future__ import annotations

import configparser
import logging
import os
import re
import shutil
from collections.abc import Sequence
from pathlib import Path
from typing import TYPE_CHECKING, Any

from api.runtime import binaries
from librephotos import release_layout
from librephotos.env import env_str

if TYPE_CHECKING:
    from jeepney import DBusAddress
    from jeepney.io.blocking import DBusConnection

logger = logging.getLogger(__name__)

ENTRY_ID = release_layout.BUNDLE_ID
ENTRY_NAME = f"{ENTRY_ID}.desktop"
APP_NAME = "LibrePhotos"
COMMAND_NAME = "librephotos"
ICON_SIZES = (192, 512)
GROUP = "Desktop Entry"
NOTIFICATIONS = "org.freedesktop.Notifications"
FILE_MANAGER = "org.freedesktop.FileManager1"
ANSWER_SECONDS = 5.0
TOOL_SECONDS = 60.0
QUESTION_SECONDS = 3600.0
LET_THE_SERVER_CHOOSE = -1
CRITICAL = 2
PLAIN_ARGUMENT = re.compile(r"[\w@+=:,./-]+", re.ASCII)
RESERVED = re.compile(r'(["`$\\])')
QUESTIONS = (
    ("zenity", ("--question", "--title={title}", "--no-markup", "--text={text}")),
    ("kdialog", ("--title", "{title}", "--yesno", "{text}")),
)


def _base(value: str, *usual: str) -> Path:
    return Path(value) if os.path.isabs(value) else Path.home().joinpath(*usual)


def data_home() -> Path:
    return _base(env_str("XDG_DATA_HOME"), ".local", "share")


def config_home() -> Path:
    return _base(env_str("XDG_CONFIG_HOME"), ".config")


def menu_entry() -> Path:
    return data_home() / "applications" / ENTRY_NAME


def autostart_entry() -> Path:
    return config_home() / "autostart" / ENTRY_NAME


def command_link() -> Path:
    return Path.home() / ".local" / "bin" / COMMAND_NAME


def icon_path(size: int) -> Path:
    folder = data_home() / "icons" / "hicolor" / f"{size}x{size}" / "apps"
    return folder / f"{ENTRY_ID}.png"


def has_screen() -> bool:
    return bool(env_str("DISPLAY") or env_str("WAYLAND_DISPLAY"))


def _argument(value: str) -> str:
    if PLAIN_ARGUMENT.fullmatch(value):
        return value
    quoted = RESERVED.sub(r"\\\1", value).replace("%", "%%")
    return f'"{quoted}"'.replace("\\", "\\\\")


def exec_line(command: Sequence[str]) -> str:
    return " ".join(_argument(argument) for argument in command)


def _write(path: Path, lines: Sequence[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_name(f"{path.name}.partial")
    partial.write_text("\n".join((f"[{GROUP}]", *lines, "")), encoding="utf-8")
    partial.replace(path)


def _entry_lines(command: Sequence[str]) -> tuple[str, ...]:
    return (
        "Type=Application",
        f"Name={APP_NAME}",
        f"Exec={exec_line(command)}",
        f"Icon={ENTRY_ID}",
        "Terminal=false",
    )


def write_autostart(path: Path, command: Sequence[str]) -> None:
    _write(path, (*_entry_lines(command), "X-GNOME-Autostart-enabled=true"))


def autostart_is_on(path: Path, executable: Path) -> bool:
    parser = configparser.RawConfigParser(strict=False)
    try:
        parser.read_string(path.read_text(encoding="utf-8"))
        entry = parser[GROUP]
    except OSError, ValueError, KeyError, configparser.Error:
        return False
    ours = exec_line([str(executable)])
    runs = entry.get("Exec", "")
    return (
        (runs == ours or runs.startswith(f"{ours} "))
        and entry.get("Hidden", "false").lower() != "true"
        and entry.get("X-GNOME-Autostart-enabled", "true").lower() != "false"
    )


def _refresh_menu() -> None:
    for tool, arguments in (
        ("update-desktop-database", [str(menu_entry().parent)]),
        ("gtk-update-icon-cache", ["-q", "-t", str(data_home() / "icons" / "hicolor")]),
    ):
        if binaries.available(tool):
            try:
                binaries.run_tool(tool, arguments, timeout=TOOL_SECONDS, check=False)
            except binaries.ToolError as error:
                logger.warning("The app menu was not refreshed: %s", error)


def add_to_menu(executable: Path, icons: Path, comment: str) -> Path:
    for size in ICON_SIZES:
        icon = icon_path(size)
        icon.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(icons / f"icon-{size}x{size}.png", icon)
    entry = menu_entry()
    _write(
        entry,
        (
            *_entry_lines([str(executable)]),
            f"Comment={comment}",
            "Categories=Graphics;Photography;",
            "StartupNotify=false",
        ),
    )
    _link_command(executable)
    _refresh_menu()
    return entry


def _link_command(executable: Path) -> None:
    link = command_link()
    if os.path.lexists(link) and not link.is_symlink():
        return
    link.parent.mkdir(parents=True, exist_ok=True)
    link.unlink(missing_ok=True)
    link.symlink_to(executable)


def remove_from_menu(executable: Path) -> None:
    link = command_link()
    if link.is_symlink() and link.readlink() == executable:
        link.unlink()
    menu_entry().unlink(missing_ok=True)
    for size in ICON_SIZES:
        icon_path(size).unlink(missing_ok=True)
    _refresh_menu()


def bus_address() -> str | None:
    address = env_str("DBUS_SESSION_BUS_ADDRESS")
    if address:
        return address
    path = os.path.join(env_str("XDG_RUNTIME_DIR"), "bus")
    return f"unix:path={path}" if os.path.isabs(path) and os.path.exists(path) else None


def _connect() -> DBusConnection:
    from jeepney.io.blocking import open_dbus_connection

    address = bus_address()
    if address is None:
        raise OSError("There is no desktop session")
    try:
        return open_dbus_connection(bus=address)
    except Exception as error:
        raise OSError(f"The desktop session does not answer: {error}") from error


def _ask_desktop(
    service: DBusAddress, method: str, signature: str, body: tuple[Any, ...]
) -> None:
    from jeepney import MessageType, new_method_call

    with _connect() as connection:
        message = new_method_call(service, method, signature, body)
        reply = connection.send_and_get_reply(message, timeout=ANSWER_SECONDS)
    if reply.header.message_type is MessageType.error:
        raise OSError(f"The desktop refused {method}: {reply.body}")


def notify(title: str, text: str, urgent: bool = False) -> None:
    from html import escape

    from jeepney import DBusAddress

    hints: dict[str, tuple[str, object]] = {"desktop-entry": ("s", ENTRY_ID)}
    if urgent:
        hints["urgency"] = ("y", CRITICAL)
    _ask_desktop(
        DBusAddress(
            "/org/freedesktop/Notifications",
            bus_name=NOTIFICATIONS,
            interface=NOTIFICATIONS,
        ),
        "Notify",
        "susssasa{sv}i",
        (
            APP_NAME,
            0,
            ENTRY_ID,
            title,
            escape(text, quote=False),
            [],
            hints,
            LET_THE_SERVER_CHOOSE,
        ),
    )


def alert(text: str) -> None:
    try:
        notify(APP_NAME, text, urgent=True)
    except OSError as error:
        logger.warning("Could not show it on the desktop: %s", error)


def confirm(title: str, text: str) -> bool:
    for program, arguments in QUESTIONS:
        if not binaries.available(program):
            continue
        filled = [part.format(title=title, text=text) for part in arguments]
        try:
            binaries.run_tool(program, filled, timeout=QUESTION_SECONDS)
        except binaries.ToolError:
            return False
        return True
    return True


def open_path(path: str) -> None:
    if not has_screen() or not binaries.available("xdg-open"):
        raise OSError("There is no file manager to show a file in.")
    binaries.start_tool(
        "xdg-open", [path], stdout=binaries.DEVNULL, stderr=binaries.DEVNULL
    )


def show_files(paths: Sequence[str]) -> None:
    from jeepney import DBusAddress

    if not has_screen():
        raise OSError("There is no file manager to show a file in.")
    files = [Path(path).absolute().as_uri() for path in paths]
    manager = DBusAddress(
        "/org/freedesktop/FileManager1", bus_name=FILE_MANAGER, interface=FILE_MANAGER
    )
    try:
        _ask_desktop(manager, "ShowItems", "ass", (files, ""))
    except OSError:
        open_path(os.path.dirname(paths[0]))
