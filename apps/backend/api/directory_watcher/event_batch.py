from __future__ import annotations

import os
import threading
import time
from collections.abc import Callable, Sequence
from typing import NamedTuple

from api.mime import (
    IMAGE_EXTENSIONS,
    METADATA_EXTENSIONS,
    RAW_EXTENSIONS,
    TAKEOUT_JSON_EXTENSION,
    VIDEO_EXTENSIONS,
    extension,
)
from api.photos.paths import is_valid_path

QUIET_SECONDS = 10.0
LONGEST_SECONDS = 300.0
MOST_PLACES = 1000

WATCHED_EXTENSIONS = (
    IMAGE_EXTENSIONS
    | VIDEO_EXTENSIONS
    | RAW_EXTENSIONS
    | METADATA_EXTENSIONS
    | {TAKEOUT_JSON_EXTENSION}
)


class Work(NamedTuple):
    folders: list[str]
    trees: list[str]


class Batch:
    def __init__(self, now: Callable[[], float] = time.monotonic) -> None:
        self._now = now
        self._lock = threading.Lock()
        self._folders: dict[str, None] = {}
        self._trees: dict[str, None] = {}
        self._first = 0.0
        self._last = 0.0

    def folder(self, path: str) -> None:
        self._note(self._folders, path)

    def tree(self, path: str) -> None:
        self._note(self._trees, path)

    def _note(self, places: dict[str, None], path: str) -> None:
        with self._lock:
            now = self._now()
            if not self._folders and not self._trees:
                self._first = now
            places[path] = None
            self._last = now

    def __len__(self) -> int:
        return len(self._folders) + len(self._trees)

    def due(self) -> bool:
        with self._lock:
            now = self._now()
            return bool(self._folders or self._trees) and (
                now - self._last >= QUIET_SECONDS
                or now - self._first >= LONGEST_SECONDS
            )

    def take(self) -> Work:
        with self._lock:
            folders, trees = list(self._folders), list(self._trees)
            self._folders, self._trees = {}, {}
        return _joined(folders, trees)


def _joined(folders: list[str], trees: list[str]) -> Work:
    kept: list[str] = []
    beside: list[str] = []
    for path in sorted(trees, key=len):
        if any(is_valid_path(path, tree) for tree in kept):
            continue
        if not os.path.isfile(path):
            kept.append(path)
        elif not extension(path):
            beside.append(os.path.dirname(path))
    outside = [
        folder
        for folder in dict.fromkeys([*folders, *beside])
        if not any(is_valid_path(folder, tree) for tree in kept)
    ]
    return Work(outside, kept)


class FolderHints:
    def __init__(self, root: str, left_out: Sequence[str], batch: Batch) -> None:
        self._root = root
        self._left_out = left_out
        self._batch = batch

    def _passed_by(self, path: str) -> bool:
        below = os.path.relpath(path, self._root)
        if below == os.curdir:
            return False
        if any(part.startswith(".") for part in below.split(os.sep)):
            return True
        return any(is_valid_path(path, folder) for folder in self._left_out)

    def changed(self, path: str) -> None:
        ext = extension(path)
        if ext != TAKEOUT_JSON_EXTENSION and ext in WATCHED_EXTENSIONS:
            self._note(os.path.dirname(path), path, self._batch.folder)

    def came_or_went(self, path: str) -> None:
        if extension(path) in WATCHED_EXTENSIONS:
            self._note(os.path.dirname(path), path, self._batch.folder)
        elif path != self._root:
            self._note(path, path, self._batch.tree)

    def _note(self, place: str, path: str, note: Callable[[str], None]) -> None:
        if self._passed_by(path):
            return
        if len(self._batch) < MOST_PLACES:
            note(place)
        else:
            self._batch.tree(self._root)

    def lost(self) -> None:
        self._batch.tree(self._root)
