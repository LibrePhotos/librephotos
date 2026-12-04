import errno
import os
import shutil
import tempfile
import threading
import time
from unittest import TestCase
from unittest.mock import patch

from api.runtime import folder_events
from api.runtime.folder_events import TooManyFoldersError, watch_folder

PATIENCE_SECONDS = 20.0


class HeardHints:
    def __init__(self):
        self.heard = set()
        self.news = threading.Condition()

    def _hear(self, what):
        with self.news:
            self.heard.add(what)
            self.news.notify_all()

    def changed(self, path):
        self._hear(("changed", path))

    def came_or_went(self, path):
        self._hear(("came or went", path))

    def lost(self):
        self._hear(("lost", ""))

    def hears(self, path, *kinds):
        wanted = {(kind, path) for kind in kinds}
        with self.news:
            return self.news.wait_for(lambda: wanted & self.heard, PATIENCE_SECONDS)

    def forget(self):
        time.sleep(1.5)
        with self.news:
            self.heard.clear()


class FolderEventsTest(TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.root, ignore_errors=True)
        self.hints = HeardHints()

    def watched(self, root=None):
        events = watch_folder(root or self.root, self.hints)
        self.addCleanup(events.stop)
        return events

    def path(self, *parts):
        return os.path.join(self.root, *parts)

    def write(self, *parts, content=b"picture"):
        with open(self.path(*parts), "wb") as file:
            file.write(content)

    def test_a_created_changed_renamed_and_deleted_file_is_noticed(self):
        self.watched()

        self.write("a.jpg")
        self.assertTrue(self.hints.hears(self.path("a.jpg"), "came or went"))

        self.hints.forget()
        self.write("a.jpg", content=b"another picture")
        self.assertTrue(self.hints.hears(self.path("a.jpg"), "changed", "came or went"))

        self.hints.forget()
        os.rename(self.path("a.jpg"), self.path("b.jpg"))
        self.assertTrue(self.hints.hears(self.path("a.jpg"), "came or went"))
        self.assertTrue(self.hints.hears(self.path("b.jpg"), "came or went"))

        self.hints.forget()
        os.remove(self.path("b.jpg"))
        self.assertTrue(self.hints.hears(self.path("b.jpg"), "came or went"))

    def test_a_file_in_a_new_folder_is_noticed(self):
        self.watched()
        os.mkdir(self.path("new"))
        self.assertTrue(self.hints.hears(self.path("new"), "came or went"))

        self.hints.forget()
        self.write("new", "a.jpg")

        self.assertTrue(self.hints.hears(self.path("new", "a.jpg"), "came or went"))

    def test_a_renamed_folder_is_noticed_under_both_names(self):
        os.mkdir(self.path("old"))
        self.write("old", "a.jpg")
        self.watched()

        os.rename(self.path("old"), self.path("new"))

        self.assertTrue(self.hints.hears(self.path("old"), "came or went"))
        self.assertTrue(self.hints.hears(self.path("new"), "came or went"))

    def test_reading_a_file_is_no_change(self):
        self.write("a.jpg")
        self.watched()
        self.hints.forget()

        with open(self.path("a.jpg"), "rb") as file:
            file.read()
        os.listdir(self.root)
        time.sleep(2.5)

        self.assertEqual(self.hints.heard, set())

    def test_names_are_spelled_below_the_folder_as_it_was_given(self):
        linked = self.root + "-linked"
        try:
            os.symlink(self.root, linked, target_is_directory=True)
        except OSError:
            self.skipTest("this account may not make links")
        self.addCleanup(os.remove, linked)
        self.watched(linked)

        self.write("ä b.jpg")

        noticed = self.hints.hears(os.path.join(linked, "ä b.jpg"), "came or went")
        self.assertTrue(noticed, self.hints.heard)

    def test_a_removed_folder_ends_the_watch(self):
        events = self.watched()
        self.assertTrue(events.alive())

        shutil.rmtree(self.root)

        deadline = time.monotonic() + PATIENCE_SECONDS
        while events.alive() and time.monotonic() < deadline:
            time.sleep(0.1)
        self.assertFalse(events.alive())

    def test_stopping_ends_it(self):
        events = self.watched()

        events.stop()

        self.assertFalse(events.alive())

    def test_too_many_folders_is_an_error_of_its_own(self):
        for number in (errno.ENOSPC, errno.EMFILE):
            with (
                patch.object(
                    folder_events, "_watch", side_effect=OSError(number, "limit")
                ),
                self.assertRaises(TooManyFoldersError),
            ):
                watch_folder(self.root, self.hints)
