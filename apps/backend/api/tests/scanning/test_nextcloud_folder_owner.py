import datetime
import os
import shutil
import tempfile
import uuid
from email.utils import format_datetime
from unittest import mock

import pyvips
from django.test import TestCase, override_settings

from api.models import NextcloudFolder, Photo, User
from api.photos.paths import nextcloud_media_root
from api.tests.utils import create_test_user, patch_nextcloud_dns
from nextcloud import directory_watcher
from nextcloud.folders import folder_of
from nextcloud.webdav import RemoteFile

JAN_2019 = datetime.datetime(2019, 1, 15, 12, 0, tzinfo=datetime.UTC)
MAR_2020 = datetime.datetime(2020, 3, 1, 9, 30, tzinfo=datetime.UTC)
PATH = "/Photos/a.png"


def png(width):
    return pyvips.Image.black(width, 8).write_to_buffer(".png")


class NextcloudFolderOwnerTest(TestCase):
    def setUp(self):
        dns = patch_nextcloud_dns()
        dns.start()
        self.addCleanup(dns.stop)
        self.data_root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.data_root, ignore_errors=True)
        settings_override = override_settings(DATA_ROOT=self.data_root)
        settings_override.enable()
        self.addCleanup(settings_override.disable)
        for target, value in (
            ("nextcloud.server_address.GuardedClient", mock.MagicMock()),
            ("api.directory_watcher.file_handlers._process_photo", None),
        ):
            patcher = mock.patch(target, return_value=value)
            patcher.start()
            self.addCleanup(patcher.stop)
            if value is not None:
                self.server = value
        self.anna = self.account("anna")
        self.scan(self.anna, png(9), size=True, modified=JAN_2019)
        self.photo = Photo.objects.owned_by(self.anna).get()

    def account(self, username):
        return create_test_user(
            username=username,
            nextcloud_server_address="https://cloud.example.com",
            nextcloud_username=username,
            nextcloud_app_password="app-password",
            nextcloud_scan_directory="/Photos",
        )

    def scan(self, user, content, size, modified):
        attributes = {
            "{DAV:}getcontenttype": "image/png",
            "{DAV:}getlastmodified": format_datetime(modified, usegmt=True),
        }
        if size:
            attributes["{DAV:}getcontentlength"] = str(len(content))

        def get_file(remote_path, local_path):
            with open(local_path, "wb") as handle:
                handle.write(content)
            return True

        self.server.list.side_effect = lambda path: [RemoteFile(PATH, attributes)]
        self.server.get_file.side_effect = get_file
        self.assertTrue(directory_watcher.scan_photos(user, uuid.uuid4())["status"])

    def content_of(self, photo):
        photo.refresh_from_db()
        with open(photo.main_file.path, "rb") as handle:
            return handle.read()

    def rename_anna(self):
        User.objects.filter(pk=self.anna.pk).update(username="anna.smith")

    def assert_the_next_anna_gets_only_her_own(self):
        newcomer = self.account("anna")
        self.scan(newcomer, png(30), size=False, modified=JAN_2019)

        mine = Photo.objects.owned_by(newcomer).get()
        self.assertEqual(png(30), self.content_of(mine))
        self.assertEqual(png(9), self.content_of(self.photo))

    def assert_the_next_anna_changes_nothing(self):
        self.scan(self.account("anna"), png(30), size=True, modified=MAR_2020)

        self.assertEqual(png(9), self.content_of(self.photo))

    def test_a_renamed_users_photos_stay_hidden_from_the_next_of_the_name(self):
        self.rename_anna()
        self.assert_the_next_anna_gets_only_her_own()

    def test_a_deleted_users_photos_stay_hidden_from_the_next_of_the_name(self):
        self.anna.delete()
        self.assert_the_next_anna_gets_only_her_own()

    def test_a_renamed_users_photos_are_not_replaced(self):
        self.rename_anna()
        self.assert_the_next_anna_changes_nothing()

    def test_a_deleted_users_photos_are_not_replaced(self):
        self.anna.delete()
        self.assert_the_next_anna_changes_nothing()

    def left_on_disk(self, name, width):
        path = os.path.join(nextcloud_media_root(), name, "Photos", "a.png")
        os.makedirs(os.path.dirname(path))
        with open(path, "wb") as handle:
            handle.write(png(width))
        os.utime(path, (JAN_2019.timestamp(),) * 2)

    def name_of(self, user):
        return os.path.basename(folder_of(user))

    def test_files_nobody_has_as_a_photo_are_not_taken_over(self):
        self.left_on_disk("bela", 12)
        bela = self.account("bela")
        self.left_on_disk(f"bela~{bela.pk}", 13)

        self.scan(bela, png(30), size=False, modified=JAN_2019)

        self.assertEqual(f"bela~{bela.pk}-2", self.name_of(bela))
        self.assertEqual(png(30), self.content_of(Photo.objects.owned_by(bela).get()))

    def test_an_account_keeps_its_folder(self):
        self.rename_anna()
        self.anna.refresh_from_db()
        self.assertEqual("anna", self.name_of(self.anna))
        shutil.rmtree(folder_of(self.anna))
        self.assertEqual("anna", self.name_of(self.anna))
        self.scan(self.anna, png(9), size=True, modified=JAN_2019)
        self.assertEqual(1, Photo.objects.owned_by(self.anna).count())

    def test_a_new_folder_does_not_double_the_photos(self):
        NextcloudFolder.objects.all().delete()
        self.scan(self.anna, png(9), size=True, modified=JAN_2019)
        self.assertEqual(f"anna~{self.anna.pk}", self.name_of(self.anna))
        self.assertEqual(self.photo, Photo.objects.owned_by(self.anna).get())

    def test_the_folder_of_a_deleted_account_is_never_given_away(self):
        shutil.rmtree(folder_of(self.anna))
        self.anna.delete()
        self.assertIsNone(NextcloudFolder.objects.get(name="anna").user)

        newcomer = self.account("anna")

        self.assertEqual(f"anna~{newcomer.pk}", self.name_of(newcomer))

    def test_a_path_a_photo_still_names_is_never_given_away(self):
        shutil.rmtree(folder_of(self.anna))
        NextcloudFolder.objects.all().delete()
        self.rename_anna()
        newcomer = self.account("anna")

        self.assertEqual(f"anna~{newcomer.pk}", self.name_of(newcomer))

    def test_names_that_differ_in_case_never_share_a_folder(self):
        other = self.account("ANNA")

        self.assertEqual(f"ANNA~{other.pk}", self.name_of(other))

    def test_a_name_that_leads_out_of_the_downloads_gets_another_folder(self):
        user = self.account("..")

        self.assertEqual(f"..~{user.pk}", self.name_of(user))
