"""The standalone build: one binary that is the API server, the job cluster
and every ML sidecar, told apart by its first argument.

scripts/build_standalone.py compiles librephotos_standalone.py (which only
calls main() here) with Nuitka into a directory holding librephotos.exe, the
frontend build, the collected static files and the ExifTool and ffmpeg
binaries. Nothing else is needed on the machine: no Python, no Docker, no
proxy. The database is SQLite and everything the app writes goes under one
per-user data directory.

    librephotos.exe                     start everything and open the browser;
                                        lives in the notification area (tray)
    librephotos.exe run --port 8000 --data-dir D:\\LibrePhotos --no-browser
    librephotos.exe manage <command>    any manage.py command, e.g. createadmin
    librephotos.exe service <name>      one sidecar (api.runtime.supervisor starts these)
    librephotos.exe finish-update ...   (internal) an update's folder swap, see librephotos/updater.py

The same module runs from source too (python librephotos_standalone.py), which
is how it is tested; only the paths differ.
"""

from __future__ import annotations

import argparse
import dataclasses
import errno
import importlib
import json
import logging
import os
import re
import stat
import subprocess
import sys
import threading
import time
from collections import deque
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import TYPE_CHECKING, Any

from librephotos import (
    app_texts,
    app_window,
    first_start,
    home_network,
    installation,
    instance_lock,
    open_key,
    owner_check,
    release_layout,
    root_watch,
    self_install,
    startup_page,
    web_port,
)
from librephotos.app_texts import Text

if TYPE_CHECKING:
    # Only for annotations: the GUI and the server modules are imported lazily
    # inside the functions that use them.
    import uvicorn
    from PIL import Image

    from api.runtime.ports import PortOwner
    from librephotos.autostart import Autostart
    from librephotos.macos_app import MainThread
    from librephotos.tray import MenuBar, Tray
    from librephotos.updater import Launch

logger = logging.getLogger(__name__)

APP_DIR_NAME = "LibrePhotos"
OWN_PROGRAM = "/proc/self/exe"
PASSWORD_FRAGMENT = "password"
TRAY_WITHOUT_MAIN_THREAD = ("win32", "linux")
OWN_WINDOW = frozenset({"win32", "darwin"})
PLATFORMS = {"win32": "windows", "darwin": "macos", "linux": "linux"}
# The port the message about a taken one suggests instead (#2323).
ALTERNATIVE_PORT = 8080
# Set by the root process when it runs without a console: where its own output
# and that of every child goes instead (see bootstrap_process).
CONSOLE_LOG_ENV = "LIBREPHOTOS_CONSOLE_LOG"
CONSOLE_LOG_NAME = "console.log"
# The previous start's console.log, kept so a failed start can still be
# explained after the next attempt (#2316).
PREVIOUS_CONSOLE_LOG_NAME = "console.previous.log"
SUBCOMMANDS = (
    "run",
    "manage",
    "service",
    "finish-update",
    "finish-move",
    "start-at-login",
    "app-menu",
    self_install.COMMAND,
)
# Written next to the binary by scripts/build_standalone.py: the release and
# commit it was built from, which the Docker images get from build arguments.
BUILD_INFO_NAME = "build_info.json"
BACKEND_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Directories in the distribution whose executables the code finds on PATH:
# the ExifTool wheel (exiftool.exe, or the Perl script) and ffmpeg/ffprobe.
# From source, the wheels' .pth files put the same directories on PATH.
BUNDLED_BINARY_DIRS = (("exiftool_bin",), ("ffmpeg_bin", "bin"))

# What each process is called. Windows shows the executable's file name in Task
# Manager's Details tab, tasklist and Resource Monitor, and thirteen processes
# all named librephotos.exe tell nobody which one is eating the CPU. The names
# are NTFS hard links to the one binary, made on first use: no extra disk
# space, and nothing a zip would have to carry ten times.
PROCESS_NAMES = {
    "jobs": "librephotos-jobs",
    "worker": "librephotos-worker",
    "thumbnail": "librephotos-thumbnails",
    "exif": "librephotos-metadata",
    "face_recognition": "librephotos-faces",
    "image_similarity": "librephotos-similarity",
    "image_captioning": "librephotos-captions",
    "tags": "librephotos-tags",
    "ocr": "librephotos-ocr",
    "nature": "librephotos-nature",
}

# Management commands the Docker entrypoints run before the server, in order.
# backup_database and migrate are not among them: they run in child processes
# first, see run_server.
STARTUP_COMMANDS = (
    ["start_service", "all"],
    ["start_cleaning_service"],
    ["start_job_cleanup_service"],
    ["clear_cache"],
    ["build_similarity_index"],
    ["start_upgrade_tasks"],
)


def standalone_executable() -> str | None:
    compiled = globals().get("__compiled__")
    if compiled is None or not getattr(compiled, "standalone", False):
        return None
    if sys.platform == "linux":
        return os.path.realpath(OWN_PROGRAM)
    return os.path.abspath(getattr(compiled, "original_argv0", None) or sys.argv[0])


def named_executable(role: str | None) -> str | None:
    """The binary under the name PROCESS_NAMES gives the role, or the binary
    itself when it has no name or the link cannot be made (read-only install
    directory, a file system without hard links). None when running from source.

    A link left over from a previous version still points at the old binary's
    content after an update replaced librephotos.exe, so it is only trusted
    while it is the same file.
    """
    executable = standalone_executable()
    name = PROCESS_NAMES.get(role) if role is not None else None
    if executable is None or name is None or release_layout.current().is_bundle:
        return executable
    target = os.path.join(
        os.path.dirname(executable), name + os.path.splitext(executable)[1]
    )
    try:
        if os.path.exists(target) and not os.path.samefile(target, executable):
            os.remove(target)
        if not os.path.exists(target):
            os.link(executable, target)
    except FileExistsError:
        # Another process made it between the check and the link.
        if not os.path.samefile(target, executable):
            return executable
    except OSError:
        return executable
    return target


def _has_console_window() -> bool:
    if sys.platform != "win32":
        return True
    import ctypes
    from ctypes import wintypes

    kernel32 = ctypes.WinDLL("kernel32")
    kernel32.GetConsoleWindow.restype = wintypes.HWND
    return bool(kernel32.GetConsoleWindow())


def _output_is_discarded() -> bool:
    """Started without a console and without redirection (a double-click from
    Explorer, or a child of such a process): the binary is a Windows GUI
    program, and Nuitka then binds stdout and stderr to NUL."""
    if getattr(sys.stdout, "name", None) in (None, "NUL:", "nul"):
        return True
    if sys.platform == "win32":
        return False
    return _is_null_device(sys.stdout) or (
        sys.platform == "linux" and _is_socket(sys.stdout)
    )


def _is_null_device(stream: object) -> bool:
    fileno = getattr(stream, "fileno", None)
    if fileno is None:
        return False
    try:
        return os.path.samestat(os.fstat(fileno()), os.stat(os.devnull))
    except OSError, ValueError:
        return False


def _is_socket(stream: object) -> bool:
    fileno = getattr(stream, "fileno", None)
    if fileno is None:
        return False
    try:
        return stat.S_ISSOCK(os.fstat(fileno()).st_mode)
    except OSError, ValueError:
        return False


def _redirect_output(path: str, mode: str) -> None:
    stream = open(path, mode, encoding="utf-8", errors="replace", buffering=1)  # noqa: SIM115
    sys.stdout = sys.stderr = stream


def _repair_standard_handles() -> list[str]:
    """Point standard handles that are missing or invalid at NUL.

    A Windows GUI process started without a console has no usable stdin,
    stdout or stderr handle. Python only notices when a child's output is
    captured: it then has to hand the child all three, duplicates its own for
    the ones the caller left alone, and fails with "[WinError 6] The handle is
    invalid". Django does exactly that at import (git log, for its version
    string), so not even migrate ran; ffmpeg, ffprobe and ExifTool calls would
    have been next. Valid handles - a console, a pipe, a file - are left as
    they are.
    """
    # Windows-only: bootstrap_process calls this only on win32, so nothing was
    # repaired anywhere else.
    if sys.platform != "win32":
        return []
    import ctypes
    import msvcrt
    from ctypes import wintypes

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.GetStdHandle.restype = wintypes.HANDLE
    kernel32.GetStdHandle.argtypes = [wintypes.DWORD]
    kernel32.SetStdHandle.restype = wintypes.BOOL
    kernel32.SetStdHandle.argtypes = [wintypes.DWORD, wintypes.HANDLE]
    kernel32.GetFileType.restype = wintypes.DWORD
    kernel32.GetFileType.argtypes = [wintypes.HANDLE]
    file_type_unknown = 0

    repaired: list[str] = []
    for name, number in (("stdin", -10), ("stdout", -11), ("stderr", -12)):
        number &= 0xFFFFFFFF
        handle = kernel32.GetStdHandle(number)
        if handle and kernel32.GetFileType(handle) != file_type_unknown:
            continue
        # Never closed: the handle has to stay valid for the life of the process.
        fd = os.open(os.devnull, os.O_RDONLY if name == "stdin" else os.O_WRONLY)
        kernel32.SetStdHandle(number, msvcrt.get_osfhandle(fd))
        repaired.append(name)
    return repaired


