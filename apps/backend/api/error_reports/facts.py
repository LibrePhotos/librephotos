from __future__ import annotations

import functools
import os
import platform
import re
import sys
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path

from django.conf import settings
from django.core.management import get_commands
from django.db import connection

type Json = None | bool | int | float | str | list[Json] | dict[str, Json]

DEV = "dev"
SHORT_SHA = 10
CHECKOUT_DEPTH = 3
SHELL = "shell"
WEB = "web"
WORKER = "worker"
OTHER = "other"
UNKNOWN = "unknown"

INSTALL_NAMES = {
    "docker": "docker",
    "windows": "windows-app",
    "macos": "mac-app",
    "linux": "linux-app",
    "source": "source",
}
OS_TAGS = {"Linux": "linux", "Windows": "windows", "Darwin": "macos"}
ARCH_NAMES = {"amd64": "x86_64", "x64": "x86_64", "aarch64": "arm64"}
KERNEL_FLAVOURS = (("microsoft", "wsl2"), ("linuxkit", "linuxkit"))
WEB_PROGRAMS = ("web_server", "uvicorn", "asgi", "wsgi")
COMMAND_ROLES = {"run_workers": WORKER, "runserver": WEB}
SHELL_COMMANDS = frozenset({"shell", "dbshell"})
STANDALONE_COMMANDS = frozenset({"run", "manage", "service"})
TYPED_CODE_FILES = frozenset({"<string>", "<stdin>"})
APP_INSTALLS = frozenset({"windows-app", "mac-app", "linux-app"})

_TOKEN = re.compile(r"[a-z][a-z0-9_]{0,31}")
_HEX = re.compile(r"[0-9a-f]{7,40}")
_VERSION = re.compile(r"\d+(?:\.\d+){0,2}")


@dataclass(frozen=True)
class ServerFacts:
    install: str
    database: str
    role: str
    os_tag: str
    os_name: str
    os_version: str
    runtime: str
    runtime_version: str
    arch: str

    def tags(self) -> dict[str, Json]:
        tags: dict[str, Json] = {
            "install": self.install,
            "db": self.database,
            "role": self.role,
            "os": self.os_tag,
            "arch": self.arch,
        }
        if self.role in SHELL_COMMANDS:
            tags["origin"] = SHELL
        return tags

    def contexts(self) -> dict[str, Json]:
        return {
            "os": {"name": self.os_name, "version": self.os_version},
            "runtime": {"name": self.runtime, "version": self.runtime_version},
        }


def _token(value: str) -> str:
    match = _TOKEN.fullmatch(value.strip().lower())
    return match.group(0) if match else UNKNOWN


def install_name(install_type: str) -> str:
    return INSTALL_NAMES.get(install_type, UNKNOWN)


def database_name(vendor: str) -> str:
    return _token(vendor)


def arch_name(machine: str) -> str:
    machine = machine.strip().lower()
    return _token(ARCH_NAMES.get(machine, machine))


def kernel_version(release: str) -> str:
    match = _VERSION.match(release)
    version = match.group(0) if match else UNKNOWN
    flavour = next(
        (shown for marker, shown in KERNEL_FLAVOURS if marker in release.lower()), ""
    )
    return f"{version}-{flavour}" if flavour else version


def operating_system(
    system: str, release: str, windows_version: str, mac_version: str
) -> tuple[str, str]:
    if system == "Darwin":
        return "macOS", _version_or_unknown(mac_version)
    if system == "Windows":
        return "Windows", _version_or_unknown(windows_version)
    return (system if system in OS_TAGS else UNKNOWN), kernel_version(release)


def _version_or_unknown(value: str) -> str:
    match = _VERSION.match(value)
    return match.group(0) if match else UNKNOWN


def _next_word(words: Sequence[str]) -> str:
    return next((word for word in words if not word.startswith("-")), "")


def _command_role(command: str, commands: Mapping[str, object]) -> str | None:
    if command in COMMAND_ROLES:
        return COMMAND_ROLES[command]
    return command if command in commands else None


