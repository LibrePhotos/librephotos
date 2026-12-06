"""One standalone LibrePhotos per data folder, a tray icon from the first
second, and the previous start's log kept (#2316).

A second double-click while the first start was still migrating (minutes
after an update, with no icon yet) started a full second instance: it
truncated console.log, ran migrate on the same SQLite file, started duplicate
sidecars and a job cluster, and on its way out stopped the first instance's
sidecars.
"""

import os
import subprocess
import sys
import tempfile
import threading
import types
from pathlib import Path
from types import SimpleNamespace
from unittest import skipIf
from unittest.mock import MagicMock, call, patch

from django.test import SimpleTestCase

from api.jobs.pool import Pool, PoolSettings
from api.runtime import supervisor
from api.tests.stubs import stub_modules
from librephotos import (
    app_texts,
    first_start,
    instance_lock,
    root_watch,
    standalone,
    web_port,
)
from librephotos import tray as tray_module


def temporary_data_dir(test: SimpleTestCase) -> str:
    directory = tempfile.TemporaryDirectory()
    test.addCleanup(directory.cleanup)
    data = directory.name
    os.makedirs(os.path.join(data, "logs"))
    patcher = patch.dict(
        os.environ, {"BASE_DATA": data, "BASE_LOGS": os.path.join(data, "logs")}
    )
    patcher.start()
    test.addCleanup(patcher.stop)
    return data


class InstanceLockTest(SimpleTestCase):
    def setUp(self):
        self.data = temporary_data_dir(self)

    def test_only_one_holder_per_data_folder(self):
        first = instance_lock.acquire(self.data)
        self.addCleanup(first.release)
        self.assertIsNotNone(first)
        self.assertIsNone(instance_lock.acquire(self.data))

    def test_the_second_start_reads_where_the_holder_serves(self):
        first = instance_lock.acquire(self.data)
        self.addCleanup(first.release)
        self.assertIsNone(instance_lock.holder_url(self.data))
        first.publish("http://127.0.0.1:8080/")
        self.assertIsNone(instance_lock.acquire(self.data))
        # The failed attempt wrote nothing over the holder's record.
        self.assertEqual(instance_lock.holder_url(self.data), "http://127.0.0.1:8080/")

    def test_a_released_lock_can_be_taken_again(self):
        instance_lock.acquire(self.data).release()
        again = instance_lock.acquire(self.data)
        self.addCleanup(again.release)
        self.assertIsNotNone(again)

    def test_no_or_a_broken_lock_file_has_no_url(self):
        self.assertIsNone(instance_lock.holder_url(self.data))
        with open(instance_lock.lock_path(self.data), "w") as handle:
            handle.write("not json")
        self.assertIsNone(instance_lock.holder_url(self.data))