def _hide_child_consoles() -> None:
    """Start child processes without a console window of their own.

    A process that has no console gives every console program it starts a
    brand-new, visible one: ffmpeg, ffprobe, git and perl would each flash a
    black window over whatever the user is doing. There are a dozen call sites
    and some are in third-party code, so the default is changed once here
    rather than at each of them.
    """
    # Windows-only, and called only from bootstrap_process on win32.
    if sys.platform != "win32":
        return
    original = subprocess.Popen.__init__
    if getattr(original, "_no_console_window", False):
        return
    own_console = subprocess.CREATE_NEW_CONSOLE | subprocess.DETACHED_PROCESS

    def __init__(self: subprocess.Popen[Any], *args: Any, **kwargs: Any) -> None:
        flags = kwargs.get("creationflags", 0)
        if not flags & own_console:
            kwargs["creationflags"] = flags | subprocess.CREATE_NO_WINDOW
        original(self, *args, **kwargs)

    # setattr rather than assignment: this is a deliberate monkeypatch of
    # subprocess.Popen.__init__ and of a marker attribute on the replacement
    # function, which a type checker rejects as a plain assignment.
    setattr(__init__, "_no_console_window", True)
    setattr(subprocess.Popen, "__init__", __init__)


def bootstrap_process() -> None:
    root_watch.watch_root()
    if standalone_executable() is None:
        return
    if sys.platform != "win32":
        _bootstrap_unix()
        return
    _repair_standard_handles()
    if not _has_console_window():
        _hide_child_consoles()
    console_log = os.environ.get(CONSOLE_LOG_ENV)
    if console_log and _output_is_discarded():
        _redirect_output(console_log, "a")


def _bootstrap_unix() -> None:
    sys.dont_write_bytecode = True
    console_log = os.environ.get(CONSOLE_LOG_ENV)
    if console_log and _output_is_discarded():
        _redirect_output(console_log, "a")


def install_root() -> str:
    """Where the distribution (or, from source, the backend) lives."""
    executable = standalone_executable()
    if executable is None:
        return BACKEND_ROOT
    return os.path.dirname(executable)


def default_data_dir() -> str:
    """Per-user application data directory, following each platform's habit."""
    home = os.path.expanduser("~")
    if sys.platform == "win32":
        base = os.environ.get("LOCALAPPDATA") or os.path.join(home, "AppData", "Local")
    elif sys.platform == "darwin":
        base = os.path.join(home, "Library", "Application Support")
    else:
        base = os.environ.get("XDG_DATA_HOME") or os.path.join(home, ".local", "share")
    return os.path.join(base, APP_DIR_NAME)


def apply_build_info(root: str) -> None:
    """Report the release this distribution was built as, like an image does.

    The version endpoint reads IMAGE_TAG and GIT_HASH, which only the Docker
    images set, and there is no .git to ask either, so a release zip said
    "dev". From source there is no file and nothing changes.
    """
    try:
        with open(os.path.join(root, BUILD_INFO_NAME), encoding="utf-8") as handle:
            info = json.load(handle)
    except OSError, ValueError:
        return
    if not isinstance(info, dict):
        return
    for key, variable in (("version", "IMAGE_TAG"), ("git_hash", "GIT_HASH")):
        value = info.get(key)
        if value and isinstance(value, str):
            os.environ.setdefault(variable, value)


def prepare_environment(
    data_dir: str | None = None, photos_dir: str | None = None
) -> str:
    """Point the settings at the data directory and the bundled binaries.

    Must run before Django's settings are imported: production.py reads
    BASE_DATA and BASE_LOGS at import time. Explicit environment variables
    win over the defaults so an installation can be relocated the same way a
    container is configured.
    """
    data = os.path.abspath(
        data_dir or os.environ.get("BASE_DATA") or default_data_dir()
    )
    os.environ["BASE_DATA"] = data
    os.environ.setdefault("BASE_LOGS", os.path.join(data, "logs"))
    photos = photos_dir or os.environ.get("PHOTOS")
    if photos:
        os.environ["PHOTOS"] = os.path.abspath(photos)
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "librephotos.settings.standalone")
    # The sidecars are only ever reached from this machine and have no
    # authentication. Loopback keeps them off the network, and spares the user
    # a Windows Firewall prompt per executable name.
    os.environ.setdefault("SERVICE_HOST", "127.0.0.1")
    os.makedirs(os.environ["BASE_LOGS"], exist_ok=True)

    root = install_root()
    apply_build_info(root)
    bundled = [
        os.path.join(root, *parts)
        for parts in BUNDLED_BINARY_DIRS
        if os.path.isdir(os.path.join(root, *parts))
    ]
    if bundled:
        os.environ["PATH"] = os.pathsep.join([*bundled, os.environ.get("PATH", "")])
    return data


def with_account(argv: list[str]) -> list[str]:
    if argv != ["changepassword"]:
        return argv
    import django

    django.setup()
    from api.accounts.usernames import active_usernames

    names = active_usernames()
    if not names:
        raise SystemExit("There is no account yet. Open LibrePhotos to make one.")
    if len(names) > 1:
        raise SystemExit(
            "There are several accounts. Add the name of one, for example:"
            f" manage changepassword {names[0]}\n\n" + "\n".join(names)
        )
    return [*argv, *names]


def run_manage(argv: list[str]) -> None:
    """Run a manage.py command in this process."""
    from django.core.management import execute_from_command_line

    argv = with_account(argv)
    worker = named_executable("worker") if argv[:1] == ["run_workers"] else None
    if worker is None:
        execute_from_command_line(["manage.py", *argv])
        return
    import multiprocessing

    multiprocessing.set_executable(worker)
    try:
        execute_from_command_line(["manage.py", *argv])
    except FileNotFoundError:
        # In 1.6.0 the cluster died at its first spawn with WinError 2, so no
        # job ran: the file it spawns from was missing. The worker link is the
        # one that can go after it was made (a virus scanner or a sync client
        # taking a new .exe away); the binary itself is running.
        binary = standalone_executable()
        if binary is None or os.path.exists(worker):
            raise
        print(f"{worker} is gone; the job cluster starts from {binary}", flush=True)
        multiprocessing.set_executable(binary)
        execute_from_command_line(["manage.py", *argv])


def service_module_name(name: str) -> str:
    if name == "image_similarity":
        return "image_similarity.main"
    return f"service.{name}.main"


def run_service(name: str) -> None:
    """Run one sidecar in this process, as ``python service/<name>/main.py`` would.

    The sidecars are plain Flask scripts that import their siblings by bare
    name (``from openclip.openclip import ...``); scripts/build_standalone.py compiles
    those siblings as top-level modules so the imports resolve the same way.
    """
    module = importlib.import_module(service_module_name(name))
    module.serve()


def child_command(*args: str, role: str | None = None) -> list[str]:
    """argv that runs this program again with the given arguments, under the
    executable name of ``role`` (see PROCESS_NAMES) when compiled."""
    executable = named_executable(role)
    if executable is None:
        script = os.path.join(BACKEND_ROOT, "librephotos_standalone.py")
        return [sys.executable, script, *args]
    return [executable, *args]


# The job object of _take_children_down_with_us, once it holds this process.
_job_handles: list[int] = []
# JobObjectBasicProcessIdList; room for more processes than LibrePhotos starts.
_JOB_PROCESS_ID_LIST = 3
_JOB_PROCESS_ID_ROOM = 1024


def _job_process_ids() -> set[int] | None:
    """Every process in this instance's job, or None without one."""
    if sys.platform != "win32" or not _job_handles:
        return None
    import ctypes
    from ctypes import wintypes

    class JOBOBJECT_BASIC_PROCESS_ID_LIST(ctypes.Structure):
        _fields_ = [
            ("NumberOfAssignedProcesses", wintypes.DWORD),
            ("NumberOfProcessIdsInList", wintypes.DWORD),
            ("ProcessIdList", ctypes.c_size_t * _JOB_PROCESS_ID_ROOM),
        ]

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.QueryInformationJobObject.restype = wintypes.BOOL
    kernel32.QueryInformationJobObject.argtypes = [
        wintypes.HANDLE,
        ctypes.c_int,
        ctypes.c_void_p,
        wintypes.DWORD,
        ctypes.c_void_p,
    ]
    listing = JOBOBJECT_BASIC_PROCESS_ID_LIST()
    if not kernel32.QueryInformationJobObject(
        _job_handles[0],
        _JOB_PROCESS_ID_LIST,
        ctypes.byref(listing),
        ctypes.sizeof(listing),
        None,
    ):
        return None
    return {
        int(listing.ProcessIdList[index])
        for index in range(listing.NumberOfProcessIdsInList)
    }


_JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000
# Lets a child started with CREATE_BREAKAWAY_FROM_JOB leave the job: an
# update's finisher (librephotos/updater.py) has to outlive this process.
_JOB_OBJECT_LIMIT_BREAKAWAY_OK = 0x800


def _set_job_limits(flags: int, job: int | None = None) -> int | None:
    """Give ``job`` (a new job when None) the limit ``flags``; returns its
    handle, or None when Windows refused. Windows only."""
    if sys.platform != "win32":
        return None
    import ctypes
    from ctypes import wintypes

    JobObjectExtendedLimitInformation = 9

    class JOBOBJECT_BASIC_LIMIT_INFORMATION(ctypes.Structure):
        _fields_ = [
            ("PerProcessUserTimeLimit", ctypes.c_int64),
            ("PerJobUserTimeLimit", ctypes.c_int64),
            ("LimitFlags", wintypes.DWORD),
            ("MinimumWorkingSetSize", ctypes.c_size_t),
            ("MaximumWorkingSetSize", ctypes.c_size_t),
            ("ActiveProcessLimit", wintypes.DWORD),
            ("Affinity", ctypes.c_size_t),
            ("PriorityClass", wintypes.DWORD),
            ("SchedulingClass", wintypes.DWORD),
        ]

    class IO_COUNTERS(ctypes.Structure):
        _fields_ = [
            (name, ctypes.c_uint64)
            for name in (
                "ReadOperationCount",
                "WriteOperationCount",
                "OtherOperationCount",
                "ReadTransferCount",
                "WriteTransferCount",
                "OtherTransferCount",
            )
        ]

    class JOBOBJECT_EXTENDED_LIMIT_INFORMATION(ctypes.Structure):
        _fields_ = [
            ("BasicLimitInformation", JOBOBJECT_BASIC_LIMIT_INFORMATION),
            ("IoInfo", IO_COUNTERS),
            ("ProcessMemoryLimit", ctypes.c_size_t),
            ("JobMemoryLimit", ctypes.c_size_t),
            ("PeakProcessMemoryUsed", ctypes.c_size_t),
            ("PeakJobMemoryUsed", ctypes.c_size_t),
        ]

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.CreateJobObjectW.restype = wintypes.HANDLE
    kernel32.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
    kernel32.SetInformationJobObject.restype = wintypes.BOOL
    kernel32.SetInformationJobObject.argtypes = [
        wintypes.HANDLE,
        ctypes.c_int,
        ctypes.c_void_p,
        wintypes.DWORD,
    ]
    if job is None:
        job = kernel32.CreateJobObjectW(None, None)
    info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION()
    info.BasicLimitInformation.LimitFlags = flags
    if not job or not kernel32.SetInformationJobObject(
        job, JobObjectExtendedLimitInformation, ctypes.byref(info), ctypes.sizeof(info)
    ):
        return None
    return int(job)


def _take_children_down_with_us() -> None:
    """Put this process in a Windows job that kills its descendants with it.

    Closing the console, Task Manager and a crash all end this process without
    running any cleanup, and the sidecars would live on holding their ports,
    so the next start could not bind them. The job object is the one Windows
    mechanism that follows the process tree regardless of how the root died.
    """
    if sys.platform != "win32":
        root_watch.mark_root()
        return
    import ctypes
    from ctypes import wintypes

    # Explicit signatures: with ctypes' int defaults the (HANDLE)-1 pseudo
    # handle of GetCurrentProcess is truncated to 32 bits and the assignment
    # fails without a word.
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.AssignProcessToJobObject.restype = wintypes.BOOL
    kernel32.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
    kernel32.GetCurrentProcess.restype = wintypes.HANDLE

    job = _set_job_limits(
        _JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | _JOB_OBJECT_LIMIT_BREAKAWAY_OK
    )
    if job is None or not kernel32.AssignProcessToJobObject(
        job, kernel32.GetCurrentProcess()
    ):
        print(
            "Could not bind child processes to this one "
            f"(Windows error {ctypes.get_last_error()}); "
            "stop LibrePhotos with Ctrl-C so the sidecars are shut down too",
            flush=True,
        )
    else:
        # Kept for _job_process_ids: the job lists this instance's processes.
        _job_handles.append(job)
    # The handle is deliberately never closed: closing it is what kills the job.


def _release_job() -> None:
    """Let this instance's job outlive it: kill-on-close off.

    Only for an update whose finisher could not leave the job (#2788): this
    process exits right after, and the job would end the finisher with it.
    The sidecars and the job cluster are stopped by then (_shutdown).
    """
    if _job_handles:
        _set_job_limits(0, _job_handles[0])


def _already_running(url: str) -> bool:
    import requests

    try:
        health = requests.get(f"{url}api/healthz", timeout=2).json()
    except requests.RequestException:
        return False
    return (
        isinstance(health, dict)
        and health.get("status") == "ok"
        and not health.get("failed")
        and not health.get("closing")
    )


def web_address(host: str, port: int) -> str:
    shown = "localhost" if host in ("0.0.0.0", "::") else host
    return f"http://{shown}:{port}/"


def frontend_folders() -> tuple[str, str]:
    return (
        os.path.join(install_root(), "frontend_build"),
        os.path.join(BACKEND_ROOT, os.pardir, "frontend", "public"),
    )


def _tray_image() -> Image.Image:
    from librephotos.tray import tray_image

    return tray_image(
        tuple(os.path.join(folder, "favicon.ico") for folder in frontend_folders())
    )


STATUS_STARTING = Text("status.starting")
STATUS_DATABASE_UPDATE = Text("status.database_update")
STATUS_DATABASE_UPDATING = Text("status.database_updating")
STATUS_DATABASE_SETUP = Text("status.database_setup")
STATUS_SERVICES = Text("status.services")
STATUS_RUNNING = Text("status.running")
STATUS_WAITING = Text("status.waiting")
STATUS_FAILED = Text("status.failed")
STATUS_CLOSING = Text("status.closing")
STATUS_RESTARTING = Text("status.restarting")
NOTICE_UPDATE = app_texts.notice("notice.update")
NOTICE_SETUP = app_texts.notice("notice.setup")
NOTICE_OPENS_SOON = app_texts.notice("notice.opens_soon")
NOTICE_NEW_ADDRESS = app_texts.notice("notice.new_address")
NOTICE_MOVED = app_texts.notice("notice.moved")
# Restart to update: how long the server keeps answering before it quits.
RESTART_DELAY_SECONDS = 1.0
# How long a second start waits for the first one to answer, and how often it asks.
OTHER_INSTANCE_TIMEOUT_SECONDS = 600.0
_OTHER_INSTANCE_POLL_SECONDS = 2.0
FAILURE_READ_SECONDS = 20.0
PAGE_OPEN_SECONDS = 75.0
_FAILURE_READ_POLL_SECONDS = 0.2


MESSAGE_NO_FREE_PORT = Text("message.no_free_port")
MESSAGE_OTHER_SILENT = Text("message.other_silent")
MESSAGE_STEP_FAILED = Text("message.step_failed")
MESSAGE_UNEXPECTED = Text("message.unexpected").format(message=MESSAGE_STEP_FAILED)
MESSAGE_BACKUP_FAILED = Text("message.backup_failed")
UNKNOWN_PROGRAM = Text("message.unknown_program")
MESSAGE_MIGRATE_FAILED = Text("message.migrate_failed")
CLOSING_PATIENCE_SECONDS = 10


class StartupCancelledError(Exception):
    """Quit was chosen in the tray while LibrePhotos was still starting."""


