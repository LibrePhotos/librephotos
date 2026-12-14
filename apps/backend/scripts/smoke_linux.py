from __future__ import annotations

import argparse
import contextlib
import functools
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import zipfile
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Self

import psutil
import requests

SCRIPTS = Path(__file__).resolve().parent
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from build_standalone import write_checksums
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
    stamp,
    wait_prepared,
)
from smoke_standalone import (
    CORE_ROLES,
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
    free_ports,
    processes_in,
    scan_samples,
    step,
    wait_until,
)

from api.runtime.sidecars import SERVICES
from librephotos import home_network, linux_desktop, linux_tray, release_layout
from librephotos.app_texts import Text
from librephotos.standalone import CONSOLE_LOG_NAME, PROCESS_NAMES
from librephotos.web_port import DEFAULT_PORT, OTHER_PORTS

LAYOUT = release_layout.current()
INSTALL_SCRIPT = SCRIPTS.parent / "linux" / "install.sh"
URL = f"http://127.0.0.1:{DEFAULT_PORT}/"
VERSION = "98.0.0"
NEXT_VERSION = "98.0.1"
READY_TIMEOUT_SECONDS = 900.0
EXIT_TIMEOUT_SECONDS = 120.0
UPDATE_TIMEOUT_SECONDS = 600.0
SERVICE_TIMEOUT_SECONDS = 180.0
TRAY_TIMEOUT_SECONDS = 60.0
TOOL_TIMEOUT_SECONDS = 600.0
PRIVATE_VARIABLES = ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME")
SCENARIOS = (
    "fresh",
    "devices",
    "tray",
    "update",
    "autostart",
    "port",
    "failure",
    "quit",
    "uninstall",
)
MENU_OPEN = Text("menu.open").shown
MENU_QUIT = Text("menu.quit").shown


def run_tool(command: Sequence[str | Path], environment: dict[str, str]) -> str:
    completed = subprocess.run(
        [str(part) for part in command],
        capture_output=True,
        text=True,
        timeout=TOOL_TIMEOUT_SECONDS,
        check=False,
        env=environment,
        stdin=subprocess.DEVNULL,
        cwd="/",
    )
    output = completed.stdout + completed.stderr
    if completed.returncode != 0:
        printable = " ".join(str(part) for part in command)
        raise SmokeError(f"{printable} exited with {completed.returncode}:\n{output}")
    return output


@dataclass(frozen=True)
class InstalledLayout(Layout):
    @property
    def home(self) -> Path:
        return self.work / "home"

    @property
    def data(self) -> Path:
        return self.home / ".local" / "share" / "LibrePhotos"

    @property
    def photos(self) -> Path:
        return self.home

    @property
    def library(self) -> Path:
        return self.home / "Pictures"

    @property
    def run_log(self) -> Path:
        return self.work / "logs" / "smoke-run.log"

    @property
    def program(self) -> Path:
        return self.home / ".local" / "opt" / "librephotos"

    @property
    def command(self) -> Path:
        return self.home / ".local" / "bin" / "librephotos"

    @property
    def menu_entry(self) -> Path:
        folder = self.home / ".local" / "share" / "applications"
        return folder / linux_desktop.ENTRY_NAME

    @property
    def autostart_entry(self) -> Path:
        return self.home / ".config" / "autostart" / linux_desktop.ENTRY_NAME

    def create(self) -> None:
        for directory in (self.work / "logs", self.library):
            directory.mkdir(parents=True, exist_ok=True)


class OpenedPages:
    def __init__(self, work: Path) -> None:
        self.log = work / "opened-urls.txt"
        self.script = work / "record-url.sh"
        self.script.write_text(
            f"#!/bin/sh\nprintf '%s\\n' \"$1\" >> '{self.log}'\n", encoding="utf-8"
        )
        self.script.chmod(0o755)

    def read(self) -> list[str]:
        if not self.log.is_file():
            return []
        return self.log.read_text(encoding="utf-8").split()

    def forget(self) -> None:
        self.log.unlink(missing_ok=True)

    def wait_for(self, expected: Sequence[str], what: str) -> None:
        wait_until(lambda: len(self.read()) >= len(expected), 60, what)
        check(self.read() == list(expected), f"{what}: opened {self.read()}")
        step(f"{what}: the browser was sent to {expected[-1]}")


