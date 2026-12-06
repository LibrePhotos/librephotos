from __future__ import annotations

import errno
import logging
import os
import sys
import threading
from collections.abc import Callable, Sequence
from typing import TYPE_CHECKING, Protocol

from watchdog.events import (
    DirCreatedEvent,
    DirDeletedEvent,
    DirMovedEvent,
    EventsLostEvent,
    FileClosedEvent,
    FileCreatedEvent,
    FileDeletedEvent,
    FileMovedEvent,
)
from watchdog.observers.api import EventEmitter, EventQueue, ObservedWatch

from api.runtime.drives import on_another_drive

if TYPE_CHECKING:
    from watchdog.events import FileSystemEvent

READ_SECONDS = 1.0
STOP_SECONDS = 10.0
MAC_LATENCY_SECONDS = 1.0
INOTIFY_LOGGER = "watchdog.observers.inotify"
UNABLE_TO_WATCH = "Unable to watch %r: %s"

logger = logging.getLogger(__name__)


class TooManyFoldersError(Exception):
    pass


class OutOfWatches(logging.Filter):
    def __init__(self, folder: str) -> None:
        super().__init__()
        self._folder = folder
        self.reached = False

    def filter(self, record: logging.LogRecord) -> bool:
        args = record.args if isinstance(record.args, tuple) else ()
        path = args[0] if args else None
        if record.msg != UNABLE_TO_WATCH or not isinstance(path, (bytes, str)):
            return True
        if not _inside(os.fsdecode(path), self._folder):
            return True
        if not self.reached:
            logger.warning("The system allows too few watched folders for a new folder")
        self.reached = True
        return False


class HeardWarnings:
    def __init__(self, name: str) -> None:
        self._log = logging.getLogger(name)
        self._lock = threading.Lock()
        self._held = 0
        self._kept = (logging.NOTSET, False)

    def hold(self, listener: logging.Filter) -> None:
        with self._lock:
            if self._held == 0:
                self._kept = (self._log.level, self._log.disabled)
            self._held += 1
            self._log.addFilter(listener)
            self._log.disabled = False
            if not self._log.isEnabledFor(logging.WARNING):
                self._log.setLevel(logging.WARNING)

    def release(self, listener: logging.Filter) -> None:
        with self._lock:
            if listener not in self._log.filters:
                return
            self._log.removeFilter(listener)
            self._held -= 1
            if self._held == 0:
                level, disabled = self._kept
                self._log.setLevel(level)
                self._log.disabled = disabled


def _inside(path: str, folder: str) -> bool:
    return path == folder or path.startswith(os.path.join(folder, ""))


class Hints(Protocol):
    def changed(self, path: str) -> None: ...

    def came_or_went(self, path: str) -> None: ...

    def lost(self) -> None: ...


class FolderEvents:
    def __init__(
        self,
        emitter: EventEmitter,
        healthy: Callable[[], bool] = lambda: True,
        ended: Callable[[], object] = lambda: None,
    ) -> None:
        self._emitter = emitter
        self._healthy = healthy
        self._ended = ended

    def alive(self) -> bool:
        return self._emitter.is_alive() and self._healthy()

    def stop(self) -> None:
        self._emitter.stop()
        self._emitter.join(STOP_SECONDS)
        self._ended()


def watch_folder(root: str, hints: Hints) -> FolderEvents:
    try:
        return _watch(root, hints)
    except OSError as error:
        if error.errno in (errno.ENOSPC, errno.EMFILE):
            raise TooManyFoldersError(str(error)) from error
        raise


class _Spelled:
    def __init__(self, root: str, watched: str) -> None:
        self._root = root
        self._watched = watched

    def path(self, path: str | bytes) -> str:
        below = os.path.relpath(os.fsdecode(path), self._watched)
        return self._root if below == os.curdir else os.path.join(self._root, below)


