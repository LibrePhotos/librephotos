import errno
import os
import threading
import uuid
from pathlib import Path
from unittest.mock import patch

from django.core.cache import cache
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from api.accounts.throttling import ShowInFolderRateThrottle
from api.models import File, NextcloudFolder
from api.models.library_drive import LibraryDrive
from api.photos import show_in_folder
from api.photos.paths import nextcloud_media_root
from api.photos.show_in_folder import Outcome
from api.runtime import desktop_app
from api.runtime.drives import DriveIdentity
from api.tests.infra.any_drive import AnyDriveComputer
from api.tests.infra.test_declared_responses import DeclaredResponseTestCase
from api.tests.utils import create_test_file, create_test_photo, create_test_user

HOST = "localhost:8000"
PATH = "/api/photos/{photo_id}/show-in-folder/"


def open_in(client, photo_id, **headers):
    return client.post(PATH.format(photo_id=photo_id), **headers)


@override_settings(ALLOWED_HOSTS=["*"])
class ShowInFolderTestCase(DeclaredResponseTestCase):
    def setUp(self):
        cache.clear()
        self.computer = AnyDriveComputer(self)
        self.library = self.computer.on_usb("Fotos")
        self.opened: list[list[str]] = []
        self.problem: Exception | None = None
        self.owner = self.account(self.library)
        self.client = self.signed_in(self.owner)
        self.addCleanup(desktop_app.register, None)
        desktop_app.register(
            desktop_app.DesktopApp(
                platform="windows",
                quit=lambda: None,
                is_closing=lambda: False,
                opens_with=lambda: "desktop_icon",
                started_at=timezone.now(),
                show_files=self.show_files,
            )
        )

    def show_files(self, paths):
        if self.problem is not None:
            raise self.problem
        self.opened.append(list(paths))

    def account(self, library, **fields):
        return create_test_user(
            password="correct horse", scan_directory=library, **fields
        )

    def signed_in(self, user, **headers):
        client = APIClient(HTTP_HOST=HOST, REMOTE_ADDR="127.0.0.1", **headers)
        answer = client.post(
            "/api/auth/token/obtain/",
            {"username": user.username, "password": "correct horse"},
            format="json",
        )
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {answer.json()['access']}")
        return client

    def file(self, *parts, owner=None, folder=None, file_type=File.IMAGE):
        path = os.path.join(folder or self.library, *parts)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        content = uuid.uuid4().bytes
        file = create_test_file(path, owner or self.owner, content)
        if file_type != file.type:
            File.objects.filter(pk=file.pk).update(type=file_type)
        return file

    def photo(self, *parts, owner=None, folder=None, others=(), **fields):
        main = self.file(*parts, owner=owner, folder=folder)
        photo = create_test_photo(owner=owner or self.owner, main_file=main, **fields)
        photo.files.add(main, *others)
        return photo

    def assert_refused(self, answer, status, code):
        self.assertEqual(answer.status_code, status, answer.content)
        self.assertEqual(answer.json()["errors"][0]["code"], code)
        self.assertEqual(self.opened, [])


class WhatIsShownTest(ShowInFolderTestCase):
    def test_the_photos_file(self):
        photo = self.photo("2024, Sommer", "IMG_1.jpg")
        body = self.assert_declared(
            PATH, PATH.format(photo_id=photo.pk), method="post", data={}
        )
        self.assertEqual(body, {"shown": True})
        self.assertEqual(self.opened, [[photo.main_file.path]])

    def test_a_path_in_the_request_changes_nothing(self):
        photo = self.photo("IMG_1.jpg")
        other = self.photo("IMG_2.jpg")
        self.client.post(
            PATH.format(photo_id=photo.pk),
            {"path": other.main_file.path, "photo_id": str(other.pk)},
            format="json",
        )
        self.assertEqual(self.opened, [[photo.main_file.path]])

    def test_the_photos_other_files_of_the_same_folder(self):
        raw = self.file("IMG_1.cr2", file_type=File.RAW_FILE)
        video = self.file("IMG_1.mov", file_type=File.VIDEO)
        gone = self.file("IMG_1.dng", file_type=File.RAW_FILE)
        os.remove(gone.path)
        others = (
            raw,
            video,
            gone,
            self.file("IMG_1.xmp", file_type=File.METADATA_FILE),
            self.file("raw", "IMG_1.arw", file_type=File.RAW_FILE),
        )
        photo = self.photo("IMG_1.jpg", others=others)
        open_in(self.client, photo.pk)
        self.assertEqual(self.opened, [[photo.main_file.path, raw.path, video.path]])

    def test_a_photo_in_the_trash_is_still_in_its_folder(self):
        photo = self.photo("IMG_1.jpg", in_trashcan=True)
        self.assertEqual(open_in(self.client, photo.pk).status_code, 200)
        self.assertEqual(self.opened, [[photo.main_file.path]])


