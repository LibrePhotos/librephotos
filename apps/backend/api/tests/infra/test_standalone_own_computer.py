import os
import socket
import tempfile
import threading
from pathlib import Path
from unittest.mock import MagicMock, patch
from urllib.parse import urlsplit

from django.test import SimpleTestCase

from api.runtime import own_computer
from librephotos import open_key, standalone, web_port

OTHER_ADDRESS = "127.0.0.2"
HOSTS = ("127.0.0.1", "localhost", "0.0.0.0", "::", "192.168.1.20", "photos.example")


class OwnComputerStartTest(SimpleTestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(folder.cleanup)
        self.data = folder.name
        self.startup = standalone.Startup()
        self.addCleanup(own_computer.register, None)
        browser = patch("webbrowser.open", return_value=True)
        self.browser = browser.start()
        self.addCleanup(browser.stop)

        self.hold(web_port.OWN_ADDRESS)

    def hold(self, address):
        [held] = web_port.listen(address, 0)
        claim = web_port.Claim(held.getsockname()[1], [held])
        self.addCleanup(claim.close)
        self.startup.claim = claim
        self.own_url = web_port.own_url(claim.port)

    def start(self, host="localhost", platform="win32"):
        self.url = standalone.web_address(host, self.startup.claim.port)
        with patch.object(standalone.sys, "platform", platform):
            standalone.listen_to_this_computer(
                host, self.startup.claim, self.data, self.startup
            )
        standalone.offer_own_computer(self.url, self.startup)

    def opened_key(self):
        opened = self.browser.call_args.args[0]
        name, _, key = urlsplit(opened).fragment.partition("=")
        self.assertTrue(opened.startswith(f"{self.own_url}#"), opened)
        return key if name == "open" else None

    def secret_exists(self):
        return Path(open_key.secret_path(self.data)).exists()

    def test_the_window_of_the_start_has_a_key_that_works_once(self):
        self.start()

        self.startup.arrive(self.url, open_browser=True)

        key = self.opened_key()
        own = own_computer.current()
        self.assertTrue(own.keys.redeem(key))
        self.assertFalse(own.keys.redeem(key))

    def test_a_second_start_opens_a_window_with_a_key_of_the_running_program(self):
        self.start()

        with (
            patch.object(standalone.instance_lock, "acquire", return_value=None),
            patch.object(standalone.instance_lock, "holder_url", return_value=self.url),
            patch.object(standalone, "_already_running", return_value=True),
        ):
            standalone._wait_for_other_instance(
                self.data, True, False, standalone.Startup()
            )

        self.assertTrue(own_computer.current().keys.redeem(self.opened_key()))

    def test_no_key_while_other_devices_can_connect(self):
        self.start()
        self.startup.home_network = MagicMock(is_open=True)

        self.startup.arrive(self.url, open_browser=True)

        self.browser.assert_called_once_with(self.url)

    def test_an_address_of_its_own_has_no_keys_and_removes_the_old_secret(self):
        self.start()
        self.assertTrue(self.secret_exists())

        for host in ("0.0.0.0", "192.168.1.20", "photos.example"):
            with self.subTest(host=host):
                self.startup = standalone.Startup()
                self.hold(OTHER_ADDRESS)
                self.start(host=host)

                own = own_computer.current()
                self.assertIsNone(own.keys)
                self.assertIsNone(own.other_devices)
                self.assertFalse(own.is_closed_to_others)
                self.assertFalse(self.secret_exists())
                self.startup.arrive(self.url, open_browser=True)
                self.browser.assert_called_with(self.url)

    def test_linux_has_the_switch_for_other_devices_but_no_keys(self):
        self.start()
        self.assertTrue(self.secret_exists())
        self.startup = standalone.Startup()
        self.hold(web_port.OWN_ADDRESS)

        self.start(platform="linux")

        own = own_computer.current()
        self.assertIsNone(own.keys)
        self.assertIsNotNone(own.other_devices)
        self.assertFalse(self.secret_exists())
        self.startup.arrive(self.url, open_browser=True)
        self.browser.assert_called_once_with(self.url)

    def test_a_key_or_a_token_only_goes_to_an_address_the_program_holds(self):
        for host in HOSTS:
            with self.subTest(host=host):
                self.startup = standalone.Startup()
                own = web_port.is_loopback(host)
                self.hold(web_port.OWN_ADDRESS if own else OTHER_ADDRESS)
                self.start(host=host)

                own_computer.current().open_password_window("MQ.token")
                self.startup.arrive(self.url, open_browser=True)

                password, photos = (
                    call.args[0] for call in self.browser.call_args_list[-2:]
                )
                self.assertEqual(f"{self.own_url}#password=MQ.token", password)
                self.assertTrue(
                    not own or photos.startswith(f"{self.own_url}#open="), photos
                )
                self.assertEqual(own, "#" in photos)
                held = [each.getsockname() for each in self.startup.claim.sockets]
                port = self.startup.claim.port
                self.assertIn((web_port.OWN_ADDRESS, port), held)

    def test_the_computer_asks_who_it_is_until_the_program_ends(self):
        self.start()
        self.startup.server = MagicMock(should_exit=False)

        def quit_meanwhile(reason):
            self.startup.quit()
            threading.Event().wait()

        with patch.object(standalone.owner_check, "_ask", side_effect=quit_meanwhile):
            answer = own_computer.current().confirm_owner("new_password")

        self.assertEqual("cancelled", answer)

    def test_nothing_is_offered_where_somebody_else_has_this_address(self):
        self.hold(OTHER_ADDRESS)
        with socket.socket() as other:
            other.bind((web_port.OWN_ADDRESS, self.startup.claim.port))
            other.listen()
            with self.assertLogs("librephotos.web_port", "WARNING"):
                self.start(host="0.0.0.0")

        self.assertIsNone(own_computer.current())
        self.startup.arrive(self.url, open_browser=True)
        self.browser.assert_called_once_with(self.url)

    def test_a_folder_that_takes_no_key_still_starts(self):
        with (
            patch.object(open_key, "_write_secret", side_effect=PermissionError()),
            self.assertLogs("librephotos.open_key", "WARNING"),
        ):
            self.start()

        self.startup.arrive(self.url, open_browser=True)

        self.browser.assert_called_once_with(self.url)

    def test_the_stored_choice_never_stops_the_start(self):
        self.start()
        with (
            patch("api.accounts.own_computer.reopen", side_effect=OSError("locked")),
            patch("django.db.connections.close_all"),
            self.assertLogs("librephotos.standalone", "ERROR"),
        ):
            standalone.reopen_for_others()

    def test_the_secret_is_only_for_its_owner(self):
        self.start()

        mode = os.stat(open_key.secret_path(self.data)).st_mode & 0o777

        self.assertEqual(mode, 0o666 if os.name == "nt" else 0o600)