class InstalledApp(App):
    layout: InstalledLayout

    def command(self, *args: str) -> list[str]:
        return [*self.launcher, *args]

    def roots(self) -> list[psutil.Process]:
        found = processes_in(self.layout.program)
        pids = {process.pid for process in found}
        return [process for process in found if _parent(process) not in pids]

    def running(self) -> bool:
        return bool(self.roots())

    def open(self, *args: str, **extra: str) -> None:
        subprocess.Popen(
            self.command(*args),
            env={**self.environment, **extra},
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
            cwd=self.layout.home,
        )


def _parent(process: psutil.Process) -> int:
    try:
        return process.ppid()
    except psutil.Error:
        return 0


@dataclass
class Context:
    work: Path
    release: Path
    feed: Feed
    source: str
    layout: InstalledLayout = field(init=False)
    instance: Instance = field(init=False)
    app: InstalledApp = field(init=False)
    pages: OpenedPages = field(init=False)
    environment: dict[str, str] = field(init=False)

    def __post_init__(self) -> None:
        self.layout = InstalledLayout(self.work)
        self.layout.create()
        self.pages = OpenedPages(self.work)
        ports = dict(zip(SERVICES, free_ports(len(SERVICES)), strict=True))
        environment = app_environment(os.environ, ports)
        for name in PRIVATE_VARIABLES:
            environment.pop(name, None)
        environment |= {
            "HOME": str(self.layout.home),
            "BROWSER": f"{self.pages.script} %s",
            "UPDATE_RELEASE_SOURCE": f"{self.source}/releases/download",
            "LIBREPHOTOS_RELEASES": f"{self.source}/releases",
            "LIBREPHOTOS_ALLOW_ROOT": "1",
            "LIBREPHOTOS_LANGUAGE": "en",
        }
        self.environment = environment
        self.ports = ports
        self.instance = Instance(self.layout, environment, DEFAULT_PORT)
        self.app = InstalledApp([str(self.layout.command)], self.layout, environment)

    def install(self, *args: str) -> str:
        return run_tool(["sh", INSTALL_SCRIPT, *args], self.environment)

    def wait_ready(self) -> None:
        self.instance.wait_ready(self.app.running)

    def wait_gone(self, what: str) -> None:
        wait_until(
            lambda: not processes_in(self.layout.program), EXIT_TIMEOUT_SECONDS, what
        )


@contextlib.contextmanager
def serve(feed: Feed) -> Iterator[str]:
    handler = functools.partial(QuietHandler, directory=str(feed.root))
    server = OtherProgram(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}"
    finally:
        server.shutdown()


def unpack(archive: Path, target: Path) -> Path:
    with zipfile.ZipFile(archive) as bundle:
        for entry in bundle.infolist():
            path = bundle.extract(entry, target)
            if not entry.is_dir():
                os.chmod(path, entry.external_attr >> 16)
    return target / LAYOUT.top_dir


def zip_release(program: Path, target: Path) -> None:
    with zipfile.ZipFile(target, "w", zipfile.ZIP_STORED) as archive:
        for path in sorted(program.rglob("*")):
            name = (Path(LAYOUT.top_dir) / path.relative_to(program)).as_posix()
            archive.write(path, f"{name}/" if path.is_dir() else name)


def publish(context: Context, base: Path, version: str) -> Path:
    step(f"preparing release {version} in the local feed")
    program = stamp(base, version, context.work / "stamped")
    folder = context.feed.folder(version)
    archive = folder / LAYOUT.archive_name
    zip_release(program, archive)
    write_checksums([archive], folder / LAYOUT.checksums_name)
    shutil.rmtree(context.work / "stamped")
    return folder


