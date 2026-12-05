from __future__ import annotations

import logging
import os
import time
import uuid
from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from hashlib import blake2b
from typing import NamedTuple

from constance import config as site_config
from django.db import transaction
from django.utils import timezone

from api.directory_watcher.library_gone import (
    Marked,
    gone_files,
    library_busy,
    mark_missing,
)
from api.directory_watcher.library_survey import LibrarySurvey, holds_a_photo
from api.directory_watcher.missing_guard import library_root_problem
from api.directory_watcher.mount_watch import MountWatch
from api.directory_watcher.other_drives import OtherDrives
from api.directory_watcher.scan_jobs import (
    KnownPaths,
    changed_groups,
    scan_photos,
)
from api.drf.exceptions import JobAlreadyRunning
from api.jobs.queue import (
    enqueue_job,
    enqueue_task_at,
    open_dedupe_keys,
    waiting_dedupe_keys,
)
from api.models import LibraryLook, LongRunningJob, Photo, User
from api.photos.paths import excluded_folders, is_valid_path, library_roots
from api.runtime.being_written import being_written
from api.runtime.ml_models import missing_models_prerequisites

logger = logging.getLogger(__name__)

FILES_PER_SCAN = 10_000
QUIET_SECONDS = 10.0
BUSY_PAUSE = timedelta(seconds=30)
UNSETTLED_PAUSES = tuple(timedelta(seconds=s) for s in (15, 30, 60))
TRY_GIVEN_UP_AGAIN = timedelta(hours=20)


def check_key(user_id: int) -> str:
    return f"library-check:{user_id}:"


def unsettled_key(user_id: int, places: Places) -> str:
    named = blake2b(digest_size=8)
    for place in (*sorted(places.folders), "", *sorted(places.trees)):
        named.update(place.encode(errors="surrogatepass") + b"\0")
    return f"library-unsettled:{user_id}:{named.hexdigest()}:"


def check_waiting(user_id: int) -> bool:
    return bool(open_dedupe_keys(check_key(user_id)))


class Places(NamedTuple):
    folders: Sequence[str]
    trees: Sequence[str]


def request_check(
    user: User,
    places: Places,
    after_job: str = "",
    attempt: int = 0,
    pause: timedelta = timedelta(0),
) -> None:
    key = unsettled_key(user.pk, places) if attempt else check_key(user.pk)
    enqueue_task_at(
        check_library,
        user,
        list(places.folders),
        list(places.trees),
        after_job,
        attempt,
        at=timezone.now() + pause,
        dedupe_key=f"{key}{uuid.uuid4().hex}",
    )


def _check_again(user: User, places: Places, attempt: int, pause: timedelta) -> None:
    if not waiting_dedupe_keys(unsettled_key(user.pk, places)):
        request_check(user, places, "", attempt, pause)


def _pause_before(attempt: int) -> timedelta:
    return UNSETTLED_PAUSES[min(attempt - 1, len(UNSETTLED_PAUSES) - 1)]


def _wait_for_writes(user: User, found: Found, places: Places, attempt: int) -> bool:
    library = Places([], sorted(library_roots(user)))
    whole = not places.folders and set(places.trees) == set(library.trees)
    turn = attempt + 1 if whole else 1
    if found.gone and turn <= len(UNSETTLED_PAUSES):
        _check_again(user, library, turn, _pause_before(turn))
        return True
    for folder in sorted(found.unsettled):
        _check_again(
            user, Places([folder], []), attempt + 1, _pause_before(attempt + 1)
        )
    return False


def _request_again(
    user: User, places: Places, after_job: str, attempt: int, pause: timedelta
) -> None:
    if attempt:
        _check_again(user, places, attempt, pause)
    else:
        request_check(user, places, after_job, attempt, pause)


@dataclass
class Found:
    paths: list[str] = field(default_factory=list)
    trying: list[str] = field(default_factory=list)
    wanted: set[str] = field(default_factory=set)
    unsettled: set[str] = field(default_factory=set)
    gone: list[str] = field(default_factory=list)
    has_links: bool = False
    complete: bool = True
    unlisted: bool = False


