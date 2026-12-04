import ctypes
import os
import re
import string
import sys
from collections.abc import Callable, Iterable
from typing import NamedTuple, Protocol

MAC_VOLUMES = "/Volumes"
LINUX_MOUNT_FOLDERS = ("/media", "/run/media", "/mnt")
LINUX_MOUNT_TABLE = "/proc/self/mounts"

DRIVE_NOT_USABLE = frozenset({0, 1})
DRIVE_REMOTE = 4
SEM_FAILCRITICALERRORS = 0x0001
LABEL_LENGTH = 261
REMOTE_NAME_LENGTH = 1024


class Drive(NamedTuple):
    path: str
    name: str


class WindowsVolumes(Protocol):
    def letters(self) -> list[str]: ...

    def kind(self, root: str) -> int: ...

    def label(self, root: str) -> str | None: ...

    def share(self, letter: str) -> str: ...


class SystemWindowsVolumes:
    def __init__(self) -> None:
        self._kernel = ctypes.CDLL("kernel32")
        self._network = ctypes.CDLL("mpr")

    def letters(self) -> list[str]:
        present = self._kernel.GetLogicalDrives()
        return [
            letter
            for index, letter in enumerate(string.ascii_uppercase)
            if present >> index & 1
        ]

    def kind(self, root: str) -> int:
        return int(self._kernel.GetDriveTypeW(ctypes.c_wchar_p(root)))

    def label(self, root: str) -> str | None:
        name = ctypes.create_unicode_buffer(LABEL_LENGTH)
        previous = ctypes.c_uint32()
        self._kernel.SetThreadErrorMode(SEM_FAILCRITICALERRORS, ctypes.byref(previous))
        try:
            found = self._kernel.GetVolumeInformationW(
                ctypes.c_wchar_p(root), name, LABEL_LENGTH, None, None, None, None, 0
            )
        finally:
            self._kernel.SetThreadErrorMode(previous, None)
        return name.value if found else None

    def share(self, letter: str) -> str:
        name = ctypes.create_unicode_buffer(REMOTE_NAME_LENGTH)
        length = ctypes.c_uint32(REMOTE_NAME_LENGTH)
        failed = self._network.WNetGetConnectionW(
            ctypes.c_wchar_p(f"{letter}:"), name, ctypes.byref(length)
        )
        return "" if failed else name.value


def _windows_name(volumes: WindowsVolumes, letter: str, root: str) -> str | None:
    kind = volumes.kind(root)
    if kind in DRIVE_NOT_USABLE:
        return None
    if kind == DRIVE_REMOTE:
        return volumes.share(letter).rstrip("\\").rpartition("\\")[2]
    return volumes.label(root)


def windows_drives(volumes: WindowsVolumes, system_letter: str) -> list[Drive]:
    drives = []
    for letter in volumes.letters():
        if letter == system_letter:
            continue
        root = f"{letter}:\\"
        name = _windows_name(volumes, letter, root)
        if name is not None:
            drives.append(Drive(root, f"{name} ({letter}:)" if name else f"{letter}:"))
    return drives


def mac_drives(
    volumes: str = MAC_VOLUMES, is_mount: Callable[[str], bool] = os.path.ismount
) -> list[Drive]:
    try:
        names = sorted(os.listdir(volumes), key=str.lower)
    except OSError:
        return []
    found = [Drive(os.path.join(volumes, name), name) for name in names]
    return [
        drive
        for drive in found
        if not drive.name.startswith(".") and is_mount(drive.path)
    ]


def _unescaped(mount_point: str) -> str:
    return re.sub(
        r"\\([0-7]{3})", lambda octal: chr(int(octal.group(1), 8)), mount_point
    )


def _decoded(mount_point: str) -> str:
    return os.fsdecode(_unescaped(mount_point).encode("latin-1"))


def linux_drives(mount_table: Iterable[bytes]) -> list[Drive]:
    found: dict[str, Drive] = {}
    for line in mount_table:
        fields = line.decode("latin-1").split(" ")
        if len(fields) < 3 or fields[2] == "autofs":
            continue
        path = _decoded(fields[1])
        if path == "/mnt" or _below_any(path, LINUX_MOUNT_FOLDERS):
            found[path] = Drive(path, path.rpartition("/")[2])
    return sorted(found.values(), key=lambda drive: drive.name.lower())


def _below_any(path: str, folders: Iterable[str]) -> bool:
    return any(path.startswith(folder + "/") for folder in folders)


def system_drive_letter() -> str:
    return os.path.expandvars("%SystemDrive%")[:1].upper() or "C"


def connected_drives() -> list[Drive]:
    if sys.platform == "win32":
        return windows_drives(SystemWindowsVolumes(), system_drive_letter())
    if sys.platform == "darwin":
        return mac_drives()
    try:
        with open(LINUX_MOUNT_TABLE, "rb") as table:
            return linux_drives(table)
    except OSError:
        return []


def names_a_drive(path: str, platform: str, system_letter: str = "") -> bool:
    if platform == "win32":
        letter = re.match(r"([A-Za-z]):", path)
        return letter is not None and letter.group(1).upper() != system_letter
    if platform == "darwin":
        volume = path.removeprefix(MAC_VOLUMES + "/").partition("/")[0]
        return path.startswith(MAC_VOLUMES + "/") and not os.path.islink(
            os.path.join(MAC_VOLUMES, volume)
        )
    return _below_any(path, LINUX_MOUNT_FOLDERS)


def drive_of(path: str, platform: str = sys.platform) -> str:
    if platform == "win32":
        return f"{path[:1].upper()}:\\"
    parts = path.split("/")
    depth = 3
    if path.startswith("/media/"):
        depth = 4
    elif path.startswith("/run/media/"):
        depth = 5
    return "/".join(parts[: min(depth, len(parts) - 1)])


def on_another_drive(path: str) -> bool:
    letter = system_drive_letter() if sys.platform == "win32" else ""
    return names_a_drive(path, sys.platform, letter)
