import errno
import json
import os
import socket
import sys
import threading
import time
from collections.abc import Callable
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import skipUnless
from unittest.mock import MagicMock, patch

from django.test import SimpleTestCase

from api.tests.infra.test_standalone_single_instance import temporary_data_dir
from librephotos import standalone, web_port
from librephotos.updater import Launch

HOST = "127.0.0.1"


def program(host: str = HOST, port: int = 0) -> socket.socket:
    family = socket.AF_INET6 if ":" in host else socket.AF_INET
    blocker = socket.socket(family, socket.SOCK_STREAM)
    blocker.bind((host, port))
    blocker.listen()
    return blocker


def port_of(listening: socket.socket) -> int:
    port = listening.getsockname()[1]
    assert isinstance(port, int)
    return port


def free_ports(count: int) -> list[int]:
    held = [program() for _ in range(count)]
    ports = [port_of(each) for each in held]
    for each in held:
        each.close()
    return ports


class ClaimFreeTest(SimpleTestCase):
    def setUp(self) -> None:
        self.data = temporary_data_dir(self)
        self.usual, self.first, self.second = free_ports(3)
        usual = patch.object(web_port, "DEFAULT_PORT", self.usual)
        usual.start()
        self.addCleanup(usual.stop)

    def claim(self) -> web_port.Claim:
        claim = web_port.claim_free(HOST, self.data, (self.first, self.second))
        self.addCleanup(claim.close)
        return claim

    def occupy(self, port: int, host: str = HOST) -> socket.socket:
        blocker = program(host, port)
        self.addCleanup(blocker.close)
        return blocker

    def ports(self, claim: web_port.Claim) -> list[int]:
        return [port_of(held) for held in claim.sockets]

    def test_the_usual_port_when_it_is_free(self) -> None:
        claim = self.claim()
        self.assertEqual((claim.port, claim.new_address), (self.usual, False))
        self.assertFalse(os.path.exists(web_port.record_path(self.data)))

    def test_another_one_when_a_program_uses_it_and_the_same_one_next_time(
        self,
    ) -> None:
        self.occupy(self.usual)
        claim = self.claim()
        self.assertEqual((claim.port, claim.new_address), (self.first, True))
        claim.close()
        again = web_port.claim_free(HOST, self.data, (self.second, self.first))
        self.addCleanup(again.close)
        self.assertEqual((again.port, again.new_address), (self.first, False))

    def test_both_addresses_work_once_the_usual_port_is_free_again(self) -> None:
        blocker = self.occupy(self.usual)
        self.claim().close()
        blocker.close()
        claim = self.claim()
        self.assertEqual(claim.port, self.usual)
        self.assertEqual(self.ports(claim), [self.usual, self.first])

    def test_a_remembered_port_that_is_taken_too_is_replaced(self) -> None:
        self.occupy(self.usual)
        self.claim().close()
        self.occupy(self.first)
        claim = self.claim()
        self.assertEqual((claim.port, claim.new_address), (self.second, True))
        self.assertEqual(web_port.remembered_port(self.data), self.second)

    def test_a_program_listening_everywhere_is_not_pushed_aside(self) -> None:
        self.occupy(self.usual, "0.0.0.0")
        self.assertEqual(self.claim().port, self.first)

    def test_nothing_free_is_said_plainly(self) -> None:
        for port in (self.usual, self.first, self.second):
            self.occupy(port)
        with self.assertRaises(web_port.NoFreePortError):
            self.claim()

    def test_a_folder_that_cannot_be_written_still_gets_a_port(self) -> None:
        self.occupy(self.usual)
        with (
            patch.object(web_port.os, "replace", side_effect=OSError("full")),
            self.assertLogs(web_port.logger, "WARNING"),
        ):
            self.assertEqual(self.claim().port, self.first)


class RememberedPortTest(SimpleTestCase):
    def test_only_a_sensible_port_is_read(self) -> None:
        data = temporary_data_dir(self)
        self.assertIsNone(web_port.remembered_port(data))
        contents: tuple[object, ...] = (
            [8020],
            {"port": "8020"},
            {"port": True},
            {"port": 0},
            {"port": 70000},
            {"port": web_port.DEFAULT_PORT},
        )
        for content in contents:
            with self.subTest(content=content):
                with open(web_port.record_path(data), "w") as handle:
                    json.dump(content, handle)
                self.assertIsNone(web_port.remembered_port(data))
        with open(web_port.record_path(data), "w") as handle:
            handle.write("{")
        self.assertIsNone(web_port.remembered_port(data))

    def test_no_candidate_is_a_port_of_a_background_service(self) -> None:
        from api.runtime import replicas
        from api.runtime.sidecars import SERVICES

        used = {
            replicas.replica_port(port, index)
            for port in SERVICES.values()
            for index in range(replicas.MAX_REPLICAS)
        }
        self.assertFalse(used & {web_port.DEFAULT_PORT, *web_port.OTHER_PORTS})