class Startup:
    """One start of LibrePhotos: its tray icon, the start-up page, the
    start-up child it waits for, the server once there is one, and whether
    Quit was chosen.

    The tray exists from the first second, so Quit has to work before there
    is a server to stop (#2316): it terminates the running migrate (or backup)
    child, and every later step checks ``check()`` before it begins.
    """

    def __init__(self) -> None:
        self.main_thread: MainThread | None = None
        self.tray: Tray | None = None
        self.server: uvicorn.Server | None = None
        self.pages: list[startup_page.StartupPage] = []
        self.phase = startup_page.PhaseHolder()
        self.lock: instance_lock.InstanceLock | None = None
        self.claim: web_port.Claim | None = None
        self.holds_own_address = False
        self.url: str | None = None
        self.keys: open_key.OpenKeys | None = None
        self.window = app_window.AppWindow()
        self.home_network: home_network.HomeNetwork | None = None
        self.fresh = False
        self.failed = False
        self.start_again = False
        self._page_asked_at: float | None = None
        self._open_wanted = False
        self._failure_read = threading.Event()
        self._child: subprocess.Popen[str] | None = None
        self._cancelled = threading.Event()
        self._lock = threading.Lock()
        # How main() was started, for the update's restart (#2788).
        self.launch: Launch | None = None
        # The update's finisher stayed in this instance's job (_release_job).
        self.release_job_on_exit = False
        self.handed_over = False

    @property
    def cancelled(self) -> bool:
        return self._cancelled.is_set()

    @property
    def closing(self) -> bool:
        with self._lock:
            stopping = self.server is not None and self.server.should_exit
        return self.cancelled or stopping

    def show_tray(self, status: Text = STATUS_STARTING) -> None:
        if self.tray is not None:
            self.tray.set_status(status)
            return
        if sys.platform not in TRAY_WITHOUT_MAIN_THREAD and self.main_thread is None:
            return
        try:
            from librephotos.tray import Tray, TraySetup

            self.tray = Tray(
                TraySetup(
                    self.open,
                    _tray_image(),
                    status,
                    self.quit,
                    (os.environ["BASE_DATA"], os.environ["BASE_LOGS"]),
                    startup_page.App(sys.platform).docs_page,
                    autostart(self.launch),
                    self._menu_bar(),
                    self.open_in_browser if sys.platform in OWN_WINDOW else None,
                )
            )
            if self.tray.menu_bar is not None:
                self.window.main_thread = self.tray.menu_bar.main_thread
            if self.cancelled:
                self.show_closing()
        except Exception as error:
            # pystray missing, no desktop session: LibrePhotos runs anyway.
            print(f"No notification area icon: {error!r}", flush=True)

    def refresh_tray(self) -> None:
        if self.tray is not None:
            self.tray.refresh()

    def _menu_bar(self) -> MenuBar | None:
        if self.main_thread is None:
            return None
        from librephotos.macos_app import Termination
        from librephotos.tray import MenuBar

        return MenuBar(
            self.main_thread,
            Termination(self.quit, self.main_thread.finished),
        )

    def show_page(self) -> None:
        if self.claim is None or self.pages:
            return
        options = startup_page.PageOptions(
            serve_frontend=True,
            version=os.environ.get("IMAGE_TAG"),
            app=startup_page.App(
                sys.platform,
                usual_logs=installation.same_folder(
                    os.environ["BASE_LOGS"], os.path.join(default_data_dir(), "logs")
                ),
            ),
            on_failure_read=self._failure_read.set,
            on_page_asked=self.page_asked,
            icons=startup_page.read_icons(frontend_folders()),
        )
        self.pages = [
            startup_page.serve_in_thread(duplicate, self.phase, options)
            for duplicate in self.claim.duplicates()
        ]

    def close_page(self) -> None:
        for page in self.pages:
            page.stop()
        self.pages = []

    def free_port(self) -> None:
        if self.claim is not None:
            self.claim.close()

    def arrive(self, url: str, open_browser: bool) -> None:
        with self._lock:
            self.url = url
            wanted = open_browser or self._open_wanted
        if wanted:
            self._open_browser(url)

    def _open_browser(self, url: str) -> None:
        self.page_asked()
        self.window.show(self.keyed_url(url))

    def _open_tab(self, url: str) -> None:
        self.page_asked()
        self.window.show_tab(self.keyed_url(url))

    def keyed_url(self, url: str) -> str:
        network = self.home_network
        closed = network is not None and not network.is_open
        key = self.keys.issue() if self.keys is not None and closed else None
        return open_key.window_url(url, key)

    def open_window(self, url: str) -> bool:
        return self.window.load(self.keyed_url(url))

    def page_asked(self) -> None:
        self._page_asked_at = time.monotonic()

    def a_page_is_open(self) -> bool:
        asked = self._page_asked_at
        return asked is not None and time.monotonic() - asked < PAGE_OPEN_SECONDS

    def open(self) -> None:
        self._open_soon(self._open_browser)

    def open_in_browser(self) -> None:
        self._open_soon(self._open_tab)

    def _open_soon(self, show: Callable[[str], None]) -> None:
        with self._lock:
            if self.cancelled or self.failed:
                self.start_again = True
                return
            url = self.url
            if url is None:
                self._open_wanted = True
                return
        threading.Thread(target=show, args=(url,), daemon=True, name="open").start()

    @property
    def open_wanted(self) -> bool:
        with self._lock:
            return self._open_wanted

    def fail(self, error: BaseException) -> None:
        with self._lock:
            if self.failed or self.cancelled:
                return
            self.failed = True
        reason = getattr(error, "reason_code", startup_page.UNKNOWN)
        self.set_phase(startup_page.FAILED, reason)
        self.status(STATUS_FAILED)
        self.show_page()

    def failure_was_read(self) -> bool:
        if not self.pages or not self.a_page_is_open():
            return False
        deadline = time.monotonic() + FAILURE_READ_SECONDS
        while time.monotonic() < deadline:
            if self._failure_read.wait(_FAILURE_READ_POLL_SECONDS):
                return True
            if self.start_again or self.cancelled:
                return True
        return False

    def set_phase(self, status: str, reason_code: str | None = None) -> None:
        self.phase.set(status, reason_code)

    def set_waiting_phase(self, status: str) -> None:
        self.set_phase(startup_page.SETUP if self.fresh else status)

    def status(self, text: Text) -> None:
        print(f"LibrePhotos: {text}", flush=True)
        if self.tray is not None:
            self.tray.set_status(text)

    def show_closing(self) -> None:
        installation.mark_closing()
        tray = self.tray
        if tray is not None:
            tray.close_down(STATUS_RESTARTING if self.handed_over else STATUS_CLOSING)

    def notify(self, title: Text, message: Text) -> None:
        if self.tray is not None:
            self.tray.notify(title, message)

    def watch_updates(self, stop: threading.Event) -> None:
        """The tray's Check for updates and its update item (#2311), from the
        moment the server runs until ``stop`` is set."""
        if self.tray is not None:
            from api.updates.tray import watch_updates

            watch_updates(self.tray, stop)

    def restart_to_move(self, setup: Path, url: str) -> None:
        from librephotos import move_to_installed

        if self.launch is None:
            raise OSError("LibrePhotos was not started through main()")
        executable = standalone_executable()
        if executable is None:
            raise OSError("only the compiled app moves to the installed version")
        logs = Path(os.environ["BASE_LOGS"])
        start = move_to_installed.MoveStart(
            executable=Path(executable),
            setup=setup,
            data_dir=Path(os.environ["BASE_DATA"]),
            url=url,
            log=logs / "update.log",
        )
        left_job = move_to_installed.start_move_finisher(start, self.launch)
        self.release_job_on_exit = not left_job
        self.handed_over = True
        threading.Timer(RESTART_DELAY_SECONDS, self.quit).start()

    def announce_move(self) -> None:
        record = installation.announce_move(
            Path(install_root()), Path(os.environ["BASE_DATA"])
        )
        if record is not None:
            self.notify(
                NOTICE_MOVED[0],
                NOTICE_MOVED[1].format(old=record.moved_from),
            )

    def restart_to_update(self, staged: Path, url: str) -> None:
        """Restart to update (#2788): start the prepared release's finisher,
        which waits for this instance to exit, then quit."""
        from librephotos import updater

        if self.launch is None:
            raise OSError("LibrePhotos was not started through main()")
        left_job = updater.start_finisher(
            staged,
            program_folder(),
            url,
            Path(os.environ["BASE_LOGS"]) / updater.LOG_NAME,
            self.launch,
        )
        self.release_job_on_exit = not left_job
        self.handed_over = True
        threading.Timer(RESTART_DELAY_SECONDS, self.quit).start()

    def track(self, child: subprocess.Popen[str] | None) -> None:
        """The start-up child that Quit has to terminate, or None once it ended."""
        with self._lock:
            self._child = child
            if child is not None and self.cancelled:
                child.terminate()

    def quit(self) -> None:
        with self._lock:
            first = not self._cancelled.is_set()
            self._cancelled.set()
            if self._child is not None and self._child.poll() is None:
                self._child.terminate()
            if self.server is not None:
                self.server.should_exit = True
        if first and self.owns_window:
            threading.Thread(target=self.window.close, name="close-window").start()
        self.show_closing()

    @property
    def owns_window(self) -> bool:
        return self.lock is not None and not self.handed_over

    def stopped(self) -> None:
        self._cancelled.set()

    def use_server(self, server: uvicorn.Server) -> None:
        with self._lock:
            self.server = server
            if self.cancelled:
                server.should_exit = True

    def wait(self, seconds: float) -> bool:
        """Sleep up to ``seconds``; True when Quit was chosen meanwhile."""
        return self._cancelled.wait(seconds)

    def check(self) -> None:
        if self.cancelled:
            raise StartupCancelledError

    def close(self) -> None:
        self.close_page()
        self.free_port()
        if self.cancelled and self.owns_window:
            self.window.close()
        if self.tray is not None:
            self.tray.stop()
            self.tray = None


