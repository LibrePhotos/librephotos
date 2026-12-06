import ntpath
import os
import sys
import threading
import time
from unittest import TestCase
from unittest.mock import patch

from constance.test import override_config

from api.directory_watcher import event_batch, folder_watch, library_check
from api.directory_watcher.event_places import Place, mounted_place
from api.directory_watcher.folder_watch import (
    HOUR,
    LIMITED_RETRY_SECONDS,
    RETRY_SECONDS,
    SETTLE_SECONDS,
    SWITCHED_OFF_TICK_SECONDS,
    TICK_SECONDS,
    FolderWatch,
    drive_entry,
)
from api.directory_watcher.mount_watch import Mount
from api.jobs.pool import Pool, PoolSettings
from api.models import LibraryLook, LongRunningJob, QueuedTask
from api.runtime.folder_events import TooManyFoldersError
from api.tests.queue_recorder import queued_calls
from api.tests.scanning.library_watch import WatchedLibraryCase
from api.tests.utils import create_test_job, create_test_library_folder


class FakeEvents:
    def __init__(self, hints):
        self.hints = hints
        self.living = True

    def alive(self):
        return self.living

    def stop(self):
        self.living = False


class FolderWatchCase(WatchedLibraryCase):
    def setUp(self):
        super().setUp()
        self.time = 0.0
        self.places = {}
        self.drives = ("C",)
        self.idle = True
        self.started = []
        self.refusal = None
        self.watch = FolderWatch(
            now=lambda: self.time,
            watch=self.start_events,
            place=lambda path: self.places.get(path, Place.LOCAL),
            drives=lambda: self.drives,
            idle=lambda: self.idle,
        )
        self.addCleanup(self.watch.stop)

    def start_events(self, root, hints):
        if self.refusal is not None:
            raise self.refusal
        events = FakeEvents(hints)
        self.started.append((root, events))
        return events

    def living(self):
        return [root for root, events in self.started if events.living]

    def pass_seconds(self, seconds, step=5.0):
        end = self.time + seconds
        while self.time < end:
            self.time += step
            self.watch.look()

    def handed_over(self):
        calls = [
            (call.args[1], call.args[2])
            for call in queued_calls()
            if call.func.endswith("check_library")
        ]
        QueuedTask.objects.all().delete()
        return calls

    def watch_settled(self):
        self.watch.look()
        self.pass_seconds(SETTLE_SECONDS + 30)
        self.handed_over()

    def own_drive(self, name):
        if sys.platform == "win32":
            return f"{ntpath.splitdrive(self.library)[0][:1].upper()} {name}"
        if sys.platform == "darwin":
            return f"{self.library} {name}"
        return {"volume-1": self.root, "volume-2": self.library}[name]


