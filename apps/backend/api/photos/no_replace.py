import contextlib
import errno
import filecmp
import logging
import os
import shutil
import stat
import uuid
from collections.abc import Callable, Mapping

logger = logging.getLogger(__name__)

COPY_CHUNK = 16 * 1024 * 1024
STAGED_PREFIX = ".upload-"
STAGED_SUFFIX = ".part"

_CANNOT_LINK = frozenset(
    {errno.EPERM, errno.EOPNOTSUPP, errno.ENOTSUP, errno.EMLINK, errno.ENOSYS}
)
_CANNOT_LINK_WINDOWS = frozenset({1, 5, 50, 87, 1142})
_IS_WINDOWS = os.name == "nt"


def cannot_link(error: OSError) -> bool:
    if isinstance(error, FileNotFoundError | FileExistsError | NotADirectoryError):
        return False
    winerror: int | None = getattr(error, "winerror", None)
    if winerror is not None:
        return winerror in _CANNOT_LINK_WINDOWS
    return isinstance(error, PermissionError) or error.errno in _CANNOT_LINK


Noted = Callable[[str, os.stat_result], None]


def place(source: str, dest: str, noted: Noted | None = None) -> bool:
    if not os.path.islink(source):
        try:
            os.link(source, dest)
        except FileExistsError:
            return False
        except OSError as error:
            if not cannot_link(error):
                raise
        else:
            return True
    return _reserve_and_replace(source, dest, noted)


class NotHeldError(Exception):
    pass


def move_without_replacing(
    source: str,
    dest: str,
    staging: str | None = None,
    held: Callable[[], bool] | None = None,
    noted: Noted | None = None,
) -> None:
    try:
        placed = place(source, dest, noted)
    except OSError as error:
        if error.errno != errno.EXDEV or staging is None:
            raise
        placed = _place_copy(source, dest, staging, held, noted)
    if not placed:
        raise FileExistsError(errno.EEXIST, os.strerror(errno.EEXIST), dest)
    if held is not None and not held():
        _undo_place(source, dest)
        raise NotHeldError(dest)
    sync_folder(os.path.dirname(dest))
    drop_source(source, dest)


def sync_folder(folder: str) -> None:
    if _IS_WINDOWS:
        return
    try:
        handle = os.open(folder, os.O_RDONLY)
    except OSError:
        return
    try:
        os.fsync(handle)
    except OSError:
        logger.debug("the folder %s cannot be fsynced", folder)
    finally:
        os.close(handle)


def drop_source(source: str, dest: str) -> None:
    if not os.path.lexists(source) or not os.path.lexists(dest):
        return
    try:
        _unlink_read_only(source, dest)
    except OSError:
        if os.path.lexists(source):
            _remove_second_name(source, dest)
        raise


def _unlink_read_only(source: str, dest: str) -> None:
    try:
        os.unlink(source)
    except PermissionError:
        if not _IS_WINDOWS or os.access(source, os.W_OK):
            raise
        mode = os.stat(source).st_mode
        os.chmod(source, mode | stat.S_IWRITE)
        try:
            os.unlink(source)
        except OSError:
            with contextlib.suppress(OSError):
                os.chmod(source, mode)
            raise
        os.chmod(dest, mode)


def _remove_second_name(source: str, dest: str) -> None:
    try:
        mode = os.stat(source).st_mode
    except OSError:
        return
    try:
        if _IS_WINDOWS and not os.access(dest, os.W_OK):
            os.chmod(dest, mode | stat.S_IWRITE)
        os.remove(dest)
    except OSError:
        logger.warning("could not remove the second name of a file left at its source")
    finally:
        with contextlib.suppress(OSError):
            os.chmod(source, mode)


def _undo_place(source: str, dest: str) -> None:
    if os.path.lexists(source) and same_file(source, dest):
        with contextlib.suppress(OSError):
            os.remove(dest)


