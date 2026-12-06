from __future__ import annotations

import ctypes
import sys
from functools import cache


@cache
def _glibc() -> ctypes.CDLL | None:
    if sys.platform != "linux":
        return None
    try:
        process = ctypes.CDLL(None)
    except OSError:
        return None
    if not hasattr(process, "malloc_trim"):
        return None
    return process


def release_free_memory() -> bool:
    glibc = _glibc()
    if glibc is None:
        return False
    glibc.malloc_trim(0)
    return True
