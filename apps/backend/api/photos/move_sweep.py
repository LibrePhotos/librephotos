from __future__ import annotations

import contextlib
import enum
import logging
import os
from collections import Counter
from collections.abc import Callable, Mapping

from django.db import transaction

from api.drf.exceptions import JobAlreadyRunning, QueueBusy
from api.jobs.queue import reserve_job
from api.models import LongRunningJob, Photo, User
from api.models.pending_move import PendingMove, PendingMoveFile
from api.photos import pending_moves
from api.photos.files import record_new_paths
from api.photos.moves import scan_running
from api.photos.no_replace import (
    NotHeldError,
    discard,
    is_our_placeholder,
    move_without_replacing,
    same_file,
)
from api.photos.right_drive import on_wrong_drive

logger = logging.getLogger(__name__)

PENDING_MOVES_FUNC = "api.photos.move_sweep.finish_pending_moves"


class Outcome(enum.Enum):
    FINISHED = "finished"
    ROLLED_BACK = "rolled_back"
    WAITING = "waiting"
    STUCK = "stuck"


class FileState(enum.Enum):
    LANDED = "landed"
    PENDING = "pending"
    BLOCKED = "blocked"
    GONE = "gone"


class _TakenOverError(Exception):
    pass


def finish_pending_moves(at_start: bool = False) -> int:
    abandoned = pending_moves.abandoned(at_start)
    by_owner: dict[int, list[int]] = {}
    for pending_id, owner_id in PendingMove.objects.filter(
        pk__in=abandoned
    ).values_list("pk", "photo__owner_id"):
        by_owner.setdefault(owner_id, []).append(pending_id)
    settled = 0
    for owner in User.objects.filter(pk__in=list(by_owner)).order_by("pk"):
        try:
            settled += _sweep_owner(owner, by_owner[owner.pk], at_start)
        except Exception:
            logger.exception("could not sweep the pending moves of user %s", owner.pk)
    return settled


def _sweep_owner(owner: User, pending_ids: list[int], at_start: bool) -> int:
    if scan_running(owner):
        logger.info("user %s: a scan runs; pending moves wait", owner.pk)
        return 0
    job = _register(owner)
    if job is None and scan_running(owner):
        logger.info("user %s: a scan started; pending moves wait", owner.pk)
        return 0
    outcomes: Counter[Outcome] = Counter()
    for pending_id in pending_ids:
        if _on_wrong_drive(owner, pending_id):
            outcomes[Outcome.WAITING] += 1
            continue
        try:
            outcomes[_sweep_one(pending_id, at_start)] += 1
        except Exception:
            logger.exception("pending move %s could not be swept", pending_id)
            outcomes[Outcome.STUCK] += 1
    if job is not None:
        _end(job, outcomes)
    return outcomes[Outcome.FINISHED] + outcomes[Outcome.ROLLED_BACK]


def _register(owner: User) -> LongRunningJob | None:
    try:
        job = reserve_job(owner, LongRunningJob.JOB_MOVE_PHOTOS)
    except JobAlreadyRunning, QueueBusy:
        return None
    job.start()
    return job


def _end(job: LongRunningJob, outcomes: Counter[Outcome]) -> None:
    result = {outcome.value: count for outcome, count in outcomes.items()}
    stuck = outcomes[Outcome.STUCK]
    if stuck:
        job.fail(
            error=f"{stuck} interrupted photo moves could not be finished or undone"
        )
    else:
        job.complete(result=result)


def _on_wrong_drive(owner: User, pending_id: int) -> bool:
    files = PendingMoveFile.objects.filter(move=pending_id)
    return any(
        on_wrong_drive(owner.pk, path)
        for paths in files.values_list("source", "dest")
        for path in paths
    )


def _sweep_one(pending_id: int, at_start: bool) -> Outcome:
    journal = pending_moves.take_over(pending_id, at_start)
    if journal is None:
        return Outcome.WAITING
    try:
        return _settle_move(journal, journal.photo)
    except _TakenOverError, NotHeldError:
        return Outcome.WAITING


