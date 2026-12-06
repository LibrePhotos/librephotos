import json
import os
import shutil
import time
from types import SimpleNamespace
from unittest.mock import patch

from constance.test import override_config
from django.utils import timezone

from api.directory_watcher import library_check, library_survey
from api.models import LibraryLook, LongRunningJob, Photo, QueuedTask
from api.photos import indexed_mtimes
from api.photos.files import detach_missing_files
from api.tests.queue_recorder import run_queued
from api.tests.scanning.library_watch import WatchedLibraryCase, write_picture
from api.tests.utils import create_test_job, create_test_library_folder


class NewFilesTest(WatchedLibraryCase):
    def test_only_the_new_picture_of_a_folder_is_scanned(self):
        old = self.picture("trip", "a.jpg")
        self.scanned_before()
        new = self.picture("trip", "b.jpg", color="blue")

        self.check(folders=[self.path("trip")])

        self.assertEqual(self.known_files(), [old, new])
        scan = self.scans().order_by("-queued_at").first()
        self.assertEqual(scan.progress_target, 1)

    def test_a_compare_of_one_folder_leaves_its_subfolders_alone(self):
        here = self.picture("a.jpg")
        self.picture("below", "b.jpg", color="blue")

        self.check(folders=[self.library])

        self.assertEqual(self.known_files(), [here])

    def test_a_new_folder_is_taken_with_everything_below(self):
        first = self.picture("new", "a.jpg")
        second = self.picture("new", "deep", "b.jpg", color="blue")

        self.check(trees=[self.path("new")])

        self.assertEqual(self.known_files(), [first, second])

    def test_nothing_new_starts_no_scan(self):
        self.picture("a.jpg")
        self.check()
        scans = self.scans().count()

        self.check()
        self.check(folders=[self.library])

        self.assertEqual(self.scans().count(), scans)

    def test_a_hidden_or_left_out_folder_is_not_looked_at(self):
        self.picture(".hidden", "a.jpg")
        self.picture("private", "deep", "b.jpg")
        self.user.excluded_folders = [self.path("private")]
        self.user.save()

        self.check(folders=[self.path(".hidden"), self.path("private", "deep")])
        self.check()

        self.assertEqual(self.known_files(), [])

    def test_other_files_start_no_scan(self):
        for name in ("notes.txt", "README", "film.aae", "album.json"):
            with open(self.path(name), "w", encoding="utf-8") as file:
                file.write("text")

        self.check()

        self.assertFalse(self.scans().exists())

    def test_an_empty_file_waits_until_it_has_content(self):
        with open(self.path("a.jpg"), "wb"):
            pass
        self.check()
        self.assertFalse(self.scans().exists())

        new = self.picture("a.jpg")
        self.check(folders=[self.library])

        self.assertEqual(self.known_files(), [new])

    def test_a_large_import_is_split_into_several_scans(self):
        paths = [self.picture(f"{i}.jpg", color=str(i)) for i in range(5)]

        with patch.object(library_check, "FILES_PER_SCAN", 2):
            self.check(rounds=20)

        self.assertEqual(self.known_files(), sorted(paths))
        self.assertEqual(self.scans().count(), 3)

    def test_the_switch_turned_off_meanwhile_stops_it(self):
        self.picture("a.jpg")

        with override_config(LIBRARY_WATCH=False):
            self.check()

        self.assertFalse(self.scans().exists())


