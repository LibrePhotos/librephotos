from __future__ import annotations

import functools
import inspect
import itertools
import logging
import zlib
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from django.db import IntegrityError, connection, transaction
from django.db.backends.utils import CursorWrapper
from django.db.models import Count, Exists, F, OuterRef, QuerySet
from django.utils import timezone

from api.jobs import payload
from api.models.counted_job_item import CountedJobItem
from api.models.long_running_job import LongRunningJob
from api.models.task_queue import (
    CANCELLED,
    DEFAULT_QUEUE,
    FAILED,
    GEOCODE_QUEUE,
    OPEN_STATUSES,
    QUEUED,
    RUNNING,
    WAITING,
    QueuedTask,
    TaskGroup,
)

logger = logging.getLogger(__name__)

ROUTES = {
    "api.directory_watcher.processing_jobs.geolocation_job": GEOCODE_QUEUE,
}
CAPS = {GEOCODE_QUEUE: 1}

LEASE = timedelta(minutes=10)
RENEW_EVERY = timedelta(minutes=1)
RETRY_DELAY = timedelta(seconds=5)
UNKNOWN_FUNCTION_DELAY = timedelta(minutes=2)
KEEP_ENDED = timedelta(days=7)
ROWS_PER_INSERT = 5000
STAGED = "staged_pieces"

TaskFunc = Callable[..., object]
Call = tuple[TaskFunc, Sequence[object], Mapping[str, object]]


def func_path(func: TaskFunc | str) -> str:
    if isinstance(func, str):
        return func
    qualname = getattr(func, "__qualname__", "")
    module = getattr(func, "__module__", "")
    if not qualname or not module or "<" in qualname:
        raise TypeError(f"{func!r} cannot be queued: it has no importable path")
    return f"{module}.{qualname}"


@functools.cache
def _signature(func: TaskFunc) -> inspect.Signature | None:
    try:
        return inspect.signature(func)
    except TypeError, ValueError:
        return None


def job_id_of(
    func: TaskFunc | str, args: Sequence[object], kwargs: Mapping[str, object]
) -> str | None:
    if "job_id" in kwargs:
        value = kwargs["job_id"]
        return None if value is None else str(value)
    if isinstance(func, str):
        return None
    signature = _signature(func)
    if signature is None or "job_id" not in signature.parameters:
        return None
    try:
        bound = signature.bind_partial(*args, **kwargs)
    except TypeError:
        return None
    value = bound.arguments.get("job_id")
    return None if value is None else str(value)


@dataclass(frozen=True)
class Placement:
    queue: str = DEFAULT_QUEUE
    priority: int = 0
    status: str = QUEUED
    after: QueuedTask | None = None
    continue_on_error: bool = False
    group: TaskGroup | None = None
    is_group_followup: bool = False
    dedupe_key: str = ""
    run_after: datetime | None = None


def _row(
    func: TaskFunc | str,
    args: Sequence[object],
    kwargs: Mapping[str, object],
    where: Placement,
) -> QueuedTask:
    path = func_path(func)
    queue = (
        where.queue if where.queue != DEFAULT_QUEUE else ROUTES.get(path, DEFAULT_QUEUE)
    )
    return QueuedTask(
        func=path,
        args=payload.encode_args(args),
        kwargs=payload.encode_kwargs(kwargs),
        queue=queue,
        priority=where.priority,
        status=where.status,
        after=where.after,
        continue_on_error=where.continue_on_error,
        group=where.group,
        is_group_followup=where.is_group_followup,
        dedupe_key=where.dedupe_key,
        job_id=job_id_of(func, args, kwargs) or "",
        run_after=where.run_after or timezone.now(),
    )


def add(
    func: TaskFunc | str,
    args: Sequence[object] = (),
    kwargs: Mapping[str, object] | None = None,
    placement: Placement | None = None,
) -> QueuedTask | None:
    where = placement or Placement()
    task = _row(func, args, kwargs or {}, where)
    if not where.dedupe_key:
        task.save()
        return task
    try:
        with transaction.atomic():
            task.save()
    except IntegrityError:
        logger.info("a task with key %s is queued or running already", where.dedupe_key)
        return None
    return task