class FolderWatchTest(FolderWatchCase):
    def test_it_watches_first_and_looks_for_what_it_missed_after_a_while(self):
        self.watch.look()
        self.assertEqual(self.living(), [self.library])
        self.assertEqual(self.handed_over(), [])

        self.pass_seconds(SETTLE_SECONDS + 30)

        self.assertEqual(self.handed_over(), [([], [self.library])])

    def test_the_first_look_waits_for_a_busy_computer_but_not_for_ever(self):
        self.idle = False
        self.watch.look()
        self.pass_seconds(600)
        self.assertEqual(self.handed_over(), [])

        self.pass_seconds(1500, step=30)

        self.assertEqual(self.handed_over(), [([], [self.library])])

    def test_a_noticed_file_is_handed_over_once(self):
        self.watch_settled()
        self.started[0][1].hints.came_or_went(self.path("trip", "a.jpg"))

        self.pass_seconds(60)

        self.assertEqual(self.handed_over(), [([self.path("trip")], [])])

    def test_it_collects_while_a_scan_runs_and_goes_on_after_it(self):
        self.watch_settled()
        running = create_test_job(
            started_by=self.user, job_type=LongRunningJob.JOB_SCAN_PHOTOS
        )
        self.started[0][1].hints.came_or_went(self.path("a", "a.jpg"))
        self.pass_seconds(60)
        self.started[0][1].hints.came_or_went(self.path("b", "b.jpg"))
        self.pass_seconds(60)
        self.assertEqual(self.handed_over(), [])

        running.complete()
        self.pass_seconds(30)

        self.assertEqual(self.handed_over(), [([self.path("a"), self.path("b")], [])])

    def test_it_collects_while_a_check_waits(self):
        self.watch_settled()
        library_check.request_check(self.user, library_check.Places([self.library], []))
        self.started[0][1].hints.came_or_went(self.path("a", "a.jpg"))

        self.pass_seconds(60)

        self.assertEqual(self.handed_over(), [([self.library], [])])

    def test_a_file_still_being_written_holds_up_no_other_folder(self):
        self.watch_settled()
        recording = library_check.Places([self.path("recording")], [])
        library_check.request_check(self.user, recording, attempt=1)
        self.started[0][1].hints.came_or_went(self.path("a", "a.jpg"))

        self.pass_seconds(60)

        self.assertIn(([self.path("a")], []), self.handed_over())

    def test_a_left_out_folder_is_not_handed_over(self):
        self.user.excluded_folders = [self.path("private")]
        self.user.save()
        self.watch_settled()
        self.started[0][1].hints.came_or_went(self.path("private", "a.jpg"))

        self.pass_seconds(60)

        self.assertEqual(self.handed_over(), [])

    def test_a_folder_that_is_no_longer_left_out_is_watched_again(self):
        self.user.excluded_folders = [self.path("private")]
        self.user.save()
        self.watch_settled()
        self.user.excluded_folders = []
        self.user.save()

        self.watch.look()
        self.started[-1][1].hints.came_or_went(self.path("private", "a.jpg"))
        self.pass_seconds(30)

        self.assertEqual(len(self.living()), 1)
        self.assertIn(([self.path("private")], []), self.handed_over())

    def test_the_switch_turns_it_off_and_on(self):
        self.watch_settled()
        with override_config(LIBRARY_WATCH=False):
            self.watch.look()
            self.assertEqual(self.living(), [])

        self.watch.look()

        self.assertEqual(self.living(), [self.library])

    def test_with_the_switch_off_it_looks_once_a_minute_and_keeps_its_connection(
        self,
    ):
        waits = []

        class Stopping:
            def wait(self, seconds):
                waits.append(seconds)
                return len(waits) > 3

        with (
            override_config(LIBRARY_WATCH=False),
            patch.object(folder_watch, "connection") as connection,
        ):
            folder_watch.run(Stopping(), FolderWatch(idle=lambda: False))

        off = SWITCHED_OFF_TICK_SECONDS
        self.assertEqual(waits, [TICK_SECONDS, off, off, off])
        self.assertEqual(connection.close_if_unusable_or_obsolete.call_count, 3)
        connection.close.assert_called_once()

    def test_a_dead_watch_is_started_again_and_followed_by_a_look(self):
        self.watch_settled()
        self.started[0][1].living = False

        self.pass_seconds(folder_watch.RETRY_SECONDS + SETTLE_SECONDS + 30)

        self.assertEqual(self.living(), [self.library])
        self.assertEqual(self.handed_over(), [([], [self.library])])

    def test_it_follows_the_library_folders(self):
        self.watch_settled()
        second = os.path.join(self.root, "second")
        os.makedirs(second)
        folder = create_test_library_folder(self.user, second)
        self.watch.look()
        self.assertEqual(self.living(), [self.library, second])
        self.pass_seconds(SETTLE_SECONDS + 30)
        self.assertEqual(self.handed_over(), [([], [second])])

        folder.delete()
        self.watch.look()

        self.assertEqual(self.living(), [self.library])

    def test_a_deactivated_account_is_not_watched(self):
        self.watch_settled()
        self.user.is_active = False
        self.user.save()

        self.watch.look()

        self.assertEqual(self.living(), [])

    def test_a_folder_that_comes_back_is_looked_at(self):
        self.watch_settled()
        os.rename(self.library, self.library + "-away")
        self.started[0][1].living = False
        self.pass_seconds(300)
        self.assertEqual(self.living(), [])
        self.assertEqual(self.look().places, {self.library: "away"})
        self.assertEqual(self.handed_over(), [])

        os.rename(self.library + "-away", self.library)
        self.pass_seconds(RETRY_SECONDS + SETTLE_SECONDS + 30)

        self.assertEqual(self.living(), [self.library])
        self.assertEqual(self.look().places, {self.library: "local"})
        self.assertEqual(self.handed_over(), [([], [self.library])])

    def test_what_was_given_up_is_tried_again_when_a_drive_is_back(self):
        self.watch_settled()
        LibraryLook.objects.update(given_up=["a"])
        self.assertIsNone(self.look().back_at)

        self.started[0][1].living = False
        self.pass_seconds(RETRY_SECONDS + 10)

        self.assertEqual(self.look().given_up, [])
        self.assertIsNotNone(self.look().back_at)

    def test_another_stick_wakes_no_network_share(self):
        self.places[self.library] = Place.NETWORK
        self.watch_settled()

        self.drives = ("C", "E")
        self.pass_seconds(300)

        self.assertEqual(self.handed_over(), [])

    def test_another_stick_leaves_the_watch_on_this_disk_alone(self):
        self.watch_settled()
        self.drives = ("C", "E")

        self.pass_seconds(300)

        self.assertEqual(len(self.started), 1)
        self.assertEqual(self.handed_over(), [])

    def test_only_a_change_of_its_own_drive_starts_its_watch_again(self):
        time_machine = (
            "/Volumes/com.apple.TimeMachine.localsnapshots/Backups.backupdb/Mac"
            "/2026-12-05-101010/Data /dev/disk3s5"
        )
        self.drives = (self.own_drive("volume-1"),)
        with patch.object(folder_watch, "on_another_drive", return_value=True):
            self.watch_settled()
            LibraryLook.objects.update(given_up=["a"])
            for other in ("E volume-2", "/mnt/card", time_machine):
                self.drives = (self.own_drive("volume-1"), other)
                self.pass_seconds(300)
            self.assertEqual(len(self.started), 1)
            self.assertEqual(self.look().given_up, ["a"])

            self.drives = (self.own_drive("volume-2"),)
            self.pass_seconds(SETTLE_SECONDS + 30)

        self.assertEqual(len(self.started), 2)
        self.assertEqual(self.living(), [self.library])
        self.assertEqual(self.look().given_up, [])

    def test_a_watch_that_ran_out_of_folders_ends_up_limited(self):
        self.watch_settled()
        self.refusal = TooManyFoldersError("limit")
        self.started[0][1].living = False

        with self.assertLogs(folder_watch.logger, "WARNING"):
            self.pass_seconds(RETRY_SECONDS + 10)

        self.assertEqual(self.look().places, {self.library: "limited"})