def prepare_releases(context: Context) -> None:
    base = unpack(context.release, context.work / "base")
    first = publish(context, base, VERSION)
    publish(context, base, NEXT_VERSION)
    latest = context.feed.root / "releases" / "latest"
    latest.mkdir(parents=True)
    (latest / "download").symlink_to(first, target_is_directory=True)
    shutil.rmtree(base)


def release_version(folder: Path) -> str:
    info = json.loads(LAYOUT.build_info(folder).read_text(encoding="utf-8"))
    return str(info.get("version") or "")


def check_installed(context: Context, version: str) -> None:
    layout = context.layout
    check(release_version(layout.program) == version, f"not {version}")
    check(layout.command.resolve() == LAYOUT.binary(layout.program), "wrong link")
    entry = layout.menu_entry.read_text(encoding="utf-8")
    check(f"Exec={LAYOUT.binary(layout.program)}\n" in entry, f"wrong entry:\n{entry}")
    validator = shutil.which("desktop-file-validate")
    if validator is not None:
        run_tool([validator, layout.menu_entry], context.environment)


def check_sidecars(context: Context) -> None:
    services = enabled_services(context.instance.api)
    step(f"checking the sidecars: {', '.join(services)}")
    for service in services:
        check_service(
            context.instance.api, service, context.ports[service], context.app.running
        )
    expected = {PROCESS_NAMES[role] for role in (*CORE_ROLES, *services)}
    seen = {Path(each.exe()).name for each in processes_in(context.layout.program)}
    check(expected <= seen, f"processes without a name: {sorted(expected - seen)}")


def fresh_install(context: Context) -> None:
    step("installing with the install script")
    step(context.install("--no-start"))
    check_installed(context, VERSION)
    step("a click in the app menu opens LibrePhotos in the browser")
    context.app.open()
    context.pages.wait_for([URL.replace("127.0.0.1", "localhost")], "the first click")
    context.wait_ready()
    check(
        (context.layout.logs / CONSOLE_LOG_NAME).is_file(),
        "no console.log in the data folder",
    )
    check_migrations(context.app)
    user_id = context.instance.create_admin(context.app)
    check(context.instance.tag() == VERSION, f"the app does not report {VERSION}")
    install = install_state(context.instance)
    check(install.get("supported") is True, f"the updater is off: {install}")
    check(install.get("move_supported") is False, "a move is offered on Linux")
    check_sidecars(context)
    check_perceptual_hash(context.app)
    scan_samples(context.app, context.instance.api, user_id)
    step(f"the API lists {len(context.instance.photos())} photos with thumbnails")
    with FileManager() as file_manager:
        check_show_in_folder(context.instance.api)
        shown = file_manager.wait()
    step(f"the file manager was asked to show {shown}")
    second_click(context)


def second_click(context: Context) -> None:
    context.pages.forget()
    before = {process.pid for process in context.app.roots()}
    context.app.open()
    context.pages.wait_for(
        [URL.replace("127.0.0.1", "localhost")], "a click on the running app"
    )
    wait_until(
        lambda: {process.pid for process in context.app.roots()} == before,
        EXIT_TIMEOUT_SECONDS,
        "the second click to leave one LibrePhotos",
    )


def reaches(address: str) -> bool:
    try:
        return requests.get(f"{address}/api/healthz", timeout=5).status_code == 200
    except requests.RequestException:
        return False


def other_devices(context: Context) -> None:
    address = home_network.address_for_others(URL)
    check(address is not None, "this computer has no address in a network")
    api = context.instance.api
    for allow in (True, False, True, False):
        answer = api.json("POST", "/api/own-computer/devices/", json={"allow": allow})
        step(f"other devices {'may' if allow else 'may not'} connect: {answer}")
        check(reaches(str(address)) is allow, f"{address} answers {not allow}")
        check(context.instance.ready(), "this computer cannot reach LibrePhotos")


