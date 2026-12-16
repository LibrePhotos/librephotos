from __future__ import annotations

import os
import plistlib
import subprocess
from collections.abc import Mapping, Sequence
from pathlib import Path

from librephotos import release_layout

LABEL = release_layout.BUNDLE_ID
LAUNCHCTL = "/bin/launchctl"
OPEN = "/usr/bin/open"
LAUNCHCTL_TIMEOUT_SECONDS = 30
START_ARGUMENTS = ("run", "--no-browser")


def agent_path(home: Path) -> Path:
    return home / "Library" / "LaunchAgents" / f"{LABEL}.plist"


def agent(app: Path, where: Sequence[str] = ()) -> dict[str, object]:
    return {
        "Label": LABEL,
        "ProgramArguments": [
            OPEN,
            "-g",
            "-a",
            str(app),
            "--args",
            *where,
            *START_ARGUMENTS,
        ],
        "RunAtLoad": True,
        "LimitLoadToSessionType": "Aqua",
        "ProcessType": "Interactive",
        "AssociatedBundleIdentifiers": [release_layout.BUNDLE_ID],
    }


def is_enabled(home: Path) -> bool:
    return agent_path(home).is_file()


def _write(path: Path, content: Mapping[str, object]) -> None:
    partial = path.with_name(path.name + ".partial")
    with open(partial, "wb") as handle:
        plistlib.dump(content, handle)
    partial.replace(path)


def enable(app: Path, home: Path, where: Sequence[str] = ()) -> Path:
    path = agent_path(home)
    path.parent.mkdir(parents=True, exist_ok=True)
    _write(path, agent(app, where))
    return path


def follow(app: Path, home: Path) -> bool:
    path = agent_path(home)
    try:
        with open(path, "rb") as handle:
            written = plistlib.load(handle)
        arguments = list(written["ProgramArguments"])
        place = arguments.index("-a") + 1
        moved = arguments[place] != str(app)
        arguments[place] = str(app)
    except OSError, ValueError, KeyError, IndexError, TypeError:
        return False
    if moved:
        _write(path, {**written, "ProgramArguments": arguments})
    return moved


def disable(home: Path) -> bool:
    path = agent_path(home)
    if not path.exists():
        return False
    try:
        subprocess.run(
            [LAUNCHCTL, "bootout", f"gui/{os.getuid()}/{LABEL}"],
            capture_output=True,
            check=False,
            timeout=LAUNCHCTL_TIMEOUT_SECONDS,
        )
    except subprocess.SubprocessError as error:
        raise TimeoutError("launchctl did not answer") from error
    path.unlink(missing_ok=True)
    return True
