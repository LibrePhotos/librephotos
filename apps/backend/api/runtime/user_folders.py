import os
import re
import sys
from collections.abc import Mapping
from typing import Literal, NamedTuple

UserFolderKind = Literal["pictures", "desktop", "documents", "downloads"]

ENGLISH_NAMES: Mapping[UserFolderKind, str] = {
    "pictures": "Pictures",
    "desktop": "Desktop",
    "documents": "Documents",
    "downloads": "Downloads",
}
WINDOWS_KEY = r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders"
WINDOWS_VALUES: Mapping[UserFolderKind, str] = {
    "pictures": "My Pictures",
    "desktop": "Desktop",
    "documents": "Personal",
    "downloads": "{374DE290-123F-4565-9164-39C4925E467B}",
}
XDG_VARIABLES: Mapping[str, UserFolderKind] = {
    "XDG_PICTURES_DIR": "pictures",
    "XDG_DESKTOP_DIR": "desktop",
    "XDG_DOCUMENTS_DIR": "documents",
    "XDG_DOWNLOAD_DIR": "downloads",
}
HIDDEN_IN_HOME = {"win32": "AppData", "darwin": "Library"}


class UserFolder(NamedTuple):
    path: str
    kind: UserFolderKind


def _windows_locations() -> dict[UserFolderKind, str]:
    found: dict[UserFolderKind, str] = {}
    if sys.platform == "win32":
        import winreg

        for kind, value in WINDOWS_VALUES.items():
            try:
                with winreg.OpenKey(winreg.HKEY_CURRENT_USER, WINDOWS_KEY) as key:
                    location = str(winreg.QueryValueEx(key, value)[0])
            except OSError:
                continue
            found[kind] = os.path.expandvars(location)
    return found


def xdg_locations(user_dirs: str, home: str) -> dict[UserFolderKind, str]:
    found: dict[UserFolderKind, str] = {}
    for name, value in re.findall(r'^\s*(\w+)="([^"]*)"', user_dirs, re.MULTILINE):
        kind = XDG_VARIABLES.get(name)
        if kind is not None:
            found[kind] = value.replace("$HOME", home, 1)
    return found


def _linux_locations(home: str) -> dict[UserFolderKind, str]:
    try:
        with open(
            os.path.join(home, ".config", "user-dirs.dirs"), encoding="utf-8"
        ) as user_dirs:
            return xdg_locations(user_dirs.read(), home)
    except OSError, UnicodeDecodeError:
        return {}


def _locations(home: str) -> dict[UserFolderKind, str]:
    if sys.platform == "win32":
        return _windows_locations()
    if sys.platform == "darwin":
        return {}
    return _linux_locations(home)


def user_folders(home: str) -> list[UserFolder]:
    locations = _locations(home)
    found: list[UserFolder] = []
    for kind, english in ENGLISH_NAMES.items():
        path = os.path.normpath(locations.get(kind) or os.path.join(home, english))
        taken = {os.path.normcase(folder.path) for folder in found}
        taken.add(os.path.normcase(home))
        if (
            os.path.isabs(path)
            and os.path.normcase(path) not in taken
            and os.path.isdir(path)
        ):
            found.append(UserFolder(path, kind))
    return found


def hidden_in_home(home: str) -> list[str]:
    name = HIDDEN_IN_HOME.get(sys.platform)
    return [os.path.join(home, name)] if name else []