class ChildrenHoldTheLockTest(SimpleTestCase):
    def setUp(self):
        self.data = temporary_data_dir(self)
        patcher = patch.object(instance_lock, "_shared", [])
        self.shared = patcher.start()
        self.addCleanup(patcher.stop)

    def let_children_go(self):
        while self.shared:
            os.close(self.shared.pop())

    @skipIf(sys.platform == "win32", "Windows ends the children with their job")
    def test_the_folder_stays_locked_until_the_last_child_is_gone(self):
        root = instance_lock.acquire(self.data)
        self.assertIsNotNone(root)
        self.addCleanup(self.let_children_go)
        self.assertTrue(instance_lock.hold_shared(self.data))

        root.release()

        self.assertIsNone(instance_lock.acquire(self.data))
        self.let_children_go()
        again = instance_lock.acquire(self.data)
        self.assertIsNotNone(again)
        again.release()

    @skipIf(sys.platform == "win32", "Windows ends the children with their job")
    def test_a_child_cannot_share_a_folder_a_new_start_is_taking(self):
        taking = instance_lock.open_members(self.data)
        self.addCleanup(os.close, taking)
        self.assertTrue(instance_lock.flock_now(taking, shared=False))

        self.assertFalse(instance_lock.hold_shared(self.data))
        self.assertEqual(self.shared, [])

    @skipIf(sys.platform == "win32", "Windows ends the children with their job")
    def test_the_root_keeps_its_lock_exclusive_while_children_share(self):
        root = instance_lock.acquire(self.data)
        self.addCleanup(root.release)
        self.addCleanup(self.let_children_go)

        self.assertTrue(instance_lock.hold_shared(self.data))
        self.assertIsNone(instance_lock.acquire(self.data))
        with open(instance_lock.lock_path(self.data), "a+b") as other:
            self.assertFalse(instance_lock.try_lock(other))

    def test_without_a_data_folder_a_child_runs_as_before(self):
        self.assertTrue(instance_lock.hold_shared(""))
        self.assertEqual(self.shared, [])

    def test_a_child_of_a_gone_instance_exits_when_it_cannot_share(self):
        with (
            patch.dict(os.environ, {root_watch.ROOT_PID_ENV: "7"}),
            patch.object(root_watch, "_watching", []),
            patch.object(root_watch.sys, "platform", "linux"),
            patch.object(instance_lock, "hold_shared", return_value=False) as held,
            patch.object(root_watch.os, "_exit", side_effect=SystemExit) as exit_now,
            self.assertRaises(SystemExit),
        ):
            root_watch.watch_root()
        held.assert_called_once_with(self.data)
        exit_now.assert_called_once_with(1)


class LateChildTest(SimpleTestCase):
    def watch(self, *, alive):
        steps = []

        def hold(data_dir):
            steps.append("hold")
            return True

        def root_alive(pid):
            steps.append("check")
            return alive

        with (
            patch.dict(os.environ, {root_watch.ROOT_PID_ENV: "7", "BASE_DATA": "d"}),
            patch.object(root_watch, "_watching", []),
            patch.object(root_watch.sys, "platform", "linux"),
            patch.object(instance_lock, "hold_shared", side_effect=hold),
            patch.object(root_watch, "root_alive", side_effect=root_alive),
            patch.object(root_watch, "exit_with_root"),
            patch.object(root_watch.os, "_exit", side_effect=SystemExit) as exit_now,
        ):
            try:
                root_watch.watch_root()
            except SystemExit:
                steps.append("exit")
        return steps, exit_now

    def test_a_child_of_a_root_already_gone_exits_before_it_starts(self):
        steps, exit_now = self.watch(alive=False)

        self.assertEqual(steps, ["hold", "check", "exit"])
        exit_now.assert_called_once_with(1)

    def test_a_child_of_a_live_root_carries_on(self):
        steps, exit_now = self.watch(alive=True)

        self.assertEqual(steps, ["hold", "check"])
        exit_now.assert_not_called()


