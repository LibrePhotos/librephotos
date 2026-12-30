from __future__ import annotations

import logging
import multiprocessing
import signal
import socket
import sys
import threading
import time
import traceback
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime
from multiprocessing.context import BaseContext
from multiprocessing.process import BaseProcess
from pathlib import Path
from types import FrameType
from typing import Protocol

import psutil
from django import db
from django.db import DatabaseError
from django.db.models import F
from django.utils import timezone

from api.jobs import legacy_import, scheduler, store
from api.jobs.worker import EXIT_IDLE, EXIT_MEMORY, EXIT_PARKED, EXIT_RECYCLE
from api.jobs.worker_entry import worker_main
from api.jobs.worker_settings import WorkerSettings
from api.models.task_queue import HEAVY_QUEUE, RUNNING, QueuedTask, WorkerProcess
from librephotos.standalone import standalone_executable

logger = logging.getLogger(__name__)

STOP_GRACE_SECONDS = 25.0
VOUCH_LIMIT = 3 * store.LEASE
QUICK_EXIT_SECONDS = 30.0
MAX_RESTART_DELAY_SECONDS = 60.0
PRELOAD_MODULE = "api.jobs.worker_preload"
STOPPED_ON_THEIR_OWN = (EXIT_PARKED, EXIT_IDLE)
HANDING_OVER_HANDLES = "duplicate_for_child"
START_FAILURES_REPORTED = 5


@dataclass
class Every:
    seconds: float
    action: Callable[[], object]
    due: float = 0.0


class SidecarScaler(Protocol):
    def __call__(self, heavy_width: int) -> object: ...

    def stop(self) -> None: ...


@dataclass
class PoolSettings:
    workers: int
    worker: WorkerSettings = field(default_factory=WorkerSettings)
    tick_seconds: float = 1.0
    sizer: Callable[[], tuple[int, int]] | None = None
    every_minute: Callable[[], object] | None = None
    watchdog: Callable[[], object] | None = None
    scaler: SidecarScaler | None = None
    scale_seconds: float = 5.0
    folder_watch: Callable[[threading.Event], object] | None = None
    on_demand: bool = False


@dataclass(frozen=True)
class WorkerStart:
    context: BaseContext
    process: type[BaseProcess]


def forks_workers() -> bool:
    return sys.platform == "linux" and standalone_executable() is None


def worker_start() -> WorkerStart:
    if sys.platform == "linux" and forks_workers():
        server = multiprocessing.get_context("forkserver")
        server.set_forkserver_preload([PRELOAD_MODULE])
        return WorkerStart(server, server.Process)
    spawn = multiprocessing.get_context("spawn")
    return WorkerStart(spawn, spawn.Process)


def ended_while_handed_handles(error: BaseException) -> bool:
    return any(
        frame.f_code.co_name == HANDING_OVER_HANDLES
        for frame, _ in traceback.walk_tb(error.__traceback__)
    )


def kill_tree(pid: int) -> None:
    try:
        parent = psutil.Process(pid)
        processes = [*parent.children(recursive=True), parent]
    except psutil.Error:
        return
    for process in processes:
        try:
            process.kill()
        except psutil.Error:
            pass