class FakeService:
    name = ""

    def __enter__(self) -> Self:
        from jeepney import message_bus
        from jeepney.io.threading import open_dbus_connection

        self.connection = open_dbus_connection(bus=str(linux_desktop.bus_address()))
        self.connection.send(message_bus.RequestName(self.name))
        self.calls: list[tuple[str, tuple[Any, ...], str]] = []
        self.thread = threading.Thread(target=self._serve, daemon=True)
        self.thread.start()
        return self

    def __exit__(self, *_: object) -> None:
        self.connection.interrupt()
        self.thread.join(5)
        self.connection.close()

    def _serve(self) -> None:
        from jeepney import HeaderFields, MessageType, new_method_return
        from jeepney.io.threading import ReceiveStopped

        while True:
            try:
                message = self.connection.receive()
            except ReceiveStopped, ConnectionError, OSError:
                return
            if message.header.message_type is not MessageType.method_call:
                continue
            fields = message.header.fields
            self.calls.append(
                (
                    fields.get(HeaderFields.member, ""),
                    message.body,
                    fields.get(HeaderFields.sender, ""),
                )
            )
            self.connection.send(new_method_return(message))


class FileManager(FakeService):
    name = linux_desktop.FILE_MANAGER

    def wait(self) -> list[str]:
        wait_until(lambda: bool(self.calls), 30, "the file manager to be asked")
        member, body, _ = self.calls[0]
        check(member == "ShowItems", f"the file manager was asked for {member}")
        return list(body[0])


class Panel(FakeService):
    name = linux_tray.WATCHER

    def wait_for_icon(self) -> Icon:
        wait_until(lambda: bool(self.calls), TRAY_TIMEOUT_SECONDS, "the tray icon")
        member, body, _ = self.calls[-1]
        check(member == "RegisterStatusNotifierItem", f"the panel was asked {member}")
        return Icon(str(body[0]))


class Icon:
    def __init__(self, bus_name: str) -> None:
        self.bus_name = bus_name

    def ask(
        self, path: str, interface: str, method: str, signature: str, *body: object
    ) -> tuple[Any, ...]:
        from jeepney import DBusAddress, MessageType, new_method_call
        from jeepney.io.blocking import open_dbus_connection

        target = DBusAddress(path, bus_name=self.bus_name, interface=interface)
        with open_dbus_connection(bus=str(linux_desktop.bus_address())) as connection:
            reply = connection.send_and_get_reply(
                new_method_call(target, method, signature, body), timeout=10
            )
        if reply.header.message_type is MessageType.error:
            raise SmokeError(f"the tray icon refused {method}: {reply.body}")
        return tuple(reply.body)

    def property(self, name: str) -> object:
        [(_, value)] = self.ask(
            linux_tray.ITEM_PATH,
            linux_tray.PROPERTIES,
            "Get",
            "ss",
            linux_tray.ITEM,
            name,
        )
        return value

    def labels(self) -> dict[str, int]:
        _, (_, _, children) = self.ask(
            linux_tray.MENU_PATH, linux_tray.MENU, "GetLayout", "iias", 0, -1, []
        )
        found: dict[str, int] = {}
        pending = [child for _, child in children]
        while pending:
            number, properties, inner = pending.pop(0)
            if "label" in properties:
                found[properties["label"][1]] = number
            pending += [child for _, child in inner]
        return found

    def click(self, label: str) -> None:
        self.ask(
            linux_tray.MENU_PATH,
            linux_tray.MENU,
            "Event",
            "isvu",
            self.labels()[label],
            linux_tray.CLICKED,
            ("i", 0),
            0,
        )


def tray(context: Context) -> None:
    step("a panel that starts later still gets the icon")
    with Panel() as panel:
        icon = panel.wait_for_icon()
        step(f"the icon says {icon.property('Title')!r} and offers {icon.labels()}")
        check("running" in str(icon.property("Title")), "the icon does not say it runs")
        check(icon.property("Status") == "Active", "the icon is hidden")
        check(icon.property("IconPixmap"), "the icon has no picture")
        context.pages.forget()
        icon.click(MENU_OPEN)
        context.pages.wait_for(
            [URL.replace("127.0.0.1", "localhost")], "Open my photos in the tray"
        )
        icon.click(MENU_QUIT)
        context.wait_gone("every process to exit after the tray's quit")
    context.app.open()
    context.wait_ready()


