from __future__ import annotations

import inspect
import logging
import os
import pydoc
import socket
import threading
import time
import traceback
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from multiprocessing.sharedctypes import SynchronizedArray
from typing import Protocol

import psutil
from django import db
from django.db import DatabaseError
from django.utils import timezone

from api.jobs import payload, store
from api.jobs.release_guard import ReleaseGuard
from api.jobs.worker_settings import WorkerSettings
from api.models.task_queue import HEAVY_QUEUE, QUEUES, QueuedTask, WorkerProcess
from api.runtime import heap

logger = logging.getLogger(__name__)

EXIT_RECYCLE = 3
EXIT_MEMORY = 4
EXIT_PARKED = 5
EXIT_IDLE = 6
MB = 1024 * 1024
MAX_DATABASE_BACKOFF_SECONDS = 60.0


class Flag(Protocol):
    def is_set(self) -> bool: ...


class WorkerStoppingError(BaseException):
    pass


class LeaseLostError(BaseException):
    pass


class GoneFunctionError(LookupError):
    pass


class OtherArgumentsError(TypeError):
    pass


@dataclass
class _Running:
    task: QueuedTask | None = None
    lease_lost: bool = False
    drain: str = ""
    lock: threading.Lock = field(default_factory=threading.Lock)


_state: _Running | None = None
_stop: Flag | None = None


def checkpoint() -> None:
    if _state is None:
        return
    if _state.lease_lost:
        raise LeaseLostError("another worker holds the task now")
    if _stop is not None and _stop.is_set():
        raise WorkerStoppingError("the workers are stopping")
    if _state.drain:
        raise WorkerStoppingError(_state.drain)


def resolve(path: str) -> Callable[..., object]:
    try:
        found = pydoc.locate(path)
    except pydoc.ErrorDuringImport as error:
        raise GoneFunctionError(f"{path} could not be imported: {error}") from error
    if not callable(found):
        raise GoneFunctionError(f"{path} does not exist in this release")
    return found


def _check_arguments(
    func: Callable[..., object], args: Sequence[object], kwargs: Mapping[str, object]
) -> None:
    try:
        inspect.signature(func).bind(*args, **kwargs)
    except ValueError:
        return
    except TypeError as error:
        raise OtherArgumentsError(
            f"it takes other arguments in this release: {error}"
        ) from error


def run_task(task: QueuedTask) -> None:
    try:
        func = resolve(task.func)
        args = payload.decode_args(task.args)
        kwargs = payload.decode_kwargs(task.kwargs)
        _check_arguments(func, args, kwargs)
    except (
        GoneFunctionError,
        OtherArgumentsError,
        payload.UnknownPayloadError,
    ) as error:
        logger.warning("Cannot run task %s (%s): %s", task.pk, task.func, error)
        store.leave_to_another_release(task, str(error))
        return
    except payload.MissingArgumentError as error:
        logger.warning("Removed queued task %s: %s", task.pk, error)
        store.fail(task, str(error))
        return
    except Exception:
        logger.exception(
            "Could not load the arguments of '%s' (task %s)", task.func, task.pk
        )
        store.fail(task, traceback.format_exc())
        return
    try:
        func(*args, **kwargs)
    except WorkerStoppingError:
        raise
    except Exception:
        logger.exception("Failed '%s' (task %s)", task.func, task.pk)
        store.fail(task, traceback.format_exc())
        return
    store.succeed(task)


def _close_old_connections() -> None:
    if not db.connection.in_atomic_block:
        db.close_old_connections()


