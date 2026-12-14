from __future__ import annotations

import os
import sys
import time
from collections.abc import Sequence
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from librephotos.macos_app import MainThread


def show_files(paths: Sequence[str], main_thread: MainThread | None = None) -> None:
    if sys.platform == "darwin":
        if main_thread is None:
            _select_in_finder(paths)
        else:
            main_thread.call(lambda: _select_in_finder(paths))
    elif sys.platform == "win32":
        _select_in_explorer(paths)
    elif sys.platform == "linux":
        from librephotos import linux_desktop

        linux_desktop.show_files(paths)
    else:
        raise OSError(f"There is no file manager to ask on {sys.platform}")


def _select_in_finder(paths: Sequence[str]) -> None:
    import AppKit
    import Foundation

    urls = [
        Foundation.NSURL.fileURLWithPath_isDirectory_(path, False) for path in paths
    ]
    AppKit.NSWorkspace.sharedWorkspace().activateFileViewerSelectingURLs_(urls)


if sys.platform == "win32":
    import ctypes
    from ctypes import wintypes

    COINIT_APARTMENTTHREADED = 0x2
    ANY_PROCESS = 0xFFFFFFFF
    ATTEMPTS = 3
    AGAIN_SECONDS = 0.5

    class _MouseInput(ctypes.Structure):
        _fields_ = [
            ("dx", wintypes.LONG),
            ("dy", wintypes.LONG),
            ("data", wintypes.DWORD),
            ("flags", wintypes.DWORD),
            ("time", wintypes.DWORD),
            ("extra", ctypes.c_void_p),
        ]

    class _Input(ctypes.Structure):
        _fields_ = [("type", wintypes.DWORD), ("mouse", _MouseInput)]

    def _let_explorer_come_to_the_front() -> None:
        user32 = ctypes.WinDLL("user32")
        no_movement = _Input()
        user32.SendInput(1, ctypes.byref(no_movement), ctypes.sizeof(_Input))
        user32.AllowSetForegroundWindow(wintypes.DWORD(ANY_PROCESS))

    def _parse(path: str) -> ctypes.c_void_p:
        item = ctypes.c_void_p()
        ctypes.OleDLL("shell32").SHParseDisplayName(
            *(ctypes.c_wchar_p(path), None, ctypes.byref(item), 0, None)
        )
        return item

    def _open_folder(
        folder: ctypes.c_void_p, items: ctypes.Array[ctypes.c_void_p]
    ) -> None:
        _let_explorer_come_to_the_front()
        ctypes.OleDLL("shell32").SHOpenFolderAndSelectItems(
            folder, len(items), items, 0
        )

    def _open_folder_again_if_needed(
        folder: ctypes.c_void_p, items: ctypes.Array[ctypes.c_void_p]
    ) -> None:
        for attempts_left in reversed(range(ATTEMPTS)):
            try:
                _open_folder(folder, items)
                return
            except OSError:
                if not attempts_left:
                    raise
                time.sleep(AGAIN_SECONDS)

    def _select_in_explorer(paths: Sequence[str]) -> None:
        ole32 = ctypes.WinDLL("ole32")
        last_id = ctypes.WinDLL("shell32").ILFindLastID
        last_id.restype = ctypes.c_void_p
        files = [os.path.normpath(path) for path in paths]
        parsed: list[ctypes.c_void_p] = []
        ole32.CoInitializeEx(None, COINIT_APARTMENTTHREADED)
        try:
            for path in (os.path.dirname(files[0]), *files):
                parsed.append(_parse(path))
            folder, *items = parsed
            _open_folder_again_if_needed(
                folder, (ctypes.c_void_p * len(items))(*map(last_id, items))
            )
        finally:
            for item in parsed:
                ole32.CoTaskMemFree(item)
            ole32.CoUninitialize()