class PlacesWithoutEventsTest(FolderWatchCase):
    def looks_within(self, hours):
        looks = 0
        for _ in range(hours * 12 + 6):
            self.pass_seconds(300, step=100)
            looks += len(self.handed_over())
        return looks

    def test_a_network_share_is_not_watched_and_looked_at_now_and_then(self):
        self.places[self.library] = Place.NETWORK
        self.watch_settled()

        self.assertEqual(self.living(), [])
        self.assertEqual(self.looks_within(24), 4)

    def test_a_network_share_is_left_asleep_in_between(self):
        self.places[self.library] = Place.NETWORK
        self.watch_settled()

        with patch.object(folder_watch.os.path, "isdir") as isdir:
            self.pass_seconds(3 * HOUR, step=300)

        isdir.assert_not_called()

    def test_a_virtual_mount_is_looked_at_every_hour(self):
        self.places[self.library] = Place.VIRTUAL
        self.watch_settled()

        self.assertEqual(self.looks_within(5), 5)

    def test_a_local_disk_is_looked_at_once_a_day(self):
        self.watch_settled()

        self.assertEqual(self.looks_within(49), 2)

    def test_a_library_with_linked_folders_is_looked_at_every_hour(self):
        self.watch_settled()
        row = self.look()
        row.has_links = True
        row.save()

        self.assertEqual(self.looks_within(5), 5)

    def test_too_many_folders_are_looked_at_every_hour_and_tried_again_soon(self):
        self.refusal = TooManyFoldersError("limit")
        with self.assertLogs(folder_watch.logger, "WARNING") as logs:
            self.watch_settled()
            self.assertEqual(self.looks_within(3), 3)
        self.assertIn("max_user_watches", logs.output[0])
        self.assertEqual(self.look().places, {self.library: "limited"})

        self.refusal = None
        self.pass_seconds(LIMITED_RETRY_SECONDS)

        self.assertEqual(self.living(), [self.library])
        self.assertEqual(self.look().places, {self.library: "local"})