class ChangedFilesTest(WatchedLibraryCase):
    def setUp(self):
        super().setUp()
        self.photo_path = self.picture("a.jpg")
        self.scanned_before()
        self.photo = Photo.objects.owned_by(self.user).get()
        self.scanned = self.scans().count()

    def new_scans(self):
        return self.scans().count() - self.scanned

    def test_a_replaced_file_is_read_again(self):
        before = self.photo.image_hash
        self.picture("a.jpg", color="blue")
        self.touch_later(self.photo_path)

        self.check(folders=[self.library])

        self.assertEqual(self.new_scans(), 1)
        self.photo.refresh_from_db()
        self.assertNotEqual(self.photo.image_hash, before)

    def test_a_file_restored_after_a_scan_by_hand_is_read_again(self):
        away = os.path.join(self.root, "a.jpg")
        shutil.move(self.photo_path, away)
        detach_missing_files(self.photo)
        self.check(folders=[self.library])

        shutil.move(away, self.photo_path)
        self.check(folders=[self.library])

        restored = self.photo.files.filter(path=self.photo_path, missing=False)
        self.assertTrue(restored.exists())

    def test_a_sidecar_that_arrives_later_is_read(self):
        with open(self.path("a.xmp"), "w", encoding="utf-8") as file:
            file.write("<x:xmpmeta xmlns:x='adobe:ns:meta/'/>")

        self.check(folders=[self.library])

        self.assertEqual(self.new_scans(), 1)
        self.check(folders=[self.library])
        self.assertEqual(self.new_scans(), 1)

    def test_a_write_of_our_own_starts_no_scan(self):
        self.touch_later(self.photo_path)
        indexed_mtimes.record_own_write([self.photo_path])

        self.check(folders=[self.library])

        self.assertEqual(self.new_scans(), 0)

    def test_a_takeout_json_with_an_old_date_is_read_once(self):
        path = self.path("a.jpg.json")
        with open(path, "w", encoding="utf-8") as file:
            json.dump({"photoTakenTime": {"timestamp": "1500000000"}}, file)
        os.utime(path, (1_500_000_000, 1_500_000_000))

        self.check(folders=[self.library])
        self.check(folders=[self.library])

        self.assertEqual(self.new_scans(), 1)
        self.photo.refresh_from_db()
        self.assertEqual(self.photo.exif_timestamp.year, 2017)

    def test_a_moved_file_keeps_its_photo(self):
        os.makedirs(self.path("albums"))
        moved = self.path("albums", "renamed.jpg")
        shutil.move(self.photo_path, moved)

        self.check(folders=[self.library, self.path("albums")])

        self.photo.refresh_from_db()
        self.assertEqual(self.photo.main_file.path, moved)
        self.assertEqual(Photo.objects.owned_by(self.user).count(), 1)

    def test_a_renamed_folder_keeps_its_photos(self):
        os.makedirs(self.path("old"))
        self.picture("old", "b.jpg", color="blue")
        self.check(trees=[self.path("old")])
        photos = set(Photo.objects.owned_by(self.user).values_list("pk", flat=True))
        os.rename(self.path("old"), self.path("new"))

        self.check(folders=[self.library], trees=[self.path("new")])

        after = Photo.objects.owned_by(self.user)
        self.assertEqual(set(after.values_list("pk", flat=True)), photos)
        self.assertEqual(
            self.known_files(), [self.photo_path, self.path("new", "b.jpg")]
        )


