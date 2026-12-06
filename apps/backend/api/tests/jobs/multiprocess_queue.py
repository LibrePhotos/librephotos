import json
import os
import threading
import time
from collections.abc import Callable
from datetime import timedelta
from pathlib import Path

LOCK_WAIT_SECONDS = 60
SQLITE_MODELS = ("QueuedTask", "TaskGroup", "WorkerProcess")


def configure(database: dict[str, object], lease_seconds: float) -> None:
    import django

    django.setup()
    from django.db import connections

    from api.jobs import store

    connections["default"].settings_dict.update(database)
    connections["default"].close()
    store.LEASE = timedelta(seconds=lease_seconds)
    store.RENEW_EVERY = timedelta(seconds=lease_seconds / 4)
    store.RETRY_DELAY = timedelta(0)


def prepare_sqlite(database: dict[str, object], tasks: int, out_dir: str) -> None:
    configure(database, 600)
    from django.apps import apps
    from django.db import connection

    with connection.schema_editor() as editor:
        for name in SQLITE_MODELS:
            editor.create_model(apps.get_model("api", name))
    enqueue(tasks, out_dir)


def enqueue(tasks: int, out_dir: str) -> None:
    from api.jobs import store

    for index in range(tasks):
        store.add(record_run, (index, out_dir))


def enqueue_crash(out_dir: str) -> None:
    from api.jobs import store

    store.add(crash_once, (out_dir,))


def record_run(index: int, out_dir: str) -> None:
    from django.utils import timezone

    from api.jobs import worker

    task = worker._state.task if worker._state else None
    assert task is not None
    run = {
        "index": index,
        "worker": task.worker,
        "pid": os.getpid(),
        "attempt": task.attempts,
        "claimed_at": str(task.started_at),
        "lease_until": str(task.lease_until),
        "ran_at": str(timezone.now()),
        "earlier_error": task.error,
    }
    with open(
        Path(out_dir) / f"runs-{os.getpid()}.jsonl", "a", encoding="ascii"
    ) as runs:
        runs.write(f"{json.dumps(run)}\n")


def crash_once(out_dir: str) -> None:
    marker = Path(out_dir) / "crashed"
    if not marker.exists():
        marker.write_text(str(os.getpid()), encoding="ascii")
        os._exit(9)
    record_run(-1, out_dir)


def write_leases_behind_a_lock(
    database: dict[str, object], lease_seconds: float, out_dir: str
) -> None:
    configure(database, lease_seconds)
    from django.db import connections, transaction
    from django.utils import timezone

    from api.jobs import store
    from api.models.task_queue import GEOCODE_QUEUE, QueuedTask

    released_at: list[float] = []

    def hold_the_lock(holding: threading.Event) -> None:
        with transaction.atomic():
            store._capped_queue_lock(GEOCODE_QUEUE)
            list(QueuedTask.objects.select_for_update())
            holding.set()
            time.sleep(lease_seconds)
            released_at.append(timezone.now().timestamp())
        connections.close_all()

    def lease_left_after(write: Callable[[], object]) -> float:
        holding = threading.Event()
        holder = threading.Thread(target=hold_the_lock, args=(holding,))
        holder.start()
        assert holding.wait(LOCK_WAIT_SECONDS), "nobody got the lock"
        write()
        holder.join()
        lease_until = QueuedTask.objects.get().lease_until
        assert lease_until is not None
        return lease_until.timestamp() - released_at[-1]

    added = store.add(record_run, (0, out_dir), None, store.Placement(GEOCODE_QUEUE))
    assert added is not None
    left = {
        "claim": lease_left_after(
            lambda: store.claim("w", [GEOCODE_QUEUE], {GEOCODE_QUEUE: 1})
        ),
        "renew": lease_left_after(lambda: store.renew(added.pk, "w")),
    }
    QueuedTask.objects.update(lease_until=timezone.now() - store.LEASE)
    left["vouch"] = lease_left_after(lambda: store.requeue_expired(lambda task: True))
    Path(out_dir, "lease-left.json").write_text(json.dumps(left), encoding="ascii")


class UntilDone:
    def __init__(self, seconds: float) -> None:
        self.deadline = time.monotonic() + seconds

    def is_set(self) -> bool:
        from api.models.task_queue import OPEN_STATUSES, QueuedTask

        return (
            time.monotonic() > self.deadline
            or not QueuedTask.objects.filter(status__in=OPEN_STATUSES).exists()
        )


def run_worker(
    database: dict[str, object], slot: int, seconds: float, lease_seconds: float
) -> None:
    configure(database, lease_seconds)
    from api.jobs import store
    from api.jobs.worker import Worker
    from api.jobs.worker_settings import WorkerSettings

    class ReapingWorker(Worker):
        def run_one(self) -> bool:
            store.requeue_expired()
            return super().run_one()

    settings = WorkerSettings(poll_seconds=0.05)
    ReapingWorker(slot, UntilDone(seconds), [64, 64], settings).run()
