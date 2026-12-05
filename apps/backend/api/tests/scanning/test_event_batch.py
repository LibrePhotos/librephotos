import os
import tempfile
from unittest import TestCase

from api.directory_watcher import event_batch
from api.directory_watcher.event_batch import Batch, FolderHints, Work


class Clock:
    def __init__(self):
        self.time = 100.0

    def __call__(self):
        return self.time


class EventBatchTest(TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = directory.name
        self.clock = Clock()
        self.batch = Batch(self.clock)
        self.left_out = self.path("own data")
        self.hints = FolderHints(self.root, [self.left_out], self.batch)

    def path(self, *parts):
        return os.path.join(self.root, *parts)

    def test_it_waits_until_nothing_happened_for_a_while(self):
        self.assertFalse(self.batch.due())
        self.hints.changed(self.path("a.jpg"))
        self.clock.time += event_batch.QUIET_SECONDS - 1
        self.assertFalse(self.batch.due())
        self.hints.changed(self.path("b.jpg"))
        self.clock.time += event_batch.QUIET_SECONDS - 1
        self.assertFalse(self.batch.due())
        self.clock.time += 1

        self.assertTrue(self.batch.due())
        self.assertEqual(self.batch.take(), Work([self.root], []))
        self.assertFalse(self.batch.due())

    def test_a_copy_without_a_pause_is_handed_over_in_between(self):
        for _ in range(int(event_batch.LONGEST_SECONDS)):
            self.hints.came_or_went(self.path("trip", "a.jpg"))
            self.assertFalse(self.batch.due())
            self.clock.time += 1

        self.assertTrue(self.batch.due())
        self.assertEqual(self.batch.take(), Work([self.path("trip")], []))

    def test_thousands_of_files_of_a_folder_are_one_place(self):
        for number in range(5000):
            self.hints.came_or_went(self.path("trip", f"{number}.jpg"))

        self.assertEqual(self.batch.take(), Work([self.path("trip")], []))

    def test_too_many_places_become_the_whole_folder(self):
        for number in range(event_batch.MOST_PLACES + 5):
            self.hints.came_or_went(self.path(str(number), "a.jpg"))

        self.assertEqual(self.batch.take(), Work([], [self.root]))

    def test_lost_events_mean_the_whole_folder(self):
        self.hints.changed(self.path("trip", "a.jpg"))
        self.hints.lost()

        self.assertEqual(self.batch.take(), Work([], [self.root]))

    def test_a_new_folder_is_taken_with_everything_below(self):
        os.makedirs(self.path("trip", "day 1"))
        self.hints.came_or_went(self.path("trip"))
        self.hints.came_or_went(self.path("trip", "day 1"))
        self.hints.came_or_went(self.path("trip", "day 1", "a.jpg"))

        self.assertEqual(self.batch.take(), Work([], [self.path("trip")]))

    def test_files_that_are_no_pictures_are_passed_by(self):
        for name in ("notes.txt", "a.jpg_exiftool_tmp", "film.part"):
            with open(self.path(name), "wb"):
                pass
            self.hints.came_or_went(self.path(name))
            self.hints.changed(self.path(name))
        self.hints.changed(self.path("folder"))
        self.hints.changed(self.path("settings.json"))

        self.assertEqual(self.batch.take(), Work([], []))

    def test_a_picture_without_an_ending_counts(self):
        with open(self.path("scan"), "wb"):
            pass
        self.hints.came_or_went(self.path("scan"))

        self.assertEqual(self.batch.take(), Work([self.root], []))

    def test_hidden_and_own_folders_are_passed_by(self):
        for parts in (
            (".upload-1.part",),
            (".thumbnails", "a.jpg"),
            ("trip", ".git", "a.jpg"),
            ("own data", "protected_media", "a.webp"),
        ):
            self.hints.came_or_went(self.path(*parts))
            self.hints.changed(self.path(*parts))

        self.assertEqual(self.batch.take(), Work([], []))