class WaitingTest(WatchedLibraryCase):
    def open_checks(self):
        return QueuedTask.objects.open().filter(func__endswith="check_library")

    def test_a_file_that_was_just_written_waits(self):
        self.picture("a.jpg")
        with patch.object(library_check, "QUIET_SECONDS", 1000.0):
            self.check(rounds=1)
            self.assertFalse(self.scans().exists())
            self.assertEqual(self.open_checks().count(), 1)

        self.work()

        self.assertEqual(self.known_files(), [self.path("a.jpg")])

    def test_a_file_another_program_still_writes_waits(self):
        self.picture("a.jpg")
        with patch.object(library_check, "being_written", return_value=True):
            self.check(rounds=1)
        self.assertFalse(self.scans().exists())

        self.work()

        self.assertEqual(self.known_files(), [self.path("a.jpg")])

    def test_a_file_that_is_never_done_holds_up_no_other_check(self):
        self.picture("recording", "a.jpg")
        with patch.object(library_check, "being_written", return_value=True):
            self.check(rounds=1)
            for _ in range(4):
                self.assertFalse(library_check.check_waiting(self.user.pk))
                self.assertEqual(self.open_checks().count(), 1)
                self.work(rounds=1)

        self.assertFalse(self.scans().exists())

    def test_a_long_copy_keeps_one_check_at_a_time(self):
        self.picture("done", "a.jpg")
        self.picture("copying", "b.jpg")
        copying = self.path("copying")

        def still_copied(path):
            return path.startswith(copying)

        counts = []
        with patch.object(library_check, "being_written", side_effect=still_copied):
            self.check(rounds=1)
            for _ in range(8):
                counts.append(self.open_checks().count())
                self.work(rounds=1)

        self.assertEqual(max(counts), 1)
        self.assertEqual(self.known_files(), [self.path("done", "a.jpg")])

    def test_the_pause_before_another_check_is_at_most_a_minute(self):
        self.assertEqual(max(library_check.UNSETTLED_PAUSES).total_seconds(), 60)

    def test_a_date_in_the_future_does_not_wait_for_ever(self):
        path = self.picture("a.jpg")
        future = time.time() + 10_000
        os.utime(path, (future, future))

        with patch.object(library_check, "QUIET_SECONDS", 1.0):
            self.check(rounds=1)

        self.assertTrue(self.scans().exists())

    def test_it_waits_for_a_running_scan_and_goes_on_after_it(self):
        self.picture("a.jpg")
        running = create_test_job(
            started_by=self.user, job_type=LongRunningJob.JOB_SCAN_PHOTOS
        )
        running.set_result({})

        self.check(folders=[self.library], rounds=2)
        self.assertEqual(self.scans().count(), 1)
        self.assertEqual(self.open_checks().count(), 1)

        running.complete()
        self.work()

        self.assertEqual(self.known_files(), [self.path("a.jpg")])

    def test_online_only_files_are_left_alone(self):
        self.picture("a.jpg")
        real = library_survey.seen

        with patch.object(
            library_survey,
            "seen",
            side_effect=lambda status: real(status)._replace(online_only=True),
        ):
            self.check()

        self.assertFalse(self.scans().exists())

    def test_the_flags_of_online_only_files_are_known(self):
        known = os.stat(self.picture("a.jpg"))
        for flags, online_only in (
            ({"st_file_attributes": 0x20}, False),
            ({"st_file_attributes": 0x20 | 0x00400000}, True),
            ({"st_file_attributes": 0x20 | 0x00001000}, True),
            ({"st_flags": 0x40000000}, True),
        ):
            status = SimpleNamespace(
                st_size=known.st_size,
                st_mtime_ns=known.st_mtime_ns,
                st_mtime=known.st_mtime,
                st_ctime=known.st_ctime,
                st_birthtime=known.st_mtime,
                **flags,
            )
            with self.subTest(flags):
                self.assertEqual(library_survey.seen(status).online_only, online_only)

    def test_an_unplugged_library_is_not_looked_at(self):
        self.picture("a.jpg")
        self.check()
        os.rename(self.library, self.library + "-away")

        self.check()

        self.assertEqual(self.scans().count(), 1)
        self.assertEqual(self.known_files(), [self.path("a.jpg")])


class OnlyTheFoldersOfTheCheckTest(WatchedLibraryCase):
    def test_only_the_library_folders_of_the_check_are_asked(self):
        second = os.path.join(self.root, "second")
        os.makedirs(second)
        create_test_library_folder(self.user, second)
        self.picture("a.jpg")
        problem = library_check.library_root_problem
        others = library_check.OtherDrives

        with (
            patch.object(
                library_check, "library_root_problem", side_effect=problem
            ) as judged,
            patch.object(library_check, "OtherDrives", side_effect=others) as drives,
        ):
            self.check(folders=[self.library], rounds=1)

        self.assertEqual([c.args[1] for c in judged.call_args_list], [self.library])
        self.assertEqual(drives.call_args.args[1], [self.library])
        self.assertEqual(self.known_files(), [self.path("a.jpg")])


