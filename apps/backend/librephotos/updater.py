"""Swapping the Windows app's program folder for a new release (#2788).

``api.updates.stage`` prepared the new release next to the running one, in
``librephotos-1.5.0``. On Restart to update the running instance starts that
release's ``librephotos.exe finish-update`` (``start_finisher``) and quits
normally. The finisher, running from the new folder:

1. waits until the old instance and every process from the old program
   folder have exited (stragglers are ended after a minute);
2. renames ``librephotos`` to ``librephotos-old`` and ``librephotos-1.5.0``
   to ``librephotos``; an earlier ``librephotos-old`` is moved aside first.
   Windows lets a folder be renamed while a program in it runs, which is how
   the finisher renames its own; any failed rename is undone and the old
   release started again;
3. starts ``librephotos.exe`` from the new folder with the arguments,
   working directory and environment the old one was started with, and waits
   until it answers ``/api/healthz/ready``;
4. only then deletes the earlier ``librephotos-old``. ``librephotos-old``
   itself stays: it is the way back (the docs' "Going back").

The data folder is not touched: the updater refuses a data folder inside the
program folder (``api.updates.install``). If the new release does not become
ready, nothing is deleted and a message box says where the old one is.

The finisher's arguments are a contract between two releases (the old one
starts the new one's finisher): only ever add options, with defaults.
Standard library, psutil and requests only: it runs before Django is set up.
"""

from __future__ import annotations

import argparse
import datetime
import json
import logging
import os
import re
import shutil
import subprocess
import time
import traceback
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import psutil
import requests

from librephotos import instance_lock, release_layout
from librephotos.app_texts import Text

LAYOUT = release_layout.current()
EXECUTABLE = LAYOUT.binary_name
BUILD_INFO = release_layout.BUILD_INFO
UPDATE_MARKER = release_layout.MARKER_NAME
LAUNCHED_BY_LAUNCH_SERVICES = "__CFBundleIdentifier"
OPEN_COMMAND = "/usr/bin/open"
OPEN_GRACE_SECONDS = 60.0
# The process-name hard links LibrePhotos makes next to the binary
# (librephotos.standalone.PROCESS_NAMES).
_RUNTIME_LINK = re.compile(r"librephotos-[a-z]+(\.exe)?")
FINISH_COMMAND = "finish-update"
ROLLBACK_SUFFIX = "-old"
LOG_NAME = "update.log"
OLD_EXIT_TIMEOUT_SECONDS = 300.0
LEFTOVER_TIMEOUT_SECONDS = 60.0
# Migrations after a big update can take a long time.
READY_TIMEOUT_SECONDS = 30 * 60.0
READY_POLL_SECONDS = 2.0
RENAME_WAIT_SECONDS = 10.0
RENAME_PAUSE_SECONDS = 0.5
RENAME_TRIES = int(RENAME_WAIT_SECONDS / RENAME_PAUSE_SECONDS) + 1

MESSAGE_OLD_RUNNING = Text("update.message.old_running")
MESSAGE_SWAP_FAILED = Text("update.message.swap_failed")
MESSAGE_FAILED = Text("update.message.failed")
MESSAGE_NOT_READY = Text("update.message.not_ready")

Notify = Callable[[Text], None]
Rename = Callable[[Path, Path], None]
Sleep = Callable[[float], None]


class Relaunch(Protocol):
    @property
    def cwd(self) -> str: ...

    @property
    def relaunch(self) -> tuple[str, ...]: ...


logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Launch:
    """How this instance was started: the new release starts the same way."""

    argv: tuple[str, ...]
    environ: dict[str, str]
    cwd: str

    @classmethod
    def capture(cls, argv: Sequence[str]) -> Launch:
        """Before anything changes the environment (``prepare_environment``
        adds the old folder's tools to PATH and the old release's version)."""
        return cls(tuple(argv), dict(os.environ), os.getcwd())


def going_back_url() -> str:
    return LAYOUT.docs_url + "#going-back"


class Started(Protocol):
    @property
    def pid(self) -> int: ...

    def poll(self) -> int | None: ...

    def kill(self) -> None: ...

    def wait(self, timeout: float | None = None) -> int: ...


def finisher_command(
    staged: Path, old_dir: Path, url: str, log: Path, launch: Launch
) -> list[str]:
    return [
        str(LAYOUT.binary(staged)),
        FINISH_COMMAND,
        "--old-pid",
        str(os.getpid()),
        "--old-dir",
        str(old_dir),
        "--url",
        url,
        "--log",
        str(log),
        "--cwd",
        launch.cwd,
        "--relaunch",
        json.dumps(list(launch.argv)),
    ]