class WhoMayTest(ShowInFolderTestCase):
    def test_a_family_member_only_sees_where_their_own_photos_are(self):
        member = self.account(self.computer.in_home("Bilder"))
        own = self.photo("IMG_2.jpg", owner=member, folder=member.scan_directory)
        client = self.signed_in(member)
        for photo in (
            self.photo("IMG_1.jpg"),
            self.photo("IMG_3.jpg", public=True),
        ):
            photo.shared_to.add(member)
            self.assertEqual(open_in(client, photo.pk).status_code, 404)
        self.assertEqual(self.opened, [])
        self.assertEqual(open_in(client, own.pk).status_code, 200)
        self.assertEqual(self.opened, [[own.main_file.path]])
        self.assertTrue(client.get("/api/desktop-app/").json()["available"])

    def test_an_admin_does_not_see_the_photos_of_others(self):
        admin = self.account(self.computer.in_home("Bilder"), is_admin=True)
        photo = self.photo("IMG_1.jpg")
        self.assertEqual(open_in(self.signed_in(admin), photo.pk).status_code, 404)
        self.assertEqual(self.opened, [])

    def test_only_from_our_own_page_on_this_computer(self):
        photo = self.photo("IMG_1.jpg")
        for headers in (
            {"REMOTE_ADDR": "192.168.1.20"},
            {"REMOTE_ADDR": "192.168.1.20", "HTTP_HOST": "192.168.1.10:8000"},
            {"HTTP_X_FORWARDED_FOR": "127.0.0.1"},
            {"HTTP_HOST": "photos.example"},
            {"HTTP_ORIGIN": "https://evil.example"},
            {"HTTP_SEC_FETCH_SITE": "cross-site"},
        ):
            with self.subTest(headers=headers):
                answer = open_in(self.client, photo.pk, **headers)
                self.assert_refused(answer, 403, "not_this_computer")
                info = self.client.get("/api/desktop-app/", **headers)
                self.assertFalse(info.json()["available"])

    def test_only_with_a_bearer_token(self):
        photo = self.photo("IMG_1.jpg")
        self.client.credentials()
        self.assertIn("jwt", self.client.cookies)
        self.assertEqual(open_in(self.client, photo.pk).status_code, 401)
        self.assertEqual(self.opened, [])

    def test_docker_and_other_installs_have_no_file_manager(self):
        photo = self.photo("IMG_1.jpg")
        desktop_app.register(None)
        self.assert_refused(open_in(self.client, photo.pk), 409, "not_supported")

    @override_settings(DEMO_SITE=True)
    def test_the_demo_offers_nothing(self):
        photo = self.photo("IMG_1.jpg")
        self.assertFalse(self.client.get("/api/desktop-app/").json()["available"])
        self.assertEqual(open_in(self.client, photo.pk).status_code, 403)
        self.assertEqual(self.opened, [])

    def test_a_loop_cannot_open_a_hundred_windows(self):
        photo = self.photo("IMG_1.jpg")
        with patch.object(ShowInFolderRateThrottle, "rate", "2/minute"):
            answers = [open_in(self.client, photo.pk).status_code for _ in range(4)]
        self.assertEqual(answers, [200, 200, 429, 429])
        self.assertEqual(len(self.opened), 2)