def _stage_pieces(cursor: CursorWrapper, calls: Iterable[Call]) -> int:
    cursor.execute(f"DROP TABLE IF EXISTS {STAGED}")
    cursor.execute(
        f"CREATE TEMPORARY TABLE {STAGED} AS SELECT id, func, queue, args, kwargs"
        f" FROM {QueuedTask._meta.db_table} WHERE 1 = 0"
    )
    encoded = QueuedTask._meta.get_field("args").get_db_prep_save
    staged = 0
    for chunk in itertools.batched(calls, ROWS_PER_INSERT, strict=False):
        rows = [
            (
                staged + index,
                func_path(func),
                ROUTES.get(func_path(func), DEFAULT_QUEUE),
                encoded(payload.encode_args(args), connection),
                encoded(payload.encode_kwargs(kwargs), connection),
            )
            for index, (func, args, kwargs) in enumerate(chunk)
        ]
        cursor.executemany(f"INSERT INTO {STAGED} VALUES (%s, %s, %s, %s, %s)", rows)
        staged += len(rows)
    return staged


def _queue_staged(cursor: CursorWrapper, job_id: str) -> None:
    same_for_all = {
        field.column: field.get_db_prep_save(
            field.pre_save(QueuedTask(job_id=job_id), True), connection
        )
        for field in QueuedTask._meta.local_concrete_fields
        if field.name not in {"id", "func", "queue", "args", "kwargs"}
    }
    columns = ", ".join(connection.ops.quote_name(str(name)) for name in same_for_all)
    values = ", ".join(["%s"] * len(same_for_all))
    cursor.execute(
        f"INSERT INTO {QueuedTask._meta.db_table}"
        f" (func, queue, args, kwargs, {columns})"
        f" SELECT func, queue, args, kwargs, {values} FROM {STAGED} ORDER BY id",
        list(same_for_all.values()),
    )


def leave_to_pieces(job_id: str) -> None:
    LongRunningJob.objects.filter(job_id=job_id).update(claimed_by_task=None)


def add_pieces(job_id: str, calls: Iterable[Call]) -> int:
    with connection.cursor() as cursor:
        staged = _stage_pieces(cursor, calls)
        with transaction.atomic():
            job = LongRunningJob.objects.filter(job_id=job_id)
            if True in job.select_for_update().values_list("finished", flat=True):
                staged = 0
            if staged:
                _queue_staged(cursor, job_id)
                leave_to_pieces(job_id)
        cursor.execute(f"DROP TABLE {STAGED}")
    return staged


def lock_open(func: TaskFunc) -> QueuedTask | None:
    return (
        QueuedTask.objects.select_for_update()
        .open()
        .filter(func=func_path(func))
        .order_by("-pk")
        .first()
    )


def new_group(total: int) -> TaskGroup:
    return TaskGroup.objects.create(total=total)


def _capped_queue_lock(queue: str) -> None:
    if connection.vendor == "postgresql":
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT pg_advisory_xact_lock(%s, %s)",
                [0x4C50, zlib.crc32(queue.encode()) & 0x7FFFFFFF],
            )


def _allowed(queues: Sequence[str], caps: Mapping[str, int]) -> list[str]:
    allowed = []
    for queue in queues:
        cap = caps.get(queue)
        if cap is not None:
            _capped_queue_lock(queue)
            if QueuedTask.objects.filter(status=RUNNING, queue=queue).count() >= cap:
                continue
        allowed.append(queue)
    return allowed


def claim(
    worker: str, queues: Sequence[str], caps: Mapping[str, int] | None = None
) -> QueuedTask | None:
    with transaction.atomic():
        allowed = _allowed(queues, caps or {})
        if not allowed:
            return None
        now = timezone.now()
        task = (
            QueuedTask.objects.select_for_update(skip_locked=True)
            .filter(status=QUEUED, run_after__lte=now, queue__in=allowed)
            .order_by("-priority", "id")
            .first()
        )
        if task is None:
            return None
        claimed = QueuedTask.objects.filter(pk=task.pk, status=QUEUED).update(
            status=RUNNING,
            worker=worker,
            attempts=F("attempts") + 1,
            started_at=now,
            lease_until=now + LEASE,
        )
        if not claimed:
            return None
        task.refresh_from_db()
        if task.job_id:
            _hand_job_to(task)
        return task


def _hand_job_to(task: QueuedTask) -> None:
    LongRunningJob.objects.filter(
        job_id=task.job_id,
        finished=False,
        claimed_by_task__isnull=True,
        started_at__isnull=True,
    ).update(claimed_by_task=task.pk)


def _left_no_trace(task: QueuedTask) -> bool:
    other_tasks = QueuedTask.objects.filter(job_id=task.job_id).exclude(pk=task.pk)
    counted = CountedJobItem.objects.filter(job_id=task.job_id)
    return not other_tasks.exists() and not counted.exists()


def _job_held_by(task: QueuedTask) -> QuerySet[LongRunningJob]:
    return LongRunningJob.objects.filter(
        job_id=task.job_id, finished=False, claimed_by_task=task.pk
    )


def _let_go_of_job(task: QueuedTask) -> None:
    _job_held_by(task).update(claimed_by_task=None)


