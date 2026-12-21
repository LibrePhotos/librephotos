import os
import re
import sys
from collections.abc import Iterable, Mapping, Sequence
from typing import Final, Literal, NamedTuple

from django.conf import settings
from rest_framework.exceptions import ErrorDetail

from api.photos.paths import is_valid_path, resolves_inside
from api.runtime.drives import (
    Drive,
    connected_drives,
    drive_of,
    on_another_drive,
    system_drive,
)
from api.runtime.user_folders import UserFolderKind, hidden_in_home, user_folders

FolderKind = Literal["folder", "home", "drive", "system_drive"] | UserFolderKind
FOLDER_KINDS: Sequence[FolderKind] = (
    *("folder", "home", "drive", "system_drive"),
    *("pictures", "desktop", "documents", "downloads"),
)
DRIVE_KINDS: Final[frozenset[FolderKind]] = frozenset({"drive", "system_drive"})

FolderProblem = Literal[
    "folder_missing",
    "folder_not_allowed",
    "folder_unreadable",
    "folder_blocked_by_macos",
    "drive_not_connected",
    "not_a_folder",
]

SYSTEM_DISK_MARKERS: Mapping[str, tuple[str, frozenset[str]]] = {
    "win32": (
        os.path.join("Windows", "System32"),
        frozenset(
            {"windows", "program files", "program files (x86)", "programdata"}
            | {"recovery", "perflogs", "$recycle.bin", "system volume information"}
        ),
    ),
    "darwin": (
        os.path.join("System", "Library", "CoreServices"),
        frozenset({"system", "library", "applications", "private", "usr", "bin"})
        | frozenset({"sbin", "cores", "opt"}),
    ),
    "linux": (
        os.path.join("usr", "bin"),
        frozenset({"bin", "boot", "dev", "etc", "lib", "lib64", "opt", "proc"})
        | frozenset({"root", "run", "sbin", "srv", "sys", "tmp", "usr", "var"}),
    ),
}

DATA_ROOT_HINT: Final = "must be inside the data root."
ANY_DRIVE_HINT: Final = (
    "must be in a place LibrePhotos offers, and not a folder that"
    " belongs to the system or to LibrePhotos itself."
)
PROBLEM_TEXTS: Mapping[FolderProblem, str] = {
    "folder_missing": "does not exist",
    "folder_unreadable": "cannot be read by LibrePhotos. Check its permissions.",
    "folder_blocked_by_macos": (
        "cannot be read: macOS does not let LibrePhotos in. Allow it in System"
        " Settings > Privacy & Security > Files and Folders."
    ),
    "drive_not_connected": "is on a drive that is not connected.",
    "not_a_folder": "is a file, not a folder.",
}


class TopFolder(NamedTuple):
    path: str
    name: str
    kind: FolderKind


def folder_name(path: str) -> str:
    return os.path.basename(path) or path


def _drive_tops(drives: Iterable[Drive]) -> list[TopFolder]:
    return [TopFolder(drive.path, drive.name, "drive") for drive in drives]


def top_folders() -> list[TopFolder]:
    root = settings.DATA_ROOT
    if not settings.LIBRARY_ON_ANY_DRIVE:
        return [TopFolder(root, folder_name(root), "folder")]
    own = [
        TopFolder(folder.path, folder_name(folder.path), folder.kind)
        for folder in user_folders(root)
    ]
    pictures = [top for top in own if top.kind == "pictures"]
    others = [top for top in own if top.kind != "pictures"]
    home = TopFolder(root, folder_name(root), "home")
    return [*pictures, *_drive_tops(connected_drives()), *others, home, *_system_top()]


def _system_top() -> list[TopFolder]:
    drive = system_drive()
    return [] if drive is None else [TopFolder(drive.path, drive.name, "system_drive")]


def top_holding(path: str, tops: Sequence[TopFolder]) -> TopFolder | None:
    holding = [top for top in tops if is_valid_path(path, top.path)]
    return max(holding, key=lambda top: len(top.path), default=None)


def own_data_folders() -> list[str]:
    if not settings.LIBRARY_ON_ANY_DRIVE:
        return []
    candidates = [
        settings.BASE_DATA,
        settings.MEDIA_ROOT,
        settings.LOGS_ROOT,
        os.path.dirname(settings.BASE_DIR),
    ]
    home = settings.DATA_ROOT
    return [
        folder
        for folder in dict.fromkeys(os.path.abspath(path) for path in candidates)
        if not is_valid_path(home, folder) and os.path.dirname(folder) != folder
    ]


