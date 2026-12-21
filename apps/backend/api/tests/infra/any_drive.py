import errno
import os
import shutil
import sys
import tempfile
from collections.abc import Callable
from unittest import mock

from django.test import SimpleTestCase, override_settings

from api.photos.right_drive import forget_drives
from api.runtime.drives import Drive, DriveIdentity

REAL_SCANDIR = os.scandir


class AnyDriveComputer:
    def __init__(self, test: SimpleTestCase) -> None:
        self.root = os.path.realpath(tempfile.mkdtemp())
        test.addCleanup(shutil.rmtree, self.root, ignore_errors=True)
        self.home = self.folder("home", "heinz")
        self.mounts = self.folder("mounts")
        self.usb = self.folder("mounts", "FOTOS")
        self.data = self.folder("home", "heinz", "librephotos")
        self.plugged_in = True
        self.system: str | None = None
        self.identity: DriveIdentity | None = None
        self.listed: list[str] = []
        self.denied: set[str] = set()
        settings = override_settings(
            LIBRARY_ON_ANY_DRIVE=True,
            DATA_ROOT=self.home,
            BASE_DATA=self.data,
            MEDIA_ROOT=os.path.join(self.data, "protected_media"),
            LOGS_ROOT=os.path.join(self.data, "logs"),
        )
        settings.enable()
        test.addCleanup(settings.disable)
        forget_drives()
        test.addCleanup(forget_drives)
        for target, replacement in (
            ("api.photos.allowed_folders.connected_drives", self._drives),
            ("api.photos.allowed_folders.system_drive", self._system_drive),
            ("api.photos.allowed_folders.on_another_drive", self._on_a_drive),
            ("api.photos.allowed_folders.drive_of", self._drive_of),
            ("api.photos.library_drives.on_another_drive", self._on_a_drive),
            ("api.photos.library_drives.drive_of", self._drive_of),
            ("api.photos.library_drives.drive_identity", self._identity_of),
            ("api.photos.right_drive.on_another_drive", self._on_a_drive),
            ("api.photos.right_drive.drive_of", self._drive_of),
            ("api.photos.right_drive.drive_identity", self._identity_of),
            ("api.photos.right_drive.is_network_drive", self._is_network_drive),
            ("api.runtime.user_folders._locations", lambda home: {}),
            ("os.scandir", self._scandir),
            *self._more_doubles(),
        ):
            patcher = mock.patch(target, replacement)
            patcher.start()
            test.addCleanup(patcher.stop)

    def _more_doubles(self) -> list[tuple[str, Callable[..., object]]]:
        return []

    def folder(self, *parts: str) -> str:
        path = os.path.join(self.root, *parts)
        os.makedirs(path, exist_ok=True)
        return path

    def in_home(self, *parts: str) -> str:
        return self.folder("home", "heinz", *parts)

    def on_usb(self, *parts: str) -> str:
        return self.folder("mounts", "FOTOS", *parts)

    def on_system_drive(self, *parts: str) -> str:
        self.system = self.root
        return self.folder(*parts)

    def system_folder(self) -> str:
        marker = {
            "win32": ("Windows", "System32"),
            "darwin": ("System", "Library", "CoreServices"),
        }.get(sys.platform, ("usr", "bin"))
        return os.path.dirname(self.on_system_drive(*marker))

    def link_in_home(self, name: str, target: str) -> str:
        link = os.path.join(self.home, name)
        if sys.platform == "win32":
            import _winapi

            _winapi.CreateJunction(target, link)
        else:
            os.symlink(target, link)
        return link

    def unplug(self, drawer: str = "drawer") -> None:
        os.rename(self.usb, os.path.join(self.root, drawer))
        self.plugged_in = False

    def plug_in(self, drawer: str = "drawer") -> None:
        os.rename(os.path.join(self.root, drawer), self.usb)
        self.plugged_in = True

    def plug_in_another(self, *folders: str) -> None:
        for folder in folders or ("",):
            self.on_usb(folder)
        self.plugged_in = True

    def _drives(self) -> list[Drive]:
        return [Drive(self.usb, "FOTOS")] if self.plugged_in else []

    def _system_drive(self) -> Drive | None:
        return None if self.system is None else Drive(self.system, "Windows (C:)")

    def _drive_of(self, path: str) -> str:
        return self.usb

    def _identity_of(self, drive: str) -> DriveIdentity | None:
        return self.identity

    def _is_network_drive(self, drive: str) -> bool:
        return False

    def _on_a_drive(self, path: str) -> bool:
        return path.startswith(self.mounts + os.sep)

    def _scandir(self, path="."):
        if isinstance(path, int):
            return REAL_SCANDIR(path)
        spelled = os.path.abspath(os.fspath(path))
        self.listed.append(spelled)
        if spelled in self.denied:
            raise PermissionError(errno.EACCES, "Permission denied", spelled)
        return REAL_SCANDIR(path)


class SeveralDrivesComputer(AnyDriveComputer):
    def __init__(self, test: SimpleTestCase) -> None:
        self.identities: dict[str, DriveIdentity] = {}
        self.remote: set[str] = set()
        self.locked: set[str] = set()
        self.asked: list[str] = []
        super().__init__(test)
        self.identities[self.usb] = DriveIdentity("1A2B3C4D", "FOTOS")

    def _more_doubles(self) -> list[tuple[str, Callable[..., object]]]:
        doubles: list[tuple[str, Callable[..., object]]] = []
        for module in ("api.photos.drive_switch", "api.directory_watcher.drive_watch"):
            doubles.append((f"{module}.connected_drives", self._drives))
        return [
            *doubles,
            ("api.photos.drive_switch.on_another_drive", self._on_a_drive),
            ("api.photos.drive_switch.drive_of", self._drive_of),
            ("api.photos.drive_switch.drive_identity", self._identity_of),
            ("api.directory_watcher.drive_watch.drive_identity", self._identity_of),
            ("api.directory_watcher.drive_watch.drive_places", self._places_of_drives),
            ("api.directory_watcher.drive_watch.silent_drives", lambda: [*self.locked]),
        ]

    def drive(self, name: str) -> str:
        return os.path.join(self.mounts, name)

    def comes_back_as(self, name: str) -> str:
        back = self.drive(name)
        os.rename(self.usb, back)
        self.identities[back] = self.identities.pop(self.usb)
        return back

    def add_copy(self, source: str, name: str, identity: DriveIdentity | None) -> str:
        copy = self.drive(name)
        shutil.copytree(source, copy)
        if identity is not None:
            self.identities[copy] = identity
        return copy

    def _drives(self) -> list[Drive]:
        names = sorted(os.listdir(self.mounts))
        drives = [Drive(self.drive(name), name) for name in names]
        return [
            drive._replace(remote=drive.path in self.remote)
            for drive in drives
            if drive.path not in self.locked
        ]

    def _is_network_drive(self, drive: str) -> bool:
        return drive in self.remote

    def _places_of_drives(self) -> tuple[str, ...]:
        names = sorted(os.listdir(self.mounts))
        return tuple(
            f"{name} {self.identities.get(self.drive(name))}" for name in names
        )

    def _drive_of(self, path: str) -> str:
        name = os.path.relpath(path, self.mounts).split(os.sep)[0]
        return self.drive(name)

    def _identity_of(self, drive: str) -> DriveIdentity | None:
        self.asked.append(drive)
        if drive in self.locked or not os.path.isdir(drive):
            return None
        return self.identities.get(drive)