def _standalone_role(words: Sequence[str], index: int) -> str:
    subcommand = words[index]
    rest = words[index + 1 :]
    if subcommand == "service":
        return _token(_next_word(rest)) if _next_word(rest) else OTHER
    if subcommand == "manage":
        return COMMAND_ROLES.get(_next_word(rest), _token(_next_word(rest)))
    return WEB


def process_role(
    argv: Sequence[str], commands: Mapping[str, object], *, app: bool
) -> str:
    program = os.path.basename(argv[0]).lower() if argv else ""
    if any(name in program for name in WEB_PROGRAMS):
        return WEB
    words = list(argv[1:])
    for index, word in enumerate(words):
        if app and word in STANDALONE_COMMANDS:
            return _standalone_role(words, index)
        role = None if word.startswith("-") else _command_role(word, commands)
        if role is not None:
            return role
    return WEB if app else OTHER


def _frames(value: Json) -> list[Mapping[str, Json]]:
    stack = value.get("stacktrace") if isinstance(value, dict) else None
    frames = stack.get("frames") if isinstance(stack, dict) else None
    found = frames if isinstance(frames, list) else []
    return [frame for frame in found if isinstance(frame, dict)]


def typed_in_shell(event: Mapping[str, Json]) -> bool:
    exception = event.get("exception")
    values = exception.get("values") if isinstance(exception, dict) else None
    for value in values if isinstance(values, list) else []:
        frames = _frames(value)
        if not frames:
            continue
        outermost = frames[0]
        spawned = any(
            str(frame.get("module") or "").startswith("multiprocessing")
            for frame in frames
        )
        if (
            outermost.get("filename") in TYPED_CODE_FILES
            and outermost.get("module") == "__main__"
            and not spawned
        ):
            return True
    return False


def _git_dir(start: Path) -> Path | None:
    for folder in (start, *start.parents[:CHECKOUT_DEPTH]):
        candidate = folder / ".git"
        if candidate.is_dir():
            return candidate
        if candidate.is_file():
            pointer = candidate.read_text(encoding="utf-8").strip()
            if pointer.startswith("gitdir:"):
                return (folder / pointer.removeprefix("gitdir:").strip()).resolve()
    return None


def _packed_ref(common: Path, ref: str) -> str:
    packed = common / "packed-refs"
    if not packed.is_file():
        return ""
    for line in packed.read_text(encoding="utf-8").splitlines():
        sha, _, name = line.partition(" ")
        if name == ref:
            return sha
    return ""


def checkout_commit(start: Path) -> str:
    git = _git_dir(start)
    if git is None:
        return ""
    try:
        head = (git / "HEAD").read_text(encoding="utf-8").strip()
        if not head.startswith("ref:"):
            return head
        ref = head.removeprefix("ref:").strip()
        common_file = git / "commondir"
        common = (
            (git / common_file.read_text(encoding="utf-8").strip()).resolve()
            if common_file.is_file()
            else git
        )
        for folder in (git, common):
            loose = folder / ref
            if loose.is_file():
                return loose.read_text(encoding="utf-8").strip()
        return _packed_ref(common, ref)
    except OSError:
        return ""


def build_release(image_tag: str, commit: str) -> str:
    tag = image_tag.strip()
    if tag and tag != DEV:
        return tag
    sha = commit.strip().lower()
    return f"{DEV}+{sha[:SHORT_SHA]}" if _HEX.fullmatch(sha) else DEV


@functools.cache
def release() -> str:
    commit = settings.GIT_HASH.strip()
    if not commit and settings.IMAGE_TAG.strip() in ("", DEV):
        commit = checkout_commit(Path(settings.BASE_DIR))
    return build_release(settings.IMAGE_TAG, commit)


@functools.cache
def server_facts() -> ServerFacts:
    install = install_name(settings.INSTALL_TYPE)
    system = platform.system()
    os_name, os_version = operating_system(
        system, platform.release(), platform.version(), platform.mac_ver()[0]
    )
    return ServerFacts(
        install=install,
        database=database_name(connection.vendor),
        role=process_role(sys.argv, get_commands(), app=install in APP_INSTALLS),
        os_tag=OS_TAGS.get(system, UNKNOWN),
        os_name=os_name,
        os_version=os_version,
        runtime=platform.python_implementation(),
        runtime_version=platform.python_version(),
        arch=arch_name(platform.machine()),
    )
