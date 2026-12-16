"""
Utility functions for directory scanning and job management.
"""

import copy
import hashlib
import logging
import os
import re
import stat
import sys
from collections.abc import Callable, Sequence
from typing import Any, NamedTuple
from uuid import UUID

from constance import config as site_config
from django.db import IntegrityError, transaction
from django.db.models import F, Q
from django.utils import timezone

from api.models import CountedJobItem, LongRunningJob
from api.photos.paths import is_staged_for_deletion, is_valid_path
from api.runtime.planner_stats import refresh_planner_stats

logger = logging.getLogger(__name__)

# How often (in loop iterations) to check the DB for job cancellation.
# Lower values are more responsive but increase DB load.
CANCELLATION_CHECK_INTERVAL = 100

# Threshold for marking the LongRunningJob row's ``failed`` flag (which
# surfaces as the red "Failed" banner in the admin UI). A scan that
# errored on a tiny minority of photos — e.g. 4 out of 152520 — is
# overwhelmingly a success and shouldn't carry the failed flag. Per-photo
# errors are still accumulated in ``result['errors']`` regardless; the
# threshold only governs the sticky boolean.
FAILURE_ERROR_FLOOR = 10  # absolute floor — below this, never sticky
FAILURE_ERROR_RATE = 0.05  # otherwise: failed if errors exceed 5% of target


def _exceeds_failure_threshold(error_count: int, target: int) -> bool:
    """Return True when aggregate errors should mark ``job.failed`` as True."""
    if target <= 0:
        return error_count > 0
    threshold = max(FAILURE_ERROR_FLOOR, FAILURE_ERROR_RATE * target)
    return error_count > threshold


def skip_patterns() -> list[str]:
    """Parse the ``SKIP_PATTERNS`` site setting (one DB read)."""
    skip_patterns = site_config.SKIP_PATTERNS
    if not skip_patterns:
        return []
    return [pattern.strip() for pattern in skip_patterns.split(",")]


SYSTEM_FOLDERS = (
    "@eaDir",
    "#recycle",
    "#snapshot",
    "@Recycle",
    "@Recently-Snapshot",
    "@__thumb",
    "$RECYCLE.BIN",
    "System Volume Information",
)
_IN_SYSTEM_FOLDER = re.compile(
    rf"(?:^|[\\/])(?:{'|'.join(map(re.escape, SYSTEM_FOLDERS))})(?:[\\/]|$)",
    re.IGNORECASE,
)


def should_skip(path: str, skip_list: list[str] | None = None) -> bool:
    """Check if a path should be skipped based on configured patterns.

    ``skip_list`` is the parsed setting; a directory walk passes it in so the
    setting is read once per walk instead of once per entry.
    """
    if skip_list is None:
        skip_list = skip_patterns()
    return _IN_SYSTEM_FOLDER.search(path) is not None or any(
        pattern in path for pattern in skip_list
    )


# os.name is "nt" on Windows. The old check compared it with "Windows", which is
# never true, so the hidden-attribute branch below was dead code.
_IS_WINDOWS = os.name == "nt"


def is_hidden(path: str) -> bool:
    """Check if a file is hidden.

    A dot-file is hidden everywhere; on Windows so is anything carrying the
    hidden attribute (desktop.ini, Thumbs.db, files hidden in Explorer).
    """
    if os.path.basename(os.path.abspath(path)).startswith("."):
        return True
    return _IS_WINDOWS and _has_hidden_attribute(path)


def _has_hidden_attribute(path: str) -> bool:
    """Check if file has the Windows hidden attribute."""
    try:
        # st_file_attributes only exists on Windows. It is read by name, with
        # 0 as the default, because mypy checks this module as Linux, where
        # the attribute is not declared; a missing attribute reads as "not
        # hidden", as the AttributeError branch used to.
        attributes: int = getattr(os.stat(path), "st_file_attributes", 0)
    except OSError:
        return False
    return bool(attributes & stat.FILE_ATTRIBUTE_HIDDEN)


class SkippedDirectory(NamedTuple):
    """A directory the walk could not list, and why."""

    path: str
    error: str