def check_library(
    user: User,
    folders: list[str],
    trees: list[str],
    after_job: str = "",
    attempt: int = 0,
) -> None:
    if not site_config.LIBRARY_WATCH or not user.is_active or not user.scan_directory:
        return
    began = timezone.now()
    places = Places(folders, trees)
    if library_busy(user):
        _request_again(user, places, after_job, attempt, BUSY_PAUSE)
        return
    roots = _readable_roots(user, places)
    whole = set(library_roots(user)) == set(roots).intersection(trees)
    look, _ = LibraryLook.objects.get_or_create(owner=user)
    retry = whole and _retry_due(look.retried_at)
    tried = _tried(look, after_job, retry)
    found = _compare(user, _surveys(user, roots, places), tried, places)
    if found.gone:
        found.gone = _on_roots_still_there(user, found.gone, places)
    forget = whole and found.complete
    given_up = tried.given_up & found.wanted if forget else tried.given_up
    given_up |= tried.finished & found.wanted
    if not _start_scan(look, found, Kept(given_up, retry, _ended(look)), places):
        _request_again(user, places, "", attempt, BUSY_PAUSE)
        return
    if found.paths:
        return
    marked = _settle(user, found, places, attempt, began)
    if marked is Marked.LATER:
        _request_again(user, places, "", attempt, BUSY_PAUSE)
        return
    if whole:
        LibraryLook.objects.owned_by(user).update(
            looked_at=timezone.now(), has_links=found.has_links
        )
    if whole and marked is Marked.ALL and not found.unlisted:
        watch = MountWatch(user, library_roots(user))
        watch.check([])
        watch.remember()


def _settle(
    user: User, found: Found, places: Places, attempt: int, began: datetime
) -> Marked:
    if found.unsettled and _wait_for_writes(user, found, places, attempt):
        return Marked.HELD
    marked = mark_missing(user, found.gone, began) if found.gone else Marked.ALL
    return Marked.HELD if marked is Marked.ALL and found.unsettled else marked


def _compare(
    user: User, surveys: Iterable[LibrarySurvey], tried: Tried, places: Places
) -> Found:
    found = Found()
    for survey in surveys:
        for paths in _changed_groups(user, survey):
            if len(found.paths) >= FILES_PER_SCAN:
                found.complete = False
                return found
            fingerprint = survey.fingerprint(paths)
            found.wanted.add(fingerprint)
            if fingerprint in tried.skipped:
                continue
            if _unsettled(survey, paths):
                found.unsettled.add(os.path.dirname(paths[0]))
            else:
                found.paths += paths
                found.trying.append(fingerprint)
        found.has_links |= survey.follows_links
        found.unlisted |= bool(survey.skipped)
        found.gone += gone_files(user, survey, places.folders, places.trees)
    return found


def _on_roots_still_there(user: User, paths: list[str], places: Places) -> list[str]:
    roots = _readable_roots(user, places)
    return [path for path in paths if any(is_valid_path(path, r) for r in roots)]


def _readable_roots(user: User, places: Places) -> list[str]:
    asked = [*places.folders, *places.trees]
    roots = [
        root
        for root in library_roots(user)
        if any(is_valid_path(place, root) for place in asked)
    ]
    others = OtherDrives(user, roots)
    return [
        root
        for root in roots
        if not others.hold(root) and library_root_problem(user, root) is None
    ]


def _surveys(user: User, roots: list[str], places: Places) -> Iterator[LibrarySurvey]:
    excluded = excluded_folders(user)
    for root in roots:
        survey = LibrarySurvey(root, excluded)
        for folder in _inside(root, places.trees):
            survey.look_in(folder, below=True)
        for folder in _inside(root, places.folders):
            survey.look_in(folder, below=False)
        yield survey


