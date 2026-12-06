import ctypes
import sys

GENERIC_READ = 0x80000000
SHARE_READ_AND_DELETE = 0x1 | 0x4
OPEN_EXISTING = 3
ERROR_SHARING_VIOLATION = 32


def being_written(path: str) -> bool:
    if sys.platform != "win32":
        return False
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    create = kernel.CreateFileW
    create.restype = ctypes.c_void_p
    handle = create(
        *(ctypes.c_wchar_p(path), ctypes.c_uint32(GENERIC_READ)),
        *(ctypes.c_uint32(SHARE_READ_AND_DELETE), None),
        *(ctypes.c_uint32(OPEN_EXISTING), ctypes.c_uint32(0), None),
    )
    if handle in (None, ctypes.c_void_p(-1).value):
        return ctypes.get_last_error() == ERROR_SHARING_VIOLATION
    kernel.CloseHandle(ctypes.c_void_p(handle))
    return False
