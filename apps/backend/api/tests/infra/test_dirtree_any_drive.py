import os
from unittest import mock

from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from api.directory_watcher.scan_jobs import _discover_scan_paths
from api.models import LibraryFolder
from api.tests.infra.any_drive import AnyDriveComputer
from api.tests.utils import create_password, create_test_user


class AnyDriveApiTest(TestCase):
    def setUp(self):
        self.admin = create_test_user(
            username="heinz", password=create_password(), is_admin=True
        )
        self.computer = AnyDriveComputer(self)
        self.fotos = self.computer.on_usb("Fotos", "1998")
        self.desktop = self.computer.in_home("Desktop")
        self.computer.in_home("Pictures", "Enkel")
        self.client = APIClient()
        self.client.force_authenticate(user=self.admin)

    def tree(self, **query):
        response = self.client.get("/api/dirtree/", query)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def problem(self, path):
        response = self.client.get("/api/dirtree/", {"path": path})
        return response.status_code, response.json()["errors"][0]["code"]

    def save(self, user=None, **values):
        user = user or self.admin
        return self.client.patch(f"/api/manage/user/{user.id}/", values, format="json")


class FolderTreeTest(AnyDriveApiTest):
    def test_the_first_view_reads_into_none_of_the_places(self):
        tops = self.tree()

        self.assertEqual(
            [(top["kind"], top["title"]) for top in tops],
            [
                ("pictures", "Pictures"),
                ("drive", "FOTOS"),
                ("desktop", "Desktop"),
                ("home", "heinz"),
            ],
        )
        self.assertEqual([top["children"] for top in tops], [[], [], [], []])
        places = (self.computer.home, self.computer.usb)
        self.assertEqual(
            [path for path in self.computer.listed if path.startswith(places)], []
        )

    def test_a_place_is_listed_when_it_is_asked_for(self):
        [drive] = self.tree(path=self.computer.usb)

        self.assertEqual(drive["title"], "FOTOS")
        self.assertEqual([child["title"] for child in drive["children"]], ["Fotos"])
        self.assertEqual(drive["children"][0]["children"], [])
        self.assertNotIn(self.desktop, self.computer.listed)

    def test_the_tree_opens_down_to_the_saved_folder_and_still_lists_the_places(self):
        tops = self.tree(open=self.fotos)

        self.assertEqual(len(tops), 4)
        drive = next(top for top in tops if top["kind"] == "drive")
        [fotos] = drive["children"]
        self.assertEqual(
            [child["absolute_path"] for child in fotos["children"]], [self.fotos]
        )

    def test_the_tree_of_an_unplugged_drive_still_lists_the_other_places(self):
        self.computer.unplug()

        kinds = [top["kind"] for top in self.tree(open=self.fotos)]

        self.assertEqual(kinds, ["pictures", "desktop", "home"])

    def test_the_home_folder_lists_neither_the_places_nor_the_folders_of_programs(self):
        self.computer.in_home("Musik")
        hidden = self.computer.in_home("AppData")
        with mock.patch(
            "api.photos.allowed_folders.hidden_in_home", return_value=[hidden]
        ):
            [home] = self.tree(path=self.computer.home)

        self.assertEqual([child["title"] for child in home["children"]], ["Musik"])

    def test_the_system_drive_lists_its_folders_without_those_of_the_system(self):
        photos = self.computer.on_system_drive("photos")
        self.computer.system_folder()

        last = self.tree()[-1]
        [drive] = self.tree(path=self.computer.root)

        self.assertEqual(
            (last["kind"], last["title"]), ("system_drive", "Windows (C:)")
        )
        self.assertEqual(last["children"], [])
        self.assertEqual(
            (drive["kind"], drive["title"]), ("system_drive", "Windows (C:)")
        )
        self.assertEqual(
            [child["title"] for child in drive["children"]],
            ["home", "mounts", "photos"],
        )
        [opened] = self.tree(path=photos)
        self.assertEqual(opened["absolute_path"], photos)

    def test_the_tree_opens_down_to_a_folder_on_the_system_drive(self):
        photos = self.computer.on_system_drive("photos", "1998")

        drive = self.tree(open=photos)[-1]

        [folder] = [child for child in drive["children"] if child["title"] == "photos"]
        self.assertEqual(
            [child["absolute_path"] for child in folder["children"]], [photos]
        )

    def test_a_folder_on_the_system_drive_becomes_the_scan_directory(self):
        photos = self.computer.on_system_drive("photos")

        response = self.save(scan_directory=photos)

        self.assertEqual(response.status_code, 200, response.content)
        self.admin.refresh_from_db()
        self.assertEqual(self.admin.scan_directory, photos)

    def test_each_problem_has_its_own_code(self):
        self.computer.denied.add(self.desktop)
        photo = os.path.join(self.computer.home, "foto.jpg")
        open(photo, "w").close()

        self.assertEqual(
            self.problem(os.path.join(self.computer.home, "weg")),
            (404, "folder_missing"),
        )
        self.assertEqual(self.problem(photo), (404, "not_a_folder"))
        self.assertEqual(
            self.problem(self.computer.folder("etc")), (403, "folder_not_allowed")
        )
        self.assertEqual(self.problem(self.computer.data), (403, "folder_not_allowed"))
        status, code = self.problem(self.desktop)
        self.assertEqual(status, 403)
        self.assertIn(code, ("folder_unreadable", "folder_blocked_by_macos"))
        self.computer.unplug()
        self.assertEqual(self.problem(self.fotos), (404, "drive_not_connected"))

    def test_a_new_folder_can_be_made_on_a_drive(self):
        response = self.client.post(
            "/api/dirtree/folders/",
            {"parent_path": self.computer.usb, "name": "Neu"},
            format="json",
        )

        self.assertEqual(response.status_code, 201, response.content)
        self.assertTrue(os.path.isdir(os.path.join(self.computer.usb, "Neu")))

    def test_only_admins_see_the_places(self):
        user = create_test_user(username="enkel", password=create_password())
        self.client.force_authenticate(user=user)

        self.assertEqual(self.client.get("/api/dirtree/").status_code, 403)


