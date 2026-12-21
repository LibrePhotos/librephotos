from __future__ import annotations

import inspect
import logging
from collections.abc import Callable, Iterable, Mapping, Sequence
from datetime import datetime
from typing import NamedTuple
from uuid import UUID

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from api.drf.exceptions import JobAlreadyRunning, QueueBusy
from api.jobs import store
from api.jobs.payload import Queueable
from api.models.long_running_job import LongRunningJob
from api.models.task_queue import (
    DEFAULT_QUEUE,
    QUEUED,
    WAITING,
    QueuedTask,
    TaskSchedule,
)
from api.models.user import User
from api.runtime.db_locks import hold_until_commit

logger = logging.getLogger(__name__)

SCHEDULES_LOCK_KEY = 0x4C505344

TaskFunc = Callable[..., object]


class Task(NamedTuple):
    func: TaskFunc
    args: tuple[Queueable, ...] = ()
    kwargs: Mapping[str, Queueable] | None = None


class JobStep(NamedTuple):
    job_type: int
    func: TaskFunc
    args: tuple[Queueable, ...] = ()
    kwargs: Mapping[str, Queueable] | None = None


def _check_call(step: JobStep) -> None:
    signature = inspect.signature(step.func)
    name = f"{step.func.__module__}.{step.func.__qualname__}"
    if "job_id" not in signature.parameters:
        raise TypeError(
            f"{name} has no job_id parameter, so it cannot claim the job row "
            "queued for it"
        )
    try:
        signature.bind(*step.args, job_id="", **(step.kwargs or {}))
    except TypeError as error:
        raise TypeError(f"{name} cannot be called as queued: {error}") from error


def _refused_types(job_types: Sequence[int]) -> set[int]:
    types = set(job_types)
    for side, other in (
        (LongRunningJob.SCAN_JOB_TYPES, LongRunningJob.PATH_CHANGE_JOB_TYPES),
        (LongRunningJob.PATH_CHANGE_JOB_TYPES, LongRunningJob.SCAN_JOB_TYPES),
        (
            LongRunningJob.PATH_CHANGE_JOB_TYPES,
            LongRunningJob.PATH_CHANGE_JOB_TYPES,
        ),
    ):
        if types.intersection(side):
            types.update(other)
    return types


def _lock_starts(user: User, job_types: Sequence[int]) -> None:
    if not LongRunningJob.INSTANCE_WIDE_JOB_TYPES.isdisjoint(job_types):
        lock_all_starts()
        return
    list(User.objects.select_for_update().filter(pk=user.pk).values_list("pk"))


def lock_all_starts() -> None:
    list(User.objects.select_for_update().order_by("pk").values_list("pk"))


def _refuse_running(user: User, job_types: Sequence[int]) -> None:
    types = _refused_types(job_types)
    instance_wide = types & LongRunningJob.INSTANCE_WIDE_JOB_TYPES
    jobs = LongRunningJob.objects
    running = (
        jobs.running()
        .filter(
            (jobs.owner_q(user) & Q(job_type__in=types - instance_wide))
            | Q(job_type__in=instance_wide)
        )
        .order_by("queued_at")
        .first()
    )
    if running is None:
        return
    if running.started_by_id != user.pk and not (user.is_staff or user.is_superuser):
        raise QueueBusy()
    raise JobAlreadyRunning(running.job_id, running.get_job_type_display())


def _add_in_order(
    user: User,
    prerequisites: Sequence[JobStep],
    steps: Sequence[JobStep],
    jobs: Sequence[LongRunningJob],
    continue_on_error: bool,
) -> None:
    previous: QueuedTask | None = None
    for prerequisite in prerequisites:
        already_open = store.lock_open(prerequisite.func)
        if already_open is not None:
            previous = already_open
            continue
        job = LongRunningJob.create_job(user=user, job_type=prerequisite.job_type)
        previous = store.add(
            prerequisite.func,
            prerequisite.args,
            {**(prerequisite.kwargs or {}), "job_id": job.job_id},
            store.Placement(
                status=WAITING if previous else QUEUED,
                after=previous,
                continue_on_error=True,
            ),
        )
    after_prerequisite = previous is not None
    for index, (step, job) in enumerate(zip(steps, jobs, strict=True)):
        previous = store.add(
            step.func,
            step.args,
            {**(step.kwargs or {}), "job_id": job.job_id},
            store.Placement(
                status=WAITING if previous else QUEUED,
                after=previous,
                continue_on_error=continue_on_error
                or (index == 0 and after_prerequisite),
            ),
        )