class FileNotFoundTest(ShowInFolderTestCase):
    def test_the_drive_is_unplugged(self):
        photo = self.photo("IMG_1.jpg")
        self.computer.unplug()
        answer = open_in(self.client, photo.pk)
        self.assert_refused(answer, 404, "drive_not_connected")
        self.assertIn("Plug it in", answer.json()["errors"][0]["message"])

    def another_stick_under_the_letter(self):
        LibraryDrive.objects.create(
            owner=self.owner,
            folder=self.library,
            volume="1",
            label="FOTOS",
            seen_at=timezone.now(),
        )
        self.computer.identity = DriveIdentity("2", "MUSIK")

    def test_another_stick_without_the_file(self):
        photo = self.photo("IMG_1.jpg")
        self.another_stick_under_the_letter()
        os.remove(photo.main_file.path)
        answer = open_in(self.client, photo.pk)
        self.assert_refused(answer, 404, "another_drive")

    def test_another_stick_with_a_file_of_the_same_name(self):
        photo = self.photo("IMG_1.jpg")
        self.another_stick_under_the_letter()
        Path(photo.main_file.path).write_bytes(b"someone else's picture")
        answer = open_in(self.client, photo.pk)
        self.assert_refused(answer, 404, "another_drive")
        self.assertIn("another drive", answer.json()["errors"][0]["message"])
        self.assertEqual(self.opened, [])

    def test_the_stick_the_library_is_on(self):
        photo = self.photo("IMG_1.jpg")
        self.another_stick_under_the_letter()
        self.computer.identity = DriveIdentity("1", "FOTOS")
        self.assertEqual(open_in(self.client, photo.pk).status_code, 200)
        self.assertEqual(self.opened, [[photo.main_file.path]])

    def test_librephotos_may_not_read_the_folder(self):
        photo = self.photo("IMG_1.jpg")
        forbidden = PermissionError(errno.EACCES, "Permission denied")
        for platform, code, text in (
            ("win32", "folder_unreadable", "Check its permissions"),
            ("darwin", "folder_blocked_by_macos", "Files and Folders"),
        ):
            with (
                self.subTest(platform=platform),
                patch.object(show_in_folder.os, "stat", side_effect=forbidden),
                patch("api.photos.allowed_folders.sys.platform", platform),
            ):
                answer = open_in(self.client, photo.pk)
            self.assert_refused(answer, 403, code)
            self.assertIn(text, answer.json()["errors"][0]["message"])

    def test_the_drive_does_not_answer(self):
        photo = self.photo("IMG_1.jpg")
        for error, winerror in (
            (FileNotFoundError(errno.ENOENT, "The network path was not found"), 53),
            (PermissionError(errno.EACCES, "The device is not ready"), 21),
            (OSError(errno.EIO, "Input/output error"), None),
        ):
            error.winerror = winerror
            with (
                self.subTest(winerror=winerror),
                patch.object(show_in_folder.os, "stat", side_effect=error) as stat,
            ):
                answer = open_in(self.client, photo.pk)
                asked = [call.args[0] for call in stat.call_args_list]
                self.assertEqual(asked.count(photo.main_file.path), 1)
            self.assert_refused(answer, 404, "drive_not_connected")

    def test_the_file_was_moved(self):
        photo = self.photo("IMG_1.jpg")
        self.photo("IMG_2.jpg")
        os.remove(photo.main_file.path)
        self.assert_refused(open_in(self.client, photo.pk), 404, "file_missing")

    def test_a_photo_without_a_file(self):
        photo = self.photo("IMG_1.jpg")
        type(photo).objects.filter(pk=photo.pk).update(main_file=None)
        self.assert_refused(open_in(self.client, photo.pk), 404, "file_missing")

    def nextcloud_photo(self, user):
        folder = NextcloudFolder.objects.create(user=user, name=f"cloud-{user.pk}")
        path = os.path.join(nextcloud_media_root(), folder.name)
        return self.photo("Ostsee", "IMG_1.jpg", folder=path)

    def test_a_photo_from_the_owners_nextcloud(self):
        photo = self.nextcloud_photo(self.owner)
        self.assertEqual(open_in(self.client, photo.pk).status_code, 200)
        self.assertEqual(self.opened, [[photo.main_file.path]])

    def test_a_file_in_another_users_nextcloud_folder(self):
        NextcloudFolder.objects.create(user=self.owner, name="cloud")
        photo = self.nextcloud_photo(self.account(self.computer.in_home("Bilder")))
        self.assert_refused(open_in(self.client, photo.pk), 409, "not_in_library")

    def test_a_file_in_no_ones_nextcloud_folder(self):
        photo = self.photo("IMG_1.jpg", folder=nextcloud_media_root())
        self.assert_refused(open_in(self.client, photo.pk), 409, "not_in_library")

    def test_a_file_outside_the_library(self):
        for folder in (
            self.computer.in_home("Andere"),
            self.library + "2",
            os.path.join(self.library, "..", "Andere"),
        ):
            with self.subTest(folder=folder):
                photo = self.photo(f"{uuid.uuid4()}.jpg", folder=folder)
                self.assert_refused(
                    open_in(self.client, photo.pk), 409, "not_in_library"
                )

    def test_a_folder_the_user_left_out(self):
        photo = self.photo("Privat", "IMG_1.jpg")
        self.owner.excluded_folders = [os.path.join(self.library, "Privat")]
        self.owner.save(update_fields=["excluded_folders"])
        self.assert_refused(open_in(self.client, photo.pk), 409, "not_in_library")

    def test_the_file_manager_fails(self):
        photo = self.photo("IMG_1.jpg")
        self.problem = OSError("no desktop")
        with self.assertLogs("api.photos.show_in_folder", "ERROR"):
            answer = open_in(self.client, photo.pk)
        self.assert_refused(answer, 409, "not_opened")
        self.assertNotIn("no desktop", answer.content.decode())


