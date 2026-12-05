import os
import shutil
import uuid
from datetime import timedelta
from unittest import mock

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from api.directory_watcher import drive_watch
from api.models import LongRunningJob, Photo, User
from api.models.file import File, FileCopy
from api.models.library_drive import LibraryDrive
from api.models.library_folder import LibraryFolder
from api.models.library_mount import LibraryMount
from api.models.pending_move import PendingMove, PendingMoveFile
from api.models.staged_deletion import StagedDeletion
from api.models.task_queue import QueuedTask
from api.photos import drive_switch
from api.photos.drive_switch import (
    JobsRunningError,
    SwitchRefusedError,
    find_drive,
    places_by_drive,
    switch_drive,
)
from api.runtime.drives import DriveIdentity
from api.tests.infra.any_drive import SeveralDrivesComputer
from api.tests.utils import (
    create_test_file,
    create_test_job,
    create_test_library_drive,
    create_test_photo,
    create_test_user,
)

OTHER = DriveIdentity("99887766", "FOTOS")


class SeveralDrivesCase(TestCase):
    def setUp(self) -> None:
        self.computer = SeveralDrivesComputer(self)
        self.old = self.computer.usb
        self.fotos = self.computer.on_usb("Fotos")
        self.user = create_test_user(scan_directory=self.fotos, is_admin=True)
        self.photo = self.add_photo(self.user, self.fotos, "a.jpg", rating=5)
        self.add_photo(self.user, self.fotos, "b.jpg")
        self.watch = drive_watch.DriveWatch()
        models = mock.patch.object(
            drive_watch, "missing_models_prerequisites", lambda user: []
        )
        models.start()
        self.addCleanup(models.stop)

    def add_photo(self, user: User, folder: str, name: str, **fields: object) -> Photo:
        os.makedirs(folder, exist_ok=True)
        path = os.path.join(folder, name)
        file = create_test_file(path, user, on_disk=True)
        photo = create_test_photo(owner=user, main_file=file, **fields)
        photo.files.add(file)
        return photo

    def remember(self, user: User | None = None, folder: str = "") -> None:
        create_test_library_drive(
            user or self.user, folder or self.fotos, "1A2B3C4D", "FOTOS"
        )

    def paths(self) -> set[str]:
        return set(File.objects.values_list("path", flat=True))

    def assert_untouched(self) -> None:
        self.user.refresh_from_db()
        self.assertEqual(self.fotos, self.user.scan_directory)
        self.assertEqual(
            {os.path.join(self.fotos, "a.jpg"), os.path.join(self.fotos, "b.jpg")},
            self.paths(),
        )
        self.assertEqual("", self.watch.switched)

    def scans(self, user: User | None = None) -> int:
        return LongRunningJob.objects.filter(
            started_by=user or self.user, job_type=LongRunningJob.JOB_SCAN_PHOTOS
        ).count()