def same_file(first: str, second: str, held: Callable[[], bool] | None = None) -> bool:
    try:
        if os.path.samefile(first, second):
            return True
        if os.path.getsize(first) != os.path.getsize(second):
            return False
        if held is None:
            return filecmp.cmp(first, second, shallow=False)
        return _same_bytes(first, second, held)
    except OSError:
        return False


def _same_bytes(first: str, second: str, held: Callable[[], bool]) -> bool:
    with open(first, "rb") as one, open(second, "rb") as other:
        while chunk := one.read(COPY_CHUNK):
            if not held():
                raise NotHeldError(second)
            if chunk != other.read(len(chunk)):
                return False
    return True


def stage_beside(source: str, folder: str, prefix: str = STAGED_PREFIX) -> str:
    temporary = os.path.join(folder, f"{prefix}{uuid.uuid4().hex}{STAGED_SUFFIX}")
    stage_at(source, temporary)
    return temporary


def stage_at(
    source: str, temporary: str, held: Callable[[], bool] | None = None
) -> None:
    try:
        _copy_bytes(source, temporary, held)
        _copy_times_and_mode(source, temporary)
    except BaseException:
        discard(temporary)
        raise


def _copy_bytes(source: str, temporary: str, held: Callable[[], bool] | None) -> None:
    if held is None:
        shutil.copyfile(source, temporary)
    else:
        _copy_holding(source, temporary, held)
    with open(temporary, "r+b") as handle:
        os.fsync(handle.fileno())


def _copy_holding(source: str, temporary: str, held: Callable[[], bool]) -> None:
    with open(source, "rb") as reader, open(temporary, "xb") as writer:
        while chunk := reader.read(COPY_CHUNK):
            if not held():
                raise NotHeldError(temporary)
            writer.write(chunk)


def _copy_times_and_mode(source: str, temporary: str) -> None:
    status = os.stat(source)
    os.chmod(temporary, stat.S_IMODE(status.st_mode) | stat.S_IWRITE)
    os.utime(temporary, ns=(status.st_atime_ns, status.st_mtime_ns))


def discard(path: str) -> None:
    try:
        os.remove(path)
    except FileNotFoundError:
        pass


def _place_copy(
    source: str,
    dest: str,
    staging: str,
    held: Callable[[], bool] | None,
    noted: Noted | None,
) -> bool:
    stage_at(source, staging, held)
    placed = False
    try:
        placed = place(staging, dest, noted)
    finally:
        _drop_staging(source, staging, placed)
    if placed:
        with contextlib.suppress(OSError):
            shutil.copymode(source, dest)
    return placed


def _drop_staging(source: str, staging: str, placed: bool) -> None:
    if not placed and not os.path.lexists(source):
        logger.warning("kept %s: it is the only copy of the file", staging)
        return
    with contextlib.suppress(OSError):
        discard(staging)


def _reserve_and_replace(source: str, dest: str, noted: Noted | None) -> bool:
    try:
        open(dest, "xb").close()
    except FileExistsError:
        return False
    try:
        if noted is not None:
            noted(dest, os.stat(dest))
        os.replace(source, dest)
    except Exception:
        if os.path.lexists(source) or _is_empty(dest):
            with contextlib.suppress(OSError):
                os.remove(dest)
        raise
    return True


def placeholder_identity(path: str, status: os.stat_result) -> dict[str, object]:
    return {
        "path": path,
        "dev": status.st_dev,
        "ino": status.st_ino,
        "mtime_ns": status.st_mtime_ns,
    }


def is_our_placeholder(path: str, identity: Mapping[str, object] | None) -> bool:
    if identity is None or identity.get("path") != path:
        return False
    try:
        status = os.stat(path)
    except OSError:
        return False
    return status.st_size == 0 and placeholder_identity(path, status) == dict(identity)


def _is_empty(path: str) -> bool:
    try:
        return os.path.isfile(path) and os.path.getsize(path) == 0
    except OSError:
        return False
