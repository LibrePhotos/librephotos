import ctypes
import os
import re
import string
import sys
import uuid
from collections.abc import Callable, Container, Iterable
from typing import NamedTuple, Protocol

MAC_VOLUMES = "/Volumes"
LINUX_MOUNT_FOLDERS = ("/media", "/run/media", "/mnt")
LINUX_MOUNT_TABLE = "/proc/self/mounts"

NETWORK_FILE_SYSTEMS = frozenset({"cifs", "smb3", "nfs", "nfs4", "fuse.sshfs"})

DRIVE_NOT_USABLE = frozenset({0, 1})
DRIVES_FOR_PHOTOS = frozenset({2, 3})
DRIVE_REMOTE = 4
SEM_FAILCRITICALERRORS = 0x0001
LABEL_LENGTH = 261
REMOTE_NAME_LENGTH = 1024
VOLUME_NAME_LENGTH = 50
ATTR_BIT_MAP_COUNT = 5
ATTR_VOL_INFO = 0x80000000
ATTR_VOL_UUID = 0x00040000
RANDOM_UUID = 4
MNT_NOWAIT = 2
MNT_LOCAL = 0x00001000
SPARE_MOUNTS = 8


class Drive(NamedTuple):
    path: str
    name: str
    remote: bool = False


class DriveIdentity(NamedTuple):
    volume: str
    label: str = ""


def same_drive(known: DriveIdentity | None, now: DriveIdentity | None) -> bool | None:
    if known is None or now is None:
        return None
    if known.volume != now.volume:
        return False
    return True if known.label == now.label else None


class WindowsVolumes(Protocol):
    def letters(self) -> list[str]: ...

    def kind(self, root: str) -> int: ...

    def label(self, root: str) -> str | None: ...

    def identity(self, root: str) -> DriveIdentity | None: ...

    def share(self, letter: str) -> str: ...

    def mounted(self, root: str) -> str: ...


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
        volume = self._volume(root)
        return None if volume is None else volume[1]

    def identity(self, root: str) -> DriveIdentity | None:
        serial, label = self._volume(root) or (0, "")
        return DriveIdentity(f"{serial:08X}", label) if serial else None

    def _volume(self, root: str) -> tuple[int, str] | None:
        name = ctypes.create_unicode_buffer(LABEL_LENGTH)
        serial = ctypes.c_uint32()
        previous = ctypes.c_uint32()
        self._kernel.SetThreadErrorMode(SEM_FAILCRITICALERRORS, ctypes.byref(previous))
        try:
            found = self._kernel.GetVolumeInformationW(
                *(ctypes.c_wchar_p(root), name, LABEL_LENGTH, ctypes.byref(serial)),
                *(None, None, None, 0),
            )
        finally:
            self._kernel.SetThreadErrorMode(previous, None)
        return (serial.value, name.value) if found else None

    def share(self, letter: str) -> str:
        name = ctypes.create_unicode_buffer(REMOTE_NAME_LENGTH)
        length = ctypes.c_uint32(REMOTE_NAME_LENGTH)
        failed = self._network.WNetGetConnectionW(
            ctypes.c_wchar_p(f"{letter}:"), name, ctypes.byref(length)
        )
        return "" if failed else name.value

    def mounted(self, root: str) -> str:
        name = ctypes.create_unicode_buffer(VOLUME_NAME_LENGTH)
        found = self._kernel.GetVolumeNameForVolumeMountPointW(
            ctypes.c_wchar_p(root), name, VOLUME_NAME_LENGTH
        )
        return name.value if found else ""


def _windows_name(volumes: WindowsVolumes, letter: str, root: str) -> str | None:
    kind = volumes.kind(root)
    if kind in DRIVE_NOT_USABLE:
        return None
    if kind == DRIVE_REMOTE:
        return volumes.share(letter).rstrip("\\").rpartition("\\")[2]
    return volumes.label(root)


def _windows_shown(name: str, letter: str) -> str:
    return f"{name} ({letter}:)" if name else f"{letter}:"


def windows_drives(volumes: WindowsVolumes, system_letter: str) -> list[Drive]:
    drives = []
    for letter in volumes.letters():
        if letter == system_letter:
            continue
        root = f"{letter}:\\"
        name = _windows_name(volumes, letter, root)
        if name is not None:
            shown = _windows_shown(name, letter)
            drives.append(Drive(root, shown, volumes.kind(root) == DRIVE_REMOTE))
    return drives


def windows_system_drive(volumes: WindowsVolumes, system_letter: str) -> Drive | None:
    if system_letter not in volumes.letters():
        return None
    root = f"{system_letter}:\\"
    return Drive(root, _windows_shown(volumes.label(root) or "", system_letter))


def windows_places(volumes: WindowsVolumes) -> tuple[str, ...]:
    places = []
    for letter in volumes.letters():
        root = f"{letter}:\\"
        remote = volumes.kind(root) == DRIVE_REMOTE
        places.append(letter if remote else f"{letter} {volumes.mounted(root)}")
    return tuple(places)


def silent_windows_drives(volumes: WindowsVolumes, system_letter: str) -> list[str]:
    roots = [f"{letter}:\\" for letter in volumes.letters() if letter != system_letter]
    return [
        root
        for root in roots
        if volumes.kind(root) in DRIVES_FOR_PHOTOS and volumes.identity(root) is None
    ]


class _AttributeList(ctypes.Structure):
    _fields_ = [
        ("bitmapcount", ctypes.c_uint16),
        ("reserved", ctypes.c_uint16),
        ("commonattr", ctypes.c_uint32),
        ("volattr", ctypes.c_uint32),
        ("dirattr", ctypes.c_uint32),
        ("fileattr", ctypes.c_uint32),
        ("forkattr", ctypes.c_uint32),
    ]


