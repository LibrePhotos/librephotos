from __future__ import annotations

import ctypes
import sys
import time
import uuid
from collections.abc import Iterator
from contextlib import contextmanager, suppress
from ctypes import wintypes

from librephotos.windows_owner import (
    CANCELED,
    DEVICE_NOT_PRESENT,
    ERROR_LOGON_FAILURE,
    ERROR_SUCCESS,
)

assert sys.platform == "win32"

FIRST_BUILD_WITH_A_WINDOW = 22000
ANSWER_SECONDS = 120.0
POLL_SECONDS = 0.1
CAPTION = "LibrePhotos"

VERIFIER_CLASS = "Windows.Security.Credentials.UI.UserConsentVerifier"
IID_VERIFIER = "af4f3f91-564c-4ddc-b8b5-973447627c65"
IID_VERIFIER_INTEROP = "39e050c3-4e74-441a-8dc0-b81104df949c"
IID_ASYNC_RESULT = "fd596ffd-2318-558f-9dbe-d21df43764a5"
IID_ASYNC_INFO = "00000036-0000-0000-c000-000000000046"

RELEASE = 2
QUERY_INTERFACE = 0
CHECK_AVAILABILITY = 6
REQUEST_VERIFICATION = 7
REQUEST_VERIFICATION_FOR_WINDOW = 6
ASYNC_STATUS = 7
ASYNC_CANCEL = 9
ASYNC_GET_RESULTS = 8
ASYNC_STARTED = 0
ASYNC_COMPLETED = 1
ASYNC_CANCELED = 2

RO_INIT_MULTITHREADED = 1
ERROR_CANCELLED = 1223
ERROR_INSUFFICIENT_BUFFER = 122
CREDUIWIN_ENUMERATE_CURRENT_USER = 0x200
CRED_PACK_PROTECTED_CREDENTIALS = 0x1
LOGON32_LOGON_INTERACTIVE = 2
LOGON32_PROVIDER_DEFAULT = 0
TOKEN_QUERY = 0x8
TOKEN_USER = 1
NAME_SAM_COMPATIBLE = 2
NAME_ROOM = 514
PASSWORD_ROOM = 514

Pointer = ctypes.c_void_p

