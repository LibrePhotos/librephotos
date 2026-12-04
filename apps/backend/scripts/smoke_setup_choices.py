from __future__ import annotations

import argparse
import ctypes
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from build_installer import build, find_iscc
from smoke_installer import (
    autostart_value,
    check,
    desktop_shortcut,
    install_dir,
    installed_program,
    run_setup,
    shortcut,
    shortcut_comment,
    start_menu_shortcut,
    uninstall_value,
)
from smoke_standalone import EXECUTABLE, step, wait_until

from librephotos.app_texts import catalog, languages
from librephotos.autostart import RUN_KEY, VALUE_NAME, run_command
from librephotos.installation import SETUP_SWITCHES

VERSIONS = ("98.0.0", "98.0.1")
STAND_IN = "where.exe"
UNINSTALL_TIMEOUT_SECONDS = 120.0
PAGE_TIMEOUT_SECONDS = 120.0
KEYEVENTF_KEYUP = 2
VK_RETURN = 0x0D
VK_MENU = 0x12


def stand_in_build(work: Path, version: str) -> Path:
    program = work / version / "librephotos"
    program.mkdir(parents=True)
    shutil.copyfile(shutil.which(STAND_IN) or STAND_IN, program / EXECUTABLE)
    (program / "build_info.json").write_text(
        json.dumps({"version": version}), encoding="utf-8"
    )
    return program


def write_autostart(command: str) -> None:
    if sys.platform != "win32":
        return
    import winreg

    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as key:
        winreg.SetValueEx(key, VALUE_NAME, 0, winreg.REG_SZ, command)


def make_shortcut(path: Path, target: str) -> None:
    script = (
        f"$s = (New-Object -ComObject WScript.Shell).CreateShortcut('{path}');"
        f" $s.TargetPath = '{target}'; $s.Save()"
    )
    subprocess.run(
        ["powershell", "-NoProfile", "-NonInteractive", "-Command", script], check=True
    )


def starts_this_program(path: Path) -> None:
    target, _ = shortcut(path)
    check(
        os.path.normcase(target)
        == os.path.normcase(str(installed_program() / EXECUTABLE)),
        f"{path} starts {target}",
    )


def own_autostart(*where: str) -> str:
    return run_command(installed_program() / EXECUTABLE, where)


def check_state(desktop: bool, autostart: str | None) -> None:
    check(start_menu_shortcut().is_file(), "LibrePhotos is not in the Start menu")
    starts_this_program(start_menu_shortcut())
    check(
        desktop_shortcut().exists() == desktop,
        f"a LibrePhotos icon on the desktop: {not desktop}, expected {desktop}",
    )
    if desktop:
        starts_this_program(desktop_shortcut())
    found = autostart_value()
    check(found == autostart, f"starts with the computer: {found!r}, not {autostart!r}")


def uninstall() -> None:
    subprocess.run(
        [str(install_dir() / "unins000.exe"), *SETUP_SWITCHES[:3]], check=False
    )
    wait_until(
        lambda: uninstall_value("DisplayName") is None and not install_dir().exists(),
        UNINSTALL_TIMEOUT_SECONDS,
        "the uninstaller to finish",
    )
    check(not start_menu_shortcut().exists(), "the Start menu entry is left")
    check(not desktop_shortcut().exists(), "the icon on the desktop is left")
    check(autostart_value() is None, "LibrePhotos still starts with the computer")


def check_first_installation(setup: Path, logs: Path) -> None:
    step("a first installation puts an icon on the desktop and starts nothing")
    run_setup(setup, logs / "first.log")
    check_state(desktop=True, autostart=None)


def check_removed_icon_stays_away(setup: Path, logs: Path) -> None:
    step("an icon the user deleted does not come back, and autostart stays on")
    desktop_shortcut().unlink()
    write_autostart(own_autostart("--data-dir", "D:\\My Photos"))
    run_setup(setup, logs / "upgrade.log", "/DATADIR=D:\\My Photos")
    check_state(desktop=False, autostart=own_autostart("--data-dir", "D:\\My Photos"))
    step("removing LibrePhotos also removes the entry its menu made")
    uninstall()


def check_kept_icon_stays(setup: Path, logs: Path) -> None:
    step("an update keeps an icon that is there and turns nothing on")
    run_setup(setup, logs / "again.log")
    run_setup(setup, logs / "again-upgrade.log")
    check_state(desktop=True, autostart=None)
    uninstall()