class SecondStartTest(SimpleTestCase):
    """A start while another holds the folder only waits and opens the browser."""

    def setUp(self):
        self.data = temporary_data_dir(self)
        self.first = instance_lock.acquire(self.data)
        self.addCleanup(self.first.release)
        self.first.publish("http://127.0.0.1:8080/")

    def second_start(self, answers, tray=False):
        startup = standalone.Startup()
        with (
            patch.object(standalone, "_already_running", side_effect=answers),
            patch.object(standalone, "_capture_console_output") as console_log,
            patch.object(standalone, "_take_children_down_with_us") as job,
            patch.object(standalone, "run_teed") as teed,
            patch.object(standalone, "_OTHER_INSTANCE_POLL_SECONDS", 0),
            patch.object(startup, "show_tray") as show_tray,
            patch.object(startup, "notify") as notify,
            patch("django.setup") as setup,
            patch("webbrowser.open") as browser,
        ):
            standalone.run_server("127.0.0.1", 8000, True, tray, startup)
        teed.assert_not_called()
        console_log.assert_not_called()
        job.assert_not_called()
        setup.assert_not_called()
        return browser, show_tray, notify

    def test_it_waits_for_the_first_then_opens_the_browser_on_it(self):
        browser, show_tray, notify = self.second_start([False, False, True], True)
        browser.assert_called_once_with("http://127.0.0.1:8080/")
        show_tray.assert_called_once_with(standalone.STATUS_WAITING)
        notify.assert_called_once_with(*standalone.NOTICE_OPENS_SOON)

    def test_a_running_first_instance_opens_at_once_without_a_notification(self):
        browser, show_tray, notify = self.second_start([True], True)
        browser.assert_called_once_with("http://127.0.0.1:8080/")
        show_tray.assert_not_called()
        notify.assert_not_called()

    def test_a_first_instance_that_never_answers_is_reported(self):
        with (
            patch.object(standalone, "OTHER_INSTANCE_TIMEOUT_SECONDS", 0),
            self.assertRaisesMessage(standalone.StartupError, "does not answer"),
        ):
            self.second_start(lambda url: False)

    def test_it_starts_once_the_other_instance_lets_go_of_the_folder(self):
        startup = standalone.Startup()
        real_acquire = instance_lock.acquire
        taken = []

        def gone(url):
            self.first.release()
            return False

        def acquire(data_dir):
            lock = real_acquire(data_dir)
            if lock is not None:
                taken.append(lock)
                self.addCleanup(lock.release)
            return lock

        with (
            patch.object(standalone, "_already_running", side_effect=gone),
            patch.object(instance_lock, "acquire", side_effect=acquire),
            patch.object(standalone, "_OTHER_INSTANCE_POLL_SECONDS", 0),
            patch.object(standalone, "OTHER_INSTANCE_TIMEOUT_SECONDS", 0),
            patch.object(startup, "notify"),
            patch.object(standalone, "_capture_console_output"),
            patch.object(standalone, "sync_installed_version"),
            patch.object(standalone, "claim_port", side_effect=RuntimeError("started")),
            self.assertRaisesMessage(RuntimeError, "started"),
        ):
            standalone.run_server("127.0.0.1", 8000, False, False, startup)
        self.assertEqual(len(taken), 1)

    def test_quit_while_waiting_stops_waiting(self):
        startup = standalone.Startup()
        startup.quit()
        with (
            patch.object(standalone, "_already_running", return_value=False),
            patch("webbrowser.open") as browser,
        ):
            standalone.run_server("127.0.0.1", 8000, True, False, startup)
        browser.assert_not_called()


def fake_process(pid, cmdline):
    process = MagicMock()
    process.info = {"pid": pid, "name": cmdline[0]}
    process.cmdline.return_value = cmdline
    return process


class ShutdownOnlyOwnProcessesTest(SimpleTestCase):
    def test_another_instances_sidecar_is_left_running(self):
        own = fake_process(101, ["librephotos-thumbnails.exe", "service", "thumbnail"])
        foreign = fake_process(
            202, ["librephotos-thumbnails.exe", "service", "thumbnail"]
        )
        with (
            patch.object(standalone, "own_process_ids", return_value={101}),
            patch("psutil.process_iter", return_value=[own, foreign]),
            patch("psutil.wait_procs", return_value=([own], [])),
        ):
            standalone._shutdown(None)
        own.terminate.assert_called_once_with()
        foreign.terminate.assert_not_called()

    def test_without_a_job_the_descendants_are_ours(self):
        children = [SimpleNamespace(pid=5), SimpleNamespace(pid=6)]
        with (
            patch.object(standalone, "_job_process_ids", return_value=None),
            patch("psutil.Process") as process,
        ):
            process.return_value.children.return_value = children
            self.assertEqual(standalone.own_process_ids(), {5, 6})

    def test_the_job_lists_them_on_windows(self):
        with patch.object(
            standalone, "_job_process_ids", return_value={os.getpid(), 7, 8}
        ):
            self.assertEqual(standalone.own_process_ids(), {7, 8})

    def test_no_job_no_list(self):
        with patch.object(standalone, "_job_handles", []):
            self.assertIsNone(standalone._job_process_ids())

    def test_stop_service_without_a_filter_still_stops_every_copy(self):
        processes = [
            fake_process(pid, ["python", "service/exif/main.py"]) for pid in (1, 2)
        ]
        with (
            patch("psutil.process_iter", return_value=processes),
            patch("psutil.wait_procs", return_value=(processes, [])),
        ):
            self.assertTrue(supervisor.stop_service("exif"))
        for process in processes:
            process.terminate.assert_called_once_with()


