import os
import shutil
import uuid

from constance.test import override_config
from django.test import TestCase, override_settings

from api.albums.auto_albums import delete_missing_photos
from api.directory_watcher.mount_watch import Mount, MountWatch
from api.directory_watcher.removed_paths import plan_removal
from api.directory_watcher.scan_jobs import scan_missing_photos, scan_photos
from api.models import LibraryDrive, LongRunningJob, Photo
from api.photos.library_drives import library_drives
from api.runtime.drives import DriveIdentity
from api.tests.infra.any_drive import AnyDriveComputer
from api.tests.utils import (
    create_test_file,
    create_test_library_drive,
    create_test_photo,
    create_test_user,
)

OLD_DRIVE = DriveIdentity("1A2B3C4D", "FOTOS")
OTHER_DRIVE = DriveIdentity("99887766", "STICK")


class AnotherDriveCase(TestCase):
    def setUp(self):
        self.computer = AnyDriveComputer(self)
        self.fotos = self.computer.on_usb("Fotos")
        self.pictures = self.computer.in_home("Pictures")
        self.user = create_test_user(scan_directory=self.fotos)

    def add_photos(self, folder, count, user=None):
        user = user or self.user
        photos = []
        for number in range(count):
            path = os.path.join(folder, f"{number:03}.jpg")
            file = create_test_file(path, user, on_disk=True)
            photo = create_test_photo(owner=user, main_file=file, rating=5)
            photo.files.add(file)
            photos.append(photo)
        return photos

    def choose(self, folder, user=None):
        user = user or self.user
        user.scan_directory = folder
        user.save(update_fields=["scan_directory"])

    def run_job(self, job, user=None):
        job_id = uuid.uuid4()
        job(user or self.user, job_id)
        return LongRunningJob.objects.get(job_id=job_id)

    def missing(self, user=None):
        return Photo.objects.owned_by(user or self.user).missing().count()

    def empty(self, photos):
        for photo in photos:
            os.remove(photo.main_file.path)