class MigrationProgress:
    def __init__(self, startup: Startup, total: int | None) -> None:
        self.startup = startup
        self.total = total
        self.done = 0

    def __call__(self, line: str) -> None:
        if not line.lstrip().startswith("Applying "):
            return
        self.done += 1
        if self.done == 1:
            self.startup.set_waiting_phase(startup_page.UPDATING)
            self.startup.notify(
                *(NOTICE_SETUP if self.startup.fresh else NOTICE_UPDATE)
            )
        self.startup.status(self._status())

    def _status(self) -> Text:
        if self.startup.fresh:
            return STATUS_DATABASE_SETUP.format(done=self.done)
        if not self.total:
            return STATUS_DATABASE_UPDATING
        done = min(self.done, self.total)
        return STATUS_DATABASE_UPDATE.format(done=done, total=self.total)


def _report_failure(message: Text) -> None:
    if sys.platform != "win32":
        _alert_without_terminal(message)
        return
    if not _has_console_window():
        import ctypes

        logs = os.environ.get("BASE_LOGS", "")
        detailed = Text("message.details").format(
            message=message,
            log=os.path.join(logs, CONSOLE_LOG_NAME),
            previous=os.path.join(logs, PREVIOUS_CONSOLE_LOG_NAME),
        )
        ctypes.windll.user32.MessageBoxW(
            None, detailed.shown, "LibrePhotos", 0x10 | 0x40000
        )


def _let_go_of_console_log() -> None:
    stream = sys.stdout
    name = getattr(stream, "name", None)
    if not isinstance(name, str) or os.path.basename(name) != CONSOLE_LOG_NAME:
        return
    _redirect_output(os.devnull, "w")
    stream.close()


def end_failed_start(startup: Startup, error: BaseException, message: Text) -> None:
    print(message, flush=True)
    startup.fail(error)
    if startup.failure_was_read():
        return
    startup.close()
    _let_go_of_console_log()
    if startup.lock is not None:
        startup.lock.release()
    _report_failure(message)


def _tell(message: Text) -> None:
    print(message, flush=True)
    if sys.platform != "win32":
        _alert_without_terminal(message)
        return
    if not _has_console_window():
        import ctypes

        ctypes.windll.user32.MessageBoxW(None, message.shown, "LibrePhotos", 0x10)


def _alert_without_terminal(message: Text) -> None:
    if sys.platform == "linux":
        from librephotos import linux_desktop

        if linux_desktop.has_screen():
            linux_desktop.alert(message.shown)
        return
    from librephotos import macos_app

    if macos_app.launched_by_launch_services():
        macos_app.alert(message.shown)


# A line of Django's system check output naming one of LibrePhotos' own errors
# (api/checks.py): "?: (librephotos.E002) The database 'default' was ...".
_CHECK_ERROR_LINE = re.compile(r"\(librephotos\.E\d{3}\)\s*(.+)")
_COMMAND_ERROR_PREFIX = "CommandError: "
_HINT_PREFIX = "HINT:"
# How much of a start-up child's output is kept to explain its failure.
_FAILURE_TAIL_LINES = 200


class StartupError(Exception):
    def __init__(self, message: Text, reason_code: str = startup_page.UNKNOWN) -> None:
        super().__init__(message)
        self.message = message
        self.reason_code = reason_code


def failure_detail(lines: Sequence[str]) -> str | None:
    """Why a manage command failed, in its own plain words: the last
    librephotos.E0xx check error with its hint, or a CommandError's message."""
    for index in range(len(lines) - 1, -1, -1):
        line = lines[index].strip()
        match = _CHECK_ERROR_LINE.search(line)
        if match:
            following = lines[index + 1].strip() if index + 1 < len(lines) else ""
            hint = following[len(_HINT_PREFIX) :].strip()
            if not following.startswith(_HINT_PREFIX):
                hint = ""
            return f"{match.group(1)}\n\n{hint}".strip()
        if line.startswith(_COMMAND_ERROR_PREFIX):
            return line[len(_COMMAND_ERROR_PREFIX) :]
    return None


def run_teed(
    argv: list[str],
    startup: Startup | None = None,
    on_line: Callable[[str], None] | None = None,
) -> tuple[int, list[str]]:
    """Run a child with its output copied to ours line by line, as it comes.

    Returns its exit code and its last lines, which say why it failed. The
    output is still all there in the console or console.log; a child whose
    stdout is a pipe does not redirect itself (see bootstrap_process).
    ``startup`` can terminate the child (the tray's Quit); ``on_line`` sees
    each line as it comes.
    """
    tail: deque[str] = deque(maxlen=_FAILURE_TAIL_LINES)
    environment = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUNBUFFERED": "1"}
    with subprocess.Popen(
        argv,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        env=environment,
        text=True,
        encoding="utf-8",
        errors="replace",
    ) as process:
        if startup is not None:
            startup.track(process)
        try:
            for line in process.stdout or ():
                sys.stdout.write(line)
                tail.append(line.rstrip("\r\n"))
                if on_line is not None:
                    on_line(line)
            sys.stdout.flush()
        finally:
            if startup is not None:
                startup.track(None)
    return process.returncode, list(tail)


def failure_message(failure: Text, lines: Sequence[str]) -> Text:
    code = startup_page.reason_code(lines)
    known = code in startup_page.KNOWN_REASON_CODES
    reason = Text(f"page.{code}.text") if known else failure_detail(lines)
    if reason is None:
        return failure
    return Text("message.because").format(message=failure, reason=reason)


def run_startup_step(
    argv: list[str],
    failure: Text,
    startup: Startup | None = None,
    on_line: Callable[[str], None] | None = None,
) -> list[str]:
    returncode, lines = run_teed(child_command("manage", *argv), startup, on_line)
    if startup is not None:
        startup.check()
    if returncode == 0:
        return lines
    raise StartupError(
        failure_message(failure, lines), startup_page.app_reason_code(lines)
    )


def port_unavailable_message(port: int, error: OSError | None) -> Text:
    from api.runtime.ports import port_owner

    example = ALTERNATIVE_PORT if port != ALTERNATIVE_PORT else ALTERNATIVE_PORT + 1
    command, system = run_command_hint()
    another_port = Text("message.another_port").format(
        command=command, port=example, system=system
    )
    owner = port_owner(port)
    if owner is not None:
        return Text("message.port_used_by").format(
            port=port,
            name=owner.name or UNKNOWN_PROGRAM,
            pid=owner.pid,
            another_port=another_port,
        )
    if error is None or error.errno == errno.EADDRINUSE:
        return Text("message.port_used").format(port=port, another_port=another_port)
    return Text("message.port_refused").format(
        port=port,
        error=error.strerror or error,
        system=system,
        another_port=another_port,
    )


def run_command_hint() -> tuple[str, str]:
    layout = release_layout.current()
    if not layout.is_bundle:
        return layout.binary_name, "Linux" if sys.platform == "linux" else "Windows"
    program = layout.program_folder(Path(install_root()))
    return f"'{layout.launcher(program)}'", "macOS"


def claim_port(host: str, port: int | None, data_dir: str) -> web_port.Claim:
    try:
        if port is None and web_port.is_loopback(host):
            return web_port.claim_free(host, data_dir)
        return web_port.claim_given(host, port or web_port.DEFAULT_PORT)
    except web_port.NoFreePortError as error:
        raise StartupError(MESSAGE_NO_FREE_PORT, startup_page.PORTS) from error
    except OSError as error:
        given = port or web_port.DEFAULT_PORT
        raise StartupError(port_unavailable_message(given, error)) from error


def check_sidecar_ports() -> None:
    """Raise StartupError when another program holds an enabled sidecar's port.

    A sidecar that cannot bind its port exits at once, and every photo of the
    next scan then misses what it does (thumbnails of RAW files, dates and
    places, faces, tags), with the reason only in console.log (#2324). This
    instance has not started any sidecar yet, so whatever listens there is
    someone else: another program, or a LibrePhotos with another data folder.
    Needs Django set up: whether a sidecar is enabled is a site setting.
    """
    from api.runtime.ports import bind_error, port_owner
    from api.runtime.sidecars import port_variable
    from api.runtime.supervisor import LOOPBACK, SERVICES, is_service_enabled

    blocked: list[Text] = []
    first_variable = ""
    for service, port in SERVICES.items():
        if not is_service_enabled(service) or bind_error(LOOPBACK, port) is None:
            continue
        blocked.append(_blocked_port(service, port, port_owner(port)))
        first_variable = first_variable or f"{port_variable(service)}={port + 10000}"
    if not blocked:
        return
    raise StartupError(
        Text("message.service_ports").format(
            listing=tuple(blocked),
            example=first_variable,
            system=run_command_hint()[1],
        ),
        startup_page.PORTS,
    )


