from __future__ import annotations

import threading
import time
from collections.abc import Callable

from django.db import connection

WAIT_SECONDS = 60
HOLDER = "holder"
WAITER = "waiter"


def blockers_of(pid: int) -> list[int]:
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_blocking_pids(%s)", [pid])
        return list(cursor.fetchone()[0])


def backend_pid() -> int:
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_backend_pid()")
        return int(cursor.fetchone()[0])


class HeldRace:
    def __init__(self) -> None:
        self.paused = threading.Event()
        self.release = threading.Event()
        self.answers: dict[str, object] = {}
        self.pids: dict[str, int] = {}
        self.blocked = False
        self._threads: dict[str, threading.Thread] = {}

    @property
    def finished(self) -> set[str]:
        return set(self.answers)

    def hold_once(self) -> None:
        if threading.current_thread().name == HOLDER and not self.paused.is_set():
            self.paused.set()
            if not self.release.wait(WAIT_SECONDS):
                raise TimeoutError("the test never let the holder commit")

    def _start(self, name: str, work: Callable[[], object]) -> threading.Thread:
        connected = threading.Event()

        def run() -> None:
            try:
                self.pids[name] = backend_pid()
                connected.set()
                self.answers[name] = work()
            finally:
                connected.set()
                connection.close()

        thread = threading.Thread(target=run, name=name)
        self._threads[name] = thread
        thread.start()
        connected.wait(WAIT_SECONDS)
        return thread

    def _wait_until_blocked(self) -> bool:
        deadline = time.monotonic() + WAIT_SECONDS
        while time.monotonic() < deadline:
            if WAITER not in self.pids:
                return False
            if self.pids[HOLDER] in blockers_of(self.pids[WAITER]):
                return True
            if not self._threads[WAITER].is_alive():
                return False
            time.sleep(0.05)
        return False

    def run(
        self,
        hold: Callable[[], object],
        wait: Callable[[], object],
        while_blocked: Callable[[], object] | None = None,
    ) -> None:
        holder = self._start(HOLDER, hold)
        try:
            if not self.paused.wait(WAIT_SECONDS):
                raise TimeoutError("the holder never reached its pause")
            waiter = self._start(WAITER, wait)
            try:
                self.blocked = self._wait_until_blocked()
                if self.blocked and while_blocked is not None:
                    while_blocked()
            finally:
                self.release.set()
                waiter.join(WAIT_SECONDS)
        finally:
            self.release.set()
            holder.join(WAIT_SECONDS)
