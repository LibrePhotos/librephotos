from __future__ import annotations

import datetime
import enum
import logging
import os
import shutil
import sys
from collections.abc import Callable, MutableMapping, Sequence
from dataclasses import dataclass
from pathlib import Path

from api.runtime.binaries import ToolFailedError, ToolMissingError, run_tool
from librephotos import instance_lock, login_item, macos_app, release_layout, updater
from librephotos.app_texts import Text
from librephotos.installation import release_version

logger = logging.getLogger(__name__)

LAYOUT = release_layout.MACOS_ARM64
COMMAND = "install"
JUST_INSTALLED_ENV = "LIBREPHOTOS_JUST_INSTALLED"
APPLICATIONS = Path("/Applications")
VOLUMES = Path("/Volumes")
DISK_IMAGE = VOLUMES / release_layout.APP_NAME
STAGING_SUFFIX = "-installing"
DITTO = "/usr/bin/ditto"
CODESIGN = "/usr/bin/codesign"
OPEN = "/usr/bin/open"
XATTR = "/usr/bin/xattr"
QUARANTINE = "com.apple.quarantine"
COPY_TIMEOUT_SECONDS = 900.0
CHECK_TIMEOUT_SECONDS = 300.0
OPEN_TIMEOUT_SECONDS = 60.0

ASK_TITLE = Text("install.ask.title")
ASK_TEXT = Text("install.ask.text")
ASK_YES = Text("install.ask.yes")
ASK_ONCE = Text("install.ask.once")
REPLACE_TITLE = Text("install.replace.title")
REPLACE_TEXT = Text("install.replace.text")
REPLACE_YES = Text("install.replace.yes")
WORKING_TITLE = Text("install.working.title")
WORKING_TEXT = Text("install.working.text")
CLOSE_FIRST = Text("install.close_first")
FAILED = Text("install.failed")


class Step(enum.Enum):
    INSTALL = "install"
    REPLACE = "replace"
    OPEN_INSTALLED = "open_installed"
    CLOSE_FIRST = "close_first"
    RUN_HERE = "run_here"
    CANCELLED = "cancelled"
    FAILED = "failed"


def tell(message: Text) -> None:
    logger.error("%s", message)
    macos_app.alert(message.shown)


@dataclass(frozen=True)
class Question:
    title: Text
    text: Text
    yes: Text
    no: Text

    def ask(self, program: Path) -> bool:
        icon = program / "Contents" / "Resources" / "LibrePhotos.icns"
        return macos_app.ask(
            self.title.shown,
            self.text.shown,
            self.yes.shown,
            self.no.shown,
            str(icon),
        )


def always_yes(question: Question, program: Path) -> bool:
    return True


@dataclass(frozen=True)
class Place:
    program: Path
    home: Path
    data_dir: str
    arguments: tuple[str, ...] = ()
    ask: Callable[[Question, Path], bool] = Question.ask

    @property
    def folders(self) -> tuple[Path, Path]:
        return APPLICATIONS, self.home / "Applications"


def on_read_only_volume(path: Path) -> bool:
    if sys.platform == "win32":
        return False
    try:
        return bool(os.statvfs(path).f_flag & os.ST_RDONLY)
    except OSError:
        return False


def is_installed(program: Path, home: Path) -> bool:
    if program.parent in (APPLICATIONS, home / "Applications"):
        return True
    if program.is_relative_to(home / "Downloads"):
        return False
    return not on_read_only_volume(program)


def just_installed(environ: MutableMapping[str, str]) -> bool:
    return environ.pop(JUST_INSTALLED_ENV, None) is not None


def version_of(app: Path) -> str:
    return release_version(LAYOUT.binary_folder(app))


def numbers(version: str) -> tuple[int, ...]:
    return tuple(int(part) for part in version.split(".") if part.isdigit())


def newest_installed(folders: Sequence[Path]) -> Path | None:
    found = [
        app
        for app in (folder / release_layout.APP_BUNDLE for folder in folders)
        if LAYOUT.launcher(app).is_file() and LAYOUT.binary(app).is_file()
    ]
    return max(found, key=lambda app: numbers(version_of(app)), default=None)


def target_app(place: Place, installed: Path | None) -> Path:
    if installed is not None and os.access(installed.parent, os.W_OK):
        return installed
    shared, own = place.folders
    folder = shared if os.access(shared, os.W_OK) else own
    return folder / release_layout.APP_BUNDLE