class UnknownDriveTest(AnotherDriveCase):
    def swap(self, *folders):
        self.computer.unplug()
        self.computer.plug_in_another(*folders)

    def test_photos_of_the_old_drive_survive_another_one_at_its_place(self):
        self.add_photos(self.fotos, 8)
        self.choose(self.pictures)
        self.add_photos(self.pictures, 3)
        self.swap("Fotos")

        check = self.run_job(scan_missing_photos)

        self.assertFalse(check.failed)
        self.assertEqual(0, self.missing())
        self.assertEqual(
            [
                f"{self.fotos} looks like another drive, not the one with your"
                " photos; nothing was marked missing there. Plug in the drive with your"
                " photos and scan again."
            ],
            check.result["errors"],
        )

    def test_photos_marked_missing_before_are_not_removed_with_another_drive_there(
        self,
    ):
        photos = self.add_photos(self.fotos, 4)
        self.choose(self.pictures)
        self.empty(photos[:2])
        self.run_job(scan_missing_photos)
        self.assertEqual(2, self.missing())
        self.swap()

        removal = self.run_job(delete_missing_photos)

        self.assertEqual(4, Photo.objects.filter(rating=5).count())
        self.assertIn("another drive", removal.result["errors"][0])

    def test_one_known_photo_is_enough_to_recognise_the_drive(self):
        photos = self.add_photos(self.fotos, 4)
        self.choose(self.pictures)
        self.empty(photos[:3])

        self.run_job(scan_missing_photos)
        self.assertEqual(3, self.missing())
        self.run_job(delete_missing_photos)

        self.assertEqual(
            [photos[3].pk],
            list(Photo.objects.filter(rating=5).values_list("pk", flat=True)),
        )

    def test_a_drive_emptied_on_purpose_is_not_told_from_another_one(self):
        self.empty(self.add_photos(self.fotos, 4))
        self.choose(self.pictures)

        self.run_job(scan_missing_photos)

        self.assertEqual(0, self.missing())

    @override_config(SCAN_MISSING_MAX_FRACTION=1.0)
    def test_the_limit_at_100_percent_lets_the_photos_of_an_emptied_drive_go(self):
        self.empty(self.add_photos(self.fotos, 4))
        self.choose(self.pictures)

        self.run_job(scan_missing_photos)
        self.run_job(delete_missing_photos)

        self.assertEqual(0, Photo.objects.owned_by(self.user).count())

    def test_a_library_on_another_drive_does_not_vouch_for_the_old_one(self):
        self.add_photos(self.fotos, 5)
        self.swap("Neu")
        self.choose(self.computer.on_usb("Neu"))
        self.add_photos(self.computer.on_usb("Neu"), 5)

        self.run_job(scan_missing_photos)

        self.assertEqual(0, self.missing())

    def test_two_old_drives_at_one_place_do_not_vouch_for_each_other(self):
        self.add_photos(self.fotos, 5)
        self.swap("Urlaub")
        self.add_photos(self.computer.on_usb("Urlaub"), 5)
        self.choose(self.pictures)

        self.run_job(scan_missing_photos)
        self.assertEqual(0, self.missing())

        self.computer.unplug("other drawer")
        self.computer.plug_in("drawer")
        self.run_job(scan_missing_photos)
        self.assertEqual(0, self.missing())

    def test_the_photos_of_another_user_do_not_vouch_for_the_drive(self):
        anna = create_test_user(scan_directory=self.fotos)
        self.add_photos(self.fotos, 4)
        self.swap("Fotos")
        self.add_photos(self.computer.on_usb("Fotos", "Anna"), 4, anna)
        self.choose(self.pictures)
        self.choose(self.pictures, anna)

        self.run_job(scan_missing_photos)
        self.run_job(scan_missing_photos, anna)

        self.assertEqual([0, 0], [self.missing(), self.missing(anna)])

    def test_removed_paths_with_another_drive_there_change_nothing(self):
        photos = self.add_photos(self.fotos, 2)
        create_test_library_drive(self.user, self.fotos, *OLD_DRIVE)
        self.swap("Fotos", "Fotos/.Trashes")
        self.computer.identity = OTHER_DRIVE

        removal = plan_removal(self.user, [photos[0].main_file.path])

        self.assertIn("another drive", removal.problem)

    def test_docker_and_photos_remember_no_drive(self):
        self.add_photos(self.fotos, 2)
        self.computer.identity = OLD_DRIVE

        with override_settings(LIBRARY_ON_ANY_DRIVE=False):
            self.run_job(scan_missing_photos)

        self.assertFalse(LibraryDrive.objects.exists())


