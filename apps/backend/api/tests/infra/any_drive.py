import errno
import os
import shutil
import sys
import tempfile
from unittest import mock

from django.test import SimpleTestCase, override_settings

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
        for target, replacement in (
            ("api.photos.allowed_folders.connected_drives", self._drives),
            ("api.photos.allowed_folders.on_another_drive", self._on_a_drive),
            ("api.photos.allowed_folders.drive_of", lambda path: self.usb),
            ("api.photos.library_drives.on_another_drive", self._on_a_drive),
            ("api.photos.library_drives.drive_of", lambda path: self.usb),
            ("api.photos.library_drives.drive_identity", lambda drive: self.identity),
            ("api.runtime.user_folders._locations", lambda home: {}),
            ("os.scandir", self._scandir),
        ):
            patcher = mock.patch(target, replacement)
            patcher.start()
            test.addCleanup(patcher.stop)

    def folder(self, *parts: str) -> str:
        path = os.path.join(self.root, *parts)
        os.makedirs(path, exist_ok=True)
        return path

    def in_home(self, *parts: str) -> str:
        return self.folder("home", "heinz", *parts)

    def on_usb(self, *parts: str) -> str:
        return self.folder("mounts", "FOTOS", *parts)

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
