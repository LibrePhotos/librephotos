import os
import re
from collections.abc import Iterable
from typing import NamedTuple

from django.db import transaction
from django.utils import timezone

from api.directory_watcher.missing_guard import (
    library_root_problem,
    missing_photos_limit_off,
)
from api.models import LibraryMount, User
from api.photos.paths import is_valid_path

MOUNTINFO = "/proc/self/mountinfo"
_OCTAL_ESCAPE = re.compile(r"\\([0-7]{3})")


class Mount(NamedTuple):
    path: str
    device: str
    fstype: str = ""
    source: str = ""


def read_mount_table() -> list[Mount] | None:
    try:
        with open(MOUNTINFO, encoding="utf-8", errors="surrogateescape") as handle:
            lines = handle.read().splitlines()
    except OSError:
        return None
    return [mount for line in lines if (mount := _parse_mountinfo(line))]


def _parse_mountinfo(line: str) -> Mount | None:
    head, separator, tail = line.partition(" - ")
    fields = head.split(" ")
    rest = tail.split(" ")
    if not separator or len(fields) < 5:
        return None
    source = _unescape(rest[1]) if len(rest) > 1 else ""
    return Mount(_unescape(fields[4]), fields[2], rest[0], source)


def _unescape(text: str) -> str:
    return _OCTAL_ESCAPE.sub(lambda match: chr(int(match.group(1), 8)), text)


def device_of(path: str) -> int | None:
    try:
        return os.stat(path).st_dev
    except OSError:
        return None


def _key(path: str) -> str:
    return os.path.normcase(os.path.normpath(os.path.abspath(path)))


def same_share(now: Mount, known: Mount) -> bool:
    if now.fstype != known.fstype:
        return False
    return now.device == known.device or bool(now.source and now.source == known.source)


def _subfolders(root: str) -> list[str]:
    try:
        with os.scandir(root) as entries:
            return [
                entry.path for entry in entries if entry.is_dir(follow_symlinks=False)
            ]
    except OSError:
        return []


def _spelled(path: str, real_root: str, root: str) -> str:
    relative = os.path.relpath(path, real_root)
    return os.path.normpath(
        root if relative == os.curdir else os.path.join(root, relative)
    )


def _probed(path: str) -> Mount | None:
    if not os.path.ismount(path):
        return None
    device = device_of(path)
    return None if device is None else Mount(os.path.normpath(path), str(device))


class MountWatch:
    def __init__(self, user: User, roots: Iterable[str]) -> None:
        self.user = user
        self.roots = [(root, os.path.realpath(root)) for root in roots if root]
        rows = LibraryMount.objects.owned_by(user)
        self.remembered = {
            _key(row.path): Mount(row.path, row.device, row.fstype, row.source)
            for row in rows
            if self._in_library(row.path)
        }
        self.candidates: list[str] | None = None
        self.current = self._read()
        self.known = {**self.current, **self.remembered}
        self.devices: dict[str, int] = {}
        self.down: dict[str, str] = {}
        self.moved: dict[str, str] = {}
        self.held: dict[str, str] = {}
        self.unreadable: dict[str, str] = {}

    def _in_library(self, path: str) -> bool:
        return any(is_valid_path(path, root) for root, _ in self.roots)

    def _read(self) -> dict[str, Mount]:
        table = read_mount_table()
        found = self._from_table(table) if table is not None else self._probe()
        return {_key(mount.path): mount for mount in found}

    def _from_table(self, table: list[Mount]) -> list[Mount]:
        found: list[Mount] = []
        for root, real_root in self.roots:
            for mount in table:
                if is_valid_path(mount.path, real_root):
                    path = _spelled(mount.path, real_root, root)
                    found.append(mount._replace(path=path))
        return found

    def _probe(self) -> list[Mount]:
        if self.candidates is None:
            children = [child for root, _ in self.roots for child in _subfolders(root)]
            self.candidates = [path for path in children if os.path.ismount(path)]
        paths = {
            _key(path): path
            for path in [
                *(root for root, _ in self.roots),
                *self.candidates,
                *(mount.path for mount in self.remembered.values()),
            ]
        }
        return [mount for path in paths.values() if (mount := _probed(path))]

    def saw_on_disk(self, path: str) -> None:
        folder = os.path.dirname(path)
        key = _key(folder)
        if key in self.devices:
            return
        device = device_of(folder)
        if device is not None:
            self.devices[key] = device

    def saw_unreadable(self, path: str) -> None:
        folders = [mount.path for mount in self.known.values()]
        folders += [root for root, _ in self.roots]
        holding = [folder for folder in folders if is_valid_path(path, folder)]
        folder = max(holding, key=len) if holding else os.path.dirname(path)
        self.unreadable[_key(folder)] = folder

    def check(self, gone: Iterable[str]) -> None:
        self.current = self._read()
        limit_off = missing_photos_limit_off()
        self.down = {}
        for key, now in self.current.items():
            known = self.known.setdefault(key, now)
            if not same_share(now, known) and not limit_off:
                if not self._relearned(now):
                    self.down[key] = known.path
                    continue
                self.known[key] = now
            if library_root_problem(self.user, now.path, "The folder") is not None:
                self.down[key] = now.path
        if not limit_off:
            for key, known in self.known.items():
                if key not in self.current:
                    self.down[key] = known.path
        devices: dict[str, int | None] = {}
        self.moved = {}
        for path in gone:
            folder = self._moved_mount(path, devices)
            if folder is not None:
                self.moved[_key(folder)] = folder

    def _relearned(self, now: Mount) -> bool:
        device = device_of(now.path)
        return device is not None and any(
            seen == device
            for folder, seen in self.devices.items()
            if is_valid_path(folder, now.path)
        )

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

    def notices(self, outcome: str) -> list[str]:
        return [
            *(
                f"{folder} looks unmounted; nothing was {outcome} there"
                for folder in self.held.values()
            ),
            *(
                f"{folder}: files that could not be read were not {outcome}"
                for folder in self.unreadable.values()
            ),
        ]

    def remember(self) -> None:
        limit_off = missing_photos_limit_off()
        keep: dict[str, Mount] = {}
        for key, known in self.known.items():
            now = self.current.get(key)
            if now is not None and key not in self.down:
                keep[key] = now
            elif now is not None or not limit_off:
                keep[key] = self.remembered.get(key, known)
        rows = LibraryMount.objects.owned_by(self.user)
        seen_at = timezone.now()
        with transaction.atomic():
            rows.exclude(path__in=[mount.path for mount in keep.values()]).delete()
            for mount in keep.values():
                rows.update_or_create(
                    path=mount.path,
                    defaults={
                        "device": mount.device,
                        "fstype": mount.fstype,
                        "source": mount.source,
                        "seen_at": seen_at,
                    },
                    create_defaults={
                        "owner": self.user,
                        "device": mount.device,
                        "fstype": mount.fstype,
                        "source": mount.source,
                        "seen_at": seen_at,
                    },
                )