def _spawn(
    command: Sequence[str], environ: dict[str, str], cwd: Path, flags: int
) -> subprocess.Popen[bytes]:
    return subprocess.Popen(
        command,
        env=environ,
        cwd=str(cwd),
        creationflags=flags,
        start_new_session=os.name != "nt",
    )


def start_finisher(
    staged: Path, old_dir: Path, url: str, log: Path, launch: Launch
) -> bool:
    """Start the prepared release's finisher. True when it left this
    instance's job object, whose kill-on-close would end it together with
    this instance; False when Windows refused that (LibrePhotos itself runs
    in a job that forbids it), and the caller has to lift kill-on-close
    before it exits."""
    command = finisher_command(staged, old_dir, url, log, launch)
    # Not inside the old folder: a working directory there blocks its rename.
    return spawn_outside_job(command, launch.environ, staged.parent)


def spawn_outside_job(
    command: Sequence[str], environ: dict[str, str], cwd: Path
) -> bool:
    breakaway = getattr(subprocess, "CREATE_BREAKAWAY_FROM_JOB", 0)
    if breakaway:
        try:
            _spawn(command, environ, cwd, breakaway)
            return True
        except OSError:
            pass
    _spawn(command, environ, cwd, 0)
    return False


@dataclass(frozen=True)
class FinishRequest:
    """``finish-update``'s arguments; ``staged`` is the finisher's own folder."""

    old_pid: int
    old_dir: Path
    staged: Path
    url: str
    log: Path
    cwd: str
    relaunch: tuple[str, ...]
    data_dir: Path | None = None

    def ready(self) -> bool:
        return anyone_ready(self.url, self.data_dir)

    @classmethod
    def from_arguments(cls, args: argparse.Namespace, staged: Path) -> FinishRequest:
        relaunch = json.loads(args.relaunch)
        if not isinstance(relaunch, list) or not all(
            isinstance(arg, str) for arg in relaunch
        ):
            raise SystemExit("--relaunch is not a JSON list of strings")
        return cls(
            old_pid=args.old_pid,
            old_dir=args.old_dir,
            staged=staged,
            url=args.url,
            log=args.log,
            cwd=args.cwd,
            relaunch=tuple(relaunch),
        )


class Log:
    """Lines with a time in ``<data folder>/logs/update.log``; never raises."""

    def __init__(self, path: Path) -> None:
        self.path = path

    def __call__(self, message: str) -> None:
        stamp = datetime.datetime.now().isoformat(timespec="seconds")
        try:
            with open(self.path, "a", encoding="utf-8") as handle:
                handle.write(f"{stamp} {message}\n")
        except OSError:
            pass


@dataclass(frozen=True)
class SwapPlan:
    """The renames that put the new release in place, in order."""

    current: Path
    staged: Path
    rollback: Path
    superseded: Path | None

    def renames(self) -> list[tuple[Path, Path]]:
        moves = [(self.current, self.rollback), (self.staged, self.current)]
        if self.superseded is not None:
            moves.insert(0, (self.rollback, self.superseded))
        return moves


def plan_swap(current: Path, staged: Path, stamp: str) -> SwapPlan:
    """``stamp`` names the place an earlier ``librephotos-old`` moves to."""
    if staged.parent != current.parent or staged == current:
        raise ValueError("the new release is not next to the program folder")
    rollback = rollback_of(current)
    superseded = (
        rollback.with_name(f"{rollback.name}.superseded-{stamp}")
        if os.path.lexists(rollback)
        else None
    )
    return SwapPlan(current, staged, rollback, superseded)


def rename_when_free(
    source: Path,
    target: Path,
    log: Callable[[str], None],
    rename: Rename,
    sleep: Sleep,
) -> None:
    for waits in range(RENAME_TRIES):
        try:
            rename(source, target)
        except PermissionError as error:
            if waits == RENAME_TRIES - 1:
                raise
            if waits == 0:
                log(
                    f"{source} is in use, trying again for up to "
                    f"{RENAME_WAIT_SECONDS:g} seconds: {error}"
                )
            sleep(RENAME_PAUSE_SECONDS)
        else:
            if waits:
                log(f"waited {waits * RENAME_PAUSE_SECONDS:g} seconds for {source}")
            return


def apply_swap(
    plan: SwapPlan,
    log: Callable[[str], None],
    rename: Rename = os.rename,
    sleep: Sleep = time.sleep,
) -> None:
    """Rename as planned; on a failure undo what was done and raise."""
    done: list[tuple[Path, Path]] = []
    try:
        for source, target in plan.renames():
            rename_when_free(source, target, log, rename, sleep)
            done.append((source, target))
            log(f"renamed {source} to {target}")
    except OSError:
        for source, target in reversed(done):
            try:
                rename_when_free(target, source, log, rename, sleep)
            except OSError as error:
                log(f"could not undo the rename of {source}: {error}")
        raise


