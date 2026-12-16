from __future__ import annotations

import argparse
import contextlib
import functools
import json
import os
import plistlib
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
from collections.abc import Callable, Collection, Iterator, Sequence
from dataclasses import dataclass, field
from pathlib import Path

import psutil
import requests

SCRIPTS = Path(__file__).resolve().parent
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from build_standalone import sha256_of, write_checksums
from macos_bundle import (
    AD_HOC,
    Signing,
    make_dmg,
    sign_app,
    stamp,
    write_entitlements,
    zip_app,
)
from smoke_installer import (
    Feed,
    Instance,
    OtherProgram,
    QuietHandler,
    check,
    install_state,
    log_text,
    offer_release,
    port_taken,
    ready_at,
    restart,
    wait_prepared,
)
from smoke_standalone import (
    ADMIN_USERNAME,
    SAMPLE_NAMES,
    Api,
    App,
    Layout,
    SmokeError,
    app_environment,
    check_migrations,
    check_perceptual_hash,
    check_service,
    check_show_in_folder,
    describe,
    dump_logs,
    enabled_services,
    scan_samples,
    step,
    wait_until,
)

from api.runtime.sidecars import SERVICES
from librephotos import login_item, release_layout
from librephotos import self_install as self_installation
from librephotos.standalone import CONSOLE_LOG_NAME, PREVIOUS_CONSOLE_LOG_NAME
from librephotos.web_port import OTHER_PORTS

LAYOUT = release_layout.MACOS_ARM64
APPLICATIONS = Path("/Applications")
APP = APPLICATIONS / release_layout.APP_BUNDLE
VOLUME = Path("/Volumes") / release_layout.APP_NAME
ROLLBACK = APP.with_name(APP.name + "-old")
PORT = 8000
URL = f"http://127.0.0.1:{PORT}/"
VERSION = "98.0.0"
NEXT_VERSION = "98.0.1"
READY_TIMEOUT_SECONDS = 1500.0
EXIT_TIMEOUT_SECONDS = 120.0
ORPHAN_TIMEOUT_SECONDS = 90.0
FINISH_TIMEOUT_SECONDS = 600.0
UPDATE_TIMEOUT_SECONDS = 600.0
SERVICE_TIMEOUT_SECONDS = 180.0
FINDER_SECONDS = 3.0
WINDOW_SECONDS = 15.0
NORMAL_WINDOW_LAYER = 0
SCENARIOS = (
    "self-install",
    "fresh",
    "update",
    "autostart",
    "reopen",
    "window",
    "port",
    "failure",
    "quit",
    "uninstall",
    "cask",
)
OPENED_AGAIN = "LibrePhotos was opened again while it stopped"
CASK_TEMPLATE = SCRIPTS.parents[2] / "deploy" / "homebrew" / "librephotos-server.rb"
TAP = "librephotos/smoke"


def home() -> Path:
    return Path.home()


def data_folder() -> Path:
    return home() / "Library" / "Application Support" / "LibrePhotos"


def agent_path() -> Path:
    return login_item.agent_path(home())


def launcher(app: Path = APP) -> Path:
    return LAYOUT.launcher(app)


def binary(app: Path = APP) -> Path:
    return LAYOUT.binary(app)


def release_version(app: Path) -> str:
    info = json.loads(LAYOUT.build_info(app).read_text(encoding="utf-8"))
    return str(info.get("version") or "")


def run_tool(command: Sequence[str | Path], timeout: float = 600.0) -> str:
    printable = " ".join(str(part) for part in command)
    completed = subprocess.run(
        [str(part) for part in command],
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )
    output = completed.stdout + completed.stderr
    if completed.returncode != 0:
        raise SmokeError(f"{printable} exited with {completed.returncode}:\n{output}")
    return output


def codesign_verify(app: Path) -> None:
    run_tool(["codesign", "--verify", "--deep", "--strict", "--verbose=2", app])
    step(f"codesign --verify --deep --strict: {app} is valid")


@dataclass(frozen=True)
class InstalledLayout(Layout):
    @property
    def data(self) -> Path:
        return data_folder()

    @property
    def logs(self) -> Path:
        return data_folder() / "logs"

    @property
    def photos(self) -> Path:
        return home()

    @property
    def library(self) -> Path:
        return self.work / "library"

    @property
    def run_log(self) -> Path:
        return self.work / "logs" / "smoke-run.log"

    def create(self) -> None:
        for directory in (self.work / "logs", self.library):
            directory.mkdir(parents=True, exist_ok=True)


def from_app(process: psutil.Process, app: Path) -> bool:
    try:
        exe = process.exe()
    except psutil.Error:
        return False
    return os.path.realpath(exe) == os.path.realpath(binary(app))


def app_processes(app: Path = APP) -> list[psutil.Process]:
    return [process for process in psutil.process_iter() if from_app(process, app)]


def roots(app: Path = APP) -> list[psutil.Process]:
    found = app_processes(app)
    pids = {process.pid for process in found}
    result = []
    for process in found:
        try:
            if process.ppid() not in pids:
                result.append(process)
        except psutil.Error:
            continue
    return result