def walk_directory(
    directory: str, callback: list[str], excluded: Sequence[str] = ()
) -> list[SkippedDirectory]:
    """
    Recursively walk a directory and collect file paths.

    Symlinks are deliberately followed, since the scan directory may itself be
    - or contain - a link to a mounted share. An entry that is neither a real
    directory nor a real file (a dangling link, a socket, a fifo) is skipped:
    handing it to the photo pipeline only produces an unopenable path that
    fails the whole scan job. A link back to a directory that is already being
    walked (a symlink loop) is skipped too, or the walk would never end.

    A subdirectory that cannot be listed (a root-owned ``lost+found``, a NAS
    recycle bin) is skipped and returned, so one folder does not fail the whole
    scan. The scan root is not: if it cannot be listed the library itself is
    unavailable, and the ``OSError`` propagates.

    A folder the user left out of their library (``excluded``, #791) is not
    walked, nor is anything below it.

    Args:
        directory: Directory to scan
        callback: List to append file paths to
        excluded: Folders not to walk

    Returns:
        The subdirectories that were skipped because they could not be listed.
    """
    walk = DirectoryWalk(callback, skip_patterns(), excluded)
    walk.walk_entries(
        directory, _list_directory(directory), os.path.realpath(directory)
    )
    return walk.skipped


_DirectoryIdentity = tuple[int, int] | str


def _directory_identity(path: str) -> _DirectoryIdentity:
    """Identify a directory by what it resolves to, not by the path taken to it."""
    st = os.stat(path)
    if st.st_ino:
        return (st.st_dev, st.st_ino)
    # Some network filesystems report no inode numbers.
    return os.path.normcase(os.path.realpath(path))


def arrived_at(status: os.stat_result) -> float:
    if sys.platform == "win32":
        return max(status.st_mtime, status.st_birthtime)
    return max(status.st_mtime, status.st_ctime)


class Entry(NamedTuple):
    path: str
    link: bool
    found: os.DirEntry[str]

    def _is(self, followed: Callable[[str], bool], direct: Callable[[], bool]) -> bool:
        if self.link:
            return followed(self.path)
        try:
            return direct()
        except OSError:
            return followed(self.path)

    def is_folder(self) -> bool:
        return self._is(os.path.isdir, self.found.is_dir)

    def is_file(self) -> bool:
        return self._is(os.path.isfile, self.found.is_file)

    def status(self) -> os.stat_result:
        return os.stat(self.path) if self.link else self.found.stat()

    def hidden(self) -> bool:
        if self.found.name.startswith("."):
            return True
        if not _IS_WINDOWS:
            return False
        if self.link:
            return _has_hidden_attribute(self.path)
        try:
            seen = self.found.stat(follow_symlinks=False)
        except OSError:
            return False
        attributes: int = getattr(seen, "st_file_attributes", 0)
        return bool(attributes & stat.FILE_ATTRIBUTE_HIDDEN)


_Listing = tuple[_DirectoryIdentity, list[Entry]]


def _list_directory(directory: str) -> _Listing:
    identity = _directory_identity(directory)
    with os.scandir(directory) as entries:
        return identity, [
            Entry(entry.path, entry.is_symlink() or entry.is_junction(), entry)
            for entry in entries
        ]


def _touching(directory: str, folders: Sequence[str]) -> list[str]:
    return [
        folder
        for folder in folders
        if is_valid_path(folder, directory) or is_valid_path(directory, folder)
    ]