def update_log(context: Context) -> str:
    return log_text(context.layout, "update.log")


def update_in_place(context: Context) -> None:
    instance, program = context.instance, context.layout.program
    step(f"updating {program} to {NEXT_VERSION} through the built-in updater")
    instance.log_in()
    offer_release(context.app, instance, NEXT_VERSION)
    response = instance.api.request(
        "POST", "/api/updates/install/", json={"version": NEXT_VERSION}
    )
    check(response.status_code == 202, f"install answered {response.status_code}")
    wait_prepared(instance, "update")
    photos = instance.photos()
    old = {process.pid for process in context.app.roots()}
    restart(instance)

    def running_next() -> bool:
        if not instance.ready():
            return False
        try:
            instance.log_in()
            return instance.tag() == NEXT_VERSION
        except SmokeError, requests.RequestException:
            return False

    wait_until(running_next, UPDATE_TIMEOUT_SECONDS, f"{NEXT_VERSION} to run")
    wait_until(
        lambda: "the update is done" in update_log(context),
        UPDATE_TIMEOUT_SECONDS,
        "the finisher to finish",
    )
    step(f"update.log:\n{update_log(context)}")
    wait_until(
        lambda: len(context.app.roots()) == 1,
        EXIT_TIMEOUT_SECONDS,
        "the finisher to exit",
    )
    check(not old & {each.pid for each in context.app.roots()}, "the old one runs")
    rollback = program.with_name(f"{program.name}-old")
    check(release_version(rollback) == VERSION, f"{rollback} is not {VERSION}")
    check_installed(context, NEXT_VERSION)
    check(instance.photos() == photos, "the photos changed with the update")


def start_at_login(context: Context, state: str) -> str:
    command = context.app.command("start-at-login", state)
    return run_tool(command, context.environment).strip()


def autostart(context: Context) -> None:
    step("opening by itself at login: off at first, on and off from the web app")
    entry = context.layout.autostart_entry
    check(start_at_login(context, "status") == "off", "it is on by default")
    context.instance.log_in()
    for on in (True, False):
        changed = context.instance.api.json(
            "POST", "/api/desktop-app/start-with-computer/", json={"on": on}
        )
        check(
            isinstance(changed, dict) and changed.get("starts_with_computer") is on,
            f"the web app says {changed!r}",
        )
        check(entry.is_file() is on, f"{entry} is not {on}")
    start_at_login(context, "on")
    step(entry.read_text(encoding="utf-8"))
    context.pages.forget()
    stop(context)
    context.app.open("run", "--no-browser")
    context.wait_ready()
    check(not context.pages.read(), "a browser opened although nobody clicked")
    check(start_at_login(context, "off") == "off", "it did not switch off")


def stop(context: Context) -> None:
    for process in context.app.roots():
        process.send_signal(signal.SIGTERM)
    context.wait_gone("every process to exit after SIGTERM")


def port(context: Context) -> None:
    stop(context)
    other = OTHER_PORTS[0]
    with port_taken(DEFAULT_PORT):
        context.app.open("run", "--no-browser")
        wait_until(
            lambda: ready_at(other),
            READY_TIMEOUT_SECONDS,
            f"LibrePhotos on port {other}",
            context.app.running,
        )
        stop(context)
    context.app.open("run", "--no-browser")
    context.wait_ready()
    check(ready_at(other), f"port {other} no longer works")
    step("both addresses work")


def failure(context: Context) -> None:
    stop(context)
    context.app.open("run", "--no-browser", DB_BACKEND="broken")
    wait_until(
        lambda: "so it did not start" in log_text(context.layout, CONSOLE_LOG_NAME),
        READY_TIMEOUT_SECONDS,
        "the failed start to say why",
    )
    context.wait_gone("the failed start to end")
    context.app.open("run", "--no-browser")
    context.wait_ready()