def _settle_job(
    task: QueuedTask, reason: str, *, worker_gone: bool, retried: bool
) -> None:
    if not task.job_id:
        return
    held = _job_held_by(task)
    if not held.exists():
        return
    if not _left_no_trace(task):
        reason = f"{reason} before it had queued all of the job's work"
    elif worker_gone and retried:
        held.update(
            started_at=None,
            result=None,
            progress_current=0,
            progress_target=0,
            progress_step=None,
        )
        return
    for job in held.only("pk", "job_id"):
        job.fail(error=reason)


def _extend_lease(rows: QuerySet[QueuedTask]) -> bool:
    with transaction.atomic():
        if rows.select_for_update().values_list("pk", flat=True).first() is None:
            return False
        return bool(rows.update(lease_until=timezone.now() + LEASE))


def renew(task_id: int, worker: str) -> bool:
    return _extend_lease(
        QueuedTask.objects.filter(pk=task_id, worker=worker, status=RUNNING)
    )


def _job_went_through(job_id: str) -> bool:
    if not job_id:
        return True
    row = (
        LongRunningJob.objects.filter(job_id=job_id)
        .values("cancelled", "failed", "progress_current", "progress_target")
        .first()
    )
    if row is None:
        return True
    if row["cancelled"]:
        return False
    reached = (
        row["progress_target"] > 0 and row["progress_current"] >= row["progress_target"]
    )
    return not row["failed"] or reached


def _held(task: QueuedTask) -> QuerySet[QueuedTask]:
    return QueuedTask.objects.filter(
        pk=task.pk, status=RUNNING, worker=task.worker, started_at=task.started_at
    )


def _dropped(task: QueuedTask) -> None:
    logger.warning(
        "task %s (%s): worker %s no longer holds it, so its result is dropped",
        task.pk,
        task.func,
        task.worker,
    )


def _still_holds(task: QueuedTask) -> bool:
    locked = _held(task).select_for_update().values_list("pk", flat=True)
    if locked.first() is not None:
        return True
    _dropped(task)
    return False


def succeed(task: QueuedTask) -> None:
    if task.job_id:
        with transaction.atomic():
            if not _still_holds(task):
                return
            _let_go_of_job(task)
    with transaction.atomic():
        if not _still_holds(task):
            return
        ok = _job_went_through(task.job_id)
        _release_successors(task, ok)
        _member_ended(task)
        QueuedTask.objects.filter(pk=task.pk).delete()


def fail(task: QueuedTask, error: str) -> None:
    with transaction.atomic():
        if not _end_rows(_held(task), task, FAILED, error):
            _dropped(task)
            return
        reason = (error.strip().splitlines() or [FAILED])[-1]
        _settle_job(task, reason, worker_gone=False, retried=False)


def leave_to_another_release(task: QueuedTask, error: str) -> None:
    if not _lost(
        task, error, _held(task), worker_gone=True, delay=UNKNOWN_FUNCTION_DELAY
    ):
        _dropped(task)


def _end(task: QueuedTask, status: str, error: str = "") -> None:
    rows = QueuedTask.objects.filter(pk=task.pk, status__in=OPEN_STATUSES)
    _end_rows(rows, task, status, error)


def _end_rows(
    rows: QuerySet[QueuedTask], task: QueuedTask, status: str, error: str = ""
) -> bool:
    updated = rows.update(
        status=status,
        error=error[-10000:],
        finished_at=timezone.now(),
        lease_until=None,
    )
    if not updated:
        return False
    _release_successors(task, ok=False)
    _member_ended(task)
    return True


def _release_successors(task: QueuedTask, ok: bool) -> None:
    for successor in QueuedTask.objects.filter(after_id=task.pk, status=WAITING):
        if ok or successor.continue_on_error:
            QueuedTask.objects.filter(pk=successor.pk, status=WAITING).update(
                status=QUEUED, run_after=timezone.now()
            )
        else:
            _cancel(successor)


def _cancel(task: QueuedTask) -> None:
    if task.job_id:
        job = LongRunningJob.objects.filter(job_id=task.job_id).first()
        if job is not None:
            job.cancel()
    _end(task, CANCELLED, "an earlier step did not finish")


def _member_ended(task: QueuedTask) -> None:
    if task.group_id is None or task.is_group_followup:
        return
    groups = TaskGroup.objects.filter(pk=task.group_id)
    groups.update(ended=F("ended") + 1)
    group = groups.values("ended", "total", "fired").first()
    if group is None or group["fired"] or group["ended"] < group["total"]:
        return
    if groups.filter(fired=False).update(fired=True):
        QueuedTask.objects.filter(
            group_id=task.group_id, is_group_followup=True, status=WAITING
        ).update(status=QUEUED, run_after=timezone.now())