class SwitchTest(SeveralDrivesCase):
    def test_the_same_drive_under_another_name_is_switched_by_itself(self) -> None:
        self.remember()
        new = self.computer.comes_back_as("FOTOS 1")

        self.watch.look()

        self.user.refresh_from_db()
        self.photo.refresh_from_db()
        folder = os.path.join(new, "Fotos")
        self.assertEqual(folder, self.user.scan_directory)
        self.assertEqual(
            {os.path.join(folder, "a.jpg"), os.path.join(folder, "b.jpg")}, self.paths()
        )
        self.assertEqual(5, self.photo.rating)
        self.assertTrue(os.path.isfile(self.photo.main_file.path))
        self.assertEqual(new, self.watch.switched)
        self.assertEqual({}, self.watch.offers)
        self.assertEqual(1, self.scans())
        drive = LibraryDrive.objects.owned_by(self.user).get()
        self.assertEqual((folder, "1A2B3C4D"), (drive.folder, drive.volume))

    def test_everything_below_the_folder_moves_and_nothing_else(self) -> None:
        self.remember()
        old_pictures = self.computer.on_usb("Fotos alt")
        outside = self.add_photo(self.user, old_pictures, "old.jpg")
        at_home = self.add_photo(self.user, self.computer.in_home("Pictures"), "h.jpg")
        kept = {outside.main_file.path, at_home.main_file.path}
        source = os.path.join(self.fotos, "a.jpg")
        FileCopy.objects.create(
            path=os.path.join(self.fotos, "copy.jpg"), file=self.photo.main_file
        )
        StagedDeletion.objects.create(
            token=uuid.uuid4(),
            photo_id=self.photo.pk,
            file_hash="f",
            path=source,
            staged_path=f"{source}.staged",
        )
        move = PendingMove.objects.create(
            photo=self.photo,
            indexed=[source],
            holder=uuid.uuid4(),
            held_until=timezone.now(),
        )
        PendingMoveFile.objects.create(
            move=move,
            source=source,
            dest=os.path.join(self.fotos, "x", "a.jpg"),
            staging=os.path.join(self.fotos, "x", ".move.part"),
        )
        User.objects.filter(pk=self.user.pk).update(
            upload_directory=os.path.join(self.fotos, "Uploads"),
            excluded_folders=[os.path.join(self.fotos, "privat"), old_pictures],
        )
        LibraryMount.objects.create(
            owner=self.user, path=self.fotos, device="1", seen_at=timezone.now()
        )
        new = self.computer.comes_back_as("FOTOS 1")
        folder = os.path.join(new, "Fotos")

        self.watch.look()

        self.user.refresh_from_db()
        self.assertLess(kept, self.paths())
        self.assertEqual(os.path.join(folder, "Uploads"), self.user.upload_directory)
        self.assertEqual(
            [os.path.join(folder, "privat"), old_pictures], self.user.excluded_folders
        )
        self.assertEqual(os.path.join(folder, "copy.jpg"), FileCopy.objects.get().path)
        staged = StagedDeletion.objects.get()
        here = os.path.join(folder, "a.jpg")
        self.assertEqual((here, f"{here}.staged"), (staged.path, staged.staged_path))
        move.refresh_from_db()
        row = PendingMoveFile.objects.get()
        self.assertEqual([here], move.indexed)
        self.assertEqual(here, row.source)
        self.assertEqual(os.path.join(folder, "x", "a.jpg"), row.dest)
        self.assertEqual(os.path.join(folder, "x", ".move.part"), row.staging)
        self.assertFalse(LibraryMount.objects.exists())

    def test_a_folder_used_before_on_the_same_drive_moves_too(self) -> None:
        self.remember()
        before = self.computer.on_usb("Fotos alt")
        on_another = self.computer.on_usb("Fotos anderswo")
        self.add_photo(self.user, before, "old.jpg")
        kept = self.add_photo(self.user, on_another, "else.jpg").main_file.path
        self.remember(folder=before)
        create_test_library_drive(self.user, on_another, OTHER.volume, OTHER.label)
        new = self.computer.comes_back_as("FOTOS 1")

        self.watch.look()

        moved = os.path.join(new, "Fotos alt")
        self.assertIn(os.path.join(moved, "old.jpg"), self.paths())
        self.assertIn(kept, self.paths())
        self.assertEqual(
            {moved, on_another, os.path.join(new, "Fotos")},
            set(LibraryDrive.objects.values_list("folder", flat=True)),
        )

    def test_all_users_of_the_drive_move_together(self) -> None:
        other_folder = self.computer.on_usb("Helga")
        helga = create_test_user(scan_directory=self.computer.in_home("Helga"))
        LibraryFolder.objects.create(owner=helga, path=other_folder)
        self.add_photo(helga, other_folder, "h.jpg")
        self.remember()
        self.remember(helga, other_folder)
        new = self.computer.comes_back_as("FOTOS 1")

        self.watch.look()

        self.assertEqual(new, self.watch.switched)
        self.assertEqual(
            os.path.join(new, "Helga"), LibraryFolder.objects.get(owner=helga).path
        )
        self.assertEqual(3, len([p for p in self.paths() if p.startswith(new)]))

    def test_no_user_moves_when_the_folder_of_one_is_not_there(self) -> None:
        other_folder = self.computer.on_usb("Helga")
        helga = create_test_user(scan_directory=other_folder)
        self.add_photo(helga, other_folder, "h.jpg")
        self.remember()
        self.remember(helga, other_folder)
        shutil.rmtree(other_folder)
        self.computer.comes_back_as("FOTOS 1")

        self.watch.look()

        self.user.refresh_from_db()
        self.assertEqual(self.fotos, self.user.scan_directory)
        self.assertEqual({}, self.watch.offers)

    def test_an_upload_folder_without_photos_need_not_be_there(self) -> None:
        self.remember()
        uploads = os.path.join(self.old, "Uploads")
        User.objects.filter(pk=self.user.pk).update(upload_directory=uploads)
        new = self.computer.comes_back_as("FOTOS 1")

        self.watch.look()

        self.user.refresh_from_db()
        self.assertEqual(os.path.join(new, "Uploads"), self.user.upload_directory)

    def test_a_target_that_cannot_be_read_changes_nothing(self) -> None:
        self.remember()
        new = self.computer.comes_back_as("FOTOS 1")
        self.computer.denied.add(os.path.join(new, "Fotos"))

        self.watch.look()

        self.assert_untouched()
        self.assertEqual({}, self.watch.offers)

    def test_the_old_place_with_the_photos_wins(self) -> None:
        self.remember()
        self.computer.add_copy(self.old, "CLONE", self.computer.identities[self.old])

        self.watch.look()

        self.assert_untouched()
        self.assertEqual({}, self.watch.offers)

    def test_another_drive_at_the_old_place_does_not_hide_the_real_one(self) -> None:
        self.remember()
        new = self.computer.comes_back_as("FOTOS 1")
        self.computer.on_usb("Musik")
        self.computer.identities[self.old] = OTHER

        self.watch.look()

        self.assertEqual(new, self.watch.switched)