def wait_for_exit(pid: int, timeout: float) -> bool:
    try:
        psutil.Process(pid).wait(timeout)
    except psutil.NoSuchProcess:
        return True
    except psutil.TimeoutExpired:
        return False
    return True


def inside(path: str, folder: str) -> bool:
    """``path`` is ``folder`` or below it; never for another drive."""
    try:
        return os.path.commonpath([path, folder]) == folder
    except ValueError:
        # D:\ and C:\ have no common path (Windows raises for that).
        return False


def _runs_from(process: psutil.Process, folder: str) -> bool:
    executable = process.info.get("exe")
    if not executable or process.pid == os.getpid():
        return False
    return inside(os.path.realpath(executable), folder)


def processes_in(folder: Path) -> list[psutil.Process]:
    """Processes whose executable lies in ``folder``: the old release's
    sidecars, workers and job cluster run under its hard-linked names."""
    real = os.path.realpath(folder)
    return [
        process for process in psutil.process_iter(["exe"]) if _runs_from(process, real)
    ]


def stop_leftovers(folder: Path, timeout: float, log: Callable[[str], None]) -> None:
    _, alive = psutil.wait_procs(processes_in(folder), timeout=timeout)
    for process in alive:
        log(f"ending process {process.pid}, still running from {folder}")
        try:
            process.kill()
        except psutil.Error:
            pass
    psutil.wait_procs(alive, timeout=10)


class OpenedRelease:
    def __init__(self, opener: subprocess.Popen[bytes], folder: Path) -> None:
        self._opener = opener
        self._folder = folder
        self._started = time.monotonic()
        self.pid = opener.pid

    def poll(self) -> int | None:
        code = self._opener.poll()
        if code is None:
            return None
        if code != 0:
            return code
        if time.monotonic() - self._started < OPEN_GRACE_SECONDS:
            return None
        return None if processes_in(self._folder) else 0

    def kill(self) -> None:
        for process in processes_in(self._folder):
            try:
                process.kill()
            except psutil.Error:
                continue

    def wait(self, timeout: float | None = None) -> int:
        psutil.wait_procs(processes_in(self._folder), timeout=timeout)
        return 0


def opened_by_launch_services(environ: dict[str, str]) -> bool:
    return (
        LAYOUT.is_bundle
        and environ.get(LAUNCHED_BY_LAUNCH_SERVICES) == release_layout.BUNDLE_ID
    )


def relaunch_command(
    folder: Path, relaunch: Sequence[str], environ: dict[str, str]
) -> list[str]:
    if opened_by_launch_services(environ):
        return [OPEN_COMMAND, "-n", "-a", str(folder), "--args", *relaunch]
    return [str(LAYOUT.launcher(folder)), *relaunch]


def launch_release(folder: Path, request: Relaunch) -> Started:
    cwd = Path(request.cwd) if request.cwd and os.path.isdir(request.cwd) else None
    environ = dict(os.environ)
    command = relaunch_command(folder, request.relaunch, environ)
    process = _spawn(command, environ, cwd or folder.parent, 0)
    if command[0] == OPEN_COMMAND:
        return OpenedRelease(process, folder)
    return process


def start_again(folder: Path, launch: Launch) -> bool:
    arguments = [argument for argument in launch.argv if argument != "--no-browser"]
    command = relaunch_command(folder, arguments, launch.environ)
    cwd = Path(launch.cwd) if os.path.isdir(launch.cwd) else folder.parent
    return spawn_outside_job(command, launch.environ, cwd)


def _answers_ready(url: str) -> bool:
    try:
        response = requests.get(f"{url}api/healthz/ready", timeout=5)
        answer = response.json() if response.status_code == 200 else None
    except requests.RequestException:
        return False
    return isinstance(answer, dict) and answer.get("status") == "ok"


def anyone_ready(url: str, data_dir: Path | None) -> bool:
    if _answers_ready(url):
        return True
    current = instance_lock.holder_url(str(data_dir)) if data_dir else None
    return current is not None and current != url and _answers_ready(current)


def wait_ready(
    ready: Callable[[], bool],
    process: Started,
    timeout: float,
    sleep: Callable[[float], None] = time.sleep,
) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if ready():
            return True
        if process.poll() is not None:
            return False
        sleep(READY_POLL_SECONDS)
    return False