def next_step(own_version: str, installed_version: str | None, in_use: bool) -> Step:
    if installed_version is None:
        return Step.RUN_HERE if in_use else Step.INSTALL
    if numbers(installed_version) >= numbers(own_version):
        return Step.OPEN_INSTALLED
    return Step.CLOSE_FIRST if in_use else Step.REPLACE


def copy_checked(program: Path, staged: Path) -> None:
    shutil.rmtree(staged, ignore_errors=True)
    staged.parent.mkdir(parents=True, exist_ok=True)
    run_tool(DITTO, [str(program), str(staged)], timeout=COPY_TIMEOUT_SECONDS)
    run_tool(XATTR, ["-dr", QUARANTINE, str(staged)], timeout=CHECK_TIMEOUT_SECONDS)
    run_tool(
        CODESIGN,
        ["--verify", "--deep", "--strict", str(staged)],
        timeout=CHECK_TIMEOUT_SECONDS,
    )


def swap_in(staged: Path, target: Path) -> None:
    if not os.path.lexists(target):
        os.rename(staged, target)
        return
    stamp = datetime.datetime.now().strftime("%Y%m%d%H%M%S")
    plan = updater.plan_swap(target, staged, stamp)
    updater.apply_swap(plan, print)
    updater.remove_superseded(plan, print)


def put_in_place(program: Path, target: Path) -> None:
    staged = target.with_name(target.name + STAGING_SUFFIX)
    try:
        copy_checked(program, staged)
        swap_in(staged, target)
    finally:
        shutil.rmtree(staged, ignore_errors=True)


def open_arguments(app: Path, arguments: Sequence[str]) -> list[str]:
    command = ["-n", "-a", str(app), "--env", f"{JUST_INSTALLED_ENV}=1"]
    return [*command, "--args", *arguments] if arguments else command


def disk_image_of(program: Path) -> Path | None:
    if program.is_relative_to(VOLUMES):
        image = VOLUMES / program.relative_to(VOLUMES).parts[0]
    else:
        image = DISK_IMAGE
    holds_the_app = (image / release_layout.APP_BUNDLE).is_dir()
    return image if holds_the_app and on_read_only_volume(image) else None


def open_installed(app: Path, place: Place) -> None:
    login_item.follow(app, place.home)
    run_tool(OPEN, open_arguments(app, place.arguments), timeout=OPEN_TIMEOUT_SECONDS)
    image = disk_image_of(place.program)
    if image is not None:
        macos_app.eject_after_exit(image)


def question_for(step: Step, old: str, new: str) -> Question:
    if step is Step.INSTALL:
        return Question(ASK_TITLE, ASK_TEXT, ASK_YES, ASK_ONCE)
    text = REPLACE_TEXT.format(old=old, new=new)
    return Question(REPLACE_TITLE, text, REPLACE_YES, macos_app.CANCEL_BUTTON)


def _in_use(lock: instance_lock.InstanceLock | None, installed: Path | None) -> bool:
    if lock is None:
        return True
    return installed is not None and bool(updater.processes_in(installed))


def _install(place: Place, installed: Path | None) -> Path:
    macos_app.notify(WORKING_TITLE.shown, WORKING_TEXT.shown)
    target = target_app(place, installed)
    put_in_place(place.program, target)
    return target


def _choose(place: Place) -> tuple[Step, Path | None]:
    installed = newest_installed(place.folders)
    old = version_of(installed) if installed is not None else None
    new = version_of(place.program)
    try:
        lock = instance_lock.acquire(place.data_dir)
    except OSError as error:
        logger.warning("Could not lock %s: %s", place.data_dir, error)
        return Step.RUN_HERE, installed
    try:
        step = next_step(new, old, _in_use(lock, installed))
        if step not in (Step.INSTALL, Step.REPLACE):
            return step, installed
        if place.ask(question_for(step, old or "", new), place.program):
            return Step.OPEN_INSTALLED, _install(place, installed)
        return (Step.RUN_HERE if step is Step.INSTALL else Step.CANCELLED), installed
    finally:
        if lock is not None:
            lock.release()


def offer(place: Place) -> Step:
    try:
        step, app = _choose(place)
        if step is Step.OPEN_INSTALLED and app is not None:
            open_installed(app, place)
    except (OSError, ToolFailedError, ToolMissingError) as error:
        tell(FAILED.format(error=error))
        return Step.FAILED
    if step is Step.CLOSE_FIRST:
        tell(CLOSE_FIRST)
    return step