class OfferTest(SeveralDrivesCase):
    def offered(self) -> list[tuple[str, str, int]]:
        return [
            (found.drive.path, found.kind, found.missing)
            for offered in self.watch.offers.values()
            for found in offered
        ]

    def test_a_drive_not_remembered_is_offered(self) -> None:
        new = self.computer.comes_back_as("FOTOS 1")

        self.watch.look()

        self.assert_untouched()
        self.assertEqual([(new, "unknown", 0)], self.offered())
        self.assertEqual(0, self.scans())

        self.watch.accept(new)

        self.user.refresh_from_db()
        self.assertEqual(os.path.join(new, "Fotos"), self.user.scan_directory)
        self.assertEqual({}, self.watch.offers)
        self.assertEqual(1, self.scans())

    def test_the_known_drive_is_switched_after_its_folders_were_tidied_up(self) -> None:
        self.remember()
        for number in range(8):
            self.add_photo(self.user, self.fotos, f"{number}.jpg")
        new = self.computer.comes_back_as("FOTOS 1")
        folder = os.path.join(new, "Fotos")
        os.makedirs(os.path.join(folder, "1998"))
        for number in range(6):
            name = f"{number}.jpg"
            os.rename(os.path.join(folder, name), os.path.join(folder, "1998", name))

        self.watch.look()

        self.assertEqual(new, self.watch.switched)
        self.assertEqual(1, self.scans())

    def test_a_renamed_drive_under_another_letter_is_offered(self) -> None:
        self.remember()
        new = self.computer.comes_back_as("FOTOS 1")
        self.computer.identities[new] = DriveIdentity("1A2B3C4D", "Urlaub")

        self.watch.look()

        self.assert_untouched()
        self.assertEqual([(new, "renamed", 0)], self.offered())

    def test_a_copy_on_another_drive_is_offered_as_such(self) -> None:
        self.remember()
        backup = self.computer.add_copy(self.old, "BACKUP", OTHER)
        self.computer.unplug()

        self.watch.look()

        self.assert_untouched()
        self.assertEqual([(backup, "another", 0)], self.offered())

    def test_a_copy_without_all_photos_is_not_offered(self) -> None:
        self.remember()
        self.add_photo(self.user, self.fotos, "c.jpg")
        backup = self.computer.add_copy(self.old, "BACKUP", OTHER)
        os.remove(os.path.join(backup, "Fotos", "c.jpg"))
        self.computer.unplug()

        self.watch.look()

        self.assertEqual([], self.offered())

    def partial_backup(self) -> str:
        for name in ("c.jpg", "d.jpg", "e.jpg"):
            self.add_photo(self.user, self.fotos, name)
        backup = self.computer.add_copy(self.old, "BACKUP", OTHER)
        for name in ("d.jpg", "e.jpg"):
            os.remove(os.path.join(backup, "Fotos", name))
        self.computer.unplug()
        return backup

    def test_a_copy_with_some_of_the_photos_is_offered_as_what_it_is(self) -> None:
        backup = self.partial_backup()

        self.watch.look()

        self.assertEqual([(backup, "unknown", 2)], self.offered())
        self.assertTrue(self.watch.offers[self.old][0].a_copy)

    def test_a_copy_with_some_of_the_photos_is_not_learned(self) -> None:
        backup = self.partial_backup()
        self.watch.look()

        self.watch.accept(backup)
        self.watch.look()

        self.user.refresh_from_db()
        self.assertEqual(os.path.join(backup, "Fotos"), self.user.scan_directory)
        self.assertFalse(LibraryDrive.objects.filter(volume=OTHER.volume).exists())

    def test_an_offer_that_changed_meanwhile_is_refused(self) -> None:
        backup = self.partial_backup()
        self.watch.look()
        os.remove(os.path.join(backup, "Fotos", "c.jpg"))
        before = self.paths()
        self.add_photo(self.user, self.computer.in_home("Pictures"), "h.jpg")

        with self.assertRaises(SwitchRefusedError):
            self.watch.accept(backup)

        self.assertLessEqual(before, self.paths())

    def test_the_same_names_with_other_pictures_are_not_offered(self) -> None:
        stick = self.computer.add_copy(self.old, "STICK", None)
        for name in ("a.jpg", "b.jpg"):
            path = os.path.join(stick, "Fotos", name)
            with open(path, "wb") as picture:
                picture.write(b"the picture of a stranger")
            os.utime(path, (10**9, 10**9))
        self.computer.unplug()

        self.watch.look()

        self.assertEqual([], self.offered())

    def test_the_real_drive_is_switched_next_to_its_backup(self) -> None:
        self.remember()
        self.computer.add_copy(self.old, "BACKUP", OTHER)
        new = self.computer.comes_back_as("FOTOS 1")

        self.watch.look()

        self.assertEqual(new, self.watch.switched)

    def test_two_drives_with_the_same_identity_are_offered_both(self) -> None:
        self.remember()
        identity = self.computer.identities[self.old]
        clone = self.computer.add_copy(self.old, "CLONE", identity)
        new = self.computer.comes_back_as("FOTOS 1")

        self.watch.look()

        self.assert_untouched()
        self.assertEqual([(clone, "known", 0), (new, "known", 0)], self.offered())

    def test_a_drive_swapped_under_the_same_name_is_noticed(self) -> None:
        self.remember()
        self.computer.unplug()
        place = self.computer.drive("STICK")
        os.makedirs(place)
        self.watch.look()
        os.rename(place, os.path.join(self.computer.root, "stick"))
        os.rename(os.path.join(self.computer.root, "drawer"), place)
        self.computer.identities[place] = self.computer.identities[self.old]

        self.watch.look()

        self.assertEqual(place, self.watch.switched)

    def test_a_locked_drive_is_asked_again_until_it_is_open(self) -> None:
        self.remember()
        new = self.computer.comes_back_as("FOTOS 1")
        self.computer.locked.add(new)
        self.watch.look()
        self.assertTrue(self.watch.waiting)
        self.assert_untouched()

        self.computer.locked.clear()
        self.watch.look()

        self.assertEqual(new, self.watch.switched)
        self.assertEqual([], self.watch._silent)

    def test_the_drives_are_only_asked_when_one_came_or_went(self) -> None:
        self.remember()
        self.computer.unplug()
        os.makedirs(self.computer.drive("STICK"))
        self.watch.look()
        self.computer.asked.clear()

        self.watch.look()

        self.assertEqual([], self.computer.asked)

    def test_a_network_drive_is_never_looked_at(self) -> None:
        nas = self.computer.add_copy(
            self.old, "NAS", self.computer.identities[self.old]
        )
        self.computer.remote.add(nas)
        self.remember()
        self.computer.unplug()
        self.watch.look()
        self.assert_untouched()
        self.assertEqual({}, self.watch.offers)

        User.objects.filter(pk=self.user.pk).update(
            scan_directory=os.path.join(nas, "Fotos")
        )
        os.makedirs(self.computer.drive("STICK"))
        self.computer.asked.clear()
        self.watch.look()

        self.assertNotIn(nas, self.computer.asked)
        self.assertEqual(0, self.scans())

    def test_a_drive_without_the_photos_is_ignored(self) -> None:
        self.remember()
        self.computer.unplug()
        stick = self.computer.drive("STICK")
        os.makedirs(os.path.join(stick, "Fotos"))
        self.computer.identities[stick] = OTHER

        self.watch.look()

        self.assert_untouched()
        self.assertEqual({}, self.watch.offers)
        self.assertFalse(self.watch.waiting)

    def test_the_same_identity_without_the_photos_is_ignored(self) -> None:
        self.remember()
        new = self.computer.comes_back_as("FOTOS 1")
        shutil.rmtree(os.path.join(new, "Fotos"))
        os.makedirs(os.path.join(new, "Fotos"))

        self.watch.look()

        self.assert_untouched()
        self.assertEqual({}, self.watch.offers)

    def test_an_offer_of_a_drive_that_left_is_refused(self) -> None:
        new = self.computer.comes_back_as("FOTOS 1")
        self.watch.look()
        os.rename(new, os.path.join(self.computer.root, "drawer"))

        with self.assertRaises(SwitchRefusedError):
            self.watch.accept(new)

        self.assert_untouched()

    def test_a_drive_that_was_not_offered_is_refused(self) -> None:
        self.remember()
        backup = self.computer.add_copy(self.old, "BACKUP", OTHER)

        with self.assertRaises(SwitchRefusedError):
            self.watch.accept(backup)

        self.assert_untouched()


