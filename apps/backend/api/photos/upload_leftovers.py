import logging
import os
import stat
import time
from collections import defaultdict

from api.models.file import File
from api.models.user import User
from api.photos.no_replace import STAGED_PREFIX, STAGED_SUFFIX
from api.photos.upload_copies import UPLOAD_DEVICE
from chunked_upload.constants import COMPLETE
from chunked_upload.models import ChunkedUpload

logger = logging.getLogger(__name__)

LEFTOVERS_SWEEP_FUNC = "api.photos.upload_leftovers.remove_upload_leftovers"
LEFTOVER_AGE_SECONDS = 6 * 60 * 60


def remove_upload_leftovers() -> int:
    removed = 0
    for folder, owners in _upload_folders():
        removed += _sweep_folder(folder, owners)
    if removed:
        logger.info("Removed %s leftover upload files", removed)
    return removed


def _upload_folders() -> list[tuple[str, list[int]]]:
    folders: dict[str, str] = {}
    owners: dict[str, list[int]] = defaultdict(list)
    users = User.objects.only("pk", "scan_directory", "upload_directory")
    for user in users.order_by("pk"):
        if not (user.upload_directory or user.scan_directory):
            continue
        folder = os.path.join(user.upload_root(), UPLOAD_DEVICE)
        key = os.path.normcase(os.path.realpath(folder))
        folders.setdefault(key, folder)
        owners[key].append(user.pk)
    return [(folder, owners[key]) for key, folder in folders.items()]


def _sweep_folder(folder: str, owners: list[int]) -> int:
    cutoff = time.time() - LEFTOVER_AGE_SECONDS
    leftovers = _leftovers(folder, cutoff)
    if not leftovers or _completing(owners):
        return 0
    return sum(_remove(path, cutoff) for path in leftovers)


def _leftovers(folder: str, cutoff: float) -> list[str]:
    try:
        with os.scandir(folder) as entries:
            paths = [entry.path for entry in entries]
    except OSError:
        return []
    return [path for path in paths if _is_leftover(path, cutoff)]


def _completing(owners: list[int]) -> bool:
    return ChunkedUpload.objects.filter(user_id__in=owners, status=COMPLETE).exists()


def _is_leftover(path: str, cutoff: float) -> bool:
    try:
        status = os.lstat(path)
    except OSError:
        return False
    if not stat.S_ISREG(status.st_mode):
        return False
    if max(status.st_mtime, status.st_ctime) > cutoff:
        return False
    name = os.path.basename(path)
    if name.startswith(STAGED_PREFIX) and name.endswith(STAGED_SUFFIX):
        return True
    return (
        status.st_size == 0
        and not name.startswith(".")
        and not File.objects.filter(path=path).exists()
    )


def _remove(path: str, cutoff: float) -> bool:
    if not _is_leftover(path, cutoff):
        return False
    try:
        os.remove(path)
    except FileNotFoundError:
        return False
    except OSError as error:
        logger.warning("Could not remove a leftover upload file: %s", error.strerror)
        return False
    return True
