from __future__ import annotations

import logging
import ntpath
import os
import sys
import threading
import time
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field

import psutil
from constance import config as site_config
from django.db import connection
from django.utils import timezone

from api.directory_watcher.event_batch import Batch, FolderHints
from api.directory_watcher.event_places import Place, place_of
from api.directory_watcher.library_check import (
    Places,
    check_waiting,
    request_check,
)
from api.directory_watcher.library_gone import library_busy
from api.directory_watcher.library_survey import never_watched
from api.models import LibraryLook, User
from api.photos.paths import excluded_folders, library_roots
from api.runtime.drives import drive_places, on_another_drive
from api.runtime.folder_events import (
    FolderEvents,
    Hints,
    TooManyFoldersError,
    watch_folder,
)

logger = logging.getLogger(__name__)

HOUR = 3600.0
TICK_SECONDS = 5.0
SWITCHED_OFF_TICK_SECONDS = 60.0
RETRY_SECONDS = 60.0
LIMITED_RETRY_SECONDS = 300.0
SETTLE_SECONDS = 60.0
LONGEST_WAIT_SECONDS = 600.0
IDLE_PERCENT = 50.0
LOOK_EVERY = {
    Place.LOCAL: 24 * HOUR,
    Place.VIRTUAL: HOUR,
    Place.LIMITED: HOUR,
    Place.NETWORK: 6 * HOUR,
}


TRY_AGAIN_AFTER = {
    Place.LOCAL: RETRY_SECONDS,
    Place.VIRTUAL: HOUR,
    Place.LIMITED: LIMITED_RETRY_SECONDS,
    Place.NETWORK: 6 * HOUR,
    Place.AWAY: RETRY_SECONDS,
}


@dataclass
class _Root:
    place: Place = Place.AWAY
    events: FolderEvents | None = None
    tried_at: float = float("-inf")
    look_at: float = 0.0
    looked_at: float | None = None
    was_away: bool = False
    drive: str = ""


@dataclass
class _Library:
    user: User
    batch: Batch
    roots: dict[str, _Root] = field(default_factory=dict)
    has_links: bool = False
    remembered: dict[str, str] = field(default_factory=dict)
    left_out: list[str] = field(default_factory=list)