class SwitchRaceTest(SeveralDrivesCase):
    def found(self) -> tuple[drive_switch.FoundDrive, list[drive_switch.LibraryPlace]]:
        self.computer.comes_back_as("FOTOS 1")
        places = places_by_drive()[self.old]
        return find_drive(self.old, places)[0], places

    def test_never_while_a_job_runs(self) -> None:
        self.remember()
        job = create_test_job(self.user)
        self.computer.comes_back_as("FOTOS 1")

        self.watch.look()

        self.assert_untouched()
        self.assertTrue(self.watch.waiting)

        LongRunningJob.objects.filter(pk=job.pk).update(
            finished=True, finished_at=timezone.now()
        )
        self.watch.look()

        self.assertNotEqual("", self.watch.switched)

    def test_a_folder_changed_meanwhile_is_looked_at_again(self) -> None:
        self.remember()
        helga = create_test_user(scan_directory=self.computer.on_usb("Helga"))
        self.add_photo(helga, helga.scan_directory, "h.jpg")
        self.remember(helga, helga.scan_directory)
        new = self.computer.comes_back_as("FOTOS 1")
        home = self.computer.in_home("Pictures")

        def choose_another_folder(
            old: str, places: list[drive_switch.LibraryPlace]
        ) -> list[drive_switch.FoundDrive]:
            User.objects.filter(pk=self.user.pk).update(scan_directory=home)
            return find_drive(old, places)

        with mock.patch.object(drive_watch, "find_drive", choose_another_folder):
            self.watch.look()
        self.assertEqual("", self.watch.switched)
        self.assertTrue(self.watch.waiting)

        self.watch.look()

        self.user.refresh_from_db()
        helga.refresh_from_db()
        self.assertEqual(home, self.user.scan_directory)
        self.assertEqual(os.path.join(new, "Helga"), helga.scan_directory)

    def test_a_folder_changed_meanwhile_stops_it(self) -> None:
        found, places = self.found()
        User.objects.filter(pk=self.user.pk).update(
            scan_directory=self.computer.in_home("Pictures")
        )

        with self.assertRaises(SwitchRefusedError):
            switch_drive(self.old, found, places)

        self.assertTrue(all(path.startswith(self.old) for path in self.paths()))

    def test_a_folder_added_on_the_drive_meanwhile_stops_it(self) -> None:
        found, places = self.found()
        helga = create_test_user(scan_directory=os.path.join(self.old, "Helga"))

        with self.assertRaises(SwitchRefusedError):
            switch_drive(self.old, found, places)

        helga.refresh_from_db()
        self.assertEqual(os.path.join(self.old, "Helga"), helga.scan_directory)
        self.assert_untouched()

    def test_a_place_the_library_already_knows_stops_it(self) -> None:
        found, places = self.found()
        self.add_photo(self.user, os.path.join(found.drive.path, "Fotos"), "new.jpg")

        with self.assertRaises(SwitchRefusedError):
            switch_drive(self.old, found, places)

        self.user.refresh_from_db()
        self.assertEqual(self.fotos, self.user.scan_directory)

    def test_a_failure_half_way_changes_nothing(self) -> None:
        helga = create_test_user(scan_directory=self.computer.on_usb("Helga"))
        self.add_photo(helga, helga.scan_directory, "h.jpg")
        found, places = self.found()
        before = self.paths()
        real_move = drive_switch._move_folder

        def fail_for_helga(user, *args):
            if user == helga:
                raise RuntimeError("disk full")
            real_move(user, *args)

        with (
            mock.patch.object(drive_switch, "_move_folder", fail_for_helga),
            self.assertRaises(RuntimeError),
        ):
            switch_drive(self.old, found, places)

        self.user.refresh_from_db()
        self.assertEqual(self.fotos, self.user.scan_directory)
        self.assertEqual(before, self.paths())