def _settle_move(journal: pending_moves.Journal, photo: Photo) -> Outcome:
    states = _states(journal)
    if all(state is FileState.GONE for state in states.values()):
        logger.warning("pending move %s: none of its files is on disk", journal.pk)
        return Outcome.WAITING
    if FileState.BLOCKED not in states.values() and _roll_forward(journal, states):
        landed = _landed(journal)
        return _record(journal, photo, landed, journal.indexed, Outcome.FINISHED)
    return _roll_back(journal, photo)


def _states(journal: pending_moves.Journal) -> dict[str, FileState]:
    return {
        source: file_state(
            source,
            dest,
            journal.staging[source],
            journal.renew,
            journal.placeholders.get(source),
        )
        for source, dest in journal.plan.items()
    }


def _landed(journal: pending_moves.Journal) -> dict[str, str]:
    states = _states(journal)
    return {
        source: dest
        for source, dest in journal.plan.items()
        if states[source] is FileState.LANDED
    }


def file_state(
    source: str,
    dest: str,
    staging: str,
    held: Callable[[], bool] | None = None,
    placeholder: Mapping[str, object] | None = None,
) -> FileState:
    on_source, on_dest = os.path.lexists(source), os.path.lexists(dest)
    if on_source or on_dest:
        for part in (staging, pending_moves.staging_back(source, staging)):
            with contextlib.suppress(OSError):
                discard(part)
    if on_source and on_dest:
        return _under_both_names(source, dest, held, placeholder)
    if on_dest:
        return FileState.LANDED
    if on_source:
        return FileState.PENDING
    return FileState.GONE


def _under_both_names(
    source: str,
    dest: str,
    held: Callable[[], bool] | None,
    placeholder: Mapping[str, object] | None,
) -> FileState:
    for empty, state in ((dest, FileState.PENDING), (source, FileState.LANDED)):
        if is_our_placeholder(empty, placeholder):
            return _drop_placeholder(empty, state)
    if not same_file(source, dest, held):
        return FileState.BLOCKED
    try:
        os.unlink(source)
    except OSError:
        return FileState.BLOCKED
    return FileState.LANDED


def _drop_placeholder(path: str, state: FileState) -> FileState:
    try:
        os.remove(path)
    except OSError:
        return FileState.BLOCKED
    return state


def _roll_forward(journal: pending_moves.Journal, states: dict[str, FileState]) -> bool:
    for source, dest in journal.plan.items():
        if states[source] is not FileState.PENDING:
            continue
        if not journal.renew():
            raise _TakenOverError
        try:
            move_without_replacing(
                source,
                dest,
                journal.staging[source],
                journal.renew,
                journal.noting(source),
            )
        except NotHeldError as error:
            raise _TakenOverError from error
        except OSError as error:
            logger.warning(
                "pending move %s: a file cannot be moved forward: %s",
                journal.pk,
                error.strerror or type(error).__name__,
            )
            return False
    return True


def _roll_back(journal: pending_moves.Journal, photo: Photo) -> Outcome:
    back: dict[str, str] = {}
    for source, dest in _landed(journal).items():
        if not journal.renew():
            raise _TakenOverError
        staging = pending_moves.staging_back(source, journal.staging[source])
        try:
            move_without_replacing(
                dest, source, staging, journal.renew, journal.noting(source)
            )
        except NotHeldError as error:
            raise _TakenOverError from error
        except OSError as error:
            logger.error(
                "pending move %s of photo %s can neither be finished nor undone: %s",
                journal.pk,
                photo.image_hash,
                error.strerror or type(error).__name__,
            )
            return Outcome.STUCK
        back[dest] = source
    return _record(journal, photo, back, frozenset(), Outcome.ROLLED_BACK)


def _record(
    journal: pending_moves.Journal,
    photo: Photo,
    moved: dict[str, str],
    indexed: frozenset[str],
    outcome: Outcome,
) -> Outcome:
    try:
        with transaction.atomic():
            if not journal.end():
                raise _TakenOverError
            record_new_paths(photo, moved, indexed)
    except _TakenOverError:
        raise
    except Exception:
        logger.exception(
            "pending move %s of photo %s: its paths could not be recorded",
            journal.pk,
            photo.image_hash,
        )
        return Outcome.STUCK
    logger.info(
        "pending move of photo %s %s (%s files)",
        photo.image_hash,
        outcome.value,
        len(moved),
    )
    return outcome