class _VolumeUuid(ctypes.Structure):
    _fields_ = [("length", ctypes.c_uint32), ("uuid", ctypes.c_ubyte * 16)]


class _FileSystem(ctypes.Structure):
    _fields_ = [
        ("counts", ctypes.c_ubyte * 64),
        ("flags", ctypes.c_uint32),
        ("subtype", ctypes.c_uint32),
        ("name", ctypes.c_char * 16),
        ("mounted_on", ctypes.c_char * 1024),
        ("mounted_from", ctypes.c_char * 1024),
        ("rest", ctypes.c_ubyte * 32),
    ]


class MacMount(NamedTuple):
    path: str
    source: str
    local: bool


def _mac_call(name: str) -> Callable[..., int]:
    suffix = "$INODE64" if os.uname().machine == "x86_64" else ""
    call: Callable[..., int] = getattr(ctypes.CDLL(None), name + suffix)
    return call


def mac_mounts() -> list[MacMount]:
    getfsstat = _mac_call("getfsstat")
    size = max(getfsstat(None, 0, MNT_NOWAIT), 0) + SPARE_MOUNTS
    table = (_FileSystem * size)()
    found = getfsstat(table, ctypes.sizeof(table), MNT_NOWAIT)
    return [
        MacMount(
            os.fsdecode(mount.mounted_on),
            os.fsdecode(mount.mounted_from),
            bool(mount.flags & MNT_LOCAL),
        )
        for mount in table[: max(found, 0)]
    ]


def _mac_file_system(volume: str) -> str:
    answer = _FileSystem()
    failed = _mac_call("statfs")(
        ctypes.c_char_p(os.fsencode(volume)), ctypes.byref(answer)
    )
    return "" if failed else answer.name.decode()


def made_up(volume: uuid.UUID, file_system: str) -> bool:
    return volume.version == RANDOM_UUID and file_system != "apfs"


def mac_identity(volume: str) -> DriveIdentity | None:
    wanted = _AttributeList(
        bitmapcount=ATTR_BIT_MAP_COUNT, volattr=ATTR_VOL_INFO | ATTR_VOL_UUID
    )
    answer = _VolumeUuid()
    failed = ctypes.CDLL(None).getattrlist(
        *(ctypes.c_char_p(os.fsencode(volume)), ctypes.byref(wanted)),
        *(ctypes.byref(answer), ctypes.c_size_t(ctypes.sizeof(answer))),
        ctypes.c_uint32(0),
    )
    found = bytes(answer.uuid)
    if failed or answer.length < ctypes.sizeof(answer) or not any(found):
        return None
    volume_uuid = uuid.UUID(bytes=found)
    if made_up(volume_uuid, _mac_file_system(volume)):
        return None
    return DriveIdentity(str(volume_uuid))


def drive_identity(drive: str) -> DriveIdentity | None:
    if sys.platform == "win32":
        return SystemWindowsVolumes().identity(drive)
    if sys.platform == "darwin":
        return mac_identity(drive)
    return None


def mac_drives(
    volumes: str = MAC_VOLUMES,
    is_mount: Callable[[str], bool] = os.path.ismount,
    remote: Container[str] = (),
) -> list[Drive]:
    try:
        names = sorted(os.listdir(volumes), key=str.lower)
    except OSError:
        return []
    paths = [os.path.join(volumes, name) for name in names if not name.startswith(".")]
    return [
        Drive(path, os.path.basename(path), path in remote)
        for path in paths
        if path in remote or is_mount(path)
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
            remote = fields[2] in NETWORK_FILE_SYSTEMS
            found[path] = Drive(path, path.rpartition("/")[2], remote)
    return sorted(found.values(), key=lambda drive: drive.name.lower())


def _below_any(path: str, folders: Iterable[str]) -> bool:
    return any(path.startswith(folder + "/") for folder in folders)


def system_drive_letter() -> str:
    return os.path.expandvars("%SystemDrive%")[:1].upper() or "C"


def connected_drives() -> list[Drive]:
    if sys.platform == "win32":
        return windows_drives(SystemWindowsVolumes(), system_drive_letter())
    if sys.platform == "darwin":
        remote = {mount.path for mount in mac_mounts() if not mount.local}
        return mac_drives(remote=remote)
    try:
        with open(LINUX_MOUNT_TABLE, "rb") as table:
            return linux_drives(table)
    except OSError:
        return []


def system_drive() -> Drive | None:
    if sys.platform != "win32":
        return None
    return windows_system_drive(SystemWindowsVolumes(), system_drive_letter())


def drive_places() -> tuple[str, ...]:
    if sys.platform == "win32":
        return windows_places(SystemWindowsVolumes())
    if sys.platform == "darwin":
        below = MAC_VOLUMES + "/"
        mounts = [mount for mount in mac_mounts() if mount.path.startswith(below)]
        return tuple(sorted(f"{mount.path} {mount.source}" for mount in mounts))
    return tuple(drive.path for drive in connected_drives())


def is_network_drive(drive: str) -> bool:
    if sys.platform == "win32":
        return SystemWindowsVolumes().kind(drive) == DRIVE_REMOTE
    if sys.platform == "darwin":
        return any(not mount.local for mount in mac_mounts() if mount.path == drive)
    return any(found.remote for found in connected_drives() if found.path == drive)


def silent_drives() -> list[str]:
    if sys.platform != "win32":
        return []
    return silent_windows_drives(SystemWindowsVolumes(), system_drive_letter())


def short_name(drive: str) -> str:
    return drive.rstrip("\\") if sys.platform == "win32" else os.path.basename(drive)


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
