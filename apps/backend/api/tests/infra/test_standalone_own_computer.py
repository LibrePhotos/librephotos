import os
import tempfile
from pathlib import Path
from unittest.mock import MagicMock, patch
from urllib.parse import urlsplit

from django.test import SimpleTestCase

from api.runtime import own_computer
from librephotos import open_key, standalone

URL = "http://localhost:8123/"


class OwnComputerStartTest(SimpleTestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(folder.cleanup)
        self.data = folder.name
        self.startup = standalone.Startup()
        self.addCleanup(own_computer.register, None)
        browser = patch.object(standalone.webbrowser, "open", return_value=True)
        self.browser = browser.start()
        self.addCleanup(browser.stop)

    def start(self, host="localhost", platform="win32"):
        with patch.object(standalone.sys, "platform", platform):
            standalone.listen_to_this_computer(host, 8123, self.data, self.startup)
            standalone.offer_own_computer(URL, self.startup)

    def opened_key(self):
        name, _, key = urlsplit(self.browser.call_args.args[0]).fragment.partition("=")
        return key if name == "open" else None

    def secret_exists(self):
        return Path(open_key.secret_path(self.data)).exists()

    def test_the_window_of_the_start_has_a_key_that_works_once(self):
        self.start()

        self.startup.arrive(URL, open_browser=True)

        key = self.opened_key()
        own = own_computer.current()
        self.assertTrue(own.keys.redeem(key))
        self.assertFalse(own.keys.redeem(key))

    def test_a_second_start_opens_a_window_with_a_key_of_the_running_program(self):
        self.start()

        with (
            patch.object(standalone.instance_lock, "acquire", return_value=None),
            patch.object(standalone.instance_lock, "holder_url", return_value=URL),
            patch.object(standalone, "_already_running", return_value=True),
        ):
            standalone._wait_for_other_instance(
                self.data, True, False, standalone.Startup()
            )

        self.assertTrue(own_computer.current().keys.redeem(self.opened_key()))

    def test_no_key_while_other_devices_can_connect(self):
        self.start()
        self.startup.home_network = MagicMock(is_open=True)

        self.startup.arrive(URL, open_browser=True)

        self.browser.assert_called_once_with(URL)

    def test_an_address_of_its_own_has_no_keys_and_removes_the_old_secret(self):
        self.start()
        self.assertTrue(self.secret_exists())
        self.startup = standalone.Startup()

        for host in ("0.0.0.0", "192.168.1.20", "photos.example"):
            with self.subTest(host=host):
                self.start(host=host)

                own = own_computer.current()
                self.assertIsNone(own.keys)
                self.assertIsNone(own.other_devices)
                self.assertFalse(own.is_closed_to_others)
                self.assertFalse(self.secret_exists())
                self.startup.arrive(URL, open_browser=True)
                self.browser.assert_called_with(URL)

    def test_linux_has_neither_keys_nor_the_switch(self):
        self.start(platform="linux")

        self.assertIsNone(own_computer.current())
        self.assertFalse(self.secret_exists())

    def test_a_forgotten_password_opens_its_own_window(self):
        self.start()

        own_computer.current().open_password_window("MQ.token")

        self.browser.assert_called_once_with(f"{URL}#password=MQ.token")

    def test_a_folder_that_takes_no_key_still_starts(self):
        with (
            patch.object(open_key, "_write_secret", side_effect=PermissionError()),
            self.assertLogs("librephotos.open_key", "WARNING"),
        ):
            self.start()

        self.startup.arrive(URL, open_browser=True)

        self.browser.assert_called_once_with(URL)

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
