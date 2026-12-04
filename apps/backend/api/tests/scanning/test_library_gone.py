import os
import shutil
import time
from unittest.mock import patch

from constance.test import override_config
from django.utils import timezone

from api.directory_watcher import (
    library_check,
    library_gone,
    library_survey,
    missing_guard,
)
from api.directory_watcher.library_check import Places
from api.directory_watcher.utils import SkippedDirectory
from api.models import LongRunningJob, Photo
from api.photos import files as photo_files
from api.tests.scanning.library_watch import WatchedLibraryCase
from api.tests.utils import create_test_job


class DeletedFilesCase(WatchedLibraryCase):
    def setUp(self):
        super().setUp()
        self.kept = self.picture("trip", "a.jpg", color="red")
        self.deleted = self.picture("trip", "b.jpg", color="green")
        self.below = self.picture("trip", "day", "c.jpg", color="blue")
        self.check()
        self.assertEqual(len(self.known_files()), 3)

    def missing(self):
        lost = Photo.objects.owned_by(self.user).filter(main_file__missing=True)
        return sorted(lost.values_list("main_file__path", flat=True))


class DeletedFilesTest(DeletedFilesCase):
    def test_a_deleted_file_is_marked_missing_and_stays_in_the_library(self):
        os.remove(self.deleted)

        self.check(folders=[self.path("trip")])

        self.assertEqual(self.missing(), [self.deleted])
        self.assertEqual(Photo.objects.owned_by(self.user).count(), 3)

    def test_only_the_folders_that_changed_are_compared(self):
        os.remove(self.deleted)
        os.remove(self.below)

        self.check(folders=[self.path("trip")])

        self.assertEqual(self.missing(), [self.deleted])

    def test_a_deleted_folder_is_named_itself(self):
        shutil.rmtree(self.path("trip", "day"))

        self.check(trees=[self.path("trip", "day")])

        self.assertEqual(self.missing(), [self.below])

    def test_the_look_after_a_start_finds_what_was_deleted_meanwhile(self):
        shutil.rmtree(self.path("trip", "day"))

        self.check()

        self.assertEqual(self.missing(), [self.below])
        self.assertIsNotNone(self.look().looked_at)

    def test_many_changed_folders_are_compared_in_one_go(self):
        os.remove(self.deleted)
        folders = [self.path(f"folder {number}") for number in range(20)]

        self.check(folders=[*folders, self.path("trip")])

        self.assertEqual(self.missing(), [self.deleted])

    def test_a_file_that_comes_back_is_not_missing_any_more(self):
        away = os.path.join(self.root, "b.jpg")
        shutil.move(self.deleted, away)
        self.check()
        self.assertEqual(self.missing(), [self.deleted])

        shutil.move(away, self.deleted)
        self.check()

        self.assertEqual(self.missing(), [])
        self.assertEqual(len(self.known_files()), 3)

    def test_the_parts_of_a_large_deletion_are_all_marked(self):
        shutil.rmtree(self.path("trip", "day"))
        os.remove(self.deleted)

        with patch.object(library_gone, "FILES_AT_ONCE", 1):
            self.check()

        self.assertEqual(self.missing(), sorted([self.below, self.deleted]))

    def test_a_moved_file_is_never_missing(self):
        photo = Photo.objects.get(files__path=self.deleted)
        os.makedirs(self.path("sorted"))
        os.rename(self.deleted, self.path("sorted", "b.jpg"))
        marked = []

        def note(user, paths):
            marked.extend(paths)
            return True

        with patch.object(library_check, "mark_missing", note):
            self.check(folders=[self.path("trip"), self.path("sorted")])

        self.assertEqual(marked, [])
        photo.refresh_from_db()
        self.assertEqual(photo.main_file.path, self.path("sorted", "b.jpg"))

    def test_a_file_moved_by_copying_waits_for_its_copy(self):
        os.makedirs(self.path("sorted"))
        shutil.move(self.deleted, self.path("sorted", "b.jpg"))
        os.utime(self.path("sorted", "b.jpg"), (time.time(), time.time()))
        places = Places([self.path("trip"), self.path("sorted")], [])

        with patch.object(library_check, "QUIET_SECONDS", 1000.0):
            library_check.request_check(self.user, places)
            self.work(rounds=1)
        self.assertEqual(self.missing(), [])
        self.work()

        self.assertEqual(self.missing(), [])
        self.assertIn(self.path("sorted", "b.jpg"), self.known_files())


class NothingIsMarkedTest(DeletedFilesCase):
    def assert_nothing_is_marked(self, **places):
        self.check(**places)
        self.assertEqual(self.missing(), [])
        self.assertEqual(len(self.known_files()), 3)

    def test_while_the_library_folder_is_gone(self):
        os.rename(self.library, self.library + "-away")

        self.assert_nothing_is_marked()
        self.assert_nothing_is_marked(folders=[self.path("trip")])

    def test_while_the_library_folder_is_empty(self):
        os.rename(self.library, self.library + "-away")
        os.makedirs(self.library)

        self.assert_nothing_is_marked()

    def test_while_a_file_cannot_be_read(self):
        os.remove(self.deleted)
        asked = photo_files.on_disk

        def unreadable(path):
            return None if path == self.deleted else asked(path)

        with (
            patch("api.directory_watcher.removed_paths.on_disk", unreadable),
            patch.object(photo_files, "on_disk", unreadable),
        ):
            self.assert_nothing_is_marked()

    def test_while_a_folder_cannot_be_listed(self):
        os.makedirs(self.path("sorted"))
        os.rename(self.deleted, self.path("sorted", "b.jpg"))
        listed = library_survey.LibrarySurvey.walk_subdirectory

        def drive_away_for_a_moment(survey, directory, real_directory):
            if directory == self.path("sorted"):
                survey.skipped.append(SkippedDirectory(directory, "away"))
                return
            listed(survey, directory, real_directory)

        with patch.object(
            library_survey.LibrarySurvey,
            "walk_subdirectory",
            drive_away_for_a_moment,
        ):
            self.assert_nothing_is_marked(
                folders=[self.path("trip"), self.path("sorted")]
            )

    def test_while_another_drive_was_listed(self):
        os.remove(self.deleted)
        readable = library_check._readable_roots
        asked = []

        def other_drive_after_the_listing(user, places):
            asked.append(user)
            return readable(user, places) if len(asked) == 1 else []

        with patch.object(
            library_check, "_readable_roots", other_drive_after_the_listing
        ):
            self.assert_nothing_is_marked(folders=[self.path("trip")])

    def test_while_most_of_the_library_is_gone(self):
        shutil.rmtree(self.path("trip"))
        self.picture("new.jpg", color="white")

        with (
            override_config(SCAN_MISSING_MAX_FRACTION=0.5),
            patch.object(missing_guard, "MISSING_PHOTOS_FLOOR", 1),
        ):
            self.check()

        self.assertEqual(self.missing(), [])

    def test_while_a_scan_has_started_meanwhile(self):
        os.remove(self.deleted)
        planned = library_gone.plan_removal

        def scan_starts(user, paths):
            plan = planned(user, paths)
            create_test_job(
                user, LongRunningJob.JOB_SCAN_PHOTOS, started_at=timezone.now()
            )
            return plan

        with patch.object(library_gone, "plan_removal", scan_starts):
            self.check(rounds=1)
        self.assertEqual(self.missing(), [])

        LongRunningJob.objects.running().delete()
        self.work()
        self.assertEqual(self.missing(), [self.deleted])