def rss_mb() -> int:
    return int(psutil.Process().memory_info().rss // MB)


class Worker:
    def __init__(
        self,
        slot: int,
        stop: Flag,
        limits: Sequence[int] | SynchronizedArray[int],
        settings: WorkerSettings,
        exit_process: Callable[[int], None] = os._exit,
    ) -> None:
        self.slot = slot
        self.name = f"{socket.gethostname()}:{slot}:{os.getpid()}"
        self.stop = stop
        self.limits = limits
        self.settings = settings
        self.guard = ReleaseGuard()
        self.running = _Running()
        self.exit_process = exit_process
        self.database_failures = 0
        self.idle_since = time.monotonic()
        self.heap_released_at = time.monotonic()
        self.heap_dirty = False

    def run(self) -> int:
        global _state, _stop
        _state, _stop = self.running, self.stop
        self._register()
        threading.Thread(
            target=self._renew_forever, name="task-lease", daemon=True
        ).start()
        if self.settings.memory_limit_mb:
            threading.Thread(
                target=self._watch_memory, name="memory-watchdog", daemon=True
            ).start()
        try:
            return self._loop()
        finally:
            _state, _stop = None, None

    def _loop(self) -> int:
        while not self.stop.is_set():
            if self.run_one():
                self.idle_since = time.monotonic()
                self.heap_dirty = True
                self.release_heap(force=False)
            else:
                self.release_heap(force=True)
                if self.slot >= self.limits[0]:
                    self._park(f"outside the {self.limits[0]} parallel workers")
                    return EXIT_PARKED
                if self.idle_too_long():
                    self._park("idle")
                    return EXIT_IDLE
                time.sleep(self.idle_seconds())
            if self.running.drain:
                return EXIT_RECYCLE
            recycle = self.settings.recycle_rss_mb
            if recycle and rss_mb() > recycle:
                logger.info("worker %s: %s MB, recycling", self.name, rss_mb())
                return EXIT_RECYCLE
        return 0

    def release_heap(self, force: bool) -> None:
        limit = self.settings.heap_release_seconds
        if not limit or not self.heap_dirty:
            return
        now = time.monotonic()
        if not force and now - self.heap_released_at < limit:
            return
        heap.release_free_memory()
        self.heap_released_at = now
        self.heap_dirty = False

    def idle_too_long(self) -> bool:
        limit = self.settings.idle_exit_seconds
        if not limit or self.slot < self.settings.keep_warm:
            return False
        return time.monotonic() - self.idle_since >= limit

    def idle_seconds(self) -> float:
        poll = self.settings.poll_seconds
        if not self.database_failures:
            return poll
        return min(MAX_DATABASE_BACKOFF_SECONDS, poll * 2**self.database_failures)

    def _database_failed(self, doing: str, error: DatabaseError) -> None:
        self.database_failures += 1
        logger.warning(
            "worker %s could not %s: %s; trying again in %.0f s",
            self.name,
            doing,
            error,
            self.idle_seconds(),
        )
        _close_old_connections()

    def _claim(self) -> QueuedTask | None:
        try:
            task = store.claim(
                self.name,
                self.settings.queues or QUEUES,
                {**store.CAPS, HEAVY_QUEUE: self.limits[1], **self.settings.caps},
            )
            if task is not None and self.guard.database_is_newer():
                store.release(task, count_attempt=False)
                task = None
        except DatabaseError as error:
            self._database_failed("take a task", error)
            return None
        self.database_failures = 0
        return task

    def run_one(self) -> bool:
        if self.slot >= self.limits[0] or self.guard.database_is_newer():
            return False
        _close_old_connections()
        task = self._claim()
        if task is None:
            return False
        with self.running.lock:
            self.running.task = task
            self.running.lease_lost = False
        try:
            run_task(task)
        except LeaseLostError:
            logger.warning(
                "worker %s: task %s stopped, another worker holds it now",
                self.name,
                task.pk,
            )
        except WorkerStoppingError as stopping:
            logger.info("worker %s: task %s paused (%s)", self.name, task.pk, stopping)
            store.release(task, count_attempt=False)
            self.running.drain = self.running.drain or str(stopping)
        except DatabaseError as error:
            self._database_failed(
                f"record the end of task {task.pk} ({task.func})", error
            )
        finally:
            with self.running.lock:
                self.running.task = None
                self.running.lease_lost = False
            _close_old_connections()
        return True

    def _register(self) -> None:
        WorkerProcess.objects.update_or_create(
            name=f"{socket.gethostname()}:{self.slot}",
            defaults={
                "host": socket.gethostname(),
                "pid": os.getpid(),
                "slot": self.slot,
                "started_at": timezone.now(),
                "heartbeat_at": timezone.now(),
                "rss_mb": rss_mb(),
                "task_id": None,
                "active": True,
            },
        )
        db.connections.close_all()

    def _park(self, reason: str) -> None:
        logger.info("worker %s: %s, stopping", self.name, reason)
        try:
            WorkerProcess.objects.filter(
                name=f"{socket.gethostname()}:{self.slot}"
            ).update(active=False, task_id=None, heartbeat_at=timezone.now())
        except DatabaseError as error:
            logger.warning(
                "worker %s could not record that it stopped: %s", self.name, error
            )
        finally:
            db.connections.close_all()

    def _renew_forever(self) -> None:
        while True:
            time.sleep(store.RENEW_EVERY.total_seconds())
            try:
                self._renew()
            except Exception:
                logger.exception("worker %s could not renew its lease", self.name)
            finally:
                db.connections.close_all()

    def _renew(self) -> None:
        with self.running.lock:
            task = self.running.task
            if task is not None and not store.renew(task.pk, self.name):
                self.running.lease_lost = True
            WorkerProcess.objects.filter(
                name=f"{socket.gethostname()}:{self.slot}"
            ).update(
                heartbeat_at=timezone.now(),
                rss_mb=rss_mb(),
                pid=os.getpid(),
                task_id=None if task is None else task.pk,
                active=self.slot < self.limits[0],
            )

    def _watch_memory(self) -> None:
        hard = self.settings.memory_limit_mb
        soft = int(hard * 0.75)
        while True:
            time.sleep(self.settings.watchdog_seconds)
            used = rss_mb()
            if used > hard:
                self._over_hard_limit(used)
                return
            if used > soft and not self.running.drain:
                logger.info(
                    "worker %s at %s MB (soft limit %s MB): draining",
                    self.name,
                    used,
                    soft,
                )
                self.running.drain = f"memory: {used} MB"

    def _over_hard_limit(self, used: int) -> None:
        logger.warning(
            "worker %s at %s MB, over its limit of %s MB: stopping it",
            self.name,
            used,
            self.settings.memory_limit_mb,
        )
        self.exit_process(EXIT_MEMORY)