def _blocked_port(service: str, port: int, owner: PortOwner | None) -> Text:
    if owner is None:
        return Text("message.service_port").format(service=service, port=port)
    return Text("message.service_port_by").format(
        service=service, port=port, name=owner.name or UNKNOWN_PROGRAM, pid=owner.pid
    )


def _set_console_title(title: str) -> None:
    if sys.platform == "win32":
        import ctypes

        ctypes.windll.kernel32.SetConsoleTitleW(title)


def run_server(
    host: str,
    port: int | None,
    open_browser: bool,
    tray: bool = True,
    startup: Startup | None = None,
) -> None:
    startup = startup or Startup()
    data_dir = os.environ["BASE_DATA"]
    startup.lock = instance_lock.acquire(data_dir) or _wait_for_other_instance(
        data_dir, open_browser, tray, startup
    )
    if startup.lock is None:
        return
    usual_url = web_address(host, port or web_port.DEFAULT_PORT)
    if _already_running(usual_url):
        print(f"LibrePhotos is already running at {usual_url}", flush=True)
        if open_browser:
            app_window.open_tab(usual_url)
        return
    url = _take_address(host, port, data_dir, startup)
    if tray:
        startup.show_tray()
    startup.show_page()
    startup.arrive(url, open_browser)
    if startup.claim is not None and startup.claim.new_address and not startup.fresh:
        startup.notify(NOTICE_NEW_ADDRESS[0], NOTICE_NEW_ADDRESS[1].format(url=url))
    _take_children_down_with_us()
    prepare_database(startup)
    _start_services(startup)
    _start_server(url, startup)


def _take_address(host: str, port: int | None, data_dir: str, startup: Startup) -> str:
    _capture_console_output()
    sync_installed_version()
    startup.fresh = first_start.begin(data_dir)
    startup.set_waiting_phase(startup_page.STARTING)
    startup.claim = claim_port(host, port, data_dir)
    url = web_address(host, startup.claim.port)
    listen_to_this_computer(host, startup.claim, data_dir, startup)
    if startup.lock is not None:
        startup.lock.publish(url)
    return url


def listen_to_this_computer(
    host: str, claim: web_port.Claim, data_dir: str, startup: Startup
) -> None:
    startup.holds_own_address = is_desktop_program() and claim.hold_own_address()
    if not startup.holds_own_address or not web_port.is_loopback(host):
        open_key.forget_secret(data_dir)
        return
    startup.home_network = home_network.HomeNetwork(claim.port)
    if other_people_see_commands():
        open_key.forget_secret(data_dir)
        return
    startup.keys = open_key.OpenKeys.begin(data_dir)


def is_desktop_program() -> bool:
    return sys.platform in PLATFORMS


def other_people_see_commands() -> bool:
    return sys.platform == "linux"


def offer_own_computer(url: str, startup: Startup) -> None:
    claim = startup.claim
    if claim is None or not startup.holds_own_address:
        return
    own_url = web_port.own_url(claim.port)
    from api.runtime import own_computer

    own_computer.register(
        own_computer.OwnComputer(
            keys=startup.keys,
            other_devices=startup.home_network,
            open_window=lambda: startup.open_window(url),
            open_password_window=lambda token: startup.window.load(
                f"{own_url}#{PASSWORD_FRAGMENT}={token}"
            ),
            confirm_owner=owner_check.OwnerCheck(lambda: startup.closing).confirm,
            home_address=lambda: home_network.address_for_others(url),
        )
    )


def reopen_for_others() -> None:
    from django.db import connections

    from api.accounts.own_computer import reopen
    from api.runtime import own_computer

    own = own_computer.current()
    if own is None:
        return
    try:
        reopen(own)
    except Exception:
        logger.exception("Other devices cannot connect")
    finally:
        connections.close_all()


def _start_services(startup: Startup) -> None:
    import django

    startup.set_waiting_phase(startup_page.STARTING)
    startup.status(STATUS_SERVICES)
    django.setup()
    try:
        check_sidecar_ports()
        for command in STARTUP_COMMANDS:
            startup.check()
            run_manage(command)
        startup.check()
    except SystemExit as error:
        failure = StartupError(MESSAGE_STEP_FAILED)
        startup.fail(failure)
        _shutdown(None)
        raise failure from error
    except Exception as error:
        startup.fail(error)
        _shutdown(None)
        raise
    except BaseException:
        _shutdown(None)
        raise


def _start_server(url: str, startup: Startup) -> None:
    import uvicorn

    server = uvicorn.Server(
        uvicorn.Config(
            "librephotos.asgi:application",
            log_level="info",
            workers=1,
            timeout_graceful_shutdown=CLOSING_PATIENCE_SECONDS,
        )
    )
    startup.use_server(server)
    offer_own_computer(url, startup)
    offer_desktop_app(startup)
    Path(workers_stop_file()).unlink(missing_ok=True)
    cluster = subprocess.Popen(
        child_command(
            "manage", "run_workers", "--stop-file", workers_stop_file(), role="jobs"
        )
    )
    enable_updater(startup, url)
    _serve(server, cluster, url, startup)


def _wait_for_other_instance(
    data_dir: str, open_browser: bool, tray: bool, startup: Startup
) -> instance_lock.InstanceLock | None:
    print(f"LibrePhotos is already starting from {data_dir}", flush=True)
    deadline = time.monotonic() + OTHER_INSTANCE_TIMEOUT_SECONDS
    told = False
    while True:
        other = instance_lock.holder_url(data_dir)
        if other is not None and _already_running(other):
            if open_browser or startup.open_wanted:
                key = open_key.key_of_running_program(data_dir)
                startup.window.show_for_other(
                    open_key.window_url(other, key), lambda: _already_running(other)
                )
            return None
        if not told:
            told = True
            if tray:
                startup.show_tray(STATUS_WAITING)
            startup.notify(*NOTICE_OPENS_SOON)
        freed = instance_lock.acquire(data_dir)
        if freed is not None:
            return freed
        if time.monotonic() >= deadline:
            raise StartupError(MESSAGE_OTHER_SILENT)
        if startup.wait(_OTHER_INSTANCE_POLL_SECONDS):
            return None


def _capture_console_output() -> None:
    """Without a console, send this process's output and its children's to
    console.log, keeping the previous start's as console.previous.log.

    Only the holder of the data folder's lock gets here, so no other start is
    still writing to the file it renames (#2316).
    """
    if standalone_executable() is not None and _output_is_discarded():
        logs = os.environ["BASE_LOGS"]
        console_log = os.path.join(logs, CONSOLE_LOG_NAME)
        try:
            os.replace(console_log, os.path.join(logs, PREVIOUS_CONSOLE_LOG_NAME))
        except OSError:
            # None yet (a first start), or still open somewhere: start over.
            pass
        _redirect_output(console_log, "w")
        os.environ[CONSOLE_LOG_ENV] = console_log


# The backup step's report when an update brings migrations
# (api.runtime.db_backup.backup_database).
_PENDING_MIGRATIONS = re.compile(r"before applying (\d+) pending migration")


def pending_migration_count(lines: Sequence[str]) -> int | None:
    """How many migrations the backup step said are pending, if it said."""
    for line in reversed(lines):
        match = _PENDING_MIGRATIONS.search(line)
        if match:
            return int(match.group(1))
    return None


def prepare_database(startup: Startup | None = None) -> None:
    """Back up the database when migrations are due, then migrate, each in a child.

    The backup (SQLite only, issue #2314) runs before any other process opens
    the database, and nothing is migrated without it.

    Migrate runs in a child before this process loads Django. On a first start
    the settings tables do not exist yet when api.apps.ready() reads the site
    settings, and in the compiled build that failed lookup leaves the
    constance config object unable to resolve any attribute for the rest of
    the process: every request then died with "'LazyConfig' object has no
    attribute ...". A process that only ever sees a migrated database never
    takes that path. A database a newer release migrated stops it with
    librephotos.E002 (issue #2315), which the message box then quotes.
    """
    startup = startup or Startup()
    lines = run_startup_step(
        ["backup_database", "--if-pending-migrations"],
        MESSAGE_BACKUP_FAILED,
        startup,
    )
    total = pending_migration_count(lines)
    if total and not startup.fresh:
        startup.set_phase(startup_page.UPDATING)
        startup.status(STATUS_DATABASE_UPDATE.format(done=0, total=total))
    run_startup_step(
        ["migrate", "--noinput"],
        MESSAGE_MIGRATE_FAILED,
        startup,
        MigrationProgress(startup, total),
    )


