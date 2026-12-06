import os
import shutil
import sys
import time
from unittest.mock import patch

from constance.test import override_config
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from api.directory_watcher import (
    library_check,
    library_gone,
    library_survey,
    missing_guard,
    mount_watch,
    removed_paths,
)
from api.directory_watcher.library_check import Places
from api.directory_watcher.mount_watch import Mount
from api.directory_watcher.utils import SkippedDirectory
from api.models import LongRunningJob, Photo, QueuedTask
from api.photos import files as photo_files
from api.photos.paths import library_roots
from api.tests.scanning.library_watch import WatchedLibraryCase, write_picture
from api.tests.utils import create_test_job

if sys.platform == "win32":
    import _winapi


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

    def note_marks(self):
        marked = []
        mark = library_check.mark_missing

        def note(user, paths, began):
            marked.extend(paths)
            return mark(user, paths, began)

        patcher = patch.object(library_check, "mark_missing", note)
        patcher.start()
        self.addCleanup(patcher.stop)
        return marked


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
        marked = self.note_marks()

        self.check(folders=[self.path("trip"), self.path("sorted")])

        self.assertEqual(marked, [])
        photo.refresh_from_db()
        self.assertEqual(photo.main_file.path, self.path("sorted", "b.jpg"))

    def test_a_file_moved_by_copying_waits_for_its_copy(self):
        os.makedirs(self.path("sorted"))
        shutil.move(self.deleted, self.path("sorted", "b.jpg"))
        os.utime(self.path("sorted", "b.jpg"), (time.time(), time.time()))
        places = Places([self.path("trip"), self.path("sorted")], [])
        marked = self.note_marks()

        with patch.object(library_check, "QUIET_SECONDS", 1000.0):
            library_check.request_check(self.user, places)
            self.work(rounds=3)
            self.assertEqual(QueuedTask.objects.open().count(), 1)
        self.assertEqual(self.missing(), [])
        self.work()

        self.assertEqual(marked, [])
        self.assertEqual(self.missing(), [])
        self.assertIn(self.path("sorted", "b.jpg"), self.known_files())

    def test_the_limit_holds_across_folders_while_a_copy_is_written(self):
        self.picture("other", "d.jpg", color="white")
        self.check()
        for gone in (self.deleted, self.below, self.path("other", "d.jpg")):
            os.remove(gone)
        self.picture("new", "e.jpg", color="black")

        with (
            override_config(SCAN_MISSING_MAX_FRACTION=0.5),
            patch.object(missing_guard, "MISSING_PHOTOS_FLOOR", 1),
        ):
            with patch.object(library_check, "QUIET_SECONDS", 1000.0):
                self.check(rounds=3)
            self.work()

        self.assertEqual(self.missing(), [])
        self.assertIn(self.path("new", "e.jpg"), self.known_files())

    def test_a_check_that_waits_and_is_held_up_keeps_its_folders(self):
        places = Places([], library_roots(self.user))

        library_check.request_check(self.user, places, attempt=2)
        create_test_job(self.user, LongRunningJob.JOB_SCAN_PHOTOS)
        self.work(rounds=1)

        waiting = QueuedTask.objects.open().get()
        self.assertEqual(waiting.args[2], places.trees)

    def write_endlessly(self, *parts):
        writing = self.picture(*parts, color="black")
        settled = library_check._unsettled

        def endless(survey, paths):
            return writing in paths or settled(survey, paths)

        patcher = patch.object(library_check, "_unsettled", endless)
        patcher.start()
        self.addCleanup(patcher.stop)
        return patcher

    def checks_waiting(self):
        tasks = QueuedTask.objects.open().filter(func__endswith="check_library")
        return sorted((task.args[1], task.args[2]) for task in tasks)

    def test_a_file_that_is_never_written_to_the_end_holds_nothing_up_for_long(self):
        os.remove(self.deleted)
        writer = self.write_endlessly("rec", "stream.jpg")

        self.check(rounds=8)

        self.assertEqual(self.missing(), [self.deleted])
        self.assertEqual(self.checks_waiting(), [([self.path("rec")], [])])
        writer.stop()
        self.work()
        self.assertEqual(self.checks_waiting(), [])
        self.assertIn(self.path("rec", "stream.jpg"), self.known_files())

    def test_a_copy_that_outlasts_the_wait_is_found_once_it_is_written(self):
        photo = Photo.objects.get(files__path=self.deleted)
        os.makedirs(self.path("sorted"))
        shutil.move(self.deleted, self.path("sorted", "b.jpg"))
        settled = library_check._unsettled
        copied = self.path("sorted", "b.jpg")

        def copying(survey, paths):
            return copied in paths or settled(survey, paths)

        with patch.object(library_check, "_unsettled", copying):
            self.check(folders=[self.path("trip"), self.path("sorted")], rounds=6)
        self.assertEqual(self.missing(), [self.deleted])
        self.work()

        self.assertEqual(self.missing(), [])
        photo.refresh_from_db()
        self.assertEqual(photo.main_file.path, copied)

    def test_checks_that_wait_for_a_file_being_written_do_not_add_up(self):
        os.remove(self.deleted)
        os.remove(self.below)
        self.write_endlessly("rec", "stream.jpg")
        firsts = Places([self.path("trip"), self.path("rec")], [])
        seconds = Places([self.path("rec")], [self.path("trip", "day")])

        library_check.request_check(self.user, firsts)
        library_check.request_check(self.user, seconds)
        self.work(rounds=1)

        self.assertEqual(self.checks_waiting(), [([], library_roots(self.user))])
        self.assertEqual(self.missing(), [])

    def test_a_left_out_folder_holds_nothing_up(self):
        self.picture("private", "d.jpg", color="white")
        self.check()
        self.user.excluded_folders = [self.path("private")]
        self.user.save()
        self.write_endlessly("rec", "stream.jpg")

        self.check(rounds=1)

        self.assertEqual(self.checks_waiting(), [([self.path("rec")], [])])
        self.assertEqual(self.missing(), [])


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

    def test_while_a_scan_has_come_and_gone_meanwhile(self):
        os.remove(self.deleted)
        planned = library_gone.plan_removal

        def scan_comes_and_goes(user, paths):
            plan = planned(user, paths)
            create_test_job(
                user,
                LongRunningJob.JOB_SCAN_PHOTOS,
                started_at=timezone.now(),
                finished=True,
                finished_at=timezone.now(),
            )
            return plan

        with patch.object(library_gone, "plan_removal", scan_comes_and_goes):
            self.check(rounds=1)
        self.assertEqual(self.missing(), [])

        self.work()
        self.assertEqual(self.missing(), [self.deleted])


