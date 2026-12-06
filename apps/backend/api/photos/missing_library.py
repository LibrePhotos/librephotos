from __future__ import annotations

import os
from typing import NamedTuple

from api.directory_watcher.other_drives import OtherDrives
from api.models import User
from api.photos.library_drives import library_drives


class LibraryProblem(NamedTuple):
    code: str
    message: str


def missing_library(user: User, for_admin: bool) -> LibraryProblem | None:
    folder = user.scan_directory.strip()
    if not folder:
        return LibraryProblem(
            "no_library_folder",
            "Choose the folder with your photos first."
            if for_admin
            else "No folder with your photos is set up yet. Ask your administrator"
            " to choose one.",
        )
    if os.path.exists(user.scan_directory):
        other = OtherDrives(user).hold(folder)
        return _another_drive(_way_out(for_admin)) if other else None
    drives = library_drives(user)
    away = None if drives is None else drives.away(folder)
    if away is not None and away.connected:
        return _another_drive()
    if away is not None:
        return LibraryProblem(
            "drive_not_connected",
            "The drive with your photos is not connected. Plug it in and try again.",
        )
    return LibraryProblem(
        "folder_missing",
        f"The folder {folder} was not found. Put it back or connect its disk. Or"
        " choose another folder in the Admin area under Users."
        if for_admin
        else "The folder with your photos was not found. Ask your administrator to"
        " look at it.",
    )


def _another_drive(way_out: str = "") -> LibraryProblem:
    return LibraryProblem(
        "another_drive",
        "This looks like another drive, not the one with your photos. Plug in the"
        f" drive with your photos and try again.{way_out}",
    )


def _way_out(for_admin: bool) -> str:
    return " If it is the right one, " + (
        "set the Missing photos limit in the Admin area to 100% for one scan."
        if for_admin
        else "ask your administrator."
    )