def _serve(
    server: uvicorn.Server,
    cluster: subprocess.Popen[bytes],
    url: str,
    startup: Startup,
) -> None:
    stopped = threading.Event()
    try:
        _set_console_title(f"LibrePhotos - {url} - close this window to stop")
        print(f"LibrePhotos is starting at {url}", flush=True)
        threading.Thread(
            target=_say_when_running,
            args=(server, url, startup, stopped),
            daemon=True,
        ).start()
        startup.close_page()
        sockets = startup.claim.duplicates() if startup.claim is not None else []
        try:
            server.run(sockets=sockets)
        except SystemExit:
            if server.started:
                raise
        if not server.started:
            startup.check()
            raise StartupError(MESSAGE_STEP_FAILED)
    except Exception as error:
        if not server.started:
            startup.fail(error)
        raise
    finally:
        stopped.set()
        startup.show_closing()
        if startup.home_network is not None:
            startup.home_network.stop()
        _shutdown(cluster)
        if startup.release_job_on_exit:
            _release_job()


def enable_updater(startup: Startup, url: str) -> None:
    """The built-in updater (#2788, api/updates/install.py): only the
    compiled app replaces its own program folder; from source it stays off."""
    if standalone_executable() is None or startup.launch is None:
        return
    from api.updates import install

    program = program_folder()
    data = Path(os.environ["BASE_DATA"])
    moves = None
    if sys.platform == "win32":
        moves = install.Moves(
            layout=installation.layout(program, installation.UninstallEntry()),
            downloads=data / installation.DOWNLOADS_DIR_NAME,
            move=lambda setup: startup.restart_to_move(setup, url),
        )
    try:
        install.enable(
            program,
            [data, Path(os.environ["BASE_LOGS"])],
            lambda staged: startup.restart_to_update(staged, url),
            moves,
        )
    except Exception:
        # An updater problem must never keep LibrePhotos from starting: the
        # update steps in the docs still work.
        logger.exception("The built-in updater is off")


def _say_when_running(
    server: uvicorn.Server, url: str, startup: Startup, stopped: threading.Event
) -> None:
    while not server.started:
        if stopped.wait(0.5) or startup.cancelled:
            return
    startup.free_port()
    first_start.finish(os.environ["BASE_DATA"])
    startup.status(STATUS_RUNNING)
    reopen_for_others()
    startup.announce_move()
    from api.directory_watcher import drive_watch

    drive_watch.start(stopped)
    startup.watch_updates(stopped)


def program_folder() -> Path:
    return release_layout.current().program_folder(Path(install_root()))


def sync_installed_version() -> None:
    if standalone_executable() is None or release_layout.current().is_bundle:
        return
    program = Path(install_root())
    try:
        installation.sync_display_version(
            program,
            installation.release_version(program),
            installation.UninstallEntry(),
        )
    except OSError as error:
        print(f"Could not update the version in Installed apps: {error}", flush=True)


def forward_to_installed(data_dir: str, launch: Launch) -> bool:
    if standalone_executable() is None or release_layout.current().is_bundle:
        return False
    target = installation.forward_target(
        Path(install_root()), Path(data_dir), installation.UninstallEntry()
    )
    if target is None:
        return False
    print(f"LibrePhotos moved to {target.parent}; starting it there", flush=True)
    subprocess.Popen([str(target), *launch.argv], env=launch.environ, cwd=launch.cwd)
    return True


WORKERS_STOP_SECONDS = 35


def workers_stop_file() -> str:
    return os.path.join(os.environ["BASE_DATA"], f"workers-{os.getpid()}.stop")


def _stop_workers(cluster: subprocess.Popen[bytes]) -> None:
    from api.jobs.pool import kill_tree

    try:
        Path(workers_stop_file()).touch()
        cluster.wait(timeout=WORKERS_STOP_SECONDS)
    except subprocess.TimeoutExpired:
        logger.warning("The background workers did not stop in time")
    finally:
        if cluster.poll() is None:
            kill_tree(cluster.pid)


def _shutdown(cluster: subprocess.Popen[bytes] | None) -> None:
    from api.runtime.supervisor import SERVICES, stop_extra_replicas, stop_service

    own = own_process_ids()
    try:
        if cluster is not None and cluster.poll() is None:
            _stop_workers(cluster)
    finally:
        own |= own_process_ids()
        for service in SERVICES:
            stop_service(service, only=own)
            stop_extra_replicas(service, only=own)


def own_process_ids() -> set[int]:
    pids = _job_process_ids()
    if pids is None:
        import psutil

        pids = {child.pid for child in psutil.Process().children(recursive=True)}
    pids.discard(os.getpid())
    return pids


def build_parser() -> argparse.ArgumentParser:
    from api.runtime.replicas import REPLICA_FLAG

    parser = argparse.ArgumentParser(
        prog="librephotos", description="LibrePhotos standalone"
    )
    parser.add_argument(
        "--data-dir",
        help="where the database, thumbnails, models and logs go "
        f"(default: {default_data_dir()})",
    )
    parser.add_argument(
        "--photos",
        help="topmost directory the scan directories may be chosen from "
        "(default: your home directory and every other drive)",
    )
    sub = parser.add_subparsers(dest="command")

    run = sub.add_parser("run", help="start everything (the default)")
    run.add_argument("--host", default="127.0.0.1")
    run.add_argument(
        "--port",
        type=int,
        help=f"always use this port (default: {web_port.DEFAULT_PORT}, or a free "
        "one when another program uses it)",
    )
    run.add_argument("--no-browser", action="store_true")
    run.add_argument(
        "--browser-tab",
        action="store_true",
        help="open LibrePhotos in a tab of your browser instead of a window of its own",
    )
    run.add_argument(
        "--no-tray", action="store_true", help="no icon in the notification area"
    )

    manage = sub.add_parser("manage", help="run a manage.py command")
    manage.add_argument("argv", nargs=argparse.REMAINDER)

    service = sub.add_parser("service", help="run one sidecar")
    service.add_argument("name")
    service.add_argument(REPLICA_FLAG, type=int, default=0)

    # Started by the release being replaced (librephotos/updater.py): only
    # ever add options here, with defaults.
    finish = sub.add_parser(
        "finish-update", help="(internal) put a downloaded update in place"
    )
    finish.add_argument("--old-pid", type=int, required=True)
    finish.add_argument("--old-dir", type=Path, required=True)
    finish.add_argument("--url", required=True)
    finish.add_argument("--log", type=Path, required=True)
    finish.add_argument("--cwd", default="")
    finish.add_argument("--relaunch", default="[]")
    from librephotos import move_to_installed

    move_to_installed.add_arguments(
        sub.add_parser("finish-move", help="(internal) move to the installed version")
    )
    login = sub.add_parser(
        "start-at-login",
        help="macOS and Linux: open LibrePhotos when you log in, or stop it",
    )
    login.add_argument("state", choices=("on", "off", "status"))
    menu = sub.add_parser(
        "app-menu", help="Linux: put LibrePhotos in the app menu, or take it out"
    )
    menu.add_argument("state", choices=("on", "off"))
    sub.add_parser(
        "install", help="macOS: copy the app into the Applications folder and open it"
    )
    return parser


def parse_args(argv: list[str]) -> argparse.Namespace:
    """`librephotos.exe` and `librephotos.exe --data-dir X` both mean run."""
    argv = list(argv)
    if not any(arg in SUBCOMMANDS for arg in argv):
        argv.append("run")
    return build_parser().parse_args(argv)


def relaunched_data_dir(relaunch: Sequence[str], cwd: str) -> str:
    where = installation.where_options(relaunch, cwd, SUBCOMMANDS)
    return where.data_dir or os.environ.get("BASE_DATA") or default_data_dir()