def release(task: QueuedTask, *, count_attempt: bool) -> None:
    _held(task).update(
        status=QUEUED,
        worker="",
        lease_until=None,
        run_after=timezone.now(),
        attempts=F("attempts") if count_attempt else F("attempts") - 1,
    )


def _lost(
    task: QueuedTask,
    reason: str,
    rows: QuerySet[QueuedTask],
    *,
    worker_gone: bool,
    delay: timedelta = RETRY_DELAY,
) -> bool:
    with transaction.atomic():
        if task.attempts >= task.max_attempts:
            error = f"{reason} after {task.attempts} attempts"
            if not _end_rows(rows, task, FAILED, error):
                return False
            _settle_job(task, error, worker_gone=worker_gone, retried=False)
            logger.warning(
                "task %s (%s) failed: %s, %s attempts",
                task.pk,
                task.func,
                reason,
                task.attempts,
            )
            return True
        requeued = rows.update(
            status=QUEUED,
            worker="",
            lease_until=None,
            run_after=timezone.now() + delay,
            error=reason,
        )
        if not requeued:
            return False
        logger.info("task %s (%s): %s, queued again", task.pk, task.func, reason)
        _settle_job(task, reason, worker_gone=worker_gone, retried=True)
        return True


def requeue_expired(still_running: Callable[[QueuedTask], bool] | None = None) -> int:
    expired = list(
        QueuedTask.objects.filter(status=RUNNING, lease_until__lt=timezone.now())
    )
    reason = "its worker went away (lease expired)"
    requeued = 0
    for task in expired:
        lapsed = _held(task).filter(lease_until__lt=timezone.now())
        if still_running is not None and still_running(task):
            _extend_lease(lapsed)
            continue
        requeued += _lost(task, reason, lapsed, worker_gone=False)
    return requeued


def demand(host: str, caps: Mapping[str, int]) -> int:
    ready = QueuedTask.objects.filter(status=QUEUED, run_after__lte=timezone.now())
    by_queue = dict(
        ready.values("queue").annotate(count=Count("id")).values_list("queue", "count")
    )
    claimable = sum(
        min(count, caps[queue]) if queue in caps else count
        for queue, count in by_queue.items()
    )
    running = QueuedTask.objects.filter(status=RUNNING, worker__startswith=f"{host}:")
    return claimable + running.count()


def put_back(task: QueuedTask, reason: str) -> bool:
    with transaction.atomic():
        _held(task).update(attempts=F("attempts") - 1)
        task.attempts -= 1
        return _lost(
            task, reason, _held(task), worker_gone=True, delay=timedelta(seconds=0)
        )


def put_back_of_worker(worker: str, reason: str) -> None:
    for task in QueuedTask.objects.filter(status=RUNNING, worker=worker):
        put_back(task, reason)


def requeue_worker(worker: str, reason: str) -> list[QueuedTask]:
    tasks = list(QueuedTask.objects.filter(status=RUNNING, worker=worker))
    return [
        task for task in tasks if _lost(task, reason, _held(task), worker_gone=True)
    ]


def cancel_job_tasks(job_id: str) -> int:
    with transaction.atomic():
        waiting = QueuedTask.objects.of_job(job_id).filter(
            status__in=(WAITING, QUEUED), is_group_followup=False
        )
        simple = waiting.filter(group__isnull=True).exclude(
            Exists(QueuedTask.objects.filter(after_id=OuterRef("pk"), status=WAITING))
        )
        removed = simple.update(
            status=CANCELLED, finished_at=timezone.now(), error="cancelled"
        )
        for task in waiting.filter(status__in=(WAITING, QUEUED)):
            _end(task, CANCELLED, "cancelled")
            removed += 1
        joined = QueuedTask.objects.of_job(job_id).filter(
            status=CANCELLED, next__status=WAITING
        )
        for task in joined.distinct():
            _release_successors(task, ok=False)
    return removed


def open_job_ids() -> set[str]:
    return set(
        QueuedTask.objects.open()
        .exclude(job_id="")
        .values_list("job_id", flat=True)
        .distinct()
    )


def tasks_are_waiting() -> bool:
    return QueuedTask.objects.filter(status=QUEUED).exists()


def delete_old_ended() -> int:
    deleted, _ = QueuedTask.objects.filter(
        status__in=(FAILED, CANCELLED),
        finished_at__lt=timezone.now() - KEEP_ENDED,
    ).delete()
    TaskGroup.objects.filter(fired=True, tasks__isnull=True).delete()
    return deleted