def enqueue_chain(
    user: User,
    steps: Sequence[JobStep],
    *,
    prerequisites: Sequence[JobStep] = (),
    exclusive: bool = True,
    continue_on_error: bool = False,
) -> list[LongRunningJob]:
    if not steps:
        raise ValueError("enqueue_chain needs at least one step")
    for step in (*prerequisites, *steps):
        _check_call(step)

    with transaction.atomic():
        job_types = [step.job_type for step in steps]
        _lock_starts(user, job_types)
        if exclusive:
            _refuse_running(user, job_types)
        jobs = [
            LongRunningJob.create_job(user=user, job_type=step.job_type)
            for step in steps
        ]
        _add_in_order(user, prerequisites, steps, jobs, continue_on_error)
    return jobs


def enqueue_job(
    user: User,
    job_type: int,
    func: TaskFunc,
    *args: Queueable,
    prerequisites: Sequence[JobStep] = (),
    exclusive: bool = True,
    **kwargs: Queueable,
) -> LongRunningJob:
    [job] = enqueue_chain(
        user,
        [JobStep(job_type, func, args, kwargs)],
        prerequisites=prerequisites,
        exclusive=exclusive,
    )
    return job


def enqueue_followup(
    user: User,
    job_type: int,
    func: TaskFunc,
    *args: Queueable,
    prerequisites: Sequence[JobStep] = (),
    **kwargs: Queueable,
) -> LongRunningJob:
    return enqueue_job(
        user,
        job_type,
        func,
        *args,
        prerequisites=prerequisites,
        exclusive=False,
        **kwargs,
    )


def enqueue_group(
    job_id: UUID | str,
    tasks: Sequence[Task],
    *,
    then: Task,
    queue: str = DEFAULT_QUEUE,
) -> None:
    with transaction.atomic():
        group = store.new_group(len(tasks))
        for task in tasks:
            store.add(
                task.func,
                task.args,
                task.kwargs,
                store.Placement(queue=queue, group=group),
            )
        store.add(
            then.func,
            then.args,
            then.kwargs,
            store.Placement(status=WAITING, group=group, is_group_followup=True),
        )
        store.leave_to_pieces(str(job_id))


def followup_key(user: User, job_type: int) -> str:
    return f"job:{job_type}:user:{user.pk}"


def enqueue_unique_followups(
    user: User, steps: Sequence[JobStep]
) -> list[LongRunningJob]:
    for step in steps:
        _check_call(step)
    with transaction.atomic():
        job_types = [step.job_type for step in steps]
        _lock_starts(user, job_types)
        running = set(
            LongRunningJob.objects.running()
            .filter(LongRunningJob.objects.owner_q(user), job_type__in=job_types)
            .values_list("job_type", flat=True)
        )
        todo = [step for step in steps if step.job_type not in running]
        jobs = [
            LongRunningJob.create_job(user=user, job_type=step.job_type)
            for step in todo
        ]
        previous: QueuedTask | None = None
        for step, job in zip(todo, jobs, strict=True):
            task = store.add(
                step.func,
                step.args,
                {**(step.kwargs or {}), "job_id": job.job_id},
                store.Placement(
                    status=WAITING if previous else QUEUED,
                    after=previous,
                    dedupe_key=followup_key(user, step.job_type),
                ),
            )
            if task is None:
                job.cancel()
                break
            previous = task
    return jobs


def reserve_job(user: User, job_type: int) -> LongRunningJob:
    with transaction.atomic():
        _lock_starts(user, [job_type])
        _refuse_running(user, [job_type])
        return LongRunningJob.create_job(user=user, job_type=job_type)