class DirectoryWalk:
    """The state of one ``walk_directory`` call."""

    def __init__(
        self, callback: list[str], skip_list: list[str], excluded: Sequence[str] = ()
    ) -> None:
        self.callback = callback
        self.skip_list = skip_list
        self.excluded = excluded
        self.real_excluded = tuple(os.path.realpath(folder) for folder in excluded)
        # The directories on the current path, to cut symlink loops.
        self.ancestors: set[_DirectoryIdentity] = set()
        self.skipped: list[SkippedDirectory] = []

    def enter(self, entry: Entry, real_path: str) -> None:
        self.walk_subdirectory(entry.path, real_path)

    def take(self, entry: Entry) -> None:
        self.callback.append(entry.path)

    def walk_subdirectory(self, directory: str, real_directory: str) -> None:
        try:
            listing = _list_directory(directory)
        except OSError as error:
            reason = error.strerror or str(error)
            # The path goes into the job's result; the log keeps to the reason.
            logger.warning("skipping a directory the scan cannot list: %s", reason)
            self.skipped.append(SkippedDirectory(directory, reason))
            return
        self.walk_entries(directory, listing, real_directory)

    def left_out(self, path: str) -> bool:
        """Whether the walk passes ``path`` by: hidden, a skip pattern, left out."""
        if is_hidden(path) or self._skipped_by_name(path):
            return True
        return any(is_valid_path(path, folder) for folder in self.excluded)

    def _skipped_by_name(self, path: str) -> bool:
        return should_skip(path, self.skip_list) or is_staged_for_deletion(path)

    def walk_named_directory(self, directory: str) -> None:
        """Walk a folder a scan of chosen paths names, as the library walk would."""
        if self.left_out(directory):
            logger.info("not walking a hidden or skipped folder a scan names")
            return
        real_directory = os.path.realpath(directory)
        if self.left_out_by_target(real_directory):
            return
        self.walk_subdirectory(directory, real_directory)

    def left_out_by_target(self, real_path: str) -> bool:
        return any(is_valid_path(real_path, folder) for folder in self.real_excluded)

    def walk_entries(
        self, directory: str, listing: _Listing, real_directory: str
    ) -> None:
        identity, entries = listing
        if identity in self.ancestors:
            logger.warning(
                "skipping %s: symlink loop back to a directory already being scanned",
                directory,
            )
            return
        self.ancestors.add(identity)
        excluded = _touching(directory, self.excluded)
        real_excluded = _touching(real_directory, self.real_excluded)
        try:
            for entry in entries:
                if entry.hidden() or self._skipped_by_name(entry.path):
                    continue
                if any(is_valid_path(entry.path, folder) for folder in excluded):
                    continue
                if entry.link:
                    real_path = os.path.realpath(entry.path)
                    left_out = self.left_out_by_target(real_path)
                else:
                    real_path = os.path.join(real_directory, entry.found.name)
                    left_out = any(
                        is_valid_path(real_path, folder) for folder in real_excluded
                    )
                if left_out:
                    continue
                if entry.is_folder():
                    self.enter(entry, real_path)
                elif entry.is_file():
                    self.take(entry)
                else:
                    logger.warning(
                        "skipping %s: neither a file nor a directory (broken symlink?)",
                        entry.path,
                    )
                    self.pass_by(entry)
        finally:
            self.ancestors.discard(identity)

    def pass_by(self, entry: Entry) -> None:
        return None


def walk_files(
    scan_files: list[str], callback: list[str], excluded: Sequence[str] = ()
) -> list[SkippedDirectory]:
    """Collect the files of a scan of chosen paths, each once.

    A file is taken as it is. A folder is walked as a folder of the library
    is (``walk_directory``), unless it is hidden or matches a skip pattern, as
    the library walk would leave it out (#2727). A folder that cannot be
    listed, or a subfolder of it, is skipped and returned: it does not fail
    the scan.

    Nothing in a folder the user left out of their library (``excluded``,
    #791) is taken.

    Args:
        scan_files: The paths to scan, files and folders
        callback: List to append the file paths to
        excluded: Folders whose files are not taken

    Returns:
        The folders that were skipped because they could not be listed.
    """
    walk = DirectoryWalk([], skip_patterns(), excluded)
    for fpath in scan_files:
        if os.path.isdir(fpath):
            walk.walk_named_directory(fpath)
        elif (
            os.path.isfile(fpath)
            and not walk.left_out(fpath)
            and not walk.left_out_by_target(os.path.realpath(fpath))
        ):
            walk.callback.append(fpath)
    # A file named on its own and inside a named folder is read once.
    callback.extend(dict.fromkeys(walk.callback))
    return walk.skipped