SIDECAR = """
import time

print("ready", flush=True)
time.sleep(60)
"""
WORKERS_AT_WORK = """
import pathlib, sys, time
import psutil

stop_file, report, sidecar = pathlib.Path(sys.argv[1]), sys.argv[2], int(sys.argv[3])
print("ready", flush=True)
while not stop_file.exists():
    time.sleep(0.02)
time.sleep(0.5)
pathlib.Path(report).write_text(str(psutil.pid_exists(sidecar)))
"""


class ShutdownOrderTest(SimpleTestCase):
    def setUp(self):
        self.data = Path(temporary_data_dir(self))

    def start(self, *command: str) -> subprocess.Popen[bytes]:
        process = subprocess.Popen([sys.executable, *command], stdout=subprocess.PIPE)
        self.addCleanup(process.wait)
        self.addCleanup(process.kill)
        self.assertIsNotNone(process.stdout)
        assert process.stdout is not None
        self.addCleanup(process.stdout.close)
        process.stdout.readline()
        return process

    def test_the_workers_finish_their_task_before_the_sidecars_stop(self):
        script = self.data / "service" / "exif" / "main.py"
        script.parent.mkdir(parents=True)
        script.write_text(SIDECAR)
        report = self.data / "sidecar-was-running"
        sidecar = self.start(str(script))
        workers = self.start(
            "-c",
            WORKERS_AT_WORK,
            standalone.workers_stop_file(),
            str(report),
            str(sidecar.pid),
        )

        standalone._shutdown(workers)

        self.assertEqual(report.read_text(), "True")
        self.assertIsNotNone(workers.poll())
        self.assertIsNotNone(sidecar.poll())

    def shut_down_interrupted(self, cluster: MagicMock) -> list[str]:
        stopped: list[str] = []
        cluster.poll.return_value = None
        with (
            patch.object(standalone, "own_process_ids", return_value={101}),
            patch(
                "api.jobs.pool.kill_tree",
                side_effect=lambda pid: stopped.append("workers"),
            ),
            patch.object(
                supervisor,
                "stop_service",
                side_effect=lambda service, only: stopped.append(service),
            ),
            patch.object(supervisor, "stop_extra_replicas"),
        ):
            try:
                standalone._shutdown(cluster)
            except KeyboardInterrupt, OSError:
                stopped.append("interrupted")
        return stopped

    def test_a_second_ctrl_c_still_stops_the_workers_and_the_sidecars(self):
        cluster = MagicMock()
        cluster.wait.side_effect = KeyboardInterrupt

        self.assertEqual(
            self.shut_down_interrupted(cluster),
            ["workers", *supervisor.SERVICES, "interrupted"],
        )

    def test_a_data_folder_that_went_away_still_stops_them(self):
        with patch.object(
            standalone,
            "workers_stop_file",
            return_value=str(self.data / "gone" / "stop"),
        ):
            stopped = self.shut_down_interrupted(MagicMock())

        self.assertEqual(stopped, ["workers", *supervisor.SERVICES, "interrupted"])

    def test_a_quit_while_the_workers_still_start_stops_them(self):
        stop_file = standalone.workers_stop_file()
        Path(stop_file).touch()
        pool = Pool(PoolSettings(workers=1))

        pool.stop_when_file_appears(stop_file)
        pool.periodic[-1].action()

        self.assertTrue(pool.stopping.is_set())


BACKUP_BEFORE_UPDATE = [
    "Backed up the database to C:\\data\\db\\backups\\x.sqlite3 before applying "
    "7 pending migrations"
]