def _inside(root: str, folders: Iterable[str]) -> list[str]:
    return [folder for folder in folders if is_valid_path(folder, root)]


def _changed_groups(user: User, survey: LibrarySurvey) -> Iterator[list[str]]:
    uploads = LongRunningJob.objects.running().owned_by(user)
    uploading = uploads.filter(job_type=LongRunningJob.JOB_IMPORT_UPLOADS).exists()

    def looks_unchanged(group: list[str], known: KnownPaths) -> bool:
        return survey.online_only(group) or survey.matches(group, known)

    last_scan = LongRunningJob.baseline_for(user, LongRunningJob.JOB_SCAN_PHOTOS)
    for group in changed_groups(list(survey.files), last_scan, looks_unchanged):
        if holds_a_photo(group) and not (uploading and _attached(user, group)):
            yield group


def _attached(user: User, paths: list[str]) -> bool:
    photos = Photo.objects.owned_by(user).filter(files__path__in=paths)
    return photos.filter(metadata_read_at=None).exists()


def _unsettled(survey: LibrarySurvey, paths: list[str]) -> bool:
    quiet_for = time.time() - survey.last_change(paths)
    return 0 <= quiet_for < QUIET_SECONDS or any(map(being_written, paths))


@dataclass(frozen=True)
class Tried:
    given_up: set[str]
    finished: set[str]
    skipped: set[str]


def _retry_due(retried_at: datetime | None) -> bool:
    return retried_at is None or timezone.now() - retried_at >= TRY_GIVEN_UP_AGAIN


def _tried(look: LibraryLook, after_job: str, retry: bool) -> Tried:
    if retry:
        return Tried(set(), set(), set())
    given_up = set(look.given_up)
    trying = set(look.trying)
    job = LongRunningJob.objects.filter(job_id=look.trying_job).first()
    if job is not None and _before_a_return(job, look.back_at):
        return Tried(given_up, set(), given_up)
    if job is not None and (job.cancelled or _came_through(job)):
        return Tried(given_up, trying, given_up | trying)
    if look.trying_job == after_job:
        return Tried(given_up, set(), given_up | trying)
    return Tried(given_up, set(), given_up)


def _ended(look: LibraryLook) -> bool:
    jobs = LongRunningJob.objects.filter(job_id=look.trying_job)
    return not jobs.filter(finished=False, cancelled=False).exists()


def _before_a_return(job: LongRunningJob, back_at: datetime | None) -> bool:
    return back_at is not None and (job.started_at or job.queued_at) < back_at


def _came_through(job: LongRunningJob) -> bool:
    counted_all = 0 < job.progress_target <= job.progress_current
    return job.finished and (counted_all or not job.failed)


class Kept(NamedTuple):
    given_up: set[str]
    retry: bool
    ended: bool


def _start_scan(look: LibraryLook, found: Found, kept: Kept, places: Places) -> bool:
    user = look.owner
    changes: dict[str, object] = {}
    if kept.given_up != set(look.given_up):
        changes["given_up"] = sorted(kept.given_up)
    if kept.retry:
        changes["retried_at"] = timezone.now()
    try:
        with transaction.atomic():
            if found.paths:
                job = enqueue_job(
                    user,
                    LongRunningJob.JOB_SCAN_PHOTOS,
                    scan_photos,
                    user,
                    False,
                    prerequisites=missing_models_prerequisites(user),
                    scan_files=found.paths,
                )
                request_check(user, places, job.job_id, pause=BUSY_PAUSE)
                changes |= {"trying": found.trying, "trying_job": job.job_id}
                logger.info("Scanning %d new or changed files", len(found.paths))
            rows = LibraryLook.objects.filter(pk=look.pk, back_at=look.back_at)
            if changes:
                rows.update(**changes)
            if not found.paths and kept.ended and look.trying_job:
                rows.filter(trying_job=look.trying_job).update(trying=[], trying_job="")
    except JobAlreadyRunning:
        return False
    return True