class OpenedApp(App):
    def running(self) -> bool:
        return bool(roots())

    def open(self, environment: dict[str, str] | None = None) -> None:
        command = ["/usr/bin/open", "-a", str(APP)]
        for key, value in (environment or {}).items():
            command += ["--env", f"{key}={value}"]
        step(f"opening {APP} the way Finder does: {' '.join(command)}")
        run_tool(command, timeout=60)
        wait_until(roots, 60, f"{APP.name} to start")


def send_quit_event() -> tuple[int, str]:
    script = (
        "with timeout of 60 seconds\n"
        f'tell application id "{release_layout.BUNDLE_ID}" to quit\n'
        "end timeout"
    )
    try:
        completed = subprocess.run(
            ["osascript", "-e", script],
            capture_output=True,
            text=True,
            timeout=90,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return 124, "osascript got no answer in 90 s"
    return completed.returncode, completed.stderr.strip()


@dataclass
class Context:
    work: Path
    dmg: Path
    screenshots: Path
    feed: Feed
    source: str
    layout: InstalledLayout = field(init=False)
    instance: Instance = field(init=False)
    app: OpenedApp = field(init=False)
    versioned_dmg: Path | None = None

    def __post_init__(self) -> None:
        self.layout = InstalledLayout(self.work)
        self.layout.create()
        environment = app_environment(os.environ, {})
        self.instance = Instance(self.layout, environment, PORT)
        self.app = OpenedApp([str(launcher())], self.layout, environment)

    @property
    def logs(self) -> Path:
        return self.work / "logs"


@contextlib.contextmanager
def serve(feed: Feed) -> Iterator[str]:
    handler = functools.partial(QuietHandler, directory=str(feed.root))
    server = OtherProgram(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}/releases/download"
    finally:
        server.shutdown()


@contextlib.contextmanager
def mounted(dmg: Path, mountpoint: Path) -> Iterator[Path]:
    mountpoint.mkdir(parents=True, exist_ok=True)
    run_tool(
        ["hdiutil", "attach", "-nobrowse", "-readonly", "-mountpoint", mountpoint, dmg]
    )
    try:
        yield mountpoint
    finally:
        for attempt in range(5):
            try:
                run_tool(["hdiutil", "detach", mountpoint], timeout=120)
                break
            except SmokeError:
                if attempt == 4:
                    raise
                time.sleep(5)


def check_disk_image(volume: Path) -> Path:
    app = volume / release_layout.APP_BUNDLE
    check(app.is_dir(), f"no {app.name} on the disk image")
    applications = volume / "Applications"
    check(
        applications.is_symlink() and os.readlink(applications) == "/Applications",
        "the disk image has no Applications shortcut to drag the app onto",
    )
    codesign_verify(app)
    return app


def stamped_copy(base: Path, version: str, target: Path, signing: Signing) -> Path:
    app = target / release_layout.APP_BUNDLE
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True)
    run_tool(["ditto", base, app])
    stamp(app, version)
    sign_app(app, signing)
    return app


def prepare_releases(context: Context) -> None:
    step(f"checking {context.dmg.name}, the disk image the build made")
    base = context.work / "base" / release_layout.APP_BUNDLE
    with mounted(context.dmg, context.work / "mnt-build") as volume:
        app = check_disk_image(volume)
        base.parent.mkdir(parents=True, exist_ok=True)
        run_tool(["ditto", app, base])
    signing = Signing(
        AD_HOC, None, write_entitlements(context.work / "entitlements.plist")
    )
    step(
        f"making release {VERSION} as a disk image and {NEXT_VERSION} in the local feed"
    )
    first = stamped_copy(base, VERSION, context.work / "stamped" / VERSION, signing)
    context.versioned_dmg = make_dmg(
        first, context.work / f"LibrePhotos-Server-{VERSION}-macos-arm64.dmg", signing
    )
    second = stamped_copy(
        base, NEXT_VERSION, context.work / "stamped" / NEXT_VERSION, signing
    )
    folder = context.feed.folder(NEXT_VERSION)
    archive = zip_app(second, folder / LAYOUT.archive_name)
    write_checksums([archive], folder / LAYOUT.checksums_name)
    shutil.rmtree(context.work / "stamped", ignore_errors=True)


def install_from_disk_image(dmg: Path, mountpoint: Path) -> None:
    step(f"installing {APP.name} from {dmg.name} into {APPLICATIONS}")
    with mounted(dmg, mountpoint) as volume:
        app = check_disk_image(volume)
        run_tool(["ditto", app, APP])
    check(binary().is_file(), f"no {binary()}")
    codesign_verify(APP)


def wait_ready(context: Context) -> None:
    wait_until(
        context.instance.ready,
        READY_TIMEOUT_SECONDS,
        "/api/healthz/ready",
        context.app.running,
    )


def check_data_folder() -> None:
    data = data_folder()
    step(f"checking the data folder {data}")
    check((data / "db").is_dir(), f"no database folder in {data}")
    check(
        (data / "logs" / "console.log").is_file(), "no console.log in the data folder"
    )
    found = sorted(path.name for path in data.iterdir())
    step(f"the data folder holds {found}")
    check(not (binary().parent / "db").exists(), "the database is inside the app")