class StartupStatusTest(SimpleTestCase):
    """The tray is there before migrate and says what is happening."""

    def setUp(self):
        self.database = Path(temporary_data_dir(self), *first_start.DATABASE_PARTS)
        self.database.parent.mkdir()
        self.database.touch()

    def start(self, backup_lines, migrate_lines, quit_during_migrate=False):
        order = []
        startup = standalone.Startup()
        claim = web_port.Claim(8000, [])

        def teed(argv, startup_arg=None, on_line=None):
            step = argv[-2] if argv[-1].startswith("--") else argv[-1]
            order.append(step)
            if "backup_database" in argv:
                return 0, backup_lines
            for line in migrate_lines:
                on_line(line)
            if quit_during_migrate:
                startup_arg.quit()
                return 1, []
            return 0, migrate_lines

        with (
            patch.object(standalone, "_already_running", return_value=False),
            patch.object(instance_lock, "acquire", return_value=MagicMock()),
            patch.object(standalone, "_capture_console_output"),
            patch.object(standalone, "claim_port", return_value=claim),
            patch.object(standalone, "_take_children_down_with_us"),
            patch.object(
                startup, "show_tray", side_effect=lambda: order.append("tray")
            ),
            patch.object(
                startup, "show_page", side_effect=lambda: order.append("page")
            ),
            patch("webbrowser.open", side_effect=lambda url: order.append("browser")),
            patch.object(
                startup,
                "set_phase",
                side_effect=lambda *phase: order.append(phase),
            ),
            patch.object(startup, "notify") as notify,
            patch.object(startup, "status") as status,
            patch.object(standalone, "run_teed", side_effect=teed),
            patch("django.setup", side_effect=RuntimeError("stop here")) as setup,
            patch.object(standalone, "_shutdown"),
        ):
            try:
                standalone.run_server(
                    "127.0.0.1", 8000, self.open_browser, True, startup
                )
            except RuntimeError:
                pass
        return order, notify, status, setup

    open_browser = False

    def test_the_icon_comes_before_the_backup_and_migrate(self):
        order, _, _, _ = self.start([], [])
        self.assertEqual(
            order,
            [
                ("starting",),
                "tray",
                "page",
                "backup_database",
                "migrate",
                ("starting",),
                ("failed", "unknown"),
                "page",
            ][: len(order)],
        )
        self.assertIn("migrate", order)

    def test_the_browser_opens_on_the_start_up_page_at_once(self):
        self.open_browser = True
        order, _, _, _ = self.start([], [])
        self.assertEqual(order[1:5], ["tray", "page", "browser", "backup_database"])

    def test_the_page_says_updating_while_migrations_run(self):
        applying = ["  Applying api.0160_x... OK\n", "  Applying api.0161_x... OK\n"]
        order, _, _, _ = self.start(BACKUP_BEFORE_UPDATE, applying)
        phases = [step for step in order if isinstance(step, tuple)]
        self.assertEqual(
            phases, [("starting",), ("updating",), ("updating",), ("starting",)]
        )

    def test_a_first_start_never_says_updating(self):
        self.database.unlink()
        for backup in (
            ["There is no database file yet: nothing to back up."],
            BACKUP_BEFORE_UPDATE,
        ):
            with self.subTest(backup=backup):
                order, notify, status, _ = self.start(
                    backup, ["  Applying api.0001_squashed_0100... OK\n"]
                )
                phases = {step for step in order if isinstance(step, tuple)}
                self.assertEqual(phases, {("setup",)})
                notify.assert_called_once_with(*standalone.NOTICE_SETUP)
                self.assertIn(
                    call(standalone.STATUS_DATABASE_SETUP.format(done=1)),
                    status.call_args_list,
                )
                self.database.touch()

    def test_after_the_first_start_an_update_is_an_update(self):
        self.database.unlink()
        self.assertTrue(first_start.begin(os.environ["BASE_DATA"]))
        self.database.touch()
        self.assertTrue(first_start.begin(os.environ["BASE_DATA"]))
        first_start.finish(os.environ["BASE_DATA"])
        self.assertFalse(first_start.begin(os.environ["BASE_DATA"]))

    def test_nothing_to_migrate_stays_starting(self):
        order, _, _, _ = self.start([], ["No migrations to apply.\n"])
        phases = [step for step in order if isinstance(step, tuple)]
        self.assertEqual(phases, [("starting",), ("starting",)])

    def test_an_update_says_so_once_and_counts(self):
        applying = [f"  Applying api.016{n}_x... OK\n" for n in range(3)]
        _, notify, status, _ = self.start(BACKUP_BEFORE_UPDATE, applying)
        notify.assert_called_once_with(*standalone.NOTICE_UPDATE)
        statuses = [str(c.args[0]) for c in status.call_args_list]
        self.assertEqual(statuses[0], "Updating the database (0 of 7)")
        self.assertIn("Updating the database (3 of 7)", statuses)
        self.assertEqual(statuses[-1], str(standalone.STATUS_SERVICES))

    def test_nothing_to_migrate_means_no_notification(self):
        _, notify, _, _ = self.start(
            ["No pending migrations: no backup needed."], ["No migrations to apply.\n"]
        )
        notify.assert_not_called()

    def test_quit_during_migrate_starts_nothing_else(self):
        with self.assertRaises(standalone.StartupCancelledError):
            self.start(BACKUP_BEFORE_UPDATE, [], quit_during_migrate=True)

    def test_quit_is_quiet(self):
        with (
            patch.object(standalone, "prepare_environment"),
            patch.object(
                standalone,
                "run_server",
                side_effect=standalone.StartupCancelledError,
            ),
            patch.object(standalone, "_report_failure") as report,
        ):
            standalone.main(["run"])
        report.assert_not_called()