def is_job_cancelled(job_id: UUID | str) -> bool:
    """
    Check if a long-running job has been cancelled.

    Use this in processing loops to cooperatively stop work when the user
    cancels a job. Typically called every N iterations to avoid excessive
    DB queries.

    Args:
        job_id: The job ID to check

    Returns:
        True if the job has been cancelled, False otherwise
    """
    return LongRunningJob.objects.filter(job_id=job_id, cancelled=True).exists()


def update_job_result(
    job_id: UUID | str,
    mutate: Callable[[dict[str, Any], LongRunningJob], dict[str, Any] | None],
    unfinished_only: bool = False,
) -> LongRunningJob | None:
    writable = (
        Q(cancelled=False, finished=False) if unfinished_only else Q(cancelled=False)
    )
    with transaction.atomic():
        job = (
            LongRunningJob.objects.select_for_update()
            .filter(writable, job_id=job_id)
            .first()
        )
        if job is None:
            return None
        read = job.result
        result: dict[str, Any] = copy.deepcopy(read) if isinstance(read, dict) else {}
        other_fields = mutate(result, job) or {}
        LongRunningJob.objects.filter(pk=job.pk).update(result=result, **other_fields)
    return job


# Key in a scan job's ``result`` counting the directories it skipped, which
# ``error_count`` includes but the failure threshold leaves out.
_SKIPPED_DIRECTORIES_KEY = "skipped_directories"


def record_skipped_directories(
    job_id: UUID | str, skipped: list[SkippedDirectory]
) -> None:
    """List the directories a scan could not read in the job's ``errors``.

    Each one counts as a failed item, so the finished job shows as a partial
    failure naming the folder, but not towards the failure threshold: one
    unreadable folder does not make the whole scan fail.
    """
    _record_left_out(
        job_id, [f"{entry.path}: {entry.error}, skipped" for entry in skipped]
    )


def record_held_back(job_id: UUID | str, lines: list[str]) -> None:
    _record_left_out(job_id, lines)


def _record_left_out(job_id: UUID | str, lines: list[str]) -> None:
    if not lines:
        return

    def add_skipped(result: dict[str, Any], job: LongRunningJob) -> None:
        errors: list[str] = result.get("errors") or []
        errors.extend(lines)
        result["errors"] = errors[-100:]
        result["error_count"] = result.get("error_count", 0) + len(lines)
        result[_SKIPPED_DIRECTORIES_KEY] = result.get(
            _SKIPPED_DIRECTORIES_KEY, 0
        ) + len(lines)
        if result.get("status") != "failed":
            result["status"] = "partial_failure"

    update_job_result(job_id, add_skipped)


def record_item_error(result: dict[str, Any], error: str | None, target: int) -> bool:
    """Add one failed item to ``result``; return whether the job counts as failed.

    ``error_count`` tracks the aggregate (uncapped); the ``errors`` list itself
    is capped at 100 to prevent unbounded growth, so its length under-reports.
    """
    result["error_count"] = result.get("error_count", 0) + 1
    if "errors" not in result:
        result["errors"] = []
    if error:
        error_str = str(error)
        # Avoid duplicate errors (limit to last 100 to prevent unbounded growth)
        if error_str not in result["errors"]:
            result["errors"].append(error_str)
            if len(result["errors"]) > 100:
                result["errors"] = result["errors"][-100:]
    # Set main error field for backward compatibility
    if "error" not in result and error:
        result["error"] = str(error)
    elif "error" not in result and result.get("errors"):
        result["error"] = result["errors"][0]  # Use first error as main error

    # A skipped directory is listed and counted, but never fails the job.
    job_failed = _exceeds_failure_threshold(
        result["error_count"] - result.get(_SKIPPED_DIRECTORIES_KEY, 0), target
    )
    result["status"] = "failed" if job_failed else "partial_failure"
    return job_failed


