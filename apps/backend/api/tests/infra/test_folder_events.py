import errno
import logging
import os
import shutil
import sys
import tempfile
import threading
import time
from unittest import TestCase, skipUnless
from unittest.mock import patch

from api.runtime import folder_events
from api.runtime.folder_events import (
    INOTIFY_LOGGER,
    UNABLE_TO_WATCH,
    OutOfWatches,
    TooManyFoldersError,
    watch_folder,
)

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


def unable_to_watch(path, message=UNABLE_TO_WATCH):
    return logging.LogRecord(
        INOTIFY_LOGGER,
        logging.WARNING,
        __file__,
        1,
        message,
        (os.fsencode(path), OSError(errno.ENOSPC, "inotify watch limit reached")),
        None,
    )


class OutOfWatchesTest(TestCase):
    def setUp(self):
        self.root = os.path.realpath(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root, ignore_errors=True)
        self.out = OutOfWatches(self.root)

    def test_a_new_folder_that_cannot_be_watched_ends_the_watch(self):
        below = os.path.join(self.root, "2026", "@eaDir")

        with self.assertLogs(folder_events.logger, "WARNING") as logs:
            kept = self.out.filter(unable_to_watch(below))

        self.assertFalse(kept)
        self.assertTrue(self.out.reached)
        self.assertNotIn(self.root, logs.output[0])

    def test_other_folders_and_other_news_are_left_alone(self):
        for record in (
            unable_to_watch(self.root + "2"),
            unable_to_watch(os.path.join(self.root, "a"), "Something else %r: %s"),
        ):
            with self.subTest(record.msg):
                self.assertTrue(self.out.filter(record))
        self.assertFalse(self.out.reached)

    @skipUnless(sys.platform == "linux", "only inotify runs out of watches later")
    def test_a_watch_out_of_watches_ends_and_lets_go_of_the_log(self):
        events = watch_folder(self.root, HeardHints())
        self.assertTrue(events.alive())

        logging.getLogger(INOTIFY_LOGGER).warning(
            UNABLE_TO_WATCH,
            os.fsencode(os.path.join(self.root, "new")),
            OSError(errno.ENOSPC, "inotify watch limit reached"),
        )

        self.assertFalse(events.alive())
        events.stop()
        self.assertEqual(logging.getLogger(INOTIFY_LOGGER).filters, [])