class FolderWatch:
    def __init__(
        self,
        now: Callable[[], float] = time.monotonic,
        watch: Callable[[str, Hints], FolderEvents] = watch_folder,
        place: Callable[[str], Place] = place_of,
        drives: Callable[[], tuple[str, ...]] = drive_places,
        idle: Callable[[], bool] = lambda: psutil.cpu_percent() < IDLE_PERCENT,
    ) -> None:
        self._now = now
        self._watch = watch
        self._place = place
        self._read_drives = drives
        self._idle = idle
        self._drives: tuple[str, ...] = ()
        self._libraries: dict[int, _Library] = {}
        self._on = True

    def tick(self) -> float:
        return TICK_SECONDS if self._on else SWITCHED_OFF_TICK_SECONDS

    def look(self) -> None:
        self._on = bool(site_config.LIBRARY_WATCH)
        if not self._on:
            self.stop()
            return
        self._follow_drives()
        self._follow_libraries()
        idle = self._idle()
        for library in self._libraries.values():
            for path, root in library.roots.items():
                self._follow_root(library, path, root)
                self._look_when_due(library, path, root, idle)
            self._hand_over(library)

    def stop(self) -> None:
        for library in self._libraries.values():
            for root in library.roots.values():
                _close(root)
        self._libraries = {}

    def _follow_drives(self) -> None:
        drives = self._read_drives()
        if drives == self._drives:
            return
        self._drives = drives
        for library in self._libraries.values():
            for path, root in library.roots.items():
                drive = drive_entry(path, drives)
                if drive == root.drive:
                    continue
                root.drive = drive
                _start_over(root)

    def _follow_libraries(self) -> None:
        users = User.objects.filter(is_active=True).exclude(scan_directory="")
        found = {user.pk: user for user in users}
        for pk in self._libraries.keys() - found.keys():
            for root in self._libraries.pop(pk).roots.values():
                _close(root)
        linked = set(
            LibraryLook.objects.filter(has_links=True).values_list("owner", flat=True)
        )
        for pk, user in found.items():
            library = self._libraries.setdefault(pk, _Library(user, Batch(self._now)))
            library.user = user
            library.has_links = pk in linked
            left_out = excluded_folders(user)
            if left_out != library.left_out:
                library.left_out = left_out
                for root in library.roots.values():
                    _start_over(root)
            roots = library_roots(user)
            for path in library.roots.keys() - set(roots):
                _close(library.roots.pop(path))
            for path in roots:
                if path not in library.roots:
                    library.roots[path] = _Root(drive=drive_entry(path, self._drives))

    def _follow_root(self, library: _Library, path: str, root: _Root) -> None:
        if root.events is not None and root.events.alive():
            return
        now = self._now()
        if root.events is not None:
            _close(root)
            root.tried_at = now
            root.place = Place.AWAY
            root.was_away = True
        if now - root.tried_at < TRY_AGAIN_AFTER[root.place]:
            return
        was = root.place
        root.tried_at = now
        root.place = self._start(library, path, root)
        self._remember_places(library)
        if root.place is not was:
            root.look_at = now + SETTLE_SECONDS
            root.looked_at = None
            self._note_return(library, path, root)

    def _note_return(self, library: _Library, path: str, root: _Root) -> None:
        if root.place is Place.AWAY:
            root.was_away = True
        elif root.was_away or root.place is not Place.LOCAL or on_another_drive(path):
            root.was_away = False
            LibraryLook.objects.owned_by(library.user).update(
                back_at=timezone.now(), given_up=[]
            )

    def _start(self, library: _Library, path: str, root: _Root) -> Place:
        if not os.path.isdir(path):
            return Place.AWAY
        place = self._place(path)
        if place is Place.NETWORK:
            return place
        left_out = [*never_watched(path), *library.left_out]
        hints = FolderHints(path, left_out, library.batch)
        try:
            root.events = self._watch(path, hints)
        except TooManyFoldersError:
            logger.warning(
                "The system allows too few watched folders for this library."
                " New photos are looked for every hour, and the watch is tried"
                " again every 5 minutes. Raise fs.inotify.max_user_watches to"
                " notice them at once."
            )
            return Place.LIMITED
        except Exception:
            logger.exception("Could not watch a library folder")
            return Place.VIRTUAL
        return place

    def _look_when_due(
        self, library: _Library, path: str, root: _Root, idle: bool
    ) -> None:
        if root.place is Place.AWAY:
            return
        now = self._now()
        due = root.look_at
        if root.looked_at is not None:
            due = root.looked_at + _pause(path, root.place, library.has_links)
        if now < due or (not idle and now < due + LONGEST_WAIT_SECONDS):
            return
        root.looked_at = now
        library.batch.tree(path)

    def _hand_over(self, library: _Library) -> None:
        user = library.user
        if not library.batch.due() or check_waiting(user.pk) or library_busy(user):
            return
        work = library.batch.take()
        if not work.folders and not work.trees:
            return
        try:
            request_check(user, Places(work.folders, work.trees))
        except Exception:
            for folder in work.folders:
                library.batch.folder(folder)
            for tree in work.trees:
                library.batch.tree(tree)
            raise

    def _remember_places(self, library: _Library) -> None:
        places = {path: str(root.place) for path, root in library.roots.items()}
        if places != library.remembered:
            LibraryLook.objects.update_or_create(
                owner=library.user, defaults={"places": places}
            )
            library.remembered = places


def _pause(path: str, place: Place, has_links: bool) -> float:
    if place is not Place.LOCAL:
        return LOOK_EVERY[place]
    if on_another_drive(path):
        return float("inf")
    return LOOK_EVERY[Place.VIRTUAL if has_links else place]


def drive_entry(path: str, drives: Iterable[str], system: str = sys.platform) -> str:
    if system == "win32":
        letter = ntpath.splitdrive(path)[0][:1].upper()
        return next((d for d in drives if d.split(" ", 1)[0] == letter), "")
    holding = [d for d in drives if _holds(_mount_of(d, system), path)]
    return max(holding, key=lambda d: len(_mount_of(d, system)), default="")


def _mount_of(entry: str, system: str) -> str:
    return entry.rsplit(" ", 1)[0] if system == "darwin" else entry


def _holds(mount: str, path: str) -> bool:
    return path == mount or path.startswith(mount.rstrip("/") + "/")


def _start_over(root: _Root) -> None:
    root.tried_at = float("-inf")
    if root.events is not None:
        _close(root)
        root.place = Place.AWAY


def _close(root: _Root) -> None:
    if root.events is not None:
        root.events.stop()
        root.events = None


def run(stopping: threading.Event, watch: FolderWatch | None = None) -> None:
    watch = watch or FolderWatch()
    try:
        while not stopping.wait(watch.tick()):
            try:
                watch.look()
            except Exception:
                logger.exception("Could not look after the watched folders")
            finally:
                connection.close_if_unusable_or_obsolete()
    finally:
        watch.stop()
        connection.close()