def link_folder(target, link):
    if sys.platform == "win32":
        _winapi.CreateJunction(target, link)
    else:
        os.symlink(target, link, target_is_directory=True)


def unlink_folder(link):
    if sys.platform == "win32":
        os.rmdir(link)
    else:
        os.remove(link)


class LinkedFolderTest(DeletedFilesCase):
    def setUp(self):
        super().setUp()
        self.usb = os.path.join(self.root, "usb")
        write_picture(os.path.join(self.usb, "d.jpg"), "white")
        link_folder(self.usb, self.path("usb"))
        self.check()
        self.assertIn(self.path("usb", "d.jpg"), self.known_files())
        shutil.rmtree(self.usb)

    def test_only_what_is_behind_it_waits_while_its_target_is_not_there(self):
        os.remove(self.deleted)

        self.check()
        self.check(folders=[self.path("usb")])

        self.assertEqual(self.missing(), [self.deleted])

    def test_its_photos_are_marked_once_the_link_is_gone(self):
        unlink_folder(self.path("usb"))

        self.check()

        self.assertEqual(self.missing(), [self.path("usb", "d.jpg")])


class SharesTest(DeletedFilesCase):
    def test_a_share_that_is_down_after_a_start_is_recognised(self):
        nas = self.path("nas")
        self.picture("nas", "d.jpg", color="white")
        table = [
            Mount(self.library, "8:1", "ext4", "/dev/sda1"),
            Mount(nas, "0:61", "nfs4", "nas:/photos"),
        ]
        with patch.object(mount_watch, "read_mount_table", return_value=table):
            self.check()
        self.assertIn(self.path("nas", "d.jpg"), self.known_files())
        shutil.rmtree(nas)
        os.makedirs(nas)

        with patch.object(mount_watch, "read_mount_table", return_value=table[:1]):
            self.check()

        self.assertEqual(self.missing(), [])


class NamedPathsTest(DeletedFilesCase):
    def test_the_named_paths_are_looked_up_a_few_at_a_time(self):
        gone = sorted([self.kept, self.deleted, self.below])
        for path in gone:
            os.remove(path)

        with (
            patch.object(removed_paths, "_BATCH", 1),
            CaptureQueriesContext(connection) as queries,
        ):
            plan = removed_paths.plan_removal(self.user, gone)

        self.assertEqual(len(plan.gone), 3)
        most = max(sum(path in query["sql"] for path in gone) for query in queries)
        self.assertEqual(most, 1)