user32 = ctypes.WinDLL("user32", use_last_error=True)
credui = ctypes.WinDLL("credui", use_last_error=True)
advapi32 = ctypes.WinDLL("advapi32", use_last_error=True)
secur32 = ctypes.WinDLL("secur32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
ole32 = ctypes.WinDLL("ole32", use_last_error=True)
combase = ctypes.OleDLL("combase")


class CredentialPromptInfo(ctypes.Structure):
    _fields_ = [
        ("cbSize", wintypes.DWORD),
        ("hwndParent", wintypes.HWND),
        ("pszMessageText", wintypes.LPCWSTR),
        ("pszCaptionText", wintypes.LPCWSTR),
        ("hbmBanner", wintypes.HBITMAP),
    ]


user32.GetForegroundWindow.argtypes = []
user32.GetForegroundWindow.restype = wintypes.HWND
user32.GetShellWindow.argtypes = []
user32.GetShellWindow.restype = wintypes.HWND
user32.IsWindowEnabled.argtypes = [wintypes.HWND]
user32.IsWindowEnabled.restype = wintypes.BOOL
user32.EnableWindow.argtypes = [wintypes.HWND, wintypes.BOOL]
user32.EnableWindow.restype = wintypes.BOOL
credui.CredUIPromptForWindowsCredentialsW.argtypes = [
    ctypes.POINTER(CredentialPromptInfo),
    wintypes.DWORD,
    ctypes.POINTER(wintypes.ULONG),
    Pointer,
    wintypes.ULONG,
    ctypes.POINTER(Pointer),
    ctypes.POINTER(wintypes.ULONG),
    Pointer,
    wintypes.DWORD,
]
credui.CredUIPromptForWindowsCredentialsW.restype = wintypes.DWORD
credui.CredPackAuthenticationBufferW.argtypes = [
    wintypes.DWORD,
    wintypes.LPCWSTR,
    wintypes.LPCWSTR,
    Pointer,
    ctypes.POINTER(wintypes.DWORD),
]
credui.CredPackAuthenticationBufferW.restype = wintypes.BOOL
credui.CredUnPackAuthenticationBufferW.argtypes = [
    wintypes.DWORD,
    Pointer,
    wintypes.DWORD,
    Pointer,
    ctypes.POINTER(wintypes.DWORD),
    Pointer,
    ctypes.POINTER(wintypes.DWORD),
    Pointer,
    ctypes.POINTER(wintypes.DWORD),
]
credui.CredUnPackAuthenticationBufferW.restype = wintypes.BOOL
advapi32.LogonUserW.argtypes = [
    wintypes.LPCWSTR,
    wintypes.LPCWSTR,
    Pointer,
    wintypes.DWORD,
    wintypes.DWORD,
    ctypes.POINTER(wintypes.HANDLE),
]
advapi32.LogonUserW.restype = wintypes.BOOL
advapi32.OpenProcessToken.argtypes = [
    wintypes.HANDLE,
    wintypes.DWORD,
    ctypes.POINTER(wintypes.HANDLE),
]
advapi32.OpenProcessToken.restype = wintypes.BOOL
advapi32.GetTokenInformation.argtypes = [
    wintypes.HANDLE,
    ctypes.c_int,
    Pointer,
    wintypes.DWORD,
    ctypes.POINTER(wintypes.DWORD),
]
advapi32.GetTokenInformation.restype = wintypes.BOOL
advapi32.EqualSid.argtypes = [Pointer, Pointer]
advapi32.EqualSid.restype = wintypes.BOOL
secur32.GetUserNameExW.argtypes = [
    ctypes.c_int,
    wintypes.LPWSTR,
    ctypes.POINTER(wintypes.ULONG),
]
secur32.GetUserNameExW.restype = wintypes.BOOLEAN
kernel32.GetCurrentProcess.restype = wintypes.HANDLE
kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
ole32.CoTaskMemFree.argtypes = [Pointer]
ole32.CoTaskMemFree.restype = None
combase.RoInitialize.argtypes = [ctypes.c_int]
combase.RoUninitialize.argtypes = []
combase.RoUninitialize.restype = None
combase.WindowsCreateString.argtypes = [
    wintypes.LPCWSTR,
    ctypes.c_uint32,
    ctypes.POINTER(Pointer),
]
combase.WindowsDeleteString.argtypes = [Pointer]
combase.RoGetActivationFactory.argtypes = [Pointer, Pointer, ctypes.POINTER(Pointer)]


def _guid(text: str) -> ctypes.Array[ctypes.c_char]:
    return ctypes.create_string_buffer(uuid.UUID(text).bytes_le, 16)


def _call(this: Pointer, index: int, *arguments: object, types: list[type]) -> None:
    table = ctypes.cast(this, ctypes.POINTER(ctypes.POINTER(Pointer))).contents
    prototype = ctypes.WINFUNCTYPE(ctypes.HRESULT, Pointer, *types)
    prototype(table[index])(this, *arguments)


def _release(this: Pointer) -> None:
    if not this:
        return
    table = ctypes.cast(this, ctypes.POINTER(ctypes.POINTER(Pointer))).contents
    ctypes.WINFUNCTYPE(wintypes.ULONG, Pointer)(table[RELEASE])(this)


@contextmanager
def _string(text: str) -> Iterator[Pointer]:
    made = Pointer()
    units = len(text.encode("utf-16-le")) // 2
    combase.WindowsCreateString(text, units, ctypes.byref(made))
    try:
        yield made
    finally:
        combase.WindowsDeleteString(made)


@contextmanager
def _verifier(iid: str) -> Iterator[Pointer]:
    factory = Pointer()
    with _string(VERIFIER_CLASS) as name:
        combase.RoGetActivationFactory(name, _guid(iid), ctypes.byref(factory))
    try:
        yield factory
    finally:
        _release(factory)


def _finish(operation: Pointer, patience: float) -> int | None:
    info = Pointer()
    _call(
        operation,
        QUERY_INTERFACE,
        _guid(IID_ASYNC_INFO),
        ctypes.byref(info),
        types=[Pointer, ctypes.POINTER(Pointer)],
    )
    try:
        status = ctypes.c_int(ASYNC_STARTED)
        deadline = time.monotonic() + patience
        while True:
            _call(
                info,
                ASYNC_STATUS,
                ctypes.byref(status),
                types=[ctypes.POINTER(ctypes.c_int)],
            )
            if status.value != ASYNC_STARTED:
                break
            if time.monotonic() >= deadline:
                _call(info, ASYNC_CANCEL, types=[])
                return None
            time.sleep(POLL_SECONDS)
    finally:
        _release(info)
    if status.value == ASYNC_CANCELED:
        return None
    if status.value != ASYNC_COMPLETED:
        raise OSError("Windows Hello ended with an error")
    result = ctypes.c_int(-1)
    _call(
        operation,
        ASYNC_GET_RESULTS,
        ctypes.byref(result),
        types=[ctypes.POINTER(ctypes.c_int)],
    )
    return result.value


@contextmanager
def _apartment() -> Iterator[None]:
    combase.RoInitialize(RO_INIT_MULTITHREADED)
    try:
        yield
    finally:
        combase.RoUninitialize()


_lent: list[wintypes.HWND] = []


def _window() -> wintypes.HWND:
    window = user32.GetForegroundWindow() or user32.GetShellWindow()
    _lent[:] = [window] if user32.IsWindowEnabled(window) else []
    return window


def give_window_back() -> None:
    for window in _lent:
        user32.EnableWindow(window, True)


def _check_availability() -> int:
    operation = Pointer()
    with _verifier(IID_VERIFIER) as verifier:
        _call(
            verifier,
            CHECK_AVAILABILITY,
            ctypes.byref(operation),
            types=[ctypes.POINTER(Pointer)],
        )
    try:
        available = _finish(operation, ANSWER_SECONDS)
    finally:
        _release(operation)
    if available is None:
        raise OSError("Windows Hello did not say whether it is ready")
    return available


def _request_in_front_of(message: str, window: wintypes.HWND) -> Pointer:
    operation = Pointer()
    with _verifier(IID_VERIFIER_INTEROP) as verifier, _string(message) as text:
        _call(
            verifier,
            REQUEST_VERIFICATION_FOR_WINDOW,
            window,
            text,
            _guid(IID_ASYNC_RESULT),
            ctypes.byref(operation),
            types=[wintypes.HWND, Pointer, Pointer, ctypes.POINTER(Pointer)],
        )
    return operation


def _request_anywhere(message: str) -> Pointer:
    operation = Pointer()
    with _verifier(IID_VERIFIER) as verifier, _string(message) as text:
        _call(
            verifier,
            REQUEST_VERIFICATION,
            text,
            ctypes.byref(operation),
            types=[Pointer, ctypes.POINTER(Pointer)],
        )
    return operation


def _answer_of(operation: Pointer) -> int:
    try:
        answer = _finish(operation, ANSWER_SECONDS)
    finally:
        _release(operation)
    return CANCELED if answer is None else answer


def _own_name() -> str:
    size = wintypes.ULONG(NAME_ROOM)
    name = ctypes.create_unicode_buffer(NAME_ROOM)
    if not secur32.GetUserNameExW(NAME_SAM_COMPATIBLE, name, ctypes.byref(size)):
        raise ctypes.WinError(ctypes.get_last_error())
    return name.value


def _pack(name: str) -> ctypes.Array[ctypes.c_char]:
    size = wintypes.DWORD()
    credui.CredPackAuthenticationBufferW(0, name, "", None, ctypes.byref(size))
    if ctypes.get_last_error() != ERROR_INSUFFICIENT_BUFFER:
        raise ctypes.WinError(ctypes.get_last_error())
    packed = ctypes.create_string_buffer(size.value)
    if not credui.CredPackAuthenticationBufferW(
        0, name, "", packed, ctypes.byref(size)
    ):
        raise ctypes.WinError(ctypes.get_last_error())
    return packed


def _user_of(token: wintypes.HANDLE) -> ctypes.Array[ctypes.c_char]:
    size = wintypes.DWORD()
    advapi32.GetTokenInformation(token, TOKEN_USER, None, 0, ctypes.byref(size))
    user = ctypes.create_string_buffer(size.value)
    if not advapi32.GetTokenInformation(
        token, TOKEN_USER, user, size, ctypes.byref(size)
    ):
        raise ctypes.WinError(ctypes.get_last_error())
    return user


def _is_own_user(token: wintypes.HANDLE) -> bool:
    own = wintypes.HANDLE()
    if not advapi32.OpenProcessToken(
        kernel32.GetCurrentProcess(), TOKEN_QUERY, ctypes.byref(own)
    ):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        users = [_user_of(token), _user_of(own)]
    finally:
        kernel32.CloseHandle(own)
    sids = [ctypes.cast(user, ctypes.POINTER(Pointer)).contents for user in users]
    return bool(advapi32.EqualSid(*sids))


class TypedPassword:
    def __init__(self, packed: Pointer, size: int) -> None:
        self._name = ctypes.create_unicode_buffer(NAME_ROOM)
        self._password = ctypes.create_unicode_buffer(PASSWORD_ROOM)
        domain = ctypes.create_unicode_buffer(NAME_ROOM)
        lengths = [
            wintypes.DWORD(room) for room in (NAME_ROOM, NAME_ROOM, PASSWORD_ROOM)
        ]
        if not credui.CredUnPackAuthenticationBufferW(
            CRED_PACK_PROTECTED_CREDENTIALS,
            packed,
            size,
            self._name,
            ctypes.byref(lengths[0]),
            domain,
            ctypes.byref(lengths[1]),
            self._password,
            ctypes.byref(lengths[2]),
        ):
            self.wipe()
            raise ctypes.WinError(ctypes.get_last_error())
        head, separator, tail = self._name.value.partition("\\")
        self._user = tail if separator else head
        self._domain = domain.value or (head if separator else None)
        self.is_blank = self._password[0] == "\0"

    def check(self) -> int:
        token = wintypes.HANDLE()
        if not advapi32.LogonUserW(
            self._user,
            self._domain,
            self._password,
            LOGON32_LOGON_INTERACTIVE,
            LOGON32_PROVIDER_DEFAULT,
            ctypes.byref(token),
        ):
            return ctypes.get_last_error() or ERROR_LOGON_FAILURE
        try:
            return ERROR_SUCCESS if _is_own_user(token) else ERROR_LOGON_FAILURE
        finally:
            kernel32.CloseHandle(token)

    def wipe(self) -> None:
        ctypes.memset(self._password, 0, ctypes.sizeof(self._password))


class Prompts:
    def hello_availability(self) -> int:
        try:
            with _apartment():
                return _check_availability()
        except OSError:
            return DEVICE_NOT_PRESENT

    def ask_hello(self, message: str) -> int:
        with _apartment():
            if sys.getwindowsversion().build >= FIRST_BUILD_WITH_A_WINDOW:
                with suppress(OSError):
                    return _answer_of(_request_in_front_of(message, _window()))
            return _answer_of(_request_anywhere(message))

    def ask_password(self, message: str, last_error: int) -> TypedPassword | None:
        prefilled = _pack(_own_name())
        info = CredentialPromptInfo(
            ctypes.sizeof(CredentialPromptInfo), _window(), message, CAPTION, None
        )
        package = wintypes.ULONG()
        typed = Pointer()
        size = wintypes.ULONG()
        answer = credui.CredUIPromptForWindowsCredentialsW(
            ctypes.byref(info),
            last_error,
            ctypes.byref(package),
            prefilled,
            len(prefilled),
            ctypes.byref(typed),
            ctypes.byref(size),
            None,
            CREDUIWIN_ENUMERATE_CURRENT_USER,
        )
        if answer == ERROR_CANCELLED:
            return None
        if answer != ERROR_SUCCESS:
            raise ctypes.WinError(answer)
        try:
            return TypedPassword(typed, size.value)
        finally:
            ctypes.memset(typed, 0, size.value)
            ole32.CoTaskMemFree(typed)