class DriveBackTest(SeveralDrivesCase):
    def finish_scans(self, **fields: object) -> None:
        LongRunningJob.objects.update(
            finished=True, **{"finished_at": timezone.now(), **fields}
        )

    def test_the_drive_is_scanned_once_when_it_is_back(self) -> None:
        self.computer.unplug()
        self.watch.look()
        self.assertEqual(0, self.scans())

        self.computer.plug_in()
        self.watch.look()
        self.watch.look()

        self.assertEqual(1, self.scans())
        self.assertFalse(self.watch.waiting)

    def test_a_look_that_failed_is_done_again(self) -> None:
        self.watch.look()
        self.finish_scans(finished_at=timezone.now() - timedelta(hours=1))
        self.computer.unplug()
        self.watch.look()
        self.computer.plug_in()
        broken = mock.patch.object(
            drive_watch, "places_here", side_effect=OSError("the drive is not ready")
        )
        with broken, self.assertRaises(OSError):
            self.watch.look()
        self.assertTrue(self.watch.waiting)

        self.watch.look()

        self.assertEqual(2, self.scans())
        self.assertFalse(self.watch._failed)

    def test_a_drive_connected_at_the_start_is_scanned(self) -> None:
        self.watch.look()

        self.assertEqual(1, self.scans())

    def test_another_drive_plugged_in_starts_no_scan(self) -> None:
        self.watch.look()
        self.finish_scans(finished_at=timezone.now() - timedelta(hours=1))
        os.makedirs(self.computer.drive("STICK"))

        self.watch.look()

        self.assertEqual(1, self.scans())

    def test_another_drive_at_the_old_place_starts_no_scan(self) -> None:
        for remembered in (False, True):
            if remembered:
                self.remember()
            self.computer.unplug(f"drawer {remembered}")
            self.computer.on_usb("Fotos")
            self.computer.identities[self.old] = OTHER
            for name in ("a.jpg", "fremd.jpg"):
                path = os.path.join(self.fotos, name)
                with open(path, "wb") as picture:
                    picture.write(b"the picture of a stranger")
                os.utime(path, (10**9, 10**9))

            self.watch.look()

            self.assertEqual(0, self.scans())
            self.assertFalse(
                LibraryDrive.objects.filter(volume=OTHER.volume).exists(),
            )

    def test_a_backup_at_the_old_place_gives_way_to_the_real_drive(self) -> None:
        self.remember()
        backup = self.computer.add_copy(self.old, "BACKUP", OTHER)
        new = self.computer.comes_back_as("FOTOS 1")
        os.rename(backup, self.old)
        self.computer.identities[self.old] = OTHER

        self.watch.look()

        self.assertEqual(new, self.watch.switched)

    def test_a_loose_cable_does_not_start_scan_after_scan(self) -> None:
        self.watch.look()
        self.finish_scans()

        for _ in range(3):
            self.computer.unplug()
            self.watch.look()
            self.computer.plug_in()
            self.watch.look()

        self.assertEqual(1, self.scans())

    def test_a_scan_that_failed_with_the_drive_is_started_again(self) -> None:
        self.watch.look()
        self.finish_scans(failed=True)
        self.computer.unplug()
        self.watch.look()
        self.computer.plug_in()

        self.watch.look()

        self.assertEqual(2, self.scans())

    def test_a_running_scan_is_respected(self) -> None:
        self.watch.look()
        self.computer.unplug()
        self.watch.look()
        self.computer.plug_in()

        self.watch.look()

        self.assertEqual(1, self.scans())
        self.assertTrue(self.watch.waiting)

        self.finish_scans()
        self.watch.look()

        self.assertEqual(1, self.scans())
        self.assertFalse(self.watch.waiting)

    def test_the_drive_is_remembered_while_it_is_connected(self) -> None:
        self.watch.look()

        drive = LibraryDrive.objects.owned_by(self.user).get()
        self.assertEqual(("1A2B3C4D", "FOTOS"), (drive.volume, drive.label))

    def test_a_backup_at_the_old_place_is_not_remembered_at_once(self) -> None:
        self.remember()
        self.computer.identities[self.old] = OTHER

        self.watch.look()

        self.assertEqual("1A2B3C4D", LibraryDrive.objects.get().volume)