class ListenTest(SimpleTestCase):
    def test_loopback_hosts(self) -> None:
        for host in ("127.0.0.1", "localhost", "::1"):
            self.assertTrue(web_port.is_loopback(host), host)
        for host in ("0.0.0.0", "::", "192.168.1.5", "photos.example"):
            self.assertFalse(web_port.is_loopback(host), host)

    def test_localhost_listens_on_every_address_it_has(self) -> None:
        (port,) = free_ports(1)
        opened = web_port.listen("localhost", port)
        self.addCleanup(lambda: [each.close() for each in opened])
        with socket.create_connection(("localhost", port), 5):
            pass

    def test_an_address_this_computer_does_not_have_is_skipped(self) -> None:
        real = web_port._listening_socket

        def only_ipv4(
            family: int,
            kind: int,
            proto: int,
            address: web_port.Address,
            shared: bool,
        ) -> socket.socket:
            if family != socket.AF_INET:
                raise OSError(errno.EADDRNOTAVAIL, "no")
            return real(family, kind, proto, address, shared)

        found = [
            (socket.AF_INET6, socket.SOCK_STREAM, 0, "", ("::1", 0, 0, 0)),
            (socket.AF_INET, socket.SOCK_STREAM, 0, "", (HOST, 0)),
        ]
        with (
            patch.object(web_port, "_listening_socket", side_effect=only_ipv4),
            patch.object(web_port.socket, "getaddrinfo", return_value=found),
        ):
            opened = web_port.listen("localhost", 0)
        self.assertEqual(len(opened), 1)
        opened[0].close()


@skipUnless(sys.platform == "linux", "the other systems share ports in their own way")
class SharedPortTest(SimpleTestCase):
    def test_everybody_gets_the_port_this_computer_already_has(self) -> None:
        [own] = web_port.listen(HOST, 0)
        claim = web_port.Claim(port_of(own), [own])
        self.addCleanup(claim.close)
        with self.assertRaises(OSError):
            web_port.listen("0.0.0.0", claim.port, shared=True)
        self.assertTrue(claim.hold_own_address())
        [everybody] = web_port.listen("0.0.0.0", claim.port, shared=True)
        self.addCleanup(everybody.close)
        with self.assertRaises(OSError):
            web_port.listen(HOST, claim.port)
        own.settimeout(3)
        with socket.create_connection((HOST, claim.port), 3) as visitor:
            accepted, peer = own.accept()
            accepted.close()
            self.assertEqual(peer, visitor.getsockname())


class ClaimPortTest(SimpleTestCase):
    def setUp(self) -> None:
        self.data = temporary_data_dir(self)

    def test_a_port_the_user_gave_is_never_replaced(self) -> None:
        blocker = program()
        self.addCleanup(blocker.close)
        port = port_of(blocker)
        with self.assertRaisesMessage(standalone.StartupError, f"Port {port}"):
            standalone.claim_port(HOST, port, self.data)
        self.assertFalse(os.path.exists(web_port.record_path(self.data)))

    def test_other_devices_keep_finding_the_usual_port(self) -> None:
        with (
            patch.object(web_port, "claim_free") as free,
            patch.object(web_port, "claim_given") as given,
        ):
            standalone.claim_port("0.0.0.0", None, self.data)
            given.assert_called_once_with("0.0.0.0", web_port.DEFAULT_PORT)
            free.assert_not_called()
            standalone.claim_port(HOST, None, self.data)
            free.assert_called_once_with(HOST, self.data)

    def test_no_free_port_at_all_is_the_ports_failure(self) -> None:
        with (
            patch.object(web_port, "claim_free", side_effect=web_port.NoFreePortError),
            self.assertRaises(standalone.StartupError) as raised,
        ):
            standalone.claim_port(HOST, None, self.data)
        self.assertEqual(raised.exception.reason_code, "ports")
        self.assertIn("Restart the computer", str(raised.exception))