def finish_job_if_complete(job_id: UUID | str) -> bool:
    """Mark the job finished once its progress has reached the target.

    The conditional UPDATE is the whole transition, so it happens exactly once:
    of any number of callers racing past the target, only the one whose UPDATE
    flips ``finished`` gets a row back, and only that one runs the job's
    completion hook. An upload import job that still takes files (not
    ``sealed``) is left running: its target is still growing. Returns whether
    this call finished the job.
    """
    with transaction.atomic():
        finished = LongRunningJob.objects.filter(
            job_id=job_id,
            finished=False,
            cancelled=False,
            sealed=True,
            progress_current__gte=F("progress_target"),
        ).update(finished=True, finished_at=timezone.now())
        if finished:
            _on_job_finished(job_id, _FINISH_HOOKS_IN_TRANSACTION)
    if not finished:
        return False
    refresh_planner_stats()
    _on_job_finished(job_id, _FINISH_HOOKS)
    return True


def _on_job_finished(
    job_id: UUID | str,
    hooks: dict[int, Callable[[UUID | str, int | None], None]],
) -> None:
    """Start whatever had to wait for this job's work to be done."""
    job = (
        LongRunningJob.objects.filter(job_id=job_id)
        .values("job_type", "started_by_id")
        .first()
    )
    if job is None:
        return
    hook = hooks.get(job["job_type"])
    if hook is not None:
        hook(job_id, job["started_by_id"])


def _queue_scan_followups(job_id: UUID | str, user_id: int | None) -> None:
    """The library-level jobs a photo scan queues when it is done."""
    # Imported here because scan_jobs imports this module.
    from api.directory_watcher.scan_jobs import queue_scan_followups

    try:
        queue_scan_followups(job_id)
    except Exception:
        logger.exception("job %s: could not queue the scan follow-ups", job_id)


def _request_upload_followups(job_id: UUID | str, user_id: int | None) -> None:
    """The user's upload follow-ups, once an upload import job is done (#2737)."""
    # Imported here because api.jobs.upload_import imports this module.
    from api.jobs.upload_import import on_import_finished

    on_import_finished(job_id, user_id)


def _queue_embeddings_after_tags(job_id: UUID | str, user_id: int | None) -> None:
    """Fill the gaps the tags job left in the search embeddings.

    A scan queues the tags job only while tagging is on, and then the tags job
    stores each photo's search embedding and the scan's own embedding job
    leaves those photos to it. This run embeds the photos it could not tag and
    rebuilds the index. It does not ask whether tagging is still on: when an
    admin turned it off while the job ran, the photos it skipped are exactly
    the ones still missing an embedding.
    """
    if user_id is None:
        return
    from api.jobs.queue import enqueue_followup
    from api.models import User
    from api.search.embedding_jobs import batch_calculate_clip_embedding

    user = User.objects.filter(pk=user_id).first()
    if user is None:
        return
    try:
        enqueue_followup(
            user,
            LongRunningJob.JOB_CALCULATE_CLIP_EMBEDDINGS,
            batch_calculate_clip_embedding,
            user,
        )
    except Exception:
        logger.exception("job %s: could not queue the search embeddings", job_id)


# What runs when a job of the type finishes, given its id and its starter's id.
_FINISH_HOOKS: dict[int, Callable[[UUID | str, int | None], None]] = {
    LongRunningJob.JOB_GENERATE_TAGS: _queue_embeddings_after_tags,
    LongRunningJob.JOB_SCAN_PHOTOS: _queue_scan_followups,
}

_FINISH_HOOKS_IN_TRANSACTION: dict[int, Callable[[UUID | str, int | None], None]] = {
    LongRunningJob.JOB_IMPORT_UPLOADS: _request_upload_followups,
}


def item_key(*parts: object) -> str:
    """The key ``update_scan_counter`` counts the item named by ``parts`` under.

    A kind and what tells the item apart within its job: a photo id, a file
    group's paths, a batch's photo ids. Hashed, so any of them fits.
    """
    named = "\0".join(str(part) for part in parts)
    return hashlib.blake2b(named.encode(), digest_size=16).hexdigest()