class LoopTest(TestCase):
    def rounds(self, places: list[tuple[str, ...]], waiting: bool = False) -> list[int]:
        watch = mock.Mock(waiting=waiting)
        looked: list[int] = []
        clock = [0.0]
        stopped = mock.Mock()
        stopped.wait.side_effect = [False] * len(places) + [True]
        answers = iter(places)

        def next_places() -> tuple[str, ...]:
            clock[0] += drive_watch.POLL_SECONDS
            return next(answers)

        watch.look.side_effect = lambda: looked.append(
            round(clock[0] / drive_watch.POLL_SECONDS)
        )
        drive_watch.run(stopped, watch, next_places, lambda: clock[0])
        return looked

    def test_looks_once_after_the_drives_settled(self) -> None:
        self.assertEqual([2], self.rounds([("C",)] * 40))
        self.assertEqual([2, 5], self.rounds([("C",)] * 3 + [("C", "E")] * 20))

    def test_looks_again_each_minute_only_while_it_waits(self) -> None:
        self.assertEqual([2, 14, 26], self.rounds([("C",)] * 30, waiting=True))

    def test_a_failed_look_does_not_stop_the_watch(self) -> None:
        watch = mock.Mock(waiting=False)
        watch.look.side_effect = RuntimeError
        stopped = mock.Mock()
        stopped.wait.side_effect = [False] * 6 + [True]
        answers = iter([("C",)] * 3 + [("C", "E")] * 3)

        with self.assertLogs(drive_watch.logger, "ERROR"):
            drive_watch.run(stopped, watch, lambda: next(answers), lambda: 0.0)

        self.assertEqual(2, watch.look.call_count)

    def test_never_started_outside_the_desktop_program(self) -> None:
        with mock.patch.object(drive_watch.threading, "Thread") as thread:
            drive_watch.start(mock.Mock())

        thread.assert_not_called()