class LibraryOnADriveTest(AnyDriveApiTest):
    def use_as_library(self, folder):
        self.assertEqual(self.save(scan_directory=folder).status_code, 200)
        self.admin.refresh_from_db()

    def saved(self):
        self.admin.refresh_from_db()
        return self.admin.scan_directory

    def test_a_folder_on_a_drive_becomes_the_scan_directory(self):
        self.assertEqual(self.save(scan_directory=self.fotos).status_code, 200)
        self.assertEqual(self.saved(), self.fotos)

    def test_a_folder_on_a_drive_becomes_a_further_library_folder(self):
        self.save(scan_directory=os.path.join(self.computer.home, "Pictures"))

        response = self.client.post(
            f"/api/manage/user/{self.admin.id}/library-folders/",
            {"path": self.fotos},
            format="json",
        )

        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(LibraryFolder.objects.get().path, self.fotos)

    def test_the_folder_of_librephotos_is_refused(self):
        response = self.save(scan_directory=self.computer.data)

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["errors"][0]["code"], "folder_not_allowed")

    def test_another_value_can_be_saved_while_the_drive_is_unplugged(self):
        self.save(scan_directory=self.fotos)
        self.computer.unplug()

        response = self.save(scan_directory=self.fotos, first_name="Heinz")

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.saved(), self.fotos)

    def test_another_folder_can_be_chosen_while_the_drive_is_unplugged(self):
        self.save(scan_directory=self.fotos)
        self.computer.unplug()
        pictures = os.path.join(self.computer.home, "Pictures")

        self.assertEqual(self.save(scan_directory=pictures).status_code, 200)
        self.assertEqual(self.saved(), pictures)

    def test_the_folders_page_of_an_admin_starts_at_the_library(self):
        self.use_as_library(self.fotos)

        response = self.client.get("/api/folders/subfolders/")

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["current_path"], self.fotos)
        self.assertIsNone(response.json()["parent_path"])

    def test_the_folders_page_says_that_the_drive_is_not_connected(self):
        somebody = create_test_user(scan_directory=self.computer.on_usb("Somebody"))
        self.use_as_library(self.fotos)
        self.computer.unplug()

        for user, query in (
            (self.admin, {}),
            (self.admin, {"path": self.fotos}),
            (somebody, {}),
        ):
            with self.subTest(user=user.username, query=query):
                self.client.force_authenticate(user=user)
                response = self.client.get("/api/folders/subfolders/", query)
                self.assertEqual(response.status_code, 403)
                error = response.json()["errors"][0]
                self.assertEqual(error["code"], "drive_not_connected")

    def test_the_folders_page_opens_a_library_that_links_out_of_the_home_folder(self):
        outside = self.computer.folder("nas", "photos")
        link = self.computer.link_in_home("nas", outside)
        self.admin.scan_directory = link
        self.admin.save(update_fields=["scan_directory"])

        for query, status in (
            ({}, 200),
            ({"path": link}, 200),
            ({"path": outside}, 403),
        ):
            with self.subTest(query=query):
                response = self.client.get("/api/folders/subfolders/", query)
                self.assertEqual(response.status_code, status, response.content)

    def test_the_storage_figures_are_those_of_the_drive_with_the_library(self):
        self.use_as_library(self.fotos)
        with mock.patch("shutil.disk_usage", return_value=(10, 4, 6)) as usage:
            self.client.get("/api/storagestats/")
        usage.assert_called_once_with(self.fotos)

        self.computer.unplug()
        with mock.patch("shutil.disk_usage", return_value=(10, 4, 6)) as usage:
            self.client.get("/api/storagestats/")
        usage.assert_called_once_with(self.computer.home)

    def test_a_scan_of_the_home_folder_leaves_out_the_folder_of_librephotos(self):
        photo = os.path.join(self.computer.in_home("Pictures"), "enkel.jpg")
        thumbnail = os.path.join(self.computer.in_home("librephotos", "t"), "t.jpg")
        for path in (photo, thumbnail):
            open(path, "w").close()

        found, _ = _discover_scan_paths([self.computer.home], [], [])

        self.assertEqual(found, [photo])


class RestrictedTreeTest(AnyDriveApiTest):
    def setUp(self):
        super().setUp()
        settings = override_settings(LIBRARY_ON_ANY_DRIVE=False)
        settings.enable()
        self.addCleanup(settings.disable)

    def test_the_data_root_is_the_only_top_listed_two_levels_deep(self):
        [top] = self.tree()

        self.assertEqual(top["kind"], "folder")
        self.assertEqual(top["absolute_path"], self.computer.home)
        pictures = next(
            child for child in top["children"] if child["title"] == "Pictures"
        )
        self.assertEqual([child["title"] for child in pictures["children"]], ["Enkel"])

    def test_the_tree_opens_down_to_the_saved_folder_from_the_data_root(self):
        deep = self.computer.in_home("a", "b", "c", "d")

        [top] = self.tree(open=deep)

        names = []
        nodes = top["children"]
        while nodes:
            node = next(each for each in nodes if each["title"] in "abcd")
            names.append(node["title"])
            nodes = node["children"]
        self.assertEqual(names, ["a", "b", "c", "d"])

    def test_a_folder_on_a_drive_is_refused_as_before(self):
        self.assertEqual(self.problem(self.fotos), (403, "folder_not_allowed"))
        self.assertEqual(self.save(scan_directory=self.fotos).status_code, 400)
