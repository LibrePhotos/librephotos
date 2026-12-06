from __future__ import annotations

import ctypes
import logging
import sys
import threading
import uuid
from collections.abc import Callable

logger = logging.getLogger(__name__)

DEVICE_HANDLE_FILTER = 1
QUERY_REMOVE = 2
REMOVE_PENDING = 4
REMOVE_COMPLETE = 5
CUSTOM_EVENT = 6
LONGEST_DEVICE_ID = 200
VOLUME_LOCK = uuid.UUID("50708874-c9af-11d1-8fef-00a0c9a06d32").bytes_le


class _FilterTarget(ctypes.Union):
    _fields_ = [
        ("handle", ctypes.c_void_p),
        ("instance", ctypes.c_uint16 * LONGEST_DEVICE_ID),
    ]


class _Filter(ctypes.Structure):
    _fields_ = [
        ("size", ctypes.c_uint32),
        ("flags", ctypes.c_uint32),
        ("kind", ctypes.c_uint32),
        ("reserved", ctypes.c_uint32),
        ("target", _FilterTarget),
    ]


class _EventData(ctypes.Structure):
    _fields_ = [
        ("kind", ctypes.c_uint32),
        ("reserved", ctypes.c_uint32),
        ("event", ctypes.c_ubyte * 16),
    ]


def asks_for_the_drive(action: int, event: bytes) -> bool:
    if action == CUSTOM_EVENT:
        return event == VOLUME_LOCK
    return action in (QUERY_REMOVE, REMOVE_PENDING, REMOVE_COMPLETE)


class EjectNotice:
    def __init__(self, handle: int, let_go: Callable[[], None]) -> None:
        self._let_go = let_go
        self._registration = ctypes.c_void_p()
        if sys.platform != "win32":
            raise OSError("only Windows asks programs to let go of a drive")
        self._library: ctypes.CDLL = ctypes.WinDLL("cfgmgr32")
        self._callback = ctypes.WINFUNCTYPE(
            *(ctypes.c_uint32, ctypes.c_void_p, ctypes.c_void_p),
            *(ctypes.c_uint32, ctypes.POINTER(_EventData), ctypes.c_uint32),
        )(self._told)
        wanted = _Filter(size=ctypes.sizeof(_Filter), kind=DEVICE_HANDLE_FILTER)
        wanted.target.handle = handle
        failed = self._library.CM_Register_Notification(
            *(ctypes.byref(wanted), None, self._callback),
            ctypes.byref(self._registration),
        )
        if failed:
            raise OSError(f"Windows refused the notice for a drive ({failed})")

    def _told(
        self,
        registration: int,
        context: int,
        action: int,
        data: ctypes._Pointer[_EventData],
        size: int,
    ) -> int:
        event = bytes(data.contents.event) if action == CUSTOM_EVENT else b""
        if asks_for_the_drive(action, event):
            try:
                self._let_go()
            except Exception:
                logger.exception("Could not let go of a drive")
        return 0

    def end(self) -> None:
        threading.Thread(target=self._unregister, daemon=True).start()

    def _unregister(self) -> None:
        self._library.CM_Unregister_Notification(self._registration)