class MountedPlaceTest(WatchedLibraryCase):
    def place(self, *mounts):
        table = [Mount(path, "0:1", fstype) for path, fstype in mounts]
        return mounted_place(os.path.abspath("/data"), table)

    def test_the_mount_holding_the_library_decides(self):
        root = os.path.abspath("/")
        data = os.path.abspath("/data")
        for fstype, place in (
            ("ext4", Place.LOCAL),
            ("cifs", Place.NETWORK),
            ("nfs4", Place.NETWORK),
            ("virtiofs", Place.VIRTUAL),
            ("9p", Place.VIRTUAL),
            ("fuse.grpcfuse", Place.VIRTUAL),
            ("fuse.mergerfs", Place.VIRTUAL),
        ):
            with self.subTest(fstype=fstype):
                self.assertIs(self.place((root, "overlay"), (data, fstype)), place)

    def test_an_automatic_mount_is_judged_by_what_is_mounted(self):
        data = os.path.abspath("/data")
        self.assertIs(self.place((data, "autofs"), (data, "nfs4")), Place.NETWORK)

    def test_a_share_mounted_below_a_local_library_needs_the_hourly_look(self):
        data = os.path.abspath("/data")
        nas = os.path.abspath("/data/nas")
        self.assertIs(self.place((data, "ext4"), (nas, "cifs")), Place.VIRTUAL)

    def test_nothing_known_is_not_trusted(self):
        self.assertIs(self.place(), Place.VIRTUAL)


class RealWatchTest(WatchedLibraryCase):
    def test_a_copied_picture_is_in_the_library_by_itself(self):
        watch = FolderWatch(idle=lambda: False)
        self.addCleanup(watch.stop)
        with patch.object(event_batch, "QUIET_SECONDS", 0.5):
            watch.look()
            new = self.picture("trip", "a.jpg")
            deadline = time.monotonic() + 30
            while not self.known_files() and time.monotonic() < deadline:
                time.sleep(0.5)
                watch.look()
                self.work()

        self.assertEqual(self.known_files(), [new])

    def test_the_pool_starts_it_again_when_it_ended(self):
        starts = []
        pool = Pool(PoolSettings(workers=1, folder_watch=starts.append))

        for _ in range(2):
            pool.watch_folders()
            pool.folder_watch.join(5)

        self.assertEqual(starts, [pool.stopping, pool.stopping])

    def test_it_stops_with_the_pool(self):
        stopping = threading.Event()
        watch = FolderWatch(idle=lambda: False)
        watch.look()
        stopping.set()

        folder_watch.run(stopping, watch)

        self.assertEqual(watch._libraries, {})


class DriveEntryTest(TestCase):
    def test_a_windows_folder_belongs_to_its_letter(self):
        drives = ("C volume-1", "E volume-2", "Z")
        self.assertEqual(drive_entry(r"e:\Photos", drives, "win32"), "E volume-2")
        self.assertEqual(drive_entry(r"Z:\Photos", drives, "win32"), "Z")
        self.assertEqual(drive_entry(r"\\nas\photos", drives, "win32"), "")

    def test_a_mac_folder_belongs_to_the_volume_that_holds_it(self):
        drives = (
            "/Volumes/My /dev/disk6s1",
            "/Volumes/My Photos /dev/disk5s1",
            "/Volumes/com.apple.TimeMachine.localsnapshots/Data /dev/disk3s5",
        )
        photos = "/Volumes/My Photos/2026"
        self.assertEqual(drive_entry(photos, drives, "darwin"), drives[1])
        self.assertEqual(drive_entry("/Users/me/Pictures", drives, "darwin"), "")

    def test_a_linux_folder_belongs_to_the_deepest_mount(self):
        drives = ("/mnt", "/mnt/usb", "/mnt/usb2")
        self.assertEqual(drive_entry("/mnt/usb/photos", drives, "linux"), "/mnt/usb")
        self.assertEqual(drive_entry("/mnt/other", drives, "linux"), "/mnt")
        self.assertEqual(drive_entry("/data/photos", drives, "linux"), "")
