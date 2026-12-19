import tempfile
from pathlib import Path
from unittest.mock import MagicMock

from django.test import SimpleTestCase

from librephotos import updater


class FlakyRename:
    def __init__(self, failures):
        self.failures = dict(failures)
        self.calls = []

    def __call__(self, source, target):
        self.calls.append((Path(source).name, Path(target).name))
        error = self.failures.get(len(self.calls))
        if error is not None:
            raise error
        Path(source).rename(target)


def locked():
    return PermissionError(13, "Access is denied")


class SwapRetryTest(SimpleTestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.parent = Path(directory.name)
        for name, version in (
            ("librephotos", "1.4.0"),
            ("librephotos-1.5.0", "1.5.0"),
            ("librephotos-old", "1.3.0"),
        ):
            (self.parent / name).mkdir()
            (self.parent / name / "version").write_text(version)
        self.plan = updater.plan_swap(
            self.parent / "librephotos", self.parent / "librephotos-1.5.0", "1"
        )
        self.log = MagicMock()
        self.sleep = MagicMock()

    def version(self, name):
        return (self.parent / name / "version").read_text()

    def logged(self):
        return [entry.args[0] for entry in self.log.call_args_list]

    def test_a_briefly_locked_folder_is_renamed_after_a_wait(self):
        rename = FlakyRename({2: locked(), 3: locked()})
        updater.apply_swap(self.plan, self.log, rename, self.sleep)
        self.assertEqual(self.version("librephotos"), "1.5.0")
        self.assertEqual(self.version("librephotos-old"), "1.4.0")
        self.assertEqual(self.sleep.call_count, 2)
        self.sleep.assert_called_with(updater.RENAME_PAUSE_SECONDS)
        self.assertIn("is in use, trying again", self.logged()[1])
        self.assertIn("waited 1 seconds", self.logged()[2])

    def test_a_lock_that_stays_fails_and_undoes_the_earlier_renames(self):
        tries = updater.RENAME_TRIES
        rename = FlakyRename({2 + n: locked() for n in range(tries)})
        with self.assertRaises(PermissionError):
            updater.apply_swap(self.plan, self.log, rename, self.sleep)
        self.assertEqual(len(rename.calls), 1 + tries + 1)
        self.assertEqual(self.sleep.call_count, tries - 1)
        self.assertEqual(rename.calls[-1], rename.calls[0][::-1])
        self.assertEqual(self.version("librephotos"), "1.4.0")
        self.assertEqual(self.version("librephotos-old"), "1.3.0")
        self.assertEqual(self.version("librephotos-1.5.0"), "1.5.0")

    def test_the_undo_waits_for_a_lock_too(self):
        tries = updater.RENAME_TRIES
        rename = FlakyRename({3 + n: locked() for n in range(tries + 2)})
        with self.assertRaises(PermissionError):
            updater.apply_swap(self.plan, self.log, rename, self.sleep)
        self.assertEqual(self.version("librephotos"), "1.4.0")
        self.assertEqual(self.version("librephotos-old"), "1.3.0")
        self.assertNotIn("could not undo", " ".join(self.logged()))

    def test_another_error_is_not_tried_again(self):
        rename = FlakyRename({2: FileNotFoundError(2, "gone")})
        with self.assertRaises(FileNotFoundError):
            updater.apply_swap(self.plan, self.log, rename, self.sleep)
        self.assertEqual(len(rename.calls), 3)
        self.sleep.assert_not_called()
        self.assertEqual(self.version("librephotos"), "1.4.0")
        self.assertEqual(self.version("librephotos-old"), "1.3.0")
