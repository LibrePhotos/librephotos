"""Keep a scan of an unmounted library from flagging every photo missing (#2195).

When a library's mount is gone but its mount point is still there (a Docker
bind mount whose host folder is missing, a dropped NFS/SMB share, an unplugged
disk), the scan directory reads as empty. The missing-file check would then
detach every file, and "Remove missing photos" delete the whole library.

Two checks: the scan directory must be readable, and not empty while the user
has photos in it; and the missing-file check changes nothing when more than
``SCAN_MISSING_MAX_FRACTION`` of the photos (and more than
``MISSING_PHOTOS_FLOOR``) would lose all their files. An admin sets the
fraction to 1 to let a user who really removed their library clear it.

A file whose own path is gone but whose exact copy is on disk (#2417) is not
missing, so its photo does not count towards that fraction
(``api.photos.files.missing_files``).

A further library folder (#123) that fails the first check is left out of the
scan, and the files in it are not checked for missing (``unavailable_folders``):
a second disk that is unplugged does not stop the scan of the rest.
"""

import logging
import math
import os

from constance import config as site_config

from api.models import Photo, User
from api.photos.paths import folder_path_q, library_folder_paths

logger = logging.getLogger(__name__)

# Below this many photos losing all their files, the fraction is not checked:
# a small library, or a few deleted folders, is cleaned up as before.
MISSING_PHOTOS_FLOOR = 100

_NOTHING_CHANGED = "Nothing was changed. Is the library mounted?"
_LIMIT_OFF = (
    "If you removed these files on purpose, ask an administrator to set the"
    " missing photos limit in Site settings to 100%, scan again, and set it back."
)


def _limit() -> float:
    return float(site_config.SCAN_MISSING_MAX_FRACTION)


def missing_photos_limit_off() -> bool:
    return _limit() >= 1.0


def library_root_problem(
    user: User, root: str, label: str = "The scan directory"
) -> str | None:
    """Why ``root`` does not look like ``user``'s mounted library, or None.

    It must exist, be a directory that can be listed, and not be empty while
    the user has photos in it (unless the limit is off). ``label`` names the
    root in the answer: the scan directory, or one of the further library
    folders (#123).
    """
    if not os.path.exists(root):
        return f"{label} {root} does not exist. {_NOTHING_CHANGED}"
    if not os.path.isdir(root):
        return f"{label} {root} is not a directory. {_NOTHING_CHANGED}"
    try:
        with os.scandir(root) as entries:
            empty = next(entries, None) is None
    except OSError as error:
        reason = error.strerror or type(error).__name__
        return f"{label} {root} cannot be read ({reason}). {_NOTHING_CHANGED}"
    if not empty or missing_photos_limit_off():
        return None
    photos_in_root = (
        Photo.objects.owned_by(user).filter(folder_path_q("main_file__path", root))
    ).count()
    if not photos_in_root:
        return None
    return (
        f"{label} {root} is empty, but {photos_in_root:,} of your"
        f" photos are in it. {_NOTHING_CHANGED} {_LIMIT_OFF}"
    )


def unavailable_folders(user: User) -> list[str]:
    """The further library folders of ``user`` that look unmounted (#123)."""
    return [
        folder
        for folder in library_folder_paths(user)
        if library_root_problem(user, folder, "The library folder") is not None
    ]


def too_many_missing(would_lose_all: int, photos_with_files: int) -> str | None:
    """Why detaching would remove too much of the library, or None.

    ``would_lose_all`` photos would be left with no file out of
    ``photos_with_files`` that have one now.
    """
    if would_lose_all <= MISSING_PHOTOS_FLOOR:
        return None
    if would_lose_all <= _limit() * photos_with_files:
        return None
    percent = min(100, math.ceil(100 * would_lose_all / photos_with_files))
    return (
        f"{would_lose_all:,} of {photos_with_files:,} photos would be marked"
        f" missing. {_NOTHING_CHANGED} If you removed these files on purpose, ask"
        f" an administrator to set the missing photos limit in Site settings to"
        f" {percent}% or more and scan again."
    )
