from __future__ import annotations

import logging
import os
from collections.abc import Collection, Iterator, Sequence
from datetime import datetime
from enum import Enum

from django.db import transaction
from django.db.models import Q

from api.accounts.user_locks import lock_users
from api.directory_watcher.library_survey import LibrarySurvey
from api.directory_watcher.removed_paths import detach_removed, plan_removal
from api.models import File, LongRunningJob, Photo, User
from api.photos.paths import folder_path_q, is_valid_path

logger = logging.getLogger(__name__)

FILES_AT_ONCE = 500
MOST_PLACES_ASKED_FOR = 10

HOLDS_A_CHECK = (
    *LongRunningJob.SCAN_JOB_TYPES,
    *LongRunningJob.PATH_CHANGE_JOB_TYPES,
    LongRunningJob.JOB_CHECK_FILE_CONTENTS,
    LongRunningJob.JOB_EMPTY_TRASH,
)


class Marked(Enum):
    ALL = "all"
    HELD = "held"
    LATER = "later"


def library_busy(user: User) -> bool:
    jobs = LongRunningJob.objects
    return jobs.running().owned_by(user).filter(job_type__in=HOLDS_A_CHECK).exists()


def _busy_since(user: User, began: datetime) -> bool:
    jobs = LongRunningJob.objects.owned_by(user).filter(job_type__in=HOLDS_A_CHECK)
    since = Q(queued_at__gte=began) | Q(finished_at__gte=began)
    return library_busy(user) or jobs.filter(since).exists()


def gone_files(
    user: User, survey: LibrarySurvey, folders: Sequence[str], trees: Sequence[str]
) -> list[str]:
    if survey.skipped:
        logger.info("A folder could not be listed, so nothing is marked missing")
        return []
    files_of, everything_in = set(folders), set(trees)
    return [
        path
        for path in _recorded(user, [*folders, *trees])
        if path not in survey.files
        and is_valid_path(path, survey.root)
        and _looked_at(path, files_of, everything_in)
        and not survey.passes_by(path)
    ]


def _recorded(user: User, places: Collection[str]) -> Iterator[str]:
    files = File.objects.filter(photo__in=Photo.objects.owned_by(user))
    if len(places) <= MOST_PLACES_ASKED_FOR:
        below = Q(path__in=places)
        for place in places:
            below |= folder_path_q("path", place)
        files = files.filter(below)
    return files.values_list("path", flat=True).distinct().iterator()


def _looked_at(path: str, folders: set[str], trees: set[str]) -> bool:
    if path in trees or os.path.dirname(path) in folders:
        return True
    above = os.path.dirname(path)
    while above not in trees:
        higher = os.path.dirname(above)
        if higher == above:
            return False
        above = higher
    return True


def mark_missing(user: User, paths: Sequence[str], began: datetime) -> Marked:
    whole = plan_removal(user, paths)
    marked = 0
    outcome = Marked.ALL
    for start in range(0, len(paths), FILES_AT_ONCE):
        part = paths[start : start + FILES_AT_ONCE]
        fits = whole.problem is not None or len(part) == len(paths)
        plan = whole if fits else plan_removal(user, part)
        if plan.problem is not None:
            logger.warning("Files look deleted, but nothing was marked missing")
            logger.debug("Nothing was marked missing: %s", plan.problem)
            outcome = Marked.HELD
            break
        with transaction.atomic():
            lock_users([user.pk])
            if _busy_since(user, began):
                return Marked.LATER
            marked += detach_removed(plan)
    if marked:
        logger.info("Marked %d deleted files missing", marked)
    return outcome