class QuitTest(SimpleTestCase):
    def test_quit_terminates_the_running_child_and_stops_the_server(self):
        startup = standalone.Startup()
        child = MagicMock()
        child.poll.return_value = None
        startup.track(child)
        startup.server = SimpleNamespace(should_exit=False)
        startup.quit()
        child.terminate.assert_called_once_with()
        self.assertTrue(startup.server.should_exit)
        with self.assertRaises(standalone.StartupCancelledError):
            startup.check()

    def test_a_child_started_after_quit_is_terminated_at_once(self):
        startup = standalone.Startup()
        startup.quit()
        child = MagicMock()
        startup.track(child)
        child.terminate.assert_called_once_with()


class PendingMigrationCountTest(SimpleTestCase):
    def test_reads_the_backup_report(self):
        self.assertEqual(standalone.pending_migration_count(BACKUP_BEFORE_UPDATE), 7)
        self.assertEqual(
            standalone.pending_migration_count(
                ["Backed up the database to x before applying 1 pending migrations"]
            ),
            1,
        )

    def test_none_without_one(self):
        self.assertIsNone(standalone.pending_migration_count(["No pending migrations"]))


class KeptLogTest(SimpleTestCase):
    def test_the_previous_console_log_is_kept(self):
        data = temporary_data_dir(self)
        logs = os.path.join(data, "logs")
        with open(os.path.join(logs, "console.log"), "w") as handle:
            handle.write("why the last start failed")
        with (
            patch.object(
                standalone,
                "__compiled__",
                SimpleNamespace(standalone=True),
                create=True,
            ),
            patch.object(standalone, "_output_is_discarded", return_value=True),
            patch.object(standalone, "_redirect_output") as redirect,
            patch.dict(os.environ),
        ):
            standalone._capture_console_output()
        with open(os.path.join(logs, "console.previous.log")) as handle:
            self.assertEqual(handle.read(), "why the last start failed")
        redirect.assert_called_once_with(os.path.join(logs, "console.log"), "w")

    def test_a_first_start_has_nothing_to_keep(self):
        data = temporary_data_dir(self)
        with (
            patch.object(
                standalone,
                "__compiled__",
                SimpleNamespace(standalone=True),
                create=True,
            ),
            patch.object(standalone, "_output_is_discarded", return_value=True),
            patch.object(standalone, "_redirect_output") as redirect,
            patch.dict(os.environ),
        ):
            standalone._capture_console_output()
        redirect.assert_called_once()
        self.assertFalse(
            os.path.exists(os.path.join(data, "logs", "console.previous.log"))
        )