def unexpected_entries(folder: Path) -> list[str] | None:
    """What ``folder`` holds beyond the release it is: the entries its
    ``build_info.json`` does not list (``files``, written by the build), apart
    from what LibrePhotos adds itself (the process-name links, the update
    marker). None when it does not say what it holds: then it may hold
    anything, and nothing in it is deleted."""
    try:
        info = json.loads(LAYOUT.build_info(folder).read_text(encoding="utf-8"))
        names = os.listdir(LAYOUT.binary_folder(folder))
    except OSError, ValueError:
        return None
    files = info.get("files") if isinstance(info, dict) else None
    if not isinstance(files, list) or not LAYOUT.binary(folder).is_file():
        return None
    skeleton = release_layout.skeleton_extras(LAYOUT, folder)
    if skeleton is None:
        return None
    allowed = {name for name in files if isinstance(name, str)} | {UPDATE_MARKER}
    return sorted(
        skeleton
        + [
            name
            for name in names
            if name not in allowed and not _RUNTIME_LINK.fullmatch(name)
        ]
    )


def remove_superseded(plan: SwapPlan, log: Callable[[str], None]) -> None:
    """Delete the earlier ``librephotos-old``, but only when it holds exactly a
    release: a folder with anything else in it (a photo folder someone put
    there, notes) or without the build's list of files is left alone."""
    if plan.superseded is None:
        return
    extra = unexpected_entries(plan.superseded)
    if extra is None:
        log(f"left {plan.superseded} alone: it does not list what it holds")
        return
    if extra:
        log(f"left {plan.superseded} alone: it also holds {', '.join(extra[:10])}")
        return
    shutil.rmtree(plan.superseded, ignore_errors=True)
    if os.path.lexists(plan.superseded):
        log(f"could not delete all of {plan.superseded}")
    else:
        log(f"deleted {plan.superseded}")


def _swap_or_restore(
    request: FinishRequest, notify: Notify, log: Log
) -> SwapPlan | None:
    """The swap done, or None after starting the old release again."""
    stamp = datetime.datetime.now().strftime("%Y%m%d%H%M%S")
    plan = plan_swap(request.old_dir, request.staged, stamp)
    try:
        apply_swap(plan, log)
    except OSError as error:
        log(f"the swap failed: {error}")
        launch_release(request.old_dir, request)
        notify(MESSAGE_SWAP_FAILED.format(error=error, staged=request.staged))
        return None
    return plan


def discard_marker(staged: Path) -> None:
    if not LAYOUT.marker_inside:
        LAYOUT.marker(staged).unlink(missing_ok=True)


def rollback_of(program_dir: Path) -> Path:
    return program_dir.with_name(program_dir.name + ROLLBACK_SUFFIX)


def recover(request: FinishRequest, log: Callable[[str], None]) -> None:
    """After an unexpected failure: unless a LibrePhotos answers already,
    start the release in the program folder, or else the one in
    ``librephotos-old``, so the user is not left without LibrePhotos."""
    if request.ready():
        return
    for folder in (request.old_dir, rollback_of(request.old_dir)):
        if LAYOUT.binary(folder).is_file():
            try:
                launch_release(folder, request)
            except OSError as error:
                log(f"could not start {LAYOUT.launcher(folder)}: {error}")
                continue
            log(f"started {LAYOUT.launcher(folder)} again")
            return
    log("found no LibrePhotos to start")


def finish_update(request: FinishRequest, notify: Notify) -> int:
    """``librephotos.exe finish-update``: the steps in the module docstring.
    ``notify`` tells the user why it failed (a message box). Returns the exit
    code; never raises, since nobody would see it."""
    log = Log(request.log)
    try:
        return _finish(request, notify, log)
    except Exception as error:
        logger.exception("The update failed")
        log(f"the update failed:\n{traceback.format_exc()}")
        recover(request, log)
        notify(
            MESSAGE_FAILED.format(
                error=error, rollback=rollback_of(request.old_dir), url=going_back_url()
            )
        )
        return 1


def _finish(request: FinishRequest, notify: Notify, log: Log) -> int:
    log(f"update: {request.staged} replaces {request.old_dir}")
    if not wait_for_exit(request.old_pid, OLD_EXIT_TIMEOUT_SECONDS):
        log(f"process {request.old_pid} did not exit")
        notify(MESSAGE_OLD_RUNNING.format(staged=request.staged))
        return 1
    stop_leftovers(request.old_dir, LEFTOVER_TIMEOUT_SECONDS, log)
    plan = _swap_or_restore(request, notify, log)
    if plan is None:
        return 1
    discard_marker(plan.staged)
    process = launch_release(plan.current, request)
    log(f"started {LAYOUT.launcher(plan.current)} (process {process.pid})")
    if not wait_ready(request.ready, process, READY_TIMEOUT_SECONDS):
        log("the new release did not become ready; nothing was deleted")
        notify(MESSAGE_NOT_READY.format(rollback=plan.rollback, url=going_back_url()))
        return 1
    remove_superseded(plan, log)
    log("the update is done")
    return 0