def first_count(job_id: UUID | str, item: str | None) -> bool:
    """Record ``item`` as counted for the job; ``False`` when it was already.

    In the caller's transaction, so the record and the count it guards land
    together: a task the broker hands out again after it counted is not
    counted twice (``CountedJobItem``).
    """
    if item is None:
        return True
    try:
        with transaction.atomic():
            CountedJobItem.objects.create(job_id=str(job_id), item=item)
    except IntegrityError:
        logger.info("job %s: item %s was counted already", job_id, item)
        return False
    return True


def update_scan_counter(
    job_id: UUID | str,
    failed: bool = False,
    error: str | None = None,
    item: str | None = None,
) -> None:
    """
    Count one item of a long-running job, and finish the job at its target.

    A failed item is recorded in the result (``record_item_error``) in the
    same write. A job that has ended (completed, failed, cancelled) counts
    nothing more: its progress would pass its target, and a late error would
    turn a completed job into a failed one.

    Args:
        job_id: The job ID to update
        failed: Whether this item failed processing
        error: Error message if failed
        item: The item's ``item_key``, for a task the broker may deliver
            again: an item is counted once
    """
    with transaction.atomic():
        if not first_count(job_id, item):
            return
        if failed or error:

            def add_error(
                result: dict[str, Any], job: LongRunningJob
            ) -> dict[str, Any]:
                return {
                    "progress_current": F("progress_current") + 1,
                    "last_progress_at": timezone.now(),
                    "failed": record_item_error(result, error, job.progress_target),
                }

            counted = (
                update_job_result(job_id, add_error, unfinished_only=True) is not None
            )
        else:
            counted = bool(
                LongRunningJob.objects.filter(job_id=job_id, finished=False).update(
                    progress_current=F("progress_current") + 1,
                    last_progress_at=timezone.now(),
                )
            )
    if counted:
        finish_job_if_complete(job_id)


LEFT_LIBRARY_KEY = "files_left_library"


def left_library_notice(files: int) -> str:
    return (
        f"{files} files were not imported because their folder left the library"
        " during the scan"
    )


def count_left_library(job_id: UUID | str, files: int, item: str | None) -> None:
    def add_left(result: dict[str, Any], job: LongRunningJob) -> dict[str, Any]:
        before = result.get(LEFT_LIBRARY_KEY, 0)
        result[LEFT_LIBRARY_KEY] = before + files
        errors = [
            line
            for line in result.get("errors") or []
            if line != left_library_notice(before)
        ]
        errors.append(left_library_notice(before + files))
        result["errors"] = errors[-100:]
        if not before:
            result["error_count"] = result.get("error_count", 0) + 1
            result[_SKIPPED_DIRECTORIES_KEY] = (
                result.get(_SKIPPED_DIRECTORIES_KEY, 0) + 1
            )
        if result.get("status") != "failed":
            result["status"] = "partial_failure"
        return {
            "progress_current": F("progress_current") + 1,
            "last_progress_at": timezone.now(),
        }

    with transaction.atomic():
        if not first_count(job_id, item):
            return
        if update_job_result(job_id, add_left, unfinished_only=True) is None:
            return
    finish_job_if_complete(job_id)


def update_batch_counter(
    job_id: UUID | str,
    done: int,
    counts: dict[str, int],
    errors: list[str],
    item: str | None = None,
) -> None:
    """``update_scan_counter`` for a batch of ``done`` items.

    Adds ``counts`` to the same keys of the job's result (``{"moved": 3}``),
    records ``errors`` as failed items and advances the progress by ``done``,
    all in one write, then finishes the job once it reached its target. A
    job that has ended is left as it is. ``item`` is the batch's ``item_key``.
    """

    def add_batch(result: dict[str, Any], job: LongRunningJob) -> dict[str, Any]:
        for key, count in counts.items():
            result[key] = result.get(key, 0) + count
        fields: dict[str, Any] = {
            "progress_current": F("progress_current") + done,
            "last_progress_at": timezone.now(),
        }
        for error in errors:
            fields["failed"] = record_item_error(result, error, job.progress_target)
        return fields

    with transaction.atomic():
        if not first_count(job_id, item):
            return
        if update_job_result(job_id, add_batch, unfinished_only=True) is None:
            return
    finish_job_if_complete(job_id)