def quit_scenario(context: Context) -> None:
    step("quitting from the account menu of the web app")
    context.instance.log_in()
    api = context.instance.api
    offered = api.json("GET", "/api/desktop-app/")
    expected = {"available": True, "platform": "linux", "opens_with": "app_menu"}
    check(
        isinstance(offered, dict) and expected.items() <= offered.items(),
        f"the web app knows {offered}",
    )
    response = api.request("POST", "/api/desktop-app/quit/", json={"force": True})
    check(response.status_code == 202, f"quit answered {response.status_code}")
    context.wait_gone("every process to exit after the web's quit")
    step("killing the root process with SIGKILL: its children must follow")
    context.app.open("run", "--no-browser")
    context.wait_ready()
    for process in context.app.roots():
        process.kill()
    context.wait_gone("the sidecars and workers to exit after the root was killed")


def uninstall(context: Context) -> None:
    layout = context.layout
    script = layout.program / "uninstall.sh"
    context.app.open("run", "--no-browser")
    context.wait_ready()
    start_at_login(context, "on")
    refused = subprocess.run(
        ["sh", str(INSTALL_SCRIPT), "--no-start"],
        env=context.environment,
        capture_output=True,
        text=True,
        check=False,
    )
    check(refused.returncode != 0, "the install script replaced an open LibrePhotos")
    step(run_tool([script], context.environment))
    for path in (
        layout.program,
        layout.program.with_name("librephotos-old"),
        layout.menu_entry,
        layout.autostart_entry,
        layout.command,
    ):
        check(not os.path.lexists(path), f"{path} is still there")
    check((layout.data / "db").is_dir(), "the uninstall deleted the library")
    step("installing again finds the library, and the library can go too")
    context.install("--no-start", f"--version={NEXT_VERSION}")
    check_installed(context, NEXT_VERSION)
    context.app.open("run", "--no-browser")
    context.wait_ready()
    context.instance.log_in()
    check(context.instance.photos(), "the photos are gone")
    run_tool([script, "--delete-data"], context.environment)
    check(not layout.data.exists(), "uninstall.sh --delete-data kept the library")
    check(any(layout.library.iterdir()), "the photo files are gone")


RUNNERS: dict[str, Callable[[Context], None]] = {
    "fresh": fresh_install,
    "devices": other_devices,
    "tray": tray,
    "update": update_in_place,
    "autostart": autostart,
    "port": port,
    "failure": failure,
    "quit": quit_scenario,
    "uninstall": uninstall,
}


def parse_args(argv: Sequence[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Install, update, start at login, quit and uninstall the Linux app"
    )
    parser.add_argument("release", type=Path, help="the zip the build made")
    parser.add_argument("--work-dir", type=Path)
    parser.add_argument("--scenarios", default=",".join(SCENARIOS))
    return parser.parse_args(argv)


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(sys.argv[1:] if argv is None else argv)
    work = args.work_dir or Path(tempfile.mkdtemp(prefix="librephotos-linux-"))
    work.mkdir(parents=True, exist_ok=True)
    feed = Feed(work.resolve() / "feed")
    feed.root.mkdir(exist_ok=True)
    with serve(feed) as source:
        context = Context(work.resolve(), args.release.resolve(), feed, source)
        try:
            prepare_releases(context)
            for name in args.scenarios.split(","):
                step(f"=== {name} ===")
                RUNNERS[name](context)
                step(f"=== {name}: passed ===")
        except (
            SmokeError,
            OSError,
            requests.RequestException,
            subprocess.SubprocessError,
        ) as error:
            dump_logs(context.layout.logs)
            running = describe(processes_in(context.layout.program))
            print(f"Linux smoke: FAILED: {error}\nrunning: {running}", flush=True)
            return 1
        finally:
            for process in processes_in(context.layout.program):
                with contextlib.suppress(psutil.Error):
                    process.kill()
    print("Linux smoke: passed", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