class UnknownLibraryDriveTest(AnotherDriveCase):
    MANY = 80

    def swap(self):
        self.computer.unplug()
        self.computer.plug_in_another("Fotos")

    def scan(self, *new):
        library_drives(self.user).before_import()
        for name in new:
            path = os.path.join(self.fotos, name)
            file = create_test_file(path, self.user, on_disk=True)
            create_test_photo(owner=self.user, main_file=file).files.add(file)
        return self.run_job(scan_missing_photos)

    def test_a_stick_with_the_same_folder_gets_nothing_marked(self):
        self.add_photos(self.fotos, self.MANY)
        self.swap()

        for name in ("fremd.jpg", "noch eins.jpg"):
            check = self.scan(name)
            self.assertEqual(0, self.missing())
            self.assertEqual(
                [
                    f"{self.fotos} looks like another drive, not the one with your"
                    " photos; nothing was marked missing there. Plug in the drive"
                    " with your photos and scan again."
                ],
                check.result["errors"],
            )

    def test_also_not_beside_a_second_folder_with_more_photos(self):
        self.add_photos(self.fotos, 120)
        self.user.library_folders.create(path=self.pictures)
        self.add_photos(self.pictures, 130)
        self.swap()

        check = self.scan("fremd.jpg")

        self.assertFalse(check.failed)
        self.assertEqual(0, self.missing())

    def test_also_not_when_the_first_check_never_finished(self):
        self.scan_start_only()
        self.add_photos(self.fotos, self.MANY)
        self.swap()

        for number in range(3):
            self.scan(f"fremd{number}.jpg")
            self.assertEqual(0, self.missing())

    def scan_start_only(self):
        library_drives(self.user).before_import()

    def test_removed_photos_stay_with_the_stick_there(self):
        photos = self.add_photos(self.fotos, 4)
        self.empty(photos[:2])
        self.scan()
        self.assertEqual(2, self.missing())
        self.swap()
        self.scan("fremd.jpg")

        self.run_job(delete_missing_photos)

        self.assertEqual(4, Photo.objects.filter(rating=5).count())

    def test_photos_deleted_from_the_right_drive_are_marked(self):
        photos = self.add_photos(self.fotos, 4)
        self.scan()
        self.empty(photos[:3])

        self.scan("neu.jpg")

        self.assertEqual(3, self.missing())

    def test_a_drive_whose_number_can_be_read_is_learned_after_that(self):
        photos = self.add_photos(self.fotos, 4)
        self.empty(photos[:1])
        self.computer.identity = OLD_DRIVE

        self.scan()
        self.assertEqual(1, self.missing())
        self.scan()

        self.assertEqual("1A2B3C4D", LibraryDrive.objects.get().volume)

    def test_the_limit_at_100_percent_lets_a_folder_emptied_on_purpose_go(self):
        self.empty(self.add_photos(self.fotos, 4))
        with open(os.path.join(self.fotos, "notes.txt"), "w") as notes:
            notes.write("x")
        self.scan()
        self.assertEqual(0, self.missing())

        with override_config(SCAN_MISSING_MAX_FRACTION=1.0):
            self.scan()

        self.assertEqual(4, self.missing())

    def test_a_scan_marks_what_is_known_before_it_adds_photos(self):
        self.add_photos(self.fotos, 2)

        scan_photos(self.user, False, uuid.uuid4(), self.fotos)

        self.assertEqual("", LibraryDrive.objects.get().volume)


class HeldNoticeTest(AnotherDriveCase):
    def test_the_number_of_a_drive_is_not_in_the_message(self):
        watch = MountWatch(self.user, [self.fotos])
        watch.held = {"fotos": self.fotos}
        watch.changed = {
            "fotos": (Mount(self.fotos, "439041101"), Mount(self.fotos, "2574743"))
        }

        self.assertEqual(
            [
                f"{self.fotos} looks like another drive, not the one with your"
                " photos; nothing was removed there. Plug in the drive with your"
                " photos and scan again."
            ],
            watch.notices("removed"),
        )


