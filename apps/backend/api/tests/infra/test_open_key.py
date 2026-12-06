import os
import tempfile
from unittest import skipIf

from django.test import SimpleTestCase

from librephotos import open_key


class OpenKeyTest(SimpleTestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.data = directory.name
        self.keys = open_key.OpenKeys.begin(self.data)

    def test_a_key_works_once(self):
        key = self.keys.issue()

        self.assertTrue(self.keys.is_good(key))
        self.assertTrue(self.keys.is_good(key))
        self.assertTrue(self.keys.redeem(key))
        self.assertFalse(self.keys.is_good(key))
        self.assertFalse(self.keys.redeem(key))
        self.assertTrue(self.keys.redeem(self.keys.issue()))

    def test_a_key_ends_after_an_hour(self):
        now = [1_000_000.0]
        keys = open_key.OpenKeys(b"x" * 32, lambda: now[0])
        key = keys.issue()

        now[0] += open_key.LIFETIME_SECONDS - 1
        self.assertTrue(keys.is_good(key))
        now[0] += 1
        self.assertFalse(keys.is_good(key))
        self.assertFalse(keys.redeem(key))

    def test_a_key_ends_with_the_start_that_made_it(self):
        key = self.keys.issue()

        again = open_key.OpenKeys.begin(self.data)

        self.assertFalse(again.redeem(key))

    def test_a_second_start_makes_keys_for_the_running_program(self):
        key = open_key.key_of_running_program(self.data)

        self.assertTrue(self.keys.redeem(key))

    def test_without_a_secret_there_is_no_key(self):
        open_key.forget_secret(self.data)
        open_key.forget_secret(self.data)

        self.assertIsNone(open_key.key_of_running_program(self.data))
        self.assertEqual(
            "http://localhost/", open_key.window_url("http://localhost/", None)
        )

    def test_made_up_keys_are_refused(self):
        expiry, number, signature = self.keys.issue().split(".")
        later = str(int(expiry) + 1)
        for key in (
            "",
            ".",
            "..",
            "a",
            "ü.ü.ü",
            signature,
            f"{expiry}.{number}",
            f"{expiry}.{number}.",
            f"{later}.{number}.{signature}",
            f"{expiry}.{number}.{signature}0",
        ):
            with self.subTest(key):
                self.assertFalse(self.keys.is_good(key))
                self.assertFalse(self.keys.redeem(key))

    def test_a_folder_that_cannot_be_written_means_no_keys(self):
        missing = os.path.join(self.data, "gone")

        with self.assertLogs(open_key.logger, "WARNING"):
            self.assertIsNone(open_key.OpenKeys.begin(missing))

    @skipIf(os.name == "nt", "Windows has no file modes")
    def test_only_the_owner_reads_the_secret(self):
        mode = os.stat(open_key.secret_path(self.data)).st_mode

        self.assertEqual(0o600, mode & 0o777)