def check_asked_for(setup: Path, logs: Path) -> None:
    step("/TASKS decides, on a first installation and on an update")
    run_setup(setup, logs / "none.log", "/TASKS=")
    check_state(desktop=False, autostart=None)
    run_setup(setup, logs / "both.log", "/TASKS=desktopicon,autostart")
    check_state(desktop=True, autostart=own_autostart())
    run_setup(setup, logs / "neither.log", "/TASKS=")
    check(autostart_value() is None, "/TASKS= did not turn autostart off")
    uninstall()


def check_after_a_zip_copy(setup: Path, logs: Path) -> None:
    step("the icon and the autostart of an unzipped copy start the installed one")
    make_shortcut(desktop_shortcut(), "C:\\Windows\\System32\\where.exe")
    write_autostart('"C:\\LibrePhotos-app\\librephotos\\librephotos.exe" run')
    run_setup(setup, logs / "zip.log")
    check_state(desktop=True, autostart=own_autostart())
    uninstall()


def check_languages(setup: Path, logs: Path) -> None:
    for language in languages():
        step(f"Setup in {language}")
        run_setup(setup, logs / f"{language}.log", f"/LANG={language}")
        comment = shortcut_comment(start_menu_shortcut())
        expected = catalog(language)["installer.about"]
        check(comment == expected, f"the description is {comment!r}, not {expected!r}")
        uninstall()


def press(key: int, alt: bool = False) -> None:
    if sys.platform != "win32":
        return
    user32 = ctypes.windll.user32
    if alt:
        user32.keybd_event(VK_MENU, 0, 0, 0)
    user32.keybd_event(key, 0, 0, 0)
    user32.keybd_event(key, 0, KEYEVENTF_KEYUP, 0)
    if alt:
        user32.keybd_event(VK_MENU, 0, KEYEVENTF_KEYUP, 0)


def photograph(setup: Path, language: str, folder: Path, name: str) -> None:
    from PIL import ImageGrab

    step(f"photographing the pages of Setup in {language} ({name})")
    process = subprocess.Popen([str(setup), f"/LANG={language}", "/SP-"])
    time.sleep(15)
    ImageGrab.grab().save(folder / f"{name}-{language}-1.png")
    press(VK_RETURN)
    wait_until(
        lambda: uninstall_value("DisplayName") is not None,
        PAGE_TIMEOUT_SECONDS,
        "Setup to install",
    )
    time.sleep(10)
    ImageGrab.grab().save(folder / f"{name}-{language}-2.png")
    press(VK_RETURN)
    process.wait(PAGE_TIMEOUT_SECONDS)


def photograph_pages(setups: list[Path], folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    for language in languages():
        photograph(setups[0], language, folder, "first")
        check_state(desktop=True, autostart=None)
        photograph(setups[1], language, folder, "update")
        check_state(desktop=True, autostart=None)
        uninstall()


def run(work: Path, iscc: Path, screenshots: Path | None) -> None:
    logs = work / "logs"
    logs.mkdir(parents=True)
    setups = [
        build(stand_in_build(work, version), work, version, "zip", iscc)[0]
        for version in VERSIONS
    ]
    first, update = setups
    check_first_installation(first, logs)
    check_removed_icon_stays_away(update, logs)
    check_kept_icon_stays(update, logs)
    check_asked_for(first, logs)
    check_after_a_zip_copy(first, logs)
    check_languages(first, logs)
    if screenshots is not None:
        photograph_pages(setups, screenshots)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="What Setup does with the user's choices, on a stand-in for the"
        " program. It writes to the user profile: only for a throwaway machine."
    )
    parser.add_argument("--iscc", help="path of ISCC.exe")
    parser.add_argument("--work-dir", type=Path)
    parser.add_argument("--screenshots", type=Path, help="photograph Setup's pages")
    args = parser.parse_args()
    check(uninstall_value("DisplayName") is None, "LibrePhotos is installed here")
    work = args.work_dir or Path(tempfile.mkdtemp(prefix="librephotos-setup-"))
    run(work, find_iscc(args.iscc), args.screenshots)
    step("Setup keeps what the user chose")


if __name__ == "__main__":
    main()