def main(argv: list[str] | None = None) -> None:
    argv = sys.argv[1:] if argv is None else argv
    args = parse_args(argv)
    if args.command == "finish-update":
        # Before prepare_environment: the new release starts with the
        # environment the old one had, not with this process's additions.
        from librephotos import updater

        request = updater.FinishRequest.from_arguments(args, program_folder())
        data_dir = relaunched_data_dir(request.relaunch, request.cwd)
        request = dataclasses.replace(request, data_dir=Path(data_dir))
        raise SystemExit(updater.finish_update(request, _tell))
    if args.command == "finish-move":
        from librephotos import move_to_installed

        tools = move_to_installed.MoveTools(
            installation.UninstallEntry(), move_to_installed.run_setup, SUBCOMMANDS
        )
        move_request = move_to_installed.MoveRequest.from_arguments(args)
        raise SystemExit(move_to_installed.finish_move(move_request, _tell, tools))
    from librephotos.updater import Launch

    just_installed = self_install.just_installed(os.environ)
    launch = Launch.capture(argv)
    desktop_setting = desktop_commands().get(args.command)
    if desktop_setting is not None:
        raise SystemExit(desktop_setting(args, launch))
    if args.command == "run" and not just_installed and handed_over(args, launch):
        return
    data_dir = prepare_environment(args.data_dir, args.photos)

    if args.command == "run" and forward_to_installed(data_dir, launch):
        return
    if args.command == "manage":
        run_manage(args.argv)
    elif args.command == "service":
        run_service(args.name)
    else:
        startup = Startup()
        startup.launch = launch
        startup.window = app_window.AppWindow(
            Path(data_dir), app_window.wants_browser_tab(args.browser_tab)
        )
        if sys.platform == "darwin" and not args.no_tray:
            raise SystemExit(run_with_menu_bar(args, startup))
        if sys.platform == "linux":
            fit_the_linux_session(args, startup)
        try:
            run_app(args, startup)
        finally:
            start_again_if_asked(startup)


def desktop_commands() -> dict[str, Callable[[argparse.Namespace, Launch], int]]:
    return {
        "start-at-login": lambda args, launch: start_at_login(args.state, launch),
        "app-menu": lambda args, _launch: app_menu(args.state),
        self_install.COMMAND: lambda _args, launch: install_mac_app(launch),
    }


def fit_the_linux_session(args: argparse.Namespace, startup: Startup) -> None:
    from librephotos.linux_desktop import has_screen
    from librephotos.quit_signals import quit_on_signal

    os.environ.setdefault("PYSTRAY_BACKEND", "dummy")
    quit_on_signal(startup.quit)
    if not has_screen():
        args.no_browser = args.no_tray = True


def run_app(args: argparse.Namespace, startup: Startup) -> None:
    try:
        run_server(args.host, args.port, not args.no_browser, not args.no_tray, startup)
        startup.stopped()
    except StartupCancelledError:
        print("LibrePhotos was quit while it was starting", flush=True)
    except StartupError as error:
        end_failed_start(startup, error, error.message)
        raise SystemExit(1) from error
    except Exception as error:
        import traceback

        traceback.print_exc()
        end_failed_start(startup, error, MESSAGE_UNEXPECTED.format(error=error))
        raise SystemExit(1) from error
    finally:
        startup.close()


def run_with_menu_bar(args: argparse.Namespace, startup: Startup) -> int:
    from librephotos.macos_app import MainThread, end_process
    from librephotos.quit_signals import quit_on_signal

    main_thread = MainThread()
    startup.main_thread = main_thread
    exit_code = [0]

    def work() -> None:
        try:
            run_app(args, startup)
        except SystemExit as stop:
            exit_code[0] = stop.code if isinstance(stop.code, int) else 1
        finally:
            start_again_if_asked(startup)
            main_thread.finish()

    quit_on_signal(startup.quit)
    threading.Thread(target=work, name="librephotos").start()
    main_thread.serve()
    end_process(exit_code[0])
    return exit_code[0]


def start_again_if_asked(startup: Startup) -> None:
    if not startup.start_again or startup.handed_over or startup.launch is None:
        return
    if standalone_executable() is None:
        return
    from librephotos import updater

    print("LibrePhotos was opened again while it stopped; starting it", flush=True)
    if not updater.start_again(program_folder(), startup.launch):
        _release_job()


def login_item_home() -> Path:
    return Path(os.path.expanduser("~"))


def login_item_where(launch: Launch | None) -> list[str]:
    if launch is None:
        return []
    where = installation.where_options(launch.argv, launch.cwd, SUBCOMMANDS)
    found: list[str] = []
    if where.data_dir:
        found += ["--data-dir", where.data_dir]
    if where.photos:
        found += ["--photos", where.photos]
    return found


def place_of_mac_app(launch: Launch) -> self_install.Place:
    return self_install.Place(
        program=program_folder(),
        home=login_item_home(),
        data_dir=relaunched_data_dir(launch.argv, launch.cwd),
        arguments=tuple(arg for arg in launch.argv if arg != self_install.COMMAND),
    )


def is_mac_app() -> bool:
    return release_layout.current().is_bundle and standalone_executable() is not None


def handed_over(args: argparse.Namespace, launch: Launch) -> bool:
    from librephotos.macos_app import launched_by_launch_services

    if not is_mac_app() or args.no_browser:
        return False
    place = place_of_mac_app(launch)
    if self_install.is_installed(place.program, place.home):
        return False
    if not launched_by_launch_services(launch.environ):
        return False
    step = self_install.offer(place)
    print(f"{place.program} is not installed: {step.value}", flush=True)
    if step is self_install.Step.FAILED:
        raise SystemExit(1)
    return step is not self_install.Step.RUN_HERE


def install_mac_app(launch: Launch) -> int:
    if not is_mac_app():
        print("install is for the Mac app", flush=True)
        return 2
    place = dataclasses.replace(place_of_mac_app(launch), ask=self_install.always_yes)
    if self_install.is_installed(place.program, place.home):
        print(f"LibrePhotos is already installed in {place.program}", flush=True)
        return 0
    step = self_install.offer(place)
    if step is self_install.Step.RUN_HERE:
        print("LibrePhotos is still open. Quit it first.", flush=True)
    return 0 if step is self_install.Step.OPEN_INSTALLED else 1


def autostart(launch: Launch | None) -> Autostart | None:
    from librephotos import linux_desktop
    from librephotos.autostart import LinuxAutostart, MacAutostart, WindowsAutostart

    executable = standalone_executable()
    if executable is None:
        return None
    where = tuple(login_item_where(launch))
    layout = release_layout.current()
    if layout.is_bundle:
        if not self_install.is_installed(program_folder(), login_item_home()):
            return None
        return MacAutostart(program_folder(), login_item_home(), where)
    if layout.is_linux:
        return LinuxAutostart(Path(executable), linux_desktop.autostart_entry(), where)
    return WindowsAutostart(Path(executable), where)


def offer_desktop_app(startup: Startup) -> None:
    from django.utils import timezone

    from api.runtime import desktop_app
    from librephotos import file_manager, ways_to_open
    from librephotos.autostart import ShownAutostart

    starts = autostart(startup.launch)
    desktop_app.register(
        desktop_app.DesktopApp(
            platform=PLATFORMS[sys.platform],
            quit=startup.quit,
            is_closing=lambda: startup.closing,
            opens_with=lambda: ways_to_open.best(
                program_folder() if standalone_executable() is not None else None
            ),
            started_at=timezone.now(),
            autostart=starts and ShownAutostart(starts, startup.refresh_tray),
            show_files=lambda paths: file_manager.show_files(
                paths, startup.main_thread
            ),
        )
    )


def start_with_linux(state: str, launch: Launch) -> int:
    starts = autostart(launch)
    if starts is None:
        print("Opening LibrePhotos at login is for the installed app", flush=True)
        return 2
    if state != "status":
        starts.set(state == "on")
    print("on" if starts.is_on() else "off", flush=True)
    return 0


def app_menu(state: str) -> int:
    from librephotos import linux_desktop

    executable = standalone_executable()
    if sys.platform != "linux" or executable is None:
        print("The app menu entry is for the Linux app", flush=True)
        return 2
    if state == "off":
        linux_desktop.remove_from_menu(Path(executable))
        return 0
    icons = Path(install_root(), "frontend_build", "icons")
    entry = linux_desktop.add_to_menu(
        Path(executable), icons, str(Text("installer.about"))
    )
    print(f"LibrePhotos is in the app menu ({entry})", flush=True)
    return 0


def start_at_login(state: str, launch: Launch) -> int:
    if release_layout.current().is_linux:
        return start_with_linux(state, launch)
    from librephotos import login_item

    home = login_item_home()
    if not is_mac_app():
        print("Opening LibrePhotos at login is for the installed Mac app", flush=True)
        return 2
    if state == "on" and not self_install.is_installed(program_folder(), home):
        print("Move LibrePhotos Server into Applications first", flush=True)
        return 1
    if state == "on":
        path = login_item.enable(program_folder(), home, login_item_where(launch))
        print(f"LibrePhotos opens when you log in ({path})", flush=True)
    elif state == "off":
        login_item.disable(home)
        print("LibrePhotos no longer opens when you log in", flush=True)
    else:
        print("on" if login_item.is_enabled(home) else "off", flush=True)
    return 0


# Also at import, not only from the entry script: this module is imported in
# every process of the binary, whatever multiprocessing does with __main__, and
# the handles have to be in order before Django is imported. It does nothing
# from source or on other platforms, and every step of it is safe to repeat.
bootstrap_process()
