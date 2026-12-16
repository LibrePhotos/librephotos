from __future__ import annotations

import sys
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

from librephotos import linux_desktop, login_item

CURRENT_VERSION = "Software\\Microsoft\\Windows\\CurrentVersion"
RUN_KEY = f"{CURRENT_VERSION}\\Run"
APPROVED_KEY = f"{CURRENT_VERSION}\\Explorer\\StartupApproved\\Run"
VALUE_NAME = "LibrePhotos"


class Autostart(Protocol):
    def is_on(self) -> bool: ...

    def set(self, on: bool) -> None: ...


class StartupKeys(Protocol):
    def command(self) -> str | None: ...

    def approval(self) -> bytes | None: ...

    def write(self, command: str) -> None: ...

    def delete(self) -> None: ...


class RegistryKeys:
    def _read(self, key_name: str) -> str | bytes | None:
        if sys.platform != "win32":
            return None
        import winreg

        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_name) as key:
                value, _ = winreg.QueryValueEx(key, VALUE_NAME)
        except OSError:
            return None
        return value if isinstance(value, str | bytes) else None

    def command(self) -> str | None:
        value = self._read(RUN_KEY)
        return value if isinstance(value, str) else None

    def approval(self) -> bytes | None:
        value = self._read(APPROVED_KEY)
        return value if isinstance(value, bytes) else None

    def write(self, command: str) -> None:
        if sys.platform != "win32":
            return
        import winreg

        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as key:
            winreg.SetValueEx(key, VALUE_NAME, 0, winreg.REG_SZ, command)
        self._delete_from(APPROVED_KEY)

    def delete(self) -> None:
        self._delete_from(RUN_KEY)
        self._delete_from(APPROVED_KEY)

    def _delete_from(self, key_name: str) -> None:
        if sys.platform != "win32":
            return
        import winreg

        try:
            with winreg.OpenKey(
                winreg.HKEY_CURRENT_USER, key_name, 0, winreg.KEY_SET_VALUE
            ) as key:
                winreg.DeleteValue(key, VALUE_NAME)
        except FileNotFoundError:
            return


def _quoted(value: str) -> str:
    trailing = len(value) - len(value.rstrip("\\"))
    return f'"{value}{"\\" * trailing}"'


def run_command(executable: Path, where: Sequence[str]) -> str:
    arguments = [
        argument if argument.startswith("--") else _quoted(argument)
        for argument in where
    ]
    return " ".join(
        [f'"{executable}"', *arguments, *login_item.START_ARGUMENTS],
    )


@dataclass(frozen=True)
class WindowsAutostart:
    executable: Path
    where: tuple[str, ...] = ()
    keys: StartupKeys = RegistryKeys()

    def is_on(self) -> bool:
        command = self.keys.command()
        if command is None:
            return False
        ours = f'"{self.executable}"'.casefold()
        return command.casefold().startswith(ours) and not self._switched_off()

    def _switched_off(self) -> bool:
        approval = self.keys.approval()
        return approval is not None and int.from_bytes(approval[:1]) % 2 == 1

    def set(self, on: bool) -> None:
        if on:
            self.keys.write(run_command(self.executable, self.where))
        else:
            self.keys.delete()


@dataclass(frozen=True)
class MacAutostart:
    app: Path
    home: Path
    where: tuple[str, ...] = ()

    def is_on(self) -> bool:
        return login_item.is_enabled(self.home)

    def set(self, on: bool) -> None:
        if on:
            login_item.enable(self.app, self.home, self.where)
        else:
            login_item.disable(self.home)


@dataclass(frozen=True)
class LinuxAutostart:
    executable: Path
    entry: Path
    where: tuple[str, ...] = ()

    def is_on(self) -> bool:
        return linux_desktop.autostart_is_on(self.entry, self.executable)

    def set(self, on: bool) -> None:
        if on:
            command = [str(self.executable), *self.where, *login_item.START_ARGUMENTS]
            linux_desktop.write_autostart(self.entry, command)
        else:
            self.entry.unlink(missing_ok=True)


@dataclass(frozen=True)
class ShownAutostart:
    autostart: Autostart
    changed: Callable[[], None]

    def is_on(self) -> bool:
        return self.autostart.is_on()

    def set(self, on: bool) -> None:
        self.autostart.set(on)
        self.changed()