class RememberedDriveTest(AnotherDriveCase):
    def setUp(self):
        super().setUp()
        self.computer.identity = OLD_DRIVE
        self.photos = self.add_photos(self.fotos, 5)
        self.run_job(scan_missing_photos)

    def swap(self, *folders):
        self.computer.unplug()
        self.computer.plug_in_another(*folders)
        self.computer.identity = OTHER_DRIVE

    def remembered(self):
        return [
            (drive.folder, drive.volume)
            for drive in LibraryDrive.objects.order_by("folder")
        ]

    def test_the_drive_stays_known_after_another_folder_was_chosen(self):
        self.choose(self.pictures)
        self.add_photos(self.pictures, 1)

        self.run_job(scan_missing_photos)

        self.assertEqual([(self.fotos, "1A2B3C4D")], self.remembered())

    def test_every_photo_deleted_from_the_same_drive_is_marked_and_removed(self):
        self.choose(self.pictures)
        self.empty(self.photos)

        self.run_job(scan_missing_photos)
        self.assertEqual(5, self.missing())
        self.run_job(delete_missing_photos)

        self.assertEqual(0, Photo.objects.owned_by(self.user).count())

    def test_a_backup_at_its_place_is_another_drive_though_it_has_some_photos(self):
        self.choose(self.pictures)
        self.swap("Fotos")
        for photo in self.photos[:2]:
            create_test_file(photo.main_file.path + ".tmp", self.user, on_disk=True)
            os.rename(photo.main_file.path + ".tmp", photo.main_file.path)

        self.run_job(scan_missing_photos)

        self.assertEqual(0, self.missing())

    def test_a_renamed_drive_is_recognised_by_its_photos(self):
        self.choose(self.pictures)
        self.computer.identity = DriveIdentity("1A2B3C4D", "Heinz")
        self.empty(self.photos[:4])

        self.run_job(scan_missing_photos)

        self.assertEqual(4, self.missing())

    def test_another_drive_with_the_library_folder_gets_nothing_marked(self):
        self.swap("Fotos")
        with open(os.path.join(self.fotos, "fremd.jpg"), "w") as picture:
            picture.write("x")

        check = self.run_job(scan_missing_photos)

        self.assertEqual(0, self.missing())
        self.assertIn("another drive", check.result["errors"][0])
        self.assertEqual([(self.fotos, "1A2B3C4D")], self.remembered())

    def test_pictures_scanned_from_the_other_drive_do_not_make_it_the_library(self):
        self.swap("Fotos")
        for number in range(20):
            path = os.path.join(self.fotos, f"fremd{number}.jpg")
            file = create_test_file(path, self.user, on_disk=True)
            create_test_photo(owner=self.user, main_file=file).files.add(file)

        self.run_job(scan_missing_photos)

        self.assertEqual(0, self.missing())
        self.assertEqual([(self.fotos, "1A2B3C4D")], self.remembered())

    def test_a_new_disk_with_every_photo_at_the_same_place_is_learned(self):
        self.computer.identity = OTHER_DRIVE

        self.run_job(scan_missing_photos)
        self.assertEqual([(self.fotos, "99887766")], self.remembered())

        os.remove(self.photos[0].main_file.path)
        self.run_job(scan_missing_photos)
        self.assertEqual(1, self.missing())

    def test_a_backup_with_most_of_the_photos_does_not_become_the_photo_drive(self):
        self.computer.identity = OTHER_DRIVE
        self.empty(self.photos[:2])

        for _ in range(3):
            check = self.run_job(scan_missing_photos)
            self.assertEqual(0, self.missing())
            self.assertIn("another drive", check.result["errors"][0])

        self.assertEqual([(self.fotos, "1A2B3C4D")], self.remembered())

    def test_a_photo_added_since_counts_for_a_new_disk_too(self):
        self.add_photos(self.computer.on_usb("Fotos", "Neu"), 1)
        shutil.rmtree(self.computer.on_usb("Fotos", "Neu"))
        self.computer.identity = OTHER_DRIVE

        self.run_job(scan_missing_photos)

        self.assertEqual([(self.fotos, "1A2B3C4D")], self.remembered())

    def test_the_limit_at_100_percent_accepts_a_new_disk_without_all_photos(self):
        self.computer.identity = OTHER_DRIVE
        self.empty(self.photos[:2])

        with override_config(SCAN_MISSING_MAX_FRACTION=1.0):
            self.run_job(scan_missing_photos)

        self.assertEqual(2, self.missing())
        self.assertEqual([(self.fotos, "99887766")], self.remembered())

    def test_a_drive_swapped_during_the_check_is_not_learned(self):
        LibraryDrive.objects.all().delete()
        answers = iter([OLD_DRIVE, OTHER_DRIVE, OTHER_DRIVE])
        type(self.computer).identity = property(
            lambda computer: next(answers, OTHER_DRIVE), lambda computer, value: None
        )
        self.addCleanup(delattr, type(self.computer), "identity")

        self.run_job(scan_missing_photos)

        self.assertEqual([], self.remembered())