class SlowDriveTest(ShowInFolderTestCase):
    def setUp(self):
        super().setUp()
        self.awake = threading.Event()
        self.addCleanup(self.awake.set)
        self.enterContext(patch.object(show_in_folder, "ANSWER_SECONDS", 0.05))
        self.enterContext(
            patch.object(show_in_folder, "_reading_problem", self.reading_problem)
        )
        self.enterContext(
            patch.object(
                show_in_folder,
                "_free_places",
                threading.BoundedSemaphore(show_in_folder.AT_ONCE),
            )
        )

    def reading_problem(self, path):
        self.awake.wait(10)

    def wait_for_workers(self):
        for thread in threading.enumerate():
            if thread.name == "show-in-folder":
                thread.join(10)

    def test_the_answer_does_not_wait_for_a_sleeping_drive(self):
        photo = self.photo("IMG_1.jpg")
        answer = open_in(self.client, photo.pk)
        self.assertEqual((answer.status_code, answer.json()), (202, {"shown": False}))
        self.assertEqual(self.opened, [])
        self.awake.set()
        self.wait_for_workers()
        self.assertEqual(self.opened, [[photo.main_file.path]])

    def test_nothing_opens_long_after_it_was_asked_for(self):
        photo = self.photo("IMG_1.jpg")
        with patch.object(show_in_folder, "LATEST_SECONDS", 0):
            open_in(self.client, photo.pk)
            self.awake.set()
            self.wait_for_workers()
        self.assertEqual(self.opened, [])

    def test_only_a_few_wait_at_once_and_their_places_come_back(self):
        paths = [self.photo("IMG_1.jpg").main_file.path]
        asked = [show_in_folder.show(paths, self.show_files) for _ in range(6)]
        self.assertEqual(asked, [Outcome.WAITING] * 3 + [Outcome.BUSY] * 3)
        answer = open_in(self.client, self.photo("IMG_2.jpg").pk)
        self.assert_refused(answer, 429, "throttled")
        self.awake.set()
        self.wait_for_workers()
        self.assertEqual(len(self.opened), show_in_folder.AT_ONCE)
        with patch.object(show_in_folder, "ANSWER_SECONDS", 5):
            self.assertIs(show_in_folder.show(paths, self.show_files), Outcome.SHOWN)
