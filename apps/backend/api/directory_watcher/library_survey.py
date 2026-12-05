from __future__ import annotations

import os
from collections.abc import Iterable, Sequence
from hashlib import blake2b
from typing import NamedTuple

from django.conf import settings

from api.directory_watcher.scan_jobs import KnownPaths, left_out_folders
from api.directory_watcher.utils import (
    DirectoryWalk,
    Entry,
    arrived_at,
    skip_patterns,
)
from api.metadata.reader import get_sidecar_files_in_priority_order
from api.metadata.takeout import is_takeout_candidate
from api.mime import IMAGE_EXTENSIONS, VIDEO_EXTENSIONS, extension
from api.photos.indexed_mtimes import Observed, sidecar_key
from api.photos.media_files import is_metadata, is_raw, looks_like_media
from api.photos.paths import is_valid_path
from api.runtime.user_folders import hidden_in_home

WINDOWS_ONLINE_ONLY = 0x00400000 | 0x00040000 | 0x00001000
MAC_ONLINE_ONLY = 0x40000000


class Seen(NamedTuple):
    size: int
    mtime_ns: int
    changed_at: float
    online_only: bool


def seen(status: os.stat_result) -> Seen:
    attributes: int = getattr(status, "st_file_attributes", 0)
    flags: int = getattr(status, "st_flags", 0)
    online_only = bool(attributes & WINDOWS_ONLINE_ONLY or flags & MAC_ONLINE_ONLY)
    return Seen(status.st_size, status.st_mtime_ns, arrived_at(status), online_only)


def _beside_a_photo(path: str) -> bool:
    return is_metadata(path) or is_takeout_candidate(path)


def may_be_media(path: str) -> bool:
    ext = extension(path)
    return (
        not ext
        or ext in IMAGE_EXTENSIONS
        or ext in VIDEO_EXTENSIONS
        or is_raw(path)
        or is_metadata(path)
        or is_takeout_candidate(path)
    )


def never_watched(root: str) -> list[str]:
    folders = left_out_folders(root)
    if settings.LIBRARY_ON_ANY_DRIVE:
        folders += [
            folder
            for folder in hidden_in_home(settings.DATA_ROOT)
            if not is_valid_path(root, folder)
        ]
    return folders


class LibrarySurvey(DirectoryWalk):
    def __init__(self, root: str, excluded: Sequence[str]) -> None:
        super().__init__([], skip_patterns(), [*excluded, *never_watched(root)])
        self.root = root
        self.files: dict[str, Seen] = {}
        self.follows_links = False
        self.dangling: list[str] = []
        self._only: str | None = None

    def enter(self, entry: Entry, real_path: str) -> None:
        self.follows_links |= entry.link
        super().enter(entry, real_path)

    def take(self, entry: Entry) -> None:
        if not may_be_media(entry.path):
            return
        try:
            status = entry.status()
        except OSError:
            return
        if status.st_size:
            self.files[entry.path] = seen(status)

    def walk_subdirectory(self, directory: str, real_directory: str) -> None:
        if self._only in (None, directory):
            super().walk_subdirectory(directory, real_directory)

    def pass_by(self, entry: Entry) -> None:
        if entry.link:
            self._unreachable(entry.path)

    def _unreachable(self, path: str) -> None:
        linked = os.path.islink(path) or os.path.isjunction(path)
        if linked and not os.path.exists(path):
            self.dangling.append(path)

    def look_in(self, folder: str, below: bool) -> None:
        parts = self._parts(folder)
        if any(self.left_out(part) for part in parts):
            return
        real_folder = os.path.realpath(folder)
        if self.left_out_by_target(real_folder):
            return
        if not os.path.isdir(folder):
            for part in parts:
                self._unreachable(part)
            return
        self._only = None if below else folder
        self.walk_subdirectory(folder, real_folder)

    def passes_by(self, path: str) -> bool:
        if any(is_valid_path(path, link) for link in self.dangling):
            return True
        return any(self.left_out(part) for part in self._parts(path))

    def _parts(self, folder: str) -> list[str]:
        parts = []
        while is_valid_path(folder, self.root) and not is_valid_path(self.root, folder):
            parts.append(folder)
            folder = os.path.dirname(folder)
        return parts

    def matches(self, paths: list[str], known: KnownPaths) -> bool:
        recorded: set[str] = set()
        read_at: list[float] = []
        media = [path for path in paths if not _beside_a_photo(path)]
        for path in media:
            entry = known.get(path)
            if entry is None or entry.indexed is None or entry.read_at is None:
                return False
            if self.observed(path) != entry.indexed:
                return False
            recorded.update(entry.indexed.sidecars)
            read_at.append(entry.read_at.timestamp())
        return all(
            path in known or sidecar_key(path) in recorded
            if is_metadata(path)
            else self.files[path].changed_at <= min(read_at, default=0.0)
            for path in paths
            if _beside_a_photo(path)
        )

    def observed(self, path: str) -> Observed:
        sidecars = {
            sidecar_key(sidecar): self.files[sidecar].mtime_ns
            for sidecar in get_sidecar_files_in_priority_order(path)
            if sidecar in self.files
        }
        return Observed(self.files[path].mtime_ns, sidecars)

    def online_only(self, paths: Iterable[str]) -> bool:
        return any(self.files[path].online_only for path in paths)

    def fingerprint(self, paths: Iterable[str]) -> str:
        named = "\0".join(
            f"{path}\0{self.files[path].size}\0{self.files[path].mtime_ns}"
            for path in sorted(paths)
        )
        return blake2b(named.encode(errors="surrogatepass"), digest_size=8).hexdigest()

    def last_change(self, paths: Iterable[str]) -> float:
        return max(self.files[path].changed_at for path in paths)


def holds_a_photo(paths: Iterable[str]) -> bool:
    return any(extension(path) or looks_like_media(path) for path in paths)