class FakeIcon:
    def __init__(self, name, image, title, menu):
        self.title = title
        self.menu = menu
        self.updates = 0
        self.notified = []
        self.stopped = threading.Event()

    def run(self, setup=None):
        if setup is not None:
            setup(self)
        self.stopped.wait(30)

    def update_menu(self):
        self.updates += 1

    def notify(self, message, title=None):
        self.notified.append((title, message))

    def stop(self):
        self.stopped.set()


def fake_pystray():
    module = types.ModuleType("pystray")
    module.Icon = FakeIcon
    module.MenuItem = lambda text, action, **kwargs: SimpleNamespace(
        text=text, action=action, **kwargs
    )
    menu = lambda *items: list(items)  # noqa: E731
    menu.SEPARATOR = None
    module.Menu = menu
    return module


def make_tray(test, **setup):
    from librephotos.tray import Tray, TraySetup

    given = {
        "on_open": lambda: None,
        "image": MagicMock(),
        "status": standalone.STATUS_STARTING,
        "on_quit": lambda: None,
        "folders": ("d", "l"),
        "help_url": "https://docs.librephotos.com/",
        **setup,
    }
    with stub_modules({"pystray": fake_pystray()}):
        tray = Tray(TraySetup(**given))
    test.addCleanup(tray.stop)
    tray._shown.wait(1)
    return tray


def menu_items(menu):
    for item in menu:
        if item is None:
            continue
        yield item
        if isinstance(item.action, list):
            yield from menu_items(item.action)


def menu_item(tray, text):
    return next(item for item in menu_items(tray.icon.menu) if item.text == text.shown)


