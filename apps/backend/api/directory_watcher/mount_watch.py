import os
import re
from collections.abc import Iterable

from api.directory_watcher.missing_guard import (
    library_root_problem,
    missing_photos_limit_off,
)
from api.models import User
from api.photos.paths import is_valid_path

MOUNTINFO = "/proc/self/mountinfo"
_OCTAL_ESCAPE = re.compile(r"\\([0-7]{3})")


def read_mount_table() -> list[str] | None:
    try:
        with open(MOUNTINFO, encoding="utf-8", errors="surrogateescape") as handle:
            rows = [line.split(" ") for line in handle.read().splitlines()]
    except OSError:
        return None
    return [_OCTAL_ESCAPE.sub(_unescape, row[4]) for row in rows if len(row) > 4]


def _unescape(match: re.Match[str]) -> str:
    return chr(int(match.group(1), 8))


def device_of(path: str) -> int | None:
    try:
        return os.stat(path).st_dev
    except OSError:
        return None


def _key(path: str) -> str:
    return os.path.normcase(os.path.normpath(os.path.abspath(path)))


def _subfolders(root: str) -> list[str]:
    try:
        with os.scandir(root) as entries:
            return [
                entry.path for entry in entries if entry.is_dir(follow_symlinks=False)
            ]
    except OSError:
        return []


def _mounts_under(root: str, table: list[str] | None) -> dict[str, str]:
    if table is not None:
        found = [path for path in table if is_valid_path(path, root)]
    else:
        candidates = [root, *_subfolders(root)]
        found = [path for path in candidates if os.path.ismount(path)]
    return {_key(path): os.path.normpath(path) for path in found}


class MountWatch:
    def __init__(self, user: User, roots: Iterable[str]) -> None:
        self.user = user
        self.roots = [root for root in roots if root]
        self.seen = {
            _key(path): path for path in user.library_mounts if self._in_library(path)
        }
        self.current = self._read()
        self.seen.update(self.current)
        self.devices: dict[str, int] = {}
        self.down: dict[str, str] = {}
        self.moved: dict[str, str] = {}
        self.held: dict[str, str] = {}

    def _in_library(self, path: str) -> bool:
        return any(is_valid_path(path, root) for root in self.roots)

    def _read(self) -> dict[str, str]:
        table = read_mount_table()
        current: dict[str, str] = {}
        for root in self.roots:
            current.update(_mounts_under(root, table))
        return current

    def saw_on_disk(self, path: str) -> None:
        folder = os.path.dirname(path)
        key = _key(folder)
        if key in self.devices:
            return
        device = device_of(folder)
        if device is not None:
            self.devices[key] = device

    def check(self, gone: Iterable[str]) -> None:
        self.current = self._read()
        limit_off = missing_photos_limit_off()
        self.down = {}
        for key, path in {**self.seen, **self.current}.items():
            if key not in self.current:
                if not limit_off:
                    self.down[key] = path
            elif library_root_problem(self.user, path, "The folder") is not None:
                self.down[key] = path
        self.seen.update(self.current)
        devices: dict[str, int | None] = {}
        self.moved = {}
        for path in gone:
            folder = self._moved_mount(path, devices)
            if folder is not None:
                self.moved[_key(folder)] = folder

    def _moved_mount(self, path: str, devices: dict[str, int | None]) -> str | None:
        folder = os.path.dirname(path)
        recorded = self.devices.get(_key(folder))
        if recorded is None:
            return None
        existing = folder
        while (device := self._device(existing, devices)) is None:
            parent = os.path.dirname(existing)
            if parent == existing:
                return None
            existing = parent
        return None if device == recorded else os.path.normpath(existing)

    @staticmethod
    def _device(path: str, devices: dict[str, int | None]) -> int | None:
        key = _key(path)
        if key not in devices:
            devices[key] = device_of(path)
        return devices[key]

    def holder(self, path: str) -> str | None:
        for key, folder in (*self.down.items(), *self.moved.items()):
            if is_valid_path(path, folder):
                self.held[key] = folder
                return folder
        return None

    def remember(self) -> None:
        kept = dict(self.current)
        if not missing_photos_limit_off():
            kept.update(self.seen)
        paths = sorted(kept.values())
        if paths != sorted(self.user.library_mounts):
            User.objects.filter(pk=self.user.pk).update(library_mounts=paths)
            self.user.library_mounts = paths