def enqueue_task(func: TaskFunc, *args: Queueable, **kwargs: Queueable) -> None:
    store.add(func, args, kwargs)


def enqueue_pieces(job_id: UUID | str, pieces: Iterable[Task]) -> int:
    return store.add_pieces(
        str(job_id), ((piece.func, piece.args, piece.kwargs or {}) for piece in pieces)
    )


def enqueue_task_at(
    func: TaskFunc, *args: Queueable, at: datetime, dedupe_key: str = ""
) -> None:
    store.add(
        func, args, placement=store.Placement(run_after=at, dedupe_key=dedupe_key)
    )


def has_open_tasks(func: TaskFunc) -> bool:
    return (
        QueuedTask.objects.open()
        .filter(func=store.func_path(func), dedupe_key="")
        .exists()
    )


def open_dedupe_keys(prefix: str) -> set[str]:
    return set(
        QueuedTask.objects.open()
        .filter(dedupe_key__startswith=prefix)
        .values_list("dedupe_key", flat=True)
    )


def waiting_dedupe_keys(prefix: str) -> set[str]:
    return set(
        QueuedTask.objects.filter(status__in=(WAITING, QUEUED))
        .filter(dedupe_key__startswith=prefix)
        .values_list("dedupe_key", flat=True)
    )


def waits_until(prefix: str, at: datetime) -> bool:
    waiting = QueuedTask.objects.filter(status__in=(WAITING, QUEUED))
    return waiting.filter(dedupe_key__startswith=prefix, run_after__lte=at).exists()


def schedule_once(func: str, *args: object, at: datetime) -> None:
    TaskSchedule.objects.create(
        func=func, args=list(args), schedule_type=TaskSchedule.ONCE, next_run=at
    )


def schedule_once_by(name: str, func: str, *args: object, at: datetime) -> None:
    pending = TaskSchedule.objects.filter(name=name, func=func)
    pending.filter(next_run__gt=at).update(next_run=at)
    if pending.exists():
        return
    try:
        with transaction.atomic():
            TaskSchedule.objects.create(
                name=name,
                func=func,
                args=list(args),
                schedule_type=TaskSchedule.ONCE,
                next_run=at,
            )
    except IntegrityError:
        logger.info("schedule %s was created concurrently", name)


def next_scheduled_run(name: str, func: str) -> datetime | None:
    return (
        TaskSchedule.objects.filter(name=name, func=func)
        .order_by("next_run")
        .values_list("next_run", flat=True)
        .first()
    )


def hold_schedules() -> None:
    hold_until_commit(SCHEDULES_LOCK_KEY)


def ensure_schedule(
    func: str, *, schedule_type: str, minutes: int | None = None
) -> bool:
    with transaction.atomic():
        hold_schedules()
        existing = TaskSchedule.objects.filter(func=func)
        if existing.exists():
            same = existing.filter(schedule_type=schedule_type)
            kept = same.order_by("next_run", "pk").first()
            if kept is not None:
                same.exclude(pk=kept.pk).delete()
            return False
        TaskSchedule.objects.create(
            func=func, schedule_type=schedule_type, minutes=minutes
        )
    return True


def replace_schedule(
    func: str,
    *,
    name: str,
    schedule_type: str,
    next_run: datetime | None = None,
    intended_date_kwarg: str | None = None,
) -> bool:
    with transaction.atomic():
        hold_schedules()
        existing = TaskSchedule.objects.filter(func=func)
        if existing.filter(name=name).exists():
            return False
        existing.delete()
        TaskSchedule.objects.filter(name=name).delete()
        TaskSchedule.objects.create(
            func=func,
            name=name,
            schedule_type=schedule_type,
            next_run=next_run or timezone.now(),
            intended_date_kwarg=intended_date_kwarg or "",
        )
    return True


def remove_schedule(func: str) -> bool:
    deleted, _ = TaskSchedule.objects.filter(func=func).delete()
    return deleted > 0


def tasks_are_waiting() -> bool:
    return store.tasks_are_waiting()


def remove_queued_tasks(job_id: str) -> int:
    return store.cancel_job_tasks(job_id)


def held_job_ids() -> set[str]:
    return store.open_job_ids()