def _system_folders(drive: str) -> list[str]:
    marker, names = SYSTEM_DISK_MARKERS.get(sys.platform, SYSTEM_DISK_MARKERS["linux"])
    if not os.path.isdir(os.path.join(drive, marker)):
        return []
    try:
        present = os.listdir(drive)
    except OSError:
        return []
    return [os.path.join(drive, name) for name in present if name.lower() in names]


def closed_folders(top: TopFolder) -> list[str]:
    system = _system_folders(top.path) if top.kind in DRIVE_KINDS else []
    return [*own_data_folders(), *system]


def _closed_on_the_way(
    path: str, top: TopFolder, tops: Sequence[TopFolder]
) -> list[str]:
    landing = top_holding(os.path.realpath(path), tops)
    beyond = [] if landing is None or landing == top else closed_folders(landing)
    return list(dict.fromkeys([*closed_folders(top), *beyond]))


def unlisted_folders(top: TopFolder) -> list[str]:
    if not settings.LIBRARY_ON_ANY_DRIVE:
        return []
    return [*closed_folders(top), *hidden_in_home(settings.DATA_ROOT)]


def _same_folder_above(path: str, folder: str) -> bool:
    try:
        wanted = os.stat(folder)
    except OSError:
        return False
    current = os.path.realpath(path)
    while True:
        try:
            if os.path.samestat(os.stat(current), wanted):
                return True
        except OSError:
            pass
        parent = os.path.dirname(current)
        if parent == current:
            return False
        current = parent


def _is_closed(path: str, closed: Iterable[str]) -> bool:
    return any(
        is_valid_path(path, folder)
        or resolves_inside(path, folder)
        or _same_folder_above(path, folder)
        for folder in closed
    )


def library_path(path: str) -> str:
    if settings.LIBRARY_ON_ANY_DRIVE:
        if sys.platform == "win32" and re.fullmatch(r"[A-Za-z]:", path):
            return path.upper() + "\\"
        if not os.path.isabs(path):
            return path
    return os.path.abspath(path)


def listed_path(path: str) -> str:
    return library_path(path) if settings.LIBRARY_ON_ANY_DRIVE else path


def place_problem(path: str) -> FolderProblem | None:
    if not settings.LIBRARY_ON_ANY_DRIVE:
        inside = is_valid_path(path, settings.DATA_ROOT)
        return None if inside else "folder_not_allowed"
    path = library_path(path)
    if not os.path.isabs(path):
        return "folder_missing"
    tops = top_folders()
    top = top_holding(path, tops)
    if top is None:
        unplugged = on_another_drive(path)
        return "drive_not_connected" if unplugged else "folder_not_allowed"
    if not any(resolves_inside(path, each.path) for each in (top, *tops)):
        return "folder_not_allowed"
    closed = _closed_on_the_way(path, top, tops)
    return "folder_not_allowed" if _is_closed(path, closed) else None


class UnpluggedDrives:
    def __init__(self) -> None:
        self._connected: list[str] | None = None
        if settings.LIBRARY_ON_ANY_DRIVE:
            drives = [drive.path for drive in connected_drives()]
            self._connected = [settings.DATA_ROOT, *drives]

    def holding(self, path: str) -> str | None:
        if self._connected is None or not on_another_drive(path):
            return None
        if any(is_valid_path(path, place) for place in self._connected):
            return None
        return drive_of(path)


def no_access_problem() -> FolderProblem:
    mac = sys.platform == "darwin"
    return "folder_blocked_by_macos" if mac else "folder_unreadable"


def reading_problem(path: str) -> FolderProblem | None:
    try:
        with os.scandir(path) as entries:
            next(entries, None)
    except NotADirectoryError:
        return "not_a_folder"
    except PermissionError:
        return no_access_problem()
    except OSError as error:
        top = top_holding(path, top_folders())
        gone = top is None or not os.path.isdir(top.path)
        if gone and on_another_drive(path):
            return "drive_not_connected"
        missing = gone or isinstance(error, FileNotFoundError)
        return "folder_missing" if missing else "folder_unreadable"
    return None


def folder_problem(path: str) -> FolderProblem | None:
    return place_problem(path) or reading_problem(library_path(path))


def problem_detail(problem: FolderProblem, label: str) -> ErrorDetail:
    if problem == "folder_not_allowed":
        text = ANY_DRIVE_HINT if settings.LIBRARY_ON_ANY_DRIVE else DATA_ROOT_HINT
    else:
        text = PROBLEM_TEXTS[problem]
    return ErrorDetail(f"{label} {text}", code=problem)
