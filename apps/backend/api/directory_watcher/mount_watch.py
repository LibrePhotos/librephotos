import os
import re
from collections import Counter
from collections.abc import Iterable
from datetime import datetime
from typing import NamedTuple

from django.db import transaction
from django.utils import timezone

from api.directory_watcher.missing_guard import (
    library_root_problem,
    missing_photos_limit_off,
)
from api.models import File, LibraryMount, Photo, User
from api.photos.library_drives import AwayPlace, library_drives
from api.photos.paths import folder_path_q, is_valid_path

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
    if (now.fstype, now.device) != (known.fstype, known.device):
        return False
    return not (now.source and known.source and now.source != known.source)


def _described(mount: Mount) -> str:
    return " ".join(part for part in (mount.device, mount.fstype, mount.source) if part)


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
        rows = [
            row
            for row in LibraryMount.objects.owned_by(user)
            if self._in_library(row.path)
        ]
        self.remembered = {
            _key(row.path): Mount(row.path, row.device, row.fstype, row.source)
            for row in rows
        }
        self.confirmed_at = {_key(row.path): row.seen_at for row in rows}
        self.known_seen: dict[str, Counter[int]] = {
            key: Counter() for key in self.remembered
        }
        self.known_counts: dict[str, int] = {}
        self.changed: dict[str, tuple[Mount, Mount]] = {}
        self.candidates: list[str] | None = None
        self.current = self._read()
        self.known = {**self.current, **self.remembered}
        self.nested = {
            key: [
                other.path
                for other_key, other in self.known.items()
                if other_key != key and is_valid_path(other.path, mount.path)
            ]
            for key, mount in self.remembered.items()
        }
        self.devices: dict[str, int] = {}
        self.down: dict[str, str] = {}
        self.moved: dict[str, str] = {}
        self.held: dict[str, str] = {}
        self.unreadable: dict[str, str] = {}
        self.drives = library_drives(user, [root for root, _ in self.roots])
        self.holds_drives = True
        self.away: dict[AwayPlace, None] = {}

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

    def saw_on_disk(self, path: str, added_on: datetime | None = None) -> None:
        folder = os.path.dirname(path)
        key = _key(folder)
        if key not in self.devices:
            device = device_of(folder)
            if device is None:
                return
            self.devices[key] = device
        if added_on is None:
            return
        for mount_key, mount in self.remembered.items():
            if added_on <= self.confirmed_at[mount_key] and self._directly_under(
                path, mount_key, mount
            ):
                self.known_seen[mount_key][self.devices[key]] += 1

    def _directly_under(self, path: str, key: str, mount: Mount) -> bool:
        return is_valid_path(path, mount.path) and not any(
            is_valid_path(path, nested) for nested in self.nested[key]
        )

    def counted(self, path: str, found: bool, added_on: datetime) -> None:
        if self.drives is not None:
            self.drives.counted(path, found, added_on)

    def saw_unreadable(self, path: str) -> None:
        folders = [mount.path for mount in self.known.values()]
        folders += [root for root, _ in self.roots]
        holding = [folder for folder in folders if is_valid_path(path, folder)]
        folder = max(holding, key=len) if holding else os.path.dirname(path)
        self.unreadable[_key(folder)] = folder

    def check(self, gone: Iterable[str]) -> None:
        self.current = self._read()
        limit_off = missing_photos_limit_off()
        self.holds_drives = not limit_off
        if self.drives is not None:
            self.drives.refresh()
        self.down = {}
        for key, now in self.current.items():
            known = self.known.setdefault(key, now)
            if not same_share(now, known) and not limit_off:
                if not self._relearned(key, now):
                    self.down[key] = known.path
                    self.changed[key] = (known, now)
                    continue
                self.known[key] = now
                self.changed.pop(key, None)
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

    def _relearned(self, key: str, now: Mount) -> bool:
        if key not in self.remembered:
            return False
        device = device_of(now.path)
        if device is None:
            return False
        total = self._known_count(key)
        return total == 0 or 2 * self.known_seen[key][device] > total

    def _known_count(self, key: str) -> int:
        if key not in self.known_counts:
            known = Photo.objects.owned_by(self.user).filter(
                added_on__lte=self.confirmed_at[key]
            )
            files = File.objects.filter(photo__in=known).filter(
                folder_path_q("path", self.remembered[key].path)
            )
            for nested in self.nested[key]:
                files = files.exclude(folder_path_q("path", nested))
            self.known_counts[key] = files.distinct().count()
        return self.known_counts[key]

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
        away = self.drives.away(path) if self.drives and self.holds_drives else None
        if away is not None:
            self.away[away] = None
            return away.place
        for key, folder in (*self.down.items(), *self.moved.items()):
            if is_valid_path(path, folder):
                self.held[key] = folder
                return folder
        return None

    def notices(self, outcome: str) -> list[str]:
        return [
            *(self._away_notice(away, outcome) for away in self.away),
            *(
                self._held_notice(key, folder, outcome)
                for key, folder in self.held.items()
            ),
            *(
                f"{folder}: files that could not be read were not {outcome}"
                for folder in self.unreadable.values()
            ),
        ]

    @staticmethod
    def _away_notice(away: AwayPlace, outcome: str) -> str:
        if not away.connected:
            return f"{away.place} is not connected; nothing was {outcome} there"
        return (
            f"{away.place} looks like another drive, not the one with your photos;"
            f" nothing was {outcome} there. Plug in the drive with your photos and"
            " scan again."
        )

    def _held_notice(self, key: str, folder: str, outcome: str) -> str:
        if key not in self.changed:
            return f"{folder} looks unmounted; nothing was {outcome} there"
        if self.drives is not None:
            return self._away_notice(AwayPlace(folder, True), outcome)
        known, now = self.changed[key]
        return (
            f"{folder} is mounted from {_described(now)} now, not from"
            f" {_described(known)}; nothing was {outcome} there. If it is the"
            " same share mounted again, a scan with it mounted recognises it."
            " If it is another disk on purpose, ask an administrator to scan"
            " once with the missing photos limit at 100%, then set it back"
        )

    def remember(self) -> None:
        limit_off = missing_photos_limit_off()
        if self.drives is not None:
            self.drives.remember(accept=limit_off)
        seen_at = timezone.now()
        keep: dict[str, tuple[Mount, datetime]] = {}
        for key, known in self.known.items():
            now = self.current.get(key)
            if now is not None and key not in self.down:
                keep[key] = (now, seen_at)
            elif now is not None or not limit_off:
                keep[key] = (
                    self.remembered.get(key, known),
                    self.confirmed_at.get(key, seen_at),
                )
        rows = LibraryMount.objects.owned_by(self.user)
        with transaction.atomic():
            rows.exclude(path__in=[mount.path for mount, _ in keep.values()]).delete()
            for mount, confirmed in keep.values():
                rows.update_or_create(
                    path=mount.path,
                    defaults={
                        "device": mount.device,
                        "fstype": mount.fstype,
                        "source": mount.source,
                        "seen_at": confirmed,
                    },
                    create_defaults={
                        "owner": self.user,
                        "device": mount.device,
                        "fstype": mount.fstype,
                        "source": mount.source,
                        "seen_at": confirmed,
                    },
                )