class AlreadyRunningTest(SimpleTestCase):
    def server(self, body: bytes) -> str:
        class Handler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                self.send_response(200)
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, format: str, *args: object) -> None:
                return

        server = HTTPServer((HOST, 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return standalone.web_address(HOST, server.server_address[1])

    def test_only_librephotos_counts_as_librephotos(self) -> None:
        cases: dict[bytes, bool] = {
            b'{"status": "ok"}': True,
            b'{"status": "ok", "starting": true}': True,
            b'{"status": "ok", "starting": true, "failed": true}': False,
            b"<!doctype html><title>Another program</title>": False,
            b'["ok"]': False,
        }
        for body, expected in cases.items():
            with self.subTest(body=body):
                url = self.server(body)
                self.assertIs(standalone._already_running(url), expected)


class StartupTest(SimpleTestCase):
    def setUp(self) -> None:
        self.data = temporary_data_dir(self)
        self.startup = standalone.Startup()
        self.addCleanup(self.startup.close)

    def claim(self) -> str:
        (port,) = free_ports(1)
        self.startup.claim = web_port.claim_given(HOST, port)
        return standalone.web_address(HOST, port)

    def wait_for(self, condition: Callable[[], bool]) -> None:
        deadline = time.monotonic() + 5
        while not condition():
            self.assertLess(time.monotonic(), deadline)
            time.sleep(0.01)

    def opened(self, act: Callable[[], None]) -> list[str]:
        seen: list[str] = []
        came = threading.Event()

        def record(url: str) -> bool:
            seen.append(url)
            came.set()
            return True

        with patch("webbrowser.open", side_effect=record):
            act()
            came.wait(1)
        return seen

    def test_opening_it_again_opens_the_address_it_runs_at(self) -> None:
        self.startup.arrive("http://x:8020/", open_browser=False)
        self.assertEqual(self.opened(self.startup.open), ["http://x:8020/"])

    def test_opening_it_before_the_page_is_there_opens_it_once_it_is(self) -> None:
        self.startup.open()
        seen = self.opened(lambda: self.startup.arrive("http://x:8000/", False))
        self.assertEqual(seen, ["http://x:8000/"])

    def test_started_at_login_no_browser_opens_by_itself(self) -> None:
        self.assertEqual(
            self.opened(lambda: self.startup.arrive("http://x:8000/", False)), []
        )

    def test_opening_it_while_it_quits_starts_it_again(self) -> None:
        self.startup.launch = standalone_launch("run", "--no-browser")
        self.startup.arrive("http://x:8000/", open_browser=False)
        self.startup.quit()
        self.assertEqual(self.opened(self.startup.open), [])
        with (
            patch.object(standalone, "standalone_executable", return_value="x"),
            patch("librephotos.updater.spawn_outside_job", return_value=True) as spawn,
        ):
            standalone.start_again_if_asked(self.startup)
            command = spawn.call_args.args[0]
            self.assertEqual(command[-1], "run")
            spawn.reset_mock()
            self.startup.handed_over = True
            standalone.start_again_if_asked(self.startup)
        spawn.assert_not_called()

    def test_quit_alone_starts_nothing(self) -> None:
        self.startup.launch = standalone_launch("run")
        self.startup.quit()
        with (
            patch.object(standalone, "standalone_executable", return_value="x"),
            patch("librephotos.updater.spawn_outside_job") as spawn,
        ):
            standalone.start_again_if_asked(self.startup)
        spawn.assert_not_called()

    def test_the_failure_is_on_the_page_even_after_the_server_had_the_port(
        self,
    ) -> None:
        import requests

        url = self.claim()
        self.startup.show_page()
        self.startup.close_page()
        self.startup.fail(standalone.StartupError("x", "disk_full"))
        page = requests.get(url, timeout=5)
        self.assertIn("not enough free space", page.text)
        self.assertFalse(standalone._already_running(url))

    def test_a_read_failure_needs_no_box(self) -> None:
        import requests

        url = self.claim()
        self.startup.show_page()
        with (
            patch("webbrowser.open"),
            patch.object(standalone, "_report_failure") as report,
        ):
            self.startup.arrive(url, open_browser=True)
            self.startup.fail(RuntimeError("boom"))
            requests.get(f"{url}api/healthz/ready/?page=visible", timeout=5)
            standalone.end_failed_start(self.startup, RuntimeError("boom"), "boom")
        report.assert_not_called()

    def test_a_page_another_start_opened_gets_to_read_the_failure(self) -> None:
        import requests

        url = self.claim()
        self.startup.show_page()
        self.startup.arrive(url, open_browser=False)
        self.assertFalse(self.startup.a_page_is_open())
        requests.get(url, timeout=5)
        self.wait_for(self.startup.a_page_is_open)

        def read_later() -> None:
            requests.get(f"{url}api/healthz/ready/?page=visible", timeout=5)

        later = threading.Timer(0.5, read_later)
        with patch.object(standalone, "_report_failure") as report:
            self.startup.fail(RuntimeError("boom"))
            later.start()
            standalone.end_failed_start(self.startup, RuntimeError("boom"), "boom")
        later.join()
        report.assert_not_called()

    def test_a_page_closed_long_ago_does_not_delay_the_box(self) -> None:
        url = self.claim()
        self.startup.show_page()
        with (
            patch("webbrowser.open"),
            patch.object(standalone, "PAGE_OPEN_SECONDS", 0.0),
            patch.object(standalone, "_report_failure") as report,
        ):
            self.startup.arrive(url, open_browser=True)
            standalone.end_failed_start(self.startup, RuntimeError("boom"), "boom")
        report.assert_called_once_with("boom")

    def test_a_quit_just_before_the_server_is_known_still_stops_it(self) -> None:
        early, late = MagicMock(should_exit=False), MagicMock(should_exit=False)
        self.startup.use_server(early)
        self.assertFalse(early.should_exit)
        self.startup.quit()
        self.assertTrue(early.should_exit)
        self.startup.use_server(late)
        self.assertTrue(late.should_exit)

    def test_the_server_is_known_before_the_workers_start(self) -> None:
        known: list[bool] = []

        def popen(command: list[str]) -> MagicMock:
            known.append(self.startup.server is not None)
            self.startup.quit()
            return MagicMock()

        with (
            patch.object(standalone.subprocess, "Popen", side_effect=popen),
            patch.object(standalone, "child_command", return_value=[]),
            patch.object(
                standalone, "workers_stop_file", return_value=f"{self.data}/stop"
            ),
            patch.object(standalone, "enable_updater"),
            patch.object(standalone, "_serve") as serve,
        ):
            standalone._start_server("http://x:8000/", self.startup)
        self.assertEqual(known, [True])
        self.assertTrue(serve.call_args.args[0].should_exit)

    def test_an_unread_failure_lets_go_of_everything_before_the_box(self) -> None:
        url = self.claim()
        self.startup.lock = standalone.instance_lock.acquire(self.data)
        self.startup.show_page()
        told: list[str] = []

        def box(message: str) -> None:
            told.append(message)
            self.assertFalse(web_port.something_answers(int(url.split(":")[2][:-1])))
            again = standalone.instance_lock.acquire(self.data)
            assert again is not None
            again.release()

        with (
            patch("webbrowser.open"),
            patch.object(standalone, "FAILURE_READ_SECONDS", 0.1),
            patch.object(standalone, "_report_failure", side_effect=box),
        ):
            self.startup.arrive(url, open_browser=True)
            standalone.end_failed_start(self.startup, RuntimeError("boom"), "boom")
        self.assertEqual(told, ["boom"])

    def test_the_box_closes_the_log_so_the_next_start_can_keep_it(self) -> None:
        path = os.path.join(self.data, "logs", "console.log")
        previous = os.path.join(self.data, "logs", "console.previous.log")
        with (
            open(path, "w", encoding="utf-8") as stream,
            patch("sys.stdout", stream),
            patch("sys.stderr", stream),
        ):
            standalone._let_go_of_console_log()
            os.replace(path, previous)
        self.assertTrue(stream.closed)

    def test_the_server_keeps_the_port_the_page_had(self) -> None:
        url = self.claim()
        self.startup.show_page()
        got: list[str] = []

        def run(sockets: list[socket.socket]) -> None:
            server.started = True
            with socket.create_connection((HOST, port_of(sockets[0])), 5):
                connection, _ = sockets[0].accept()
                connection.close()
            got.append(url)
            for each in sockets:
                each.close()

        server = MagicMock(started=False)
        server.run = run
        with (
            patch.object(standalone, "_shutdown"),
            patch.object(standalone, "_set_console_title"),
            patch.object(self.startup, "watch_updates"),
        ):
            standalone._serve(server, MagicMock(), url, self.startup)
        self.assertEqual(got, [url])


def standalone_launch(*argv: str) -> Launch:
    return Launch(tuple(argv), {}, "")