if sys.platform == "win32":
    from watchdog.observers import winapi
    from watchdog.observers.read_directory_changes import WindowsApiEmitter

    from api.runtime.windows_eject import EjectNotice

    NOTICED = (
        winapi.FILE_NOTIFY_CHANGE_FILE_NAME
        | winapi.FILE_NOTIFY_CHANGE_DIR_NAME
        | winapi.FILE_NOTIFY_CHANGE_ATTRIBUTES
        | winapi.FILE_NOTIFY_CHANGE_LAST_WRITE
    )

    class _WindowsEvents(WindowsApiEmitter):
        def __init__(self, root: str, hints: Hints) -> None:
            watch = ObservedWatch(root, recursive=True)
            super().__init__(
                EventQueue(), watch, timeout=READ_SECONDS, notify_filter=NOTICED
            )
            self._folder = root
            self._hints = hints

        def reads(self) -> bool:
            reader = self._reader
            thread = reader._reader_thread if reader is not None else None
            return thread is not None and thread.is_alive()

        def folder_handle(self) -> int:
            reader = self._reader
            handle = reader._handle if reader is not None else None
            if handle is None:
                raise OSError("the folder cannot be opened")
            return int(getattr(handle, "value", handle) or 0)

        def queue_events(self, timeout: float) -> None:
            reader = self._reader
            if reader is None:
                return
            for event in reader.get_events(timeout):
                path = os.path.join(self._folder, event.src_path)
                if event.is_overflow:
                    self._hints.lost()
                elif event.is_removed_self:
                    self.stop()
                elif event.is_modified or event.is_attrib:
                    self._hints.changed(path)
                else:
                    self._hints.came_or_went(path)

    def _watch(root: str, hints: Hints) -> FolderEvents:
        emitter = _WindowsEvents(root, hints)
        emitter.start()
        if not on_another_drive(root):
            return FolderEvents(emitter, emitter.reads)
        try:
            notice = EjectNotice(emitter.folder_handle(), emitter.stop)
        except OSError:
            emitter.stop()
            raise
        return FolderEvents(emitter, emitter.reads, notice.end)

elif sys.platform == "darwin":
    from watchdog.observers.fsevents import FSEventsEmitter

    class _MacEvents(FSEventsEmitter):
        def __init__(self, root: str, hints: Hints) -> None:
            real = os.path.realpath(root)
            super().__init__(
                EventQueue(),
                ObservedWatch(real, recursive=True),
                timeout=READ_SECONDS,
                latency=MAC_LATENCY_SECONDS,
            )
            self._spelled = _Spelled(root, real)
            self._hints = hints

        def queue_events(self, timeout: float, events: Sequence[_Native] = ()) -> None:
            for event in events:
                if event.is_root_changed:
                    self.stop()
                elif (
                    event.must_scan_subdirs
                    or event.is_user_dropped
                    or event.is_kernel_dropped
                ):
                    self._hints.lost()
                elif event.is_created or event.is_removed or event.is_renamed:
                    self._hints.came_or_went(self._spelled.path(event.path))
                else:
                    self._hints.changed(self._spelled.path(event.path))

    class _Native(Protocol):
        path: str
        is_root_changed: bool
        must_scan_subdirs: bool
        is_user_dropped: bool
        is_kernel_dropped: bool
        is_created: bool
        is_removed: bool
        is_renamed: bool

    def _watch(root: str, hints: Hints) -> FolderEvents:
        emitter = _MacEvents(root, hints)
        emitter.start()
        return FolderEvents(emitter)

else:
    from watchdog.observers.inotify import InotifyEmitter

    CAME_OR_WENT = (
        DirCreatedEvent,
        DirDeletedEvent,
        DirMovedEvent,
        FileCreatedEvent,
        FileDeletedEvent,
        FileMovedEvent,
    )

    class _LinuxEvents(InotifyEmitter):
        def __init__(self, root: str, hints: Hints) -> None:
            real = os.path.realpath(root)
            noticed: list[type[FileSystemEvent]] = [
                *CAME_OR_WENT,
                FileClosedEvent,
                EventsLostEvent,
            ]
            super().__init__(
                EventQueue(),
                ObservedWatch(real, recursive=True),
                timeout=READ_SECONDS,
                event_filter=noticed,
            )
            self._spelled = _Spelled(root, real)
            self._hints = hints

        def queue_event(self, event: FileSystemEvent) -> None:
            if isinstance(event, EventsLostEvent):
                self._hints.lost()
            elif isinstance(event, FileClosedEvent):
                self._hints.changed(self._spelled.path(event.src_path))
            elif isinstance(event, CAME_OR_WENT):
                self._hints.came_or_went(self._spelled.path(event.src_path))
                if event.dest_path:
                    self._hints.came_or_went(self._spelled.path(event.dest_path))

    INOTIFY_WARNINGS = HeardWarnings(INOTIFY_LOGGER)

    def _watch(root: str, hints: Hints) -> FolderEvents:
        out = OutOfWatches(os.path.realpath(root))
        INOTIFY_WARNINGS.hold(out)
        emitter = _LinuxEvents(root, hints)
        try:
            emitter.start()
        except BaseException:
            INOTIFY_WARNINGS.release(out)
            raise
        return FolderEvents(
            emitter, lambda: not out.reached, lambda: INOTIFY_WARNINGS.release(out)
        )