class OneFolderAwayTest(WatchedLibraryCase):
    def test_a_new_picture_in_a_folder_that_is_there_appears(self):
        second = os.path.join(self.root, "second")
        os.makedirs(second)
        create_test_library_folder(self.user, second)
        self.picture("a.jpg")
        self.check()
        os.rename(self.library, self.library + "-away")
        new = write_picture(os.path.join(second, "b.jpg"), "blue")

        self.check(folders=[self.library, second])

        self.assertIn(new, self.known_files())
        self.assertIn(self.path("a.jpg"), self.known_files())


class NoEndlessWorkTest(WatchedLibraryCase):
    def setUp(self):
        super().setUp()
        self.broken = self.path("broken.jpg")
        with open(self.broken, "wb") as file:
            file.write(b"\xff\xd8\xff\xe0 not a picture")

    def test_a_broken_picture_is_tried_once(self):
        self.check()
        self.assertEqual(self.scans().count(), 1)

        self.check()
        self.check(folders=[self.library])

        self.assertEqual(self.scans().count(), 1)
        self.assertEqual(len(self.look().given_up), 1)

    def test_it_is_tried_again_when_it_changes(self):
        self.check()
        self.picture("broken.jpg")

        self.check(folders=[self.library])
        self.check()

        self.assertEqual(self.known_files(), [self.broken])
        self.assertEqual(self.look().given_up, [])

    def test_it_is_not_given_up_while_its_drive_was_away(self):
        library_check.check_library(self.user, [], [self.library])
        os.rename(self.library, self.library + "-away")
        run_queued()
        self.assertTrue(self.scans().get().finished)
        os.rename(self.library + "-away", self.library)
        LibraryLook.objects.update(back_at=timezone.now())

        self.work()
        self.assertEqual(self.scans().count(), 2)
        self.assertEqual(len(self.look().given_up), 1)

    def test_a_check_that_overlaps_the_return_of_a_drive_gives_nothing_up(self):
        library_check.check_library(self.user, [], [self.library])
        run_queued()
        surveys = library_check._surveys

        def drive_returns(*args):
            LibraryLook.objects.update(back_at=timezone.now(), given_up=[])
            return surveys(*args)

        with patch.object(library_check, "_surveys", drive_returns):
            self.work(rounds=1)

        self.assertEqual(self.look().given_up, [])

    def test_a_broken_picture_is_tried_again_after_a_day(self):
        self.check()
        self.check()
        self.assertEqual(self.scans().count(), 1)
        a_day_ago = timezone.now() - library_check.TRY_GIVEN_UP_AGAIN
        LibraryLook.objects.update(retried_at=a_day_ago)

        self.check(folders=[self.library])
        self.assertEqual(self.scans().count(), 1)
        self.check()
        self.assertEqual(self.scans().count(), 2)
        self.check()

        self.assertEqual(self.scans().count(), 2)
        self.assertEqual(len(self.look().given_up), 1)
        self.assertGreater(self.look().retried_at, a_day_ago)

    def test_a_cancelled_scan_is_not_started_again(self):
        new = self.picture("a.jpg")
        library_check.check_library(self.user, [], [self.library])
        self.scans().get().cancel()
        QueuedTask.objects.filter(func__endswith="scan_photos").delete()

        self.work()
        self.check()

        self.assertEqual(self.scans().count(), 1)
        self.assertNotIn(new, self.known_files())

    def test_a_scan_that_broke_is_tried_at_the_next_look_and_not_at_once(self):
        library_check.check_library(self.user, [], [self.library])
        self.scans().get().fail(error="the disk went away")
        QueuedTask.objects.filter(func__endswith="scan_photos").delete()

        self.work()
        self.assertEqual(self.scans().count(), 1)

        self.check()
        self.assertEqual(self.scans().count(), 2)

    def test_the_time_of_a_whole_look_is_kept(self):
        before = timezone.now()
        self.check(folders=[self.library])
        self.assertIsNone(self.look().looked_at)

        self.check()

        self.assertGreaterEqual(self.look().looked_at, before)