class PhotoDriveApiTest(SeveralDrivesCase):
    def setUp(self) -> None:
        super().setUp()
        shared = mock.patch("api.views.photo_drive.drive_watch", self.watch)
        shared.start()
        self.addCleanup(shared.stop)
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def test_nothing_to_say(self) -> None:
        self.assertEqual(
            {"watching": False, "switched_to": "", "offers": []},
            self.client.get("/api/photo-drive/").json(),
        )

    def test_accepts_an_offer_and_dismisses_the_notice(self) -> None:
        new = self.computer.comes_back_as("FOTOS 1")
        self.watch.look()

        offers = self.client.get("/api/photo-drive/").json()["offers"]
        self.assertEqual(
            [
                {
                    "path": new,
                    "name": offers[0]["name"],
                    "another_drive": False,
                    "photos_not_there": 0,
                }
            ],
            offers,
        )
        self.assertTrue(offers[0]["name"].endswith("FOTOS 1"))

        answer = self.client.post("/api/photo-drive/", {"path": new}, format="json")

        self.assertEqual(200, answer.status_code)
        self.assertTrue(answer.json()["switched_to"].endswith("FOTOS 1"))
        self.assertEqual([], answer.json()["offers"])
        answer = self.client.delete("/api/photo-drive/")
        self.assertEqual("", answer.json()["switched_to"])

    def test_the_identity_is_in_no_answer(self) -> None:
        self.remember()
        self.computer.add_copy(self.old, "BACKUP", OTHER)
        self.computer.unplug()
        self.watch.look()

        answer = self.client.get("/api/photo-drive/")

        self.assertTrue(answer.json()["offers"][0]["another_drive"])
        self.assertNotIn("99887766", answer.content.decode())

    def test_a_running_job_refuses_it(self) -> None:
        new = self.computer.comes_back_as("FOTOS 1")
        self.watch.look()
        with mock.patch.object(
            drive_watch, "switch_drive", side_effect=JobsRunningError
        ):
            answer = self.client.post("/api/photo-drive/", {"path": new}, format="json")

        self.assertEqual(409, answer.status_code, answer.content)
        self.assertEqual("job_running", answer.json()["errors"][0]["code"])

    def test_an_unknown_drive_is_refused(self) -> None:
        answer = self.client.post(
            "/api/photo-drive/", {"path": self.old}, format="json"
        )

        self.assertEqual(409, answer.status_code)
        self.assertEqual("drive_not_used", answer.json()["errors"][0]["code"])

    def test_only_for_admins(self) -> None:
        self.client.force_authenticate(user=create_test_user())

        self.assertEqual(403, self.client.get("/api/photo-drive/").status_code)

    def test_no_queued_task_holds_the_old_folder(self) -> None:
        self.remember()
        new = self.computer.comes_back_as("FOTOS 1")

        self.watch.look()

        queued = [str(task.kwargs) for task in QueuedTask.objects.all()]
        for kwargs in queued:
            self.assertNotIn(os.path.join(self.old, "Fotos"), kwargs)
        self.assertIn(os.path.basename(new), "".join(queued))
