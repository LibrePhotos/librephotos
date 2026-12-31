import os
import sys
import unittest
from unittest import mock

from django.test import SimpleTestCase, override_settings

from api.photos.allowed_folders import (
    folder_problem,
    library_path,
    own_data_folders,
    problem_detail,
    top_folders,
)
from api.tests.infra.any_drive import AnyDriveComputer


class AnyDriveTest(SimpleTestCase):
    def setUp(self):
        self.computer = AnyDriveComputer(self)

    def test_the_tops_are_the_users_folders_and_the_drives_with_the_home_folder_last(
        self,
    ):
        for name in ("Pictures", "Documents", "Desktop", "Downloads"):
            self.computer.in_home(name)

        self.assertEqual(
            [(top.kind, top.name) for top in top_folders()],
            [
                ("pictures", "Pictures"),
                ("drive", "FOTOS"),
                ("desktop", "Desktop"),
                ("documents", "Documents"),
                ("downloads", "Downloads"),
                ("home", "heinz"),
            ],
        )

    def test_a_folder_in_the_home_folder_or_on_another_drive_is_allowed(self):
        for folder in (
            self.computer.in_home("Bilder"),
            self.computer.on_usb("Fotos", "1998"),
            self.computer.usb,
            self.computer.home,
        ):
            with self.subTest(folder=folder):
                self.assertIsNone(folder_problem(folder))

    def test_a_folder_elsewhere_on_the_system_drive_is_not_allowed(self):
        elsewhere = self.computer.folder("etc")

        self.assertEqual(folder_problem(elsewhere), "folder_not_allowed")
        self.assertEqual(folder_problem(self.computer.mounts), "folder_not_allowed")

    def test_the_system_drive_is_the_last_top_where_it_is_offered(self):
        self.computer.on_system_drive("photos")

        self.assertEqual(
            [(top.kind, top.name, top.path) for top in top_folders()][-2:],
            [
                ("home", "heinz", self.computer.home),
                ("system_drive", "Windows (C:)", self.computer.root),
            ],
        )

    def test_a_folder_elsewhere_on_an_offered_system_drive_is_allowed(self):
        photos = self.computer.on_system_drive("photos", "1998")

        self.assertIsNone(folder_problem(photos))
        self.assertIsNone(folder_problem(os.path.dirname(photos)))

    def test_the_folders_of_the_system_on_its_own_drive_are_not_allowed(self):
        system = self.computer.system_folder()

        self.assertEqual(folder_problem(system), "folder_not_allowed")
        self.assertEqual(
            folder_problem(os.path.join(system, os.listdir(system)[0])),
            "folder_not_allowed",
        )

    def test_the_folders_of_librephotos_stay_closed_on_an_offered_system_drive(self):
        self.computer.on_system_drive("photos")

        self.assertEqual(folder_problem(self.computer.data), "folder_not_allowed")

    def test_a_link_from_the_home_folder_to_a_system_folder_is_not_followed(self):
        system = self.computer.system_folder()
        link = self.computer.link_in_home("Urlaub", system)

        self.assertEqual(folder_problem(link), "folder_not_allowed")

    def test_a_link_from_the_home_folder_to_the_system_drive_is_followed(self):
        photos = self.computer.on_system_drive("photos")
        link = self.computer.link_in_home("Urlaub", photos)

        self.assertIsNone(folder_problem(link))

    def test_dots_do_not_lead_out_of_the_allowed_folders(self):
        self.computer.folder("etc")
        escape = os.path.join(self.computer.home, "..", "..", "etc")

        self.assertEqual(folder_problem(escape), "folder_not_allowed")

    def test_a_relative_path_is_not_resolved_against_the_program(self):
        self.assertEqual(library_path("Fotos"), "Fotos")
        self.assertEqual(folder_problem("Fotos"), "folder_missing")

    def test_a_link_out_of_the_allowed_folders_is_not_followed(self):
        outside = self.computer.folder("etc", "secrets")
        link = os.path.join(self.computer.home, "Urlaub")
        try:
            os.symlink(outside, link, target_is_directory=True)
        except OSError as error:
            raise unittest.SkipTest("cannot create symlinks here") from error

        self.assertEqual(folder_problem(link), "folder_not_allowed")

    def test_a_link_from_the_home_folder_to_a_connected_drive_is_followed(self):
        link = os.path.join(self.computer.home, "Archiv")
        try:
            os.symlink(self.computer.on_usb("Fotos"), link, target_is_directory=True)
        except OSError as error:
            raise unittest.SkipTest("cannot create symlinks here") from error

        self.assertIsNone(folder_problem(link))

    def test_the_folders_of_librephotos_itself_are_not_allowed(self):
        media = self.computer.in_home("librephotos", "protected_media", "thumbnails")

        self.assertEqual(folder_problem(self.computer.data), "folder_not_allowed")
        self.assertEqual(folder_problem(media), "folder_not_allowed")
        self.assertIn(self.computer.data, own_data_folders())

    def test_another_spelling_of_the_data_folder_is_not_allowed_either(self):
        spelled = os.path.join(self.computer.home, "LIBREPHOTOS")
        if not os.path.isdir(spelled):
            self.skipTest("file names differ by case here")

        self.assertEqual(folder_problem(spelled), "folder_not_allowed")

    def test_the_system_folders_of_another_system_disk_are_not_allowed(self):
        marker = {
            "win32": ("Windows", "System32"),
            "darwin": ("System", "Library", "CoreServices"),
        }.get(sys.platform, ("usr", "bin"))
        self.computer.on_usb(*marker)

        system = os.path.join(self.computer.usb, marker[0])
        self.assertEqual(folder_problem(system), "folder_not_allowed")
        self.assertIsNone(folder_problem(self.computer.on_usb("Fotos")))

    def test_a_folder_named_like_a_system_folder_is_fine_on_a_photo_drive(self):
        self.assertIsNone(folder_problem(self.computer.on_usb("Windows")))

    def test_each_reason_a_folder_cannot_be_used_is_told_apart(self):
        photo = os.path.join(self.computer.home, "foto.jpg")
        open(photo, "w").close()
        locked = self.computer.in_home("Desktop")
        self.computer.denied.add(locked)
        on_drive = self.computer.on_usb("Fotos")

        self.assertEqual(folder_problem(photo), "not_a_folder")
        gone = os.path.join(self.computer.home, "weg")
        self.assertEqual(folder_problem(gone), "folder_missing")
        with mock.patch("sys.platform", "linux"):
            self.assertEqual(folder_problem(locked), "folder_unreadable")
        with mock.patch("api.photos.allowed_folders.sys.platform", "darwin"):
            self.assertEqual(folder_problem(locked), "folder_blocked_by_macos")
        self.assertIsNone(folder_problem(on_drive))
        self.computer.unplug()
        self.assertEqual(folder_problem(on_drive), "drive_not_connected")

    def test_the_drives_are_looked_up_again_for_every_question(self):
        self.computer.plugged_in = False
        folder = self.computer.on_usb("Fotos")
        self.assertEqual(folder_problem(folder), "drive_not_connected")

        self.computer.plugged_in = True

        self.assertIsNone(folder_problem(folder))


class RestrictedToOneFolderTest(SimpleTestCase):
    def setUp(self):
        self.computer = AnyDriveComputer(self)
        settings = override_settings(LIBRARY_ON_ANY_DRIVE=False)
        settings.enable()
        self.addCleanup(settings.disable)

    def test_only_the_data_root_is_offered_and_accepted(self):
        self.assertEqual(top_folders(), [(self.computer.home, "heinz", "folder")])
        self.assertIsNone(folder_problem(self.computer.in_home("Bilder")))
        self.assertEqual(
            folder_problem(self.computer.on_usb("Fotos")), "folder_not_allowed"
        )

    def test_the_message_names_the_data_root(self):
        detail = problem_detail("folder_not_allowed", "Scan directory")

        self.assertEqual(str(detail), "Scan directory must be inside the data root.")
        self.assertEqual(detail.code, "folder_not_allowed")
