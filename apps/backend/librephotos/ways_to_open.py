from __future__ import annotations

import os
import plistlib
import sys
from pathlib import Path

from librephotos import linux_desktop, release_layout

DESKTOP_ICON = "desktop_icon"
START_MENU = "start_menu"
DOCK = "dock"
APPLICATIONS = "applications"
APP_MENU = "app_menu"
SAME_WAY = "same_way"
WAYS = (DESKTOP_ICON, START_MENU, DOCK, APPLICATIONS, APP_MENU, SAME_WAY)
SHORTCUT = "LibrePhotos.lnk"
SHELL_FOLDERS_KEY = (
    "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders"
)
DOCK_PREFERENCES = ("Library", "Preferences", "com.apple.dock.plist")


def shell_folder(name: str) -> Path | None:
    if sys.platform != "win32":
        return None
    import winreg

    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, SHELL_FOLDERS_KEY) as key:
            value, _ = winreg.QueryValueEx(key, name)
    except OSError:
        return None
    return Path(os.path.expandvars(value)) if isinstance(value, str) else None


def _has_shortcut(folder: Path | None) -> bool:
    return folder is not None and (folder / SHORTCUT).is_file()


def on_windows() -> str:
    if _has_shortcut(shell_folder("Desktop")):
        return DESKTOP_ICON
    if _has_shortcut(shell_folder("Programs")):
        return START_MENU
    return SAME_WAY


def in_dock(home: Path) -> bool:
    try:
        with open(home.joinpath(*DOCK_PREFERENCES), "rb") as handle:
            preferences = plistlib.load(handle)
        tiles = [tile["tile-data"] for tile in preferences["persistent-apps"]]
    except OSError, ValueError, KeyError, TypeError, plistlib.InvalidFileException:
        return False
    return any(
        tile.get("bundle-identifier") == release_layout.BUNDLE_ID for tile in tiles
    )


def on_mac(program: Path, home: Path) -> str:
    if in_dock(home):
        return DOCK
    if program.parent in (Path("/Applications"), home / "Applications"):
        return APPLICATIONS
    return SAME_WAY


def on_linux() -> str:
    return APP_MENU if linux_desktop.menu_entry().is_file() else SAME_WAY


def best(program: Path | None) -> str:
    if program is None:
        return SAME_WAY
    layout = release_layout.current()
    if layout.is_bundle:
        return on_mac(program, Path.home())
    if layout.is_linux:
        return on_linux()
    return on_windows()