class TrayTest(SimpleTestCase):
    def test_the_first_menu_line_is_the_greyed_status(self):
        tray = make_tray(self)
        status_item = tray.icon.menu[0]
        self.assertFalse(status_item.enabled)
        self.assertEqual(status_item.text(status_item), "Starting...")
        self.assertEqual(tray.icon.title, "LibrePhotos: Starting...")

    def test_a_new_status_reaches_tooltip_and_menu(self):
        tray = make_tray(self)
        tray.set_status(standalone.STATUS_DATABASE_UPDATE.format(done=3, total=7))
        self.assertEqual(tray.icon.title, "LibrePhotos: Updating the database (3 of 7)")
        self.assertEqual(tray.icon.menu[0].text(None), "Updating the database (3 of 7)")
        self.assertEqual(tray.icon.updates, 1)

    def test_the_name_is_not_said_twice(self):
        tray = make_tray(self, status=standalone.STATUS_RUNNING)
        self.assertEqual(tray.icon.title, "LibrePhotos is running")

    def test_open_calls_back(self):
        opened = MagicMock()
        item = menu_item(make_tray(self, on_open=opened), tray_module.MENU_OPEN)
        self.assertTrue(item.default)
        item.action(None, None)
        opened.assert_called_once_with()

    def test_help_opens_the_documentation(self):
        opened = threading.Event()
        tray = make_tray(self, help_url="https://docs.librephotos.com/x")
        with patch(
            "librephotos.tray.webbrowser.open", side_effect=lambda url: opened.set()
        ) as browser:
            menu_item(tray, tray_module.MENU_HELP).action(None, None)
            self.assertTrue(opened.wait(5))
        browser.assert_called_once_with("https://docs.librephotos.com/x")

    def test_the_technical_items_are_one_level_down(self):
        tray = make_tray(self)
        top = [
            item.text for item in tray.icon.menu if item and isinstance(item.text, str)
        ]
        self.assertEqual(
            top,
            [
                "Open my photos",
                "Open in browser",
                "Start when the computer starts",
                "Help",
                "More",
                "Quit LibrePhotos",
            ],
        )
        more = menu_item(tray, tray_module.MENU_MORE).action
        self.assertEqual(
            [item.text for item in more],
            ["Check for updates", "Open data folder", "Open logs"],
        )

    def test_start_with_the_computer_is_a_tick(self):
        autostart = MagicMock()
        autostart.is_on.return_value = False
        tray = make_tray(self, autostart=autostart)
        item = menu_item(tray, tray_module.MENU_AUTOSTART)
        self.assertTrue(item.visible)
        self.assertFalse(item.checked(item))
        item.action(None, item)
        autostart.set.assert_called_once_with(True)
        self.assertFalse(menu_item(make_tray(self), tray_module.MENU_AUTOSTART).visible)

    def test_quit_leaves_the_icon_until_everything_has_ended(self):
        startup = standalone.Startup()
        tray = make_tray(self, on_quit=startup.quit, status=standalone.STATUS_RUNNING)
        startup.tray = tray
        quit_item = menu_item(tray, tray_module.MENU_QUIT)
        self.assertTrue(quit_item.enabled(quit_item))
        quit_item.action(tray.icon, quit_item)
        self.assertTrue(startup.cancelled)
        self.assertFalse(tray.icon.stopped.is_set())
        self.assertEqual(tray.icon.title, "LibrePhotos: Closing...")
        self.assertFalse(quit_item.enabled(quit_item))
        startup.close()
        self.assertTrue(tray.icon.stopped.is_set())
        self.assertFalse(tray._thread.is_alive())

    def test_nothing_replaces_closing(self):
        tray = make_tray(self)
        tray.close_down(standalone.STATUS_CLOSING)
        tray.set_status(standalone.STATUS_RUNNING)
        tray.set_update(standalone.STATUS_WAITING, MagicMock())
        self.assertEqual(tray.status, standalone.STATUS_CLOSING)
        self.assertEqual(tray.icon.title, "LibrePhotos: Closing...")
        self.assertFalse(tray._update_enabled(None))

    def test_an_update_says_it_restarts(self):
        startup = standalone.Startup()
        startup.tray = make_tray(self)
        startup.handed_over = True
        startup.quit()
        self.assertEqual(startup.tray.status, standalone.STATUS_RESTARTING)

    def test_a_server_that_stops_by_itself_shows_closing_too(self):
        startup = standalone.Startup()
        startup.server = MagicMock(should_exit=False)
        self.assertFalse(startup.closing)
        startup.server.should_exit = True
        self.assertTrue(startup.closing)

    def test_a_tray_made_after_quit_says_closing(self):
        startup = standalone.Startup()
        temporary_data_dir(self)
        startup._cancelled.set()
        startup.main_thread = MagicMock()
        with patch("librephotos.tray.Tray") as made:
            startup.show_tray()
        made.return_value.close_down.assert_called_once_with(standalone.STATUS_CLOSING)

    def test_notify(self):
        tray = make_tray(self)
        tray.notify(*standalone.NOTICE_UPDATE)
        title, text = standalone.NOTICE_UPDATE
        self.assertEqual(tray.icon.notified, [(title.shown, text.shown)])

    def test_the_menu_speaks_the_computers_language(self):
        with patch.object(app_texts._chosen, "language", "de"):
            tray = make_tray(self, status=standalone.STATUS_RUNNING)
            self.assertEqual(tray.icon.title, "LibrePhotos läuft")
            self.assertEqual(tray.icon.menu[-1].text, "LibrePhotos beenden")

    def test_show_tray_is_windows_only_and_survives_a_missing_pystray(self):
        startup = standalone.Startup()
        temporary_data_dir(self)
        with patch("librephotos.tray.Tray", side_effect=ImportError("no pystray")):
            startup.show_tray()
        self.assertIsNone(startup.tray)
        if sys.platform != "win32":
            with patch("librephotos.tray.Tray") as tray:
                startup.show_tray()
            tray.assert_not_called()
