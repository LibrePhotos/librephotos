import contextlib
import errno
import filecmp
import os
import shutil
import uuid
from collections.abc import Callable


def place(source: str, dest: str) -> bool:
    if not os.path.islink(source):
        try:
            os.link(source, dest)
        except FileExistsError:
            return False
        except OSError as error:
            if error.errno == errno.EXDEV:
                raise
        else:
            return True
    return _reserve_and_replace(source, dest)


class NotHeldError(Exception):
    pass


def move_without_replacing(
    source: str,
    dest: str,
    staging: str | None = None,
    held: Callable[[], bool] | None = None,
) -> None:
    try:
        placed = place(source, dest)
    except OSError as error:
        if error.errno != errno.EXDEV or staging is None:
            raise
        placed = _place_copy(source, dest, staging)
    if not placed:
        raise FileExistsError(errno.EEXIST, os.strerror(errno.EEXIST), dest)
    if held is not None and not held():
        _undo_place(source, dest)
        raise NotHeldError(dest)
    drop_source(source, dest)


def drop_source(source: str, dest: str) -> None:
    if not os.path.lexists(source) or not os.path.lexists(dest):
        return
    try:
        os.unlink(source)
    except OSError:
        if os.path.lexists(source):
            with contextlib.suppress(OSError):
                os.remove(dest)
        raise


def _undo_place(source: str, dest: str) -> None:
    if os.path.lexists(source) and same_file(source, dest):
        with contextlib.suppress(OSError):
            os.remove(dest)


def same_file(first: str, second: str) -> bool:
    try:
        if os.path.samefile(first, second):
            return True
        return os.path.getsize(first) == os.path.getsize(second) and filecmp.cmp(
            first, second, shallow=False
        )
    except OSError:
        return False


def stage_beside(source: str, folder: str, prefix: str = ".upload-") -> str:
    temporary = os.path.join(folder, f"{prefix}{uuid.uuid4().hex}.part")
    stage_at(source, temporary)
    return temporary


def stage_at(source: str, temporary: str) -> None:
    try:
        shutil.copyfile(source, temporary)
        with open(temporary, "r+b") as handle:
            os.fsync(handle.fileno())
    except BaseException:
        discard(temporary)
        raise


def discard(path: str) -> None:
    try:
        os.remove(path)
    except FileNotFoundError:
        pass


def _place_copy(source: str, dest: str, staging: str) -> bool:
    stage_at(source, staging)
    try:
        return place(staging, dest)
    finally:
        with contextlib.suppress(OSError):
            discard(staging)


def _reserve_and_replace(source: str, dest: str) -> bool:
    try:
        open(dest, "xb").close()
    except FileExistsError:
        return False
    try:
        os.replace(source, dest)
    except OSError:
        if os.path.lexists(source):
            with contextlib.suppress(OSError):
                os.remove(dest)
        raise
    return True