def check_root_started_by_launch_services() -> psutil.Process:
    found = roots()
    check(
        len(found) == 1,
        f"expected one LibrePhotos root process, found {describe(found)}",
    )
    root = found[0]
    step(f"the root process {root.pid} runs {root.exe()} with {root.cmdline()[1:]}")
    check(root.ppid() == 1, "the root process was not started by launchd")
    return root


def check_sidecars(context: Context) -> list[str]:
    services = enabled_services(context.instance.api)
    step(f"checking the sidecars: {', '.join(services)}")
    for service in services:
        check_service(
            context.instance.api, service, SERVICES[service], context.app.running
        )
    off = sorted(set(SERVICES) - set(services))
    step(f"sidecars that are off until their feature is switched on: {off}")
    return services


def screenshot(context: Context, name: str) -> Path:
    target = context.screenshots / f"{name}.png"
    run_tool(["screencapture", "-x", target], timeout=60)
    step(f"screenshot {target}")
    return target


def crop_menu_bar(full: Path, target: Path) -> None:
    from PIL import Image

    with Image.open(full) as image:
        width, height = image.size
        bar = max(48, height // 28)
        image.crop((width // 2, 0, width, bar)).save(target)


def browser_screenshots(context: Context) -> None:
    from playwright.sync_api import Error as PlaywrightError

    try:
        take_browser_screenshots(context)
    except (PlaywrightError, SmokeError, OSError) as error:
        step(f"no browser screenshot: {error!r}")


def take_browser_screenshots(context: Context) -> None:
    from playwright.sync_api import sync_playwright

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=False)
        page = browser.new_page(viewport={"width": 1280, "height": 760})
        page.goto(URL, wait_until="networkidle")
        page.get_by_label("Username").fill(ADMIN_USERNAME)
        page.locator('input[type="password"]').fill(context.instance.password)
        page.get_by_role("button", name="Sign in").click()
        page.wait_for_url(lambda url: "/login" not in url, timeout=60000)
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(3000)
        not_now = page.get_by_role("button", name="Not now")
        if not_now.count():
            not_now.first.click()
        page.wait_for_timeout(3000)
        page.screenshot(path=str(context.screenshots / "web-ui.png"))
        full = screenshot(context, "desktop")
        crop_menu_bar(full, context.screenshots / "menu-bar.png")
        browser.close()


def fresh_install(context: Context) -> None:
    check(not APP.exists(), f"{APP} exists already: this is not a fresh Mac")
    check(not data_folder().exists(), f"{data_folder()} exists already")
    check(context.versioned_dmg is not None, "no disk image to install from")
    install_from_disk_image(context.versioned_dmg or context.dmg, context.work / "mnt")
    context.app.open(
        {"UPDATE_RELEASE_SOURCE": context.source, "WORKER_CONCURRENCY": "1"}
    )
    wait_ready(context)
    check_root_started_by_launch_services()
    check_data_folder()
    check_migrations(context.app)
    user_id = context.instance.create_admin(context.app)
    check(context.instance.tag() == VERSION, f"the app does not report {VERSION}")
    install = install_state(context.instance)
    step(f"the updater says {install}")
    check(install.get("supported") is True, f"the updater is off: {install}")
    check(install.get("move_supported") is False, "a move is offered on a Mac")
    check_sidecars(context)
    check_perceptual_hash(context.app)
    scan_samples(context.app, context.instance.api, user_id)
    check(
        len(context.instance.photos()) >= len(SAMPLE_NAMES),
        "the scanned photos are missing from the API",
    )
    step(f"the API lists {len(context.instance.photos())} photos with thumbnails")
    check_show_in_folder(context.instance.api)
    time.sleep(FINDER_SECONDS)
    screenshot(context, "show-in-finder")
    browser_screenshots(context)
    codesign_verify(APP)
    check(not agent_path().exists(), "the login item is on although nobody chose it")


def attach_like_finder(dmg: Path) -> Path:
    run_tool(["hdiutil", "attach", "-autoopen", dmg])
    app = VOLUME / release_layout.APP_BUNDLE
    check(app.is_dir(), f"no {app}")
    return app


def finder_windows() -> list[dict[str, object]]:
    return [
        window
        for window in windows_of(
            {
                process.pid
                for process in psutil.process_iter(["name"])
                if process.info.get("name") == "Finder"
            }
        )
        if window.get("kCGWindowName") == release_layout.APP_NAME
    ]


def show_disk_image(context: Context) -> None:
    run_tool(["/usr/bin/open", VOLUME], timeout=60)
    time.sleep(FINDER_SECONDS * 3)
    screenshot(context, "disk-image-desktop")
    for window in finder_windows():
        step(f"the disk image's window: {window.get('kCGWindowBounds')}")
        picture_of_window(context, window, "disk-image")


def is_quarantined(app: Path) -> bool:
    return self_installation.QUARANTINE in run_tool(["xattr", "-r", app], timeout=300)


def check_the_copy_drops_the_quarantine(context: Context, app: Path) -> None:
    marked = context.work / "marked" / app.name
    copied = context.work / "copied" / app.name
    run_tool(["ditto", app, marked])
    mark = "0081;00000000;Safari;"
    run_tool(["xattr", "-rw", self_installation.QUARANTINE, mark, marked], timeout=300)
    check(is_quarantined(marked), "the mark of a download was not set")
    self_installation.copy_checked(marked, copied)
    check(not is_quarantined(copied), "the copy kept the mark of a download")
    for folder in (marked.parent, copied.parent):
        shutil.rmtree(folder)


def questions() -> list[psutil.Process]:
    return [
        process
        for process in psutil.process_iter(["name"])
        if process.info.get("name") == "osascript"
    ]


def press_return() -> bool:
    script = 'tell application "System Events" to key code 36'
    try:
        run_tool(["osascript", "-e", script], timeout=30)
        wait_until(lambda: not questions(), 15, "the question to go away")
    except (SmokeError, subprocess.SubprocessError) as error:
        step(f"this runner cannot press a key: {error}")
        return False
    return True


def answer_the_question(context: Context, app: Path) -> None:
    run_tool(["/usr/bin/open", "-a", app], timeout=60)
    wait_until(questions, 60, "the question whether to install LibrePhotos")
    time.sleep(FINDER_SECONDS)
    screenshot(context, "install-question")
    check(not APP.exists(), "it was installed before anybody agreed")
    if press_return():
        return
    for process in app_processes(app) + questions():
        with contextlib.suppress(psutil.Error):
            process.kill()
    step("installing with the command instead")
    step(run_tool([launcher(app), "install"], timeout=900).strip())


def self_install(context: Context) -> None:
    check(context.versioned_dmg is not None, "no disk image to open")
    dmg = context.versioned_dmg or context.dmg
    check(not APP.exists(), f"{APP} exists already: this is not a fresh Mac")
    app = attach_like_finder(dmg)
    check_the_copy_drops_the_quarantine(context, app)
    show_disk_image(context)
    step("opening the app on the disk image instead of dragging it")
    answer_the_question(context, app)
    wait_until(roots, 300, f"{APP} to start")
    wait_until(lambda: not VOLUME.exists(), 120, "the disk image to be ejected")
    wait_ready(context)
    check_root_started_by_launch_services()
    codesign_verify(APP)
    check(release_version(APP) == VERSION, f"{APP} is not {VERSION}")
    check(
        not APP.with_name(f"{APP.name}-installing").exists(),
        "the unfinished copy is left",
    )
    (root,) = roots()
    step("opening the app on the disk image again: the installed one answers")
    app = attach_like_finder(dmg)
    run_tool(["/usr/bin/open", "-n", "-a", app], timeout=60)
    wait_until(lambda: not VOLUME.exists(), 120, "the disk image to be ejected again")
    check(not questions(), "it asked again although LibrePhotos is installed")
    wait_until(lambda: roots() == [root], 60, "only the installed copy to run")
    screenshot(context, "installed")
    script = APP / "Contents" / "Resources" / "uninstall.sh"
    step(run_tool([script, "--delete-data"], timeout=300).strip())
    check(not APP.exists(), f"{APP} is still there")
    check(not data_folder().exists(), f"{data_folder()} is still there")


def update_log() -> str:
    try:
        return (data_folder() / "logs" / "update.log").read_text(encoding="utf-8")
    except OSError:
        return ""


def update_in_place(context: Context) -> None:
    instance = context.instance
    step(f"updating {APP.name} to {NEXT_VERSION} through the built-in updater")
    offer_release(context.app, instance, NEXT_VERSION)
    response = instance.api.request(
        "POST", "/api/updates/install/", json={"version": NEXT_VERSION}
    )
    check(response.status_code == 202, f"install answered {response.status_code}")
    wait_prepared(instance, "update")
    staged = APP.with_name(f"{APP.name}-{NEXT_VERSION}")
    check(binary(staged).is_file(), f"the update was not prepared in {staged}")
    check(LAYOUT.marker(staged).is_file(), "the prepared update has no marker")
    codesign_verify(staged)
    photos = instance.photos()
    old_roots = {process.pid for process in roots()}
    restart(instance)

    seen = [0]

    def report_progress() -> None:
        log = update_log()
        if len(log) > seen[0]:
            step(f"update.log: {log[seen[0] :].strip()}")
            seen[0] = len(log)

    def running_next() -> bool:
        report_progress()
        if not instance.ready():
            return False
        try:
            instance.log_in()
            current = {process.pid for process in roots()}
            return instance.tag() == NEXT_VERSION and bool(current - old_roots)
        except SmokeError, requests.RequestException:
            return False

    wait_until(
        running_next, UPDATE_TIMEOUT_SECONDS, f"{NEXT_VERSION} running from {APP}"
    )
    wait_until(
        lambda: "the update is done" in update_log(),
        FINISH_TIMEOUT_SECONDS,
        "the finisher to finish",
    )
    step(f"update.log:\n{update_log()}")
    wait_until(lambda: len(roots()) == 1, EXIT_TIMEOUT_SECONDS, "the finisher to exit")
    check(release_version(APP) == NEXT_VERSION, f"{APP} is not {NEXT_VERSION}")
    check(release_version(ROLLBACK) == VERSION, f"{ROLLBACK} is not {VERSION}")
    check(not staged.exists(), f"{staged} is still there")
    check(not LAYOUT.marker(staged).exists(), "the update marker is still there")
    codesign_verify(APP)
    codesign_verify(ROLLBACK)
    check(instance.photos() == photos, "the photos changed with the update")
    check_root_started_by_launch_services()
    check(
        not [
            process for process in psutil.process_iter() if from_app(process, ROLLBACK)
        ],
        "something still runs from the rollback folder",
    )
    step(f"{APP} is {NEXT_VERSION}; {ROLLBACK} keeps {VERSION} as the way back")


def start_at_login(*args: str) -> str:
    return run_tool([launcher(), "start-at-login", *args], timeout=60).strip()


def autostart(context: Context) -> None:
    step("Open at Login: off by default, then on, loaded by launchd, then off")
    check(start_at_login("status").endswith("off"), "the login item is on by default")
    start_at_login("on")
    agent = agent_path()
    check(agent.is_file(), f"no {agent}")
    run_tool(["plutil", "-lint", agent])
    with open(agent, "rb") as handle:
        plist = plistlib.load(handle)
    step(f"{agent}: {plist}")
    check(plist.get("Label") == release_layout.BUNDLE_ID, "wrong label")
    check(plist.get("RunAtLoad") is True, "the login item does not run at load")
    arguments = plist.get("ProgramArguments")
    check(
        arguments
        == ["/usr/bin/open", "-g", "-a", str(APP), "--args", "run", "--no-browser"],
        f"the login item starts {arguments}",
    )
    check(start_at_login("status").endswith("on"), "status does not say on")
    domain = f"gui/{os.getuid()}"
    run_tool(["launchctl", "bootstrap", domain, agent])
    printed = run_tool(["launchctl", "print", f"{domain}/{release_layout.BUNDLE_ID}"])
    check("/usr/bin/open" in printed, "launchd does not know the login item")
    time.sleep(10)
    check(
        len(roots()) == 1,
        f"the login item started a second instance: {describe(roots())}",
    )
    check(
        context.instance.ready(), "LibrePhotos stopped when launchd ran the login item"
    )
    start_at_login("off")
    check(not agent.exists(), f"{agent} is still there")
    gone = subprocess.run(
        ["launchctl", "print", f"{domain}/{release_layout.BUNDLE_ID}"],
        capture_output=True,
        check=False,
    )
    check(gone.returncode != 0, "launchd still has the login item")
    check(start_at_login("status").endswith("off"), "status does not say off")


class OpenedUrls:
    def __init__(self, context: Context) -> None:
        self.log = context.work / "opened-urls.txt"
        self.script = context.work / "record-url.sh"
        self.script.write_text(
            f"#!/bin/sh\nprintf '%s\\n' \"$1\" >> '{self.log}'\n", encoding="utf-8"
        )
        self.script.chmod(0o755)

    @property
    def environment(self) -> dict[str, str]:
        return {"BROWSER": f"{self.script} %s", "LIBREPHOTOS_OPEN_IN": "browser"}

    def read(self) -> list[str]:
        if not self.log.is_file():
            return []
        return self.log.read_text(encoding="utf-8").split()

    def wait_for(self, expected: Sequence[str], what: str) -> None:
        wait_until(lambda: len(self.read()) >= len(expected), 60, what)
        pages = [url.partition("#")[0] for url in self.read()]
        keys = [url.partition("#open=")[2] for url in self.read()]
        check(pages == list(expected), f"{what}: opened {pages}")
        check(all(keys) and len(set(keys)) == len(keys), f"{what}: no key of its own")
        step(f"{what}: the browser was sent to {pages[-1]} with a key")


def click_again() -> None:
    run_tool(["/usr/bin/open", "-a", APP], timeout=60)


def start_page(port: int = PORT) -> dict[str, object]:
    try:
        response = requests.get(
            f"http://127.0.0.1:{port}/api/healthz/ready/", timeout=5
        )
        body = response.json()
    except requests.RequestException:
        return {}
    return body if isinstance(body, dict) else {}


def stop_instance() -> None:
    for process in roots():
        os.kill(process.pid, signal.SIGTERM)
    wait_all_gone(EXIT_TIMEOUT_SECONDS, "every process of the app to exit")


def page_loads() -> int:
    return log_text(InstalledLayout(home()), CONSOLE_LOG_NAME).count('"GET / HTTP')


def click_while_it_starts_runs_and_quits(context: Context) -> None:
    stop_instance()
    opened = OpenedUrls(context)
    context.app.open(opened.environment)
    opened.wait_for([URL], "the first click")
    click_again()
    opened.wait_for([URL] * 2, "a click on the app while it starts")
    state = start_page().get("status")
    step(f"LibrePhotos was still {state} at that click")
    check(state in {"starting", "updating"}, "it was no longer starting")
    wait_ready(context)
    (root,) = roots()
    click_again()
    opened.wait_for([URL] * 3, "a click on the running app")
    check(roots() == [root], f"the click started another copy: {describe(roots())}")
    step("a click on the app while it quits")
    os.kill(root.pid, signal.SIGTERM)
    click_again()
    wait_until(
        lambda: roots() and root.pid not in {each.pid for each in roots()},
        EXIT_TIMEOUT_SECONDS,
        "a new LibrePhotos after the old one quit",
    )
    wait_ready(context)
    previous = log_text(context.layout, PREVIOUS_CONSOLE_LOG_NAME)
    check(OPENED_AGAIN in previous, "the click did not reach the app that quit")
    check(len(roots()) == 1, f"more than one copy runs: {describe(roots())}")
    step("it stopped, then opened again by itself")


def browsers() -> list[str]:
    names = ("Safari", "Google Chrome", "firefox", "Microsoft Edge")
    found = []
    for process in psutil.process_iter(["name"]):
        if process.info.get("name") in names:
            found.append(str(process.info["name"]))
    return sorted(found)


def click_after_the_login_item(context: Context) -> None:
    stop_instance()
    step("started at login: nothing opens by itself, a click opens LibrePhotos")
    start_at_login("on")
    domain = f"gui/{os.getuid()}"
    run_tool(["launchctl", "bootstrap", domain, agent_path()])
    wait_until(roots, 60, "the login item to start LibrePhotos")
    wait_ready(context)
    time.sleep(10)
    check(page_loads() == 0, "a browser opened although nobody clicked")
    step(f"browsers before the click: {browsers()}")
    click_again()
    wait_until(lambda: page_loads() > 0, 120, "the click to load LibrePhotos")
    step(f"browsers after the click: {browsers()}; page loads: {page_loads()}")
    screenshot(context, "opened-by-a-click")
    loads = page_loads()
    run_tool(["launchctl", "kickstart", f"{domain}/{release_layout.BUNDLE_ID}"])
    time.sleep(15)
    step(f"the login item ran again: {page_loads() - loads} more page loads")
    start_at_login("off")


def reopen(context: Context) -> None:
    click_while_it_starts_runs_and_quits(context)
    click_after_the_login_item(context)


def windows_of(pids: Collection[int]) -> list[dict[str, object]]:
    import Quartz

    listed = Quartz.CGWindowListCopyWindowInfo(
        Quartz.kCGWindowListOptionAll, Quartz.kCGNullWindowID
    )
    return [
        dict(window)
        for window in listed or []
        if window.get("kCGWindowOwnerPID") in pids
        and window.get("kCGWindowLayer") == NORMAL_WINDOW_LAYER
        and window.get("kCGWindowIsOnscreen")
    ]


def app_windows() -> list[dict[str, object]]:
    return windows_of({process.pid for process in roots()})


def picture_of_window(context: Context, window: dict[str, object], name: str) -> Path:
    target = context.screenshots / f"{name}.png"
    number = str(window["kCGWindowNumber"])
    run_tool(["screencapture", "-x", "-o", "-l", number, target], timeout=60)
    step(f"screenshot {target}")
    return target


def app_window(context: Context) -> None:
    stop_instance()
    step("a click opens LibrePhotos in a window of its own, not in a browser")
    context.app.open()
    wait_ready(context)
    wait_until(lambda: len(app_windows()) == 1, 120, "the LibrePhotos window")
    wait_until(lambda: page_loads() > 0, 120, "the window to load LibrePhotos")
    time.sleep(WINDOW_SECONDS)
    (window,) = app_windows()
    step(
        f"the window: {window.get('kCGWindowName')!r}, {window.get('kCGWindowBounds')}"
    )
    check(page_loads() > 0, "the window did not load LibrePhotos")
    step(f"browsers: {browsers()}")
    picture_of_window(context, window, "app-window")
    screenshot(context, "app-window-desktop")
    (root,) = roots()
    click_again()
    time.sleep(WINDOW_SECONDS)
    check(roots() == [root], f"the click started another copy: {describe(roots())}")
    check(len(app_windows()) == 1, f"a click made another window: {app_windows()}")
    step("a click on the running app shows the same window")
    stop_instance()
    check(not app_windows(), "a window is left after quitting")
    context.app.open()
    wait_ready(context)


def port(context: Context) -> None:
    stop_instance()
    opened = OpenedUrls(context)
    opened.log.unlink(missing_ok=True)
    other = OTHER_PORTS[0]
    other_url = f"http://127.0.0.1:{other}/"
    with port_taken(PORT):
        context.app.open(opened.environment)
        opened.wait_for([other_url], f"port {PORT} is taken")
        wait_until(
            lambda: ready_at(other),
            READY_TIMEOUT_SECONDS,
            f"LibrePhotos on port {other}",
            context.app.running,
        )
        click_again()
        opened.wait_for([other_url] * 2, "a click on the running app")
        stop_instance()
    context.app.open(opened.environment)
    opened.wait_for([other_url, other_url, URL], f"port {PORT} is free again")
    wait_ready(context)
    check(ready_at(other), f"{other_url} no longer works")
    step("both addresses work")


def failure(context: Context) -> None:
    stop_instance()
    opened = OpenedUrls(context)
    opened.log.unlink(missing_ok=True)
    context.app.open({**opened.environment, "DB_BACKEND": "broken"})
    opened.wait_for([URL], "a start that fails")
    wait_until(
        lambda: start_page().get("status") == "failed", 120, "the page to say it failed"
    )
    page = requests.get(URL, timeout=5).text
    check("LibrePhotos could not start" in page, "the page does not say what happened")
    requests.get(f"{URL}api/healthz/ready/?page=visible", timeout=5)
    wait_all_gone(15, "the failed start to end once its page was read")
    reason = log_text(context.layout, CONSOLE_LOG_NAME)
    check("so it did not start" in reason, "console.log does not say why")
    step("the page said that LibrePhotos could not start; the next start works")
    context.app.open()
    wait_ready(context)


def sample_roots(context: Context) -> None:
    for process in roots():
        sampled = run_tool(["/usr/bin/sample", str(process.pid), "1"], timeout=60)
        path = context.logs / f"sample-{process.pid}.txt"
        path.write_text(sampled, encoding="utf-8")


def wait_all_gone(timeout: float, what: str) -> None:
    wait_until(lambda: not app_processes(), timeout, what)


def start_with_computer(api: Api, on: bool) -> None:
    changed = api.json("POST", "/api/desktop-app/start-with-computer/", json={"on": on})
    check(
        isinstance(changed, dict) and changed.get("starts_with_computer") is on,
        f"opening at login is not {on}: {changed!r}",
    )


def quit_from_the_web_app(context: Context) -> None:
    step("quitting from the account menu of the web app")
    context.app.open()
    wait_ready(context)
    context.instance.log_in()
    api = context.instance.api
    offered = api.json("GET", "/api/desktop-app/")
    step(f"the web app knows {offered}")
    expected = {
        "available": True,
        "platform": "macos",
        "opens_with": "applications",
        "starts_with_computer": False,
    }
    check(
        isinstance(offered, dict) and expected.items() <= offered.items(),
        "Quit LibrePhotos is not offered, or says the wrong place to open it again",
    )
    for on in (True, False):
        start_with_computer(api, on)
        check(agent_path().exists() == on, f"the login item is not {on}")
    response = api.request("POST", "/api/desktop-app/quit/", json={"force": True})
    check(response.status_code == 202, f"quit answered {response.status_code}")
    wait_all_gone(
        EXIT_TIMEOUT_SECONDS, "every process of the app to exit after the web's quit"
    )


def quit_scenario(context: Context) -> None:
    step("quitting with SIGTERM, as launchctl and the uninstaller do")
    root = check_root_started_by_launch_services()
    children = root.children(recursive=True)
    step(f"the instance runs {len(children) + 1} processes")
    os.kill(root.pid, signal.SIGTERM)
    wait_all_gone(
        EXIT_TIMEOUT_SECONDS, "every process of the app to exit after SIGTERM"
    )
    check(not context.instance.ready(), "the server still answers")
    console = (data_folder() / "logs" / "console.log").read_text(
        encoding="utf-8", errors="replace"
    )
    check(
        "Shutting down" in console or "Finished server process" in console,
        "uvicorn did not shut down cleanly",
    )
    quit_from_the_web_app(context)
    step("quitting through Apple Events, as the menu bar's Quit and a logout do")
    context.app.open()
    wait_ready(context)
    quit_code, quit_error = send_quit_event()
    step(f"osascript quit: exit {quit_code} {quit_error}")
    try:
        wait_all_gone(
            EXIT_TIMEOUT_SECONDS, "every process to exit after the quit event"
        )
        step("the quit Apple Event stopped every process")
    except SmokeError:
        check(
            quit_code != 0,
            "the quit event was delivered but the app kept running",
        )
        step("this runner refused the Apple Event; SIGTERM ends the instance instead")
        for process in roots():
            os.kill(process.pid, signal.SIGTERM)
        wait_all_gone(EXIT_TIMEOUT_SECONDS, "every process to exit after SIGTERM")
    step("killing the root process with SIGKILL: its children must follow")
    context.app.open()
    wait_ready(context)
    root = check_root_started_by_launch_services()
    os.kill(root.pid, signal.SIGKILL)
    wait_all_gone(
        ORPHAN_TIMEOUT_SECONDS,
        "the sidecars and workers to exit after the root was killed",
    )
    step("no process outlived the killed root")


def uninstall(context: Context) -> None:
    step("uninstalling with the script in the app")
    context.app.open()
    wait_ready(context)
    start_at_login("on")
    script = APP / "Contents" / "Resources" / "uninstall.sh"
    check(script.is_file(), f"no {script}")
    keep = context.work / "uninstall.sh"
    shutil.copy(script, keep)
    output = run_tool([script], timeout=300)
    step(output.strip())
    check(not app_processes(), "LibrePhotos still runs after the uninstall")
    check(not APP.exists(), f"{APP} is still there")
    check(not ROLLBACK.exists(), f"{ROLLBACK} is still there")
    check(not agent_path().exists(), "the login item is still there")
    check((data_folder() / "db").is_dir(), "the uninstall deleted the library")
    step(f"uninstalled; the library in {data_folder()} is kept")


def write_cask(tap: Path, dmg: Path) -> Path:
    text = CASK_TEMPLATE.read_text(encoding="utf-8")
    text = text.replace('version "0.0.0"', f'version "{VERSION}"', 1)
    text = text.replace("sha256 :no_check", f'sha256 "{sha256_of(dmg)}"', 1)
    lines = [
        f'  url "file://{dmg}"' if line.startswith('  url "') else line
        for line in text.splitlines()
    ]
    text = "\n".join(lines) + "\n"
    casks = tap / "Casks"
    casks.mkdir(parents=True, exist_ok=True)
    target = casks / CASK_TEMPLATE.name
    target.write_text(text, encoding="utf-8")
    return target


def brew(*args: str) -> str:
    environment = {
        **os.environ,
        "HOMEBREW_NO_AUTO_UPDATE": "1",
        "HOMEBREW_NO_INSTALL_FROM_API": "1",
        "HOMEBREW_NO_ANALYTICS": "1",
    }
    printable = " ".join(args)
    completed = subprocess.run(
        ["brew", *args],
        capture_output=True,
        text=True,
        env=environment,
        timeout=900,
        check=False,
    )
    output = completed.stdout + completed.stderr
    if completed.returncode != 0:
        raise SmokeError(
            f"brew {printable} exited with {completed.returncode}:\n{output}"
        )
    return output


def cask(context: Context) -> None:
    step("installing and uninstalling with Homebrew from a local tap")
    check(context.versioned_dmg is not None, "no disk image for the cask")
    dmg = context.versioned_dmg or context.dmg
    repository = Path(brew("--repository").strip())
    tap = repository / "Library" / "Taps" / "librephotos" / "homebrew-smoke"
    if not tap.exists():
        brew("tap-new", "--no-git", TAP)
    cask_file = write_cask(tap, dmg)
    step(f"cask:\n{cask_file.read_text(encoding='utf-8')}")
    step(brew("install", "--cask", f"{TAP}/librephotos-server"))
    check(binary().is_file(), "brew did not install the app")
    codesign_verify(APP)
    check(release_version(APP) == VERSION, f"brew installed {release_version(APP)}")
    start_at_login("on")
    step(brew("uninstall", "--cask", f"{TAP}/librephotos-server"))
    check(not APP.exists(), "brew uninstall left the app")
    check(not agent_path().exists(), "brew uninstall left the login item")
    check((data_folder() / "db").is_dir(), "brew uninstall deleted the library")
    step("deleting the library too, with uninstall.sh --delete-data")
    run_tool(["sh", context.work / "uninstall.sh", "--delete-data", f"--app={APP}"])
    check(not data_folder().exists(), "uninstall.sh --delete-data kept the library")


RUNNERS: dict[str, Callable[[Context], None]] = {
    "self-install": self_install,
    "fresh": fresh_install,
    "update": update_in_place,
    "autostart": autostart,
    "reopen": reopen,
    "window": app_window,
    "port": port,
    "failure": failure,
    "quit": quit_scenario,
    "uninstall": uninstall,
    "cask": cask,
}


def clean_up() -> None:
    for folder in (APP, ROLLBACK):
        for process in psutil.process_iter():
            if from_app(process, folder):
                with contextlib.suppress(psutil.Error):
                    process.kill()


def parse_args(argv: Sequence[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Install, update, start at login, quit and uninstall the Mac app"
    )
    parser.add_argument("dmg", type=Path, help="the disk image the build made")
    parser.add_argument("--work-dir", type=Path)
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument("--scenarios", default=",".join(SCENARIOS))
    return parser.parse_args(argv)


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(sys.argv[1:] if argv is None else argv)
    work = (
        args.work_dir or Path(tempfile.mkdtemp(prefix="librephotos-macos-"))
    ).resolve()
    screenshots = (args.screenshots or work / "screenshots").resolve()
    screenshots.mkdir(parents=True, exist_ok=True)
    (work / "logs").mkdir(parents=True, exist_ok=True)
    feed = Feed(work / "feed")
    scenarios = [name for name in args.scenarios.split(",") if name]
    with serve(feed) as source:
        context = Context(work, args.dmg.resolve(), screenshots, feed, source)
        try:
            prepare_releases(context)
            for name in scenarios:
                step(f"=== {name} ===")
                RUNNERS[name](context)
                step(f"=== {name}: passed ===")
        except (
            SmokeError,
            OSError,
            requests.RequestException,
            subprocess.SubprocessError,
        ) as error:
            with contextlib.suppress(SmokeError, OSError, subprocess.SubprocessError):
                screenshot(context, "failure")
                sample_roots(context)
            dump_logs(data_folder() / "logs")
            dump_logs(context.logs)
            print(f"macOS smoke: FAILED: {error}", file=sys.stderr, flush=True)
            return 1
        finally:
            clean_up()
    print("macOS smoke: passed", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