class Pool:
    def __init__(self, settings: PoolSettings) -> None:
        self.settings = settings
        start = worker_start()
        self.context = start.context
        self.process_class = start.process
        self.stop_event = self.context.Event()
        self.limits = self.context.Array("i", [settings.workers, settings.workers])
        self.processes: dict[int, BaseProcess] = {}
        self.started: dict[int, float] = {}
        self.vouched: dict[int, tuple[datetime, datetime]] = {}
        self.quick_exits: dict[int, int] = {}
        self.restart_at: dict[int, float] = {}
        self.stopping = threading.Event()
        self.host = socket.gethostname()
        self.periodic = [
            Every(5, scheduler.run_due),
            Every(30, self.requeue_expired),
            Every(60, legacy_import.import_waiting_tasks),
            Every(3600, store.delete_old_ended),
        ]
        if settings.sizer is not None:
            self.periodic.append(Every(30, self.resize))
        if settings.every_minute is not None:
            self.periodic.append(Every(60, settings.every_minute))
        self.watching: threading.Thread | None = None
        if settings.watchdog is not None:
            self.periodic.append(Every(60, self.watch_sidecars))
        self.scaling: threading.Thread | None = None
        if settings.scaler is not None:
            self.periodic.append(Every(settings.scale_seconds, self.scale_sidecars))

        self.folder_watch: threading.Thread | None = None
        if settings.folder_watch is not None:
            self.periodic.append(Every(10, self.watch_folders))

    def watch_folders(self) -> None:
        watch = self.settings.folder_watch
        running = self.folder_watch is not None and self.folder_watch.is_alive()
        if watch is None or running or self.stopping.is_set():
            return
        self.folder_watch = threading.Thread(
            target=watch, args=(self.stopping,), name="folder-watch", daemon=True
        )
        self.folder_watch.start()

    def scale_sidecars(self) -> None:
        scaler = self.settings.scaler
        if scaler is None or self.stopping.is_set():
            return
        if self.scaling is not None and self.scaling.is_alive():
            return
        heavy = int(self.limits[1])

        def run() -> None:
            try:
                scaler(heavy)
            except Exception:
                logger.exception("the sidecar scaler failed")
            finally:
                db.connections.close_all()

        self.scaling = threading.Thread(target=run, name="sidecar-scaler", daemon=True)
        self.scaling.start()

    def watch_sidecars(self) -> None:
        watchdog = self.settings.watchdog
        if watchdog is None or (self.watching is not None and self.watching.is_alive()):
            return

        def run() -> None:
            try:
                watchdog()
            except Exception:
                logger.exception("the sidecar watchdog failed")
            finally:
                db.connections.close_all()

        self.watching = threading.Thread(
            target=run, name="sidecar-watchdog", daemon=True
        )
        self.watching.start()

    def resize(self) -> None:
        if self.settings.sizer is None:
            return
        width, heavy = self.settings.sizer()
        self.limits[0] = max(1, min(self.settings.workers, width))
        self.limits[1] = max(1, min(self.limits[0], heavy))

    def request_stop(
        self, signum: int | None = None, frame: FrameType | None = None
    ) -> None:
        self.stopping.set()

    def install_signal_handlers(self) -> None:
        for name in ("SIGTERM", "SIGINT", "SIGBREAK"):
            number = getattr(signal, name, None)
            if number is not None:
                signal.signal(number, self.request_stop)

    def stop_when_file_appears(self, path: str) -> None:
        stop_file = Path(path)

        def check() -> None:
            if stop_file.exists():
                stop_file.unlink(missing_ok=True)
                self.request_stop()

        self.periodic.append(Every(0.5, check))

    def worker_name(self, slot: int, pid: int | None) -> str:
        return f"{self.host}:{slot}:{pid}"

    def requeue_expired(self) -> int:
        running = QueuedTask.objects.filter(pk__in=self.vouched, status=RUNNING)
        kept = set(running.values_list("pk", flat=True))
        self.vouched = {pk: v for pk, v in self.vouched.items() if pk in kept}
        return store.requeue_expired(self.still_runs)

    def still_runs(self, task: QueuedTask) -> bool:
        holder = next(
            (
                (slot, process.pid)
                for slot, process in self.processes.items()
                if process.pid is not None
                and process.is_alive()
                and self.worker_name(slot, process.pid) == task.worker
            ),
            None,
        )
        if holder is None:
            return False
        slot, pid = holder
        row = (
            WorkerProcess.objects.filter(name=f"{self.host}:{slot}", pid=pid)
            .values_list("task_id", "heartbeat_at")
            .first()
        )
        if row is None or row[0] != task.pk:
            return False
        now = timezone.now()
        since, beat = self.vouched.get(task.pk, (now, row[1]))
        if beat != row[1]:
            since = now
        self.vouched[task.pk] = (since, row[1])
        return now - since <= VOUCH_LIMIT

    def start_worker(self, slot: int) -> None:
        process = self.process_class(
            target=worker_main,
            args=(slot, self.stop_event, self.limits, self.settings.worker),
            name=f"librephotos-worker-{slot}",
            daemon=False,
        )
        try:
            process.start()
        except PermissionError as error:
            if not ended_while_handed_handles(error):
                raise
            self._start_failed(slot, error)
            return
        self.processes[slot] = process
        self.started[slot] = time.monotonic()
        logger.info("worker %s started (pid %s)", slot, process.pid)

    def _start_failed(self, slot: int, error: OSError) -> None:
        failures = self.quick_exits.get(slot, 0) + 1
        self.quick_exits[slot] = failures
        delay = min(MAX_RESTART_DELAY_SECONDS, 2.0**failures)
        log = logger.error if failures == START_FAILURES_REPORTED else logger.warning
        log(
            "worker %s ended before it could be started (%s, %s in a row); "
            "trying again in %.0f s",
            slot,
            error,
            failures,
            delay,
        )
        self.restart_at[slot] = time.monotonic() + delay

    def run(self) -> None:
        legacy_import.import_waiting_tasks()
        self.tick()
        try:
            while not self.stopping.is_set():
                self.tick()
                self.stopping.wait(self.settings.tick_seconds)
        finally:
            self.shutdown()

    def tick(self) -> None:
        now = time.monotonic()
        for job in self.periodic:
            if now < job.due:
                continue
            job.due = now + job.seconds
            try:
                job.action()
            except Exception:
                logger.exception(
                    "the worker pool could not run %s", job.action.__name__
                )
        for slot, process in list(self.processes.items()):
            if not process.is_alive() and not self.stopping.is_set():
                self.replace(slot, process)
        for slot, due in list(self.restart_at.items()):
            if now >= due:
                del self.restart_at[slot]
        if not self.stopping.is_set():
            try:
                self.start_missing()
            except DatabaseError as error:
                logger.warning(
                    "the worker pool could not start missing workers: %s", error
                )
                db.connections.close_all()
        db.close_old_connections()

    def wanted(self) -> int:
        width = int(self.limits[0])
        if not self.settings.on_demand or len(self.processes) >= width:
            return width
        warm = min(width, self.settings.worker.keep_warm)
        caps = {**store.CAPS, HEAVY_QUEUE: int(self.limits[1])}
        return max(warm, min(width, store.demand(self.host, caps)))

    def start_missing(self) -> None:
        wanted = self.wanted()
        for slot in range(int(self.limits[0])):
            if len(self.processes) >= wanted:
                return
            if slot not in self.processes and slot not in self.restart_at:
                self.start_worker(slot)

    def _requeue(self, slot: int, process: BaseProcess, reason: str) -> str:
        try:
            held = store.requeue_worker(
                self.worker_name(slot, process.pid), f"its worker {reason}"
            )
            if process.exitcode == EXIT_MEMORY:
                WorkerProcess.objects.filter(name=f"{self.host}:{slot}").update(
                    memory_recycles=F("memory_recycles") + 1, last_recycle=reason
                )
        except Exception:
            logger.exception("could not requeue the task of worker %s", slot)
            return ""
        return "".join(f" while running task {task.pk} ({task.func})" for task in held)

    def replace(self, slot: int, process: BaseProcess) -> None:
        code = process.exitcode
        process.join(0)
        if code in STOPPED_ON_THEIR_OWN:
            del self.processes[slot]
            logger.info(
                "worker %s stopped: %s",
                slot,
                "idle" if code == EXIT_IDLE else "outside the parallel workers",
            )
            return
        reason = {
            EXIT_RECYCLE: "recycled",
            EXIT_MEMORY: "over its memory limit",
        }.get(code or 0, f"exited with {code}")
        running = self._requeue(slot, process, reason)
        del self.processes[slot]
        lived = time.monotonic() - self.started.get(slot, 0.0)
        crashed = code not in (0, EXIT_RECYCLE, EXIT_MEMORY)
        quick = (
            self.quick_exits.get(slot, 0) + 1
            if crashed and lived < QUICK_EXIT_SECONDS
            else 0
        )
        self.quick_exits[slot] = quick
        delay = min(MAX_RESTART_DELAY_SECONDS, 2.0**quick) if quick else 0.0
        if crashed:
            logger.warning(
                "worker %s %s%s; starting a new one in %.0f s",
                slot,
                reason,
                running,
                delay,
            )
        self.restart_at[slot] = time.monotonic() + delay

    def shutdown(self) -> None:
        self.stop_event.set()
        deadline = time.monotonic() + STOP_GRACE_SECONDS
        for process in self.processes.values():
            process.join(max(0.0, deadline - time.monotonic()))
        for slot, process in self.processes.items():
            if process.pid is None:
                continue
            give_back: Callable[[str, str], object] = store.requeue_worker
            if process.is_alive():
                logger.warning("worker %s did not stop in time; killing it", slot)
                give_back = store.put_back_of_worker
                kill_tree(process.pid)
                process.join(5)
            if process.is_alive():
                logger.warning(
                    "worker %s outlived its kill; its task keeps its lease", slot
                )
                continue
            try:
                give_back(
                    self.worker_name(slot, process.pid), "the workers were stopped"
                )
            except Exception:
                logger.exception("could not requeue the task of worker %s", slot)
        WorkerProcess.objects.filter(host=self.host).delete()
        self.stop_sidecars()
        db.connections.close_all()
        logger.info("workers stopped")

    def stop_sidecars(self) -> None:
        scaler = self.settings.scaler
        if scaler is None:
            return
        if self.scaling is not None:
            self.scaling.join(STOP_GRACE_SECONDS)
        try:
            scaler.stop()
        except Exception:
            logger.exception("could not stop the sidecar replicas")
