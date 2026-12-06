"""Media of a shared library (#2731): what ``/media/`` serves a recipient.

Thumbnails and posters always (they carry no metadata). The original file
only with "Download original files" on; otherwise a full-size copy without
metadata, checked here with the real ExifTool and ffmpeg: the original's GPS
position must not be in it. Revoking a share ends media access at once.
"""

import datetime
import json
import os
import shutil
import tempfile
import time
from unittest.mock import patch

import pyvips
from django.db import transaction
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from api.directory_watcher.file_handlers import _become_new_picture
from api.metadata import photo_writer
from api.models import Photo, PhotoEdit, PhotoMetadata
from api.photos.files import detach_missing_files
from api.photos.media_files import calculate_hash
from api.photos.retention import cleanup_deleted_photos
from api.runtime import binaries
from api.sharing import copies
from api.sharing.copies import COPIES_DIR, delete_copies
from api.tests.queue_recorder import run_queued
from api.tests.utils import (
    create_test_file,
    create_test_library_share,
    create_test_photo,
    create_test_photo_edit,
    create_test_user,
    library_copy_name,
)
from librephotos.instance_lock import try_lock

GPS_TAGS = ("GPSLatitude", "GPSLongitude", "GPSPosition", "GPSCoordinates")


def _exiftool_json(path):
    process = binaries.run_tool(
        "exiftool", ["-j", "-n", "-G1", "-a", path], timeout=60, text=True
    )
    return json.loads(process.stdout)[0]


def _has_gps(tags):
    return any(name.split(":")[-1] in GPS_TAGS for name in tags) or any(
        "location" in name.lower() for name in tags
    )


def client_for(user):
    # The media view reads the raw jwt cookie, as <img> and <video> send it.
    client = APIClient()
    client.cookies["jwt"] = str(RefreshToken.for_user(user).access_token)
    return client


class LibraryMediaTest(TestCase):
    def setUp(self):
        self.media_root = tempfile.mkdtemp(prefix="lp-2731-media-")
        self.addCleanup(shutil.rmtree, self.media_root, True)
        settings_override = override_settings(MEDIA_ROOT=self.media_root)
        settings_override.enable()
        self.addCleanup(settings_override.disable)

        self.owner = create_test_user()
        self.recipient = create_test_user()
        self.stranger = create_test_user()
        source = os.path.join(self.media_root, "originals", "with-gps.jpg")
        os.makedirs(os.path.dirname(source))
        pyvips.Image.black(64, 48).write_to_file(source)
        binaries.run_tool(
            "exiftool",
            [
                "-overwrite_original",
                "-GPSLatitude=47.99",
                "-GPSLatitudeRef=N",
                "-GPSLongitude=11.34",
                "-GPSLongitudeRef=E",
                "-Model=SecretCam",
                source,
            ],
            timeout=60,
        )
        with open(source, "rb") as handle:
            content = handle.read()
        main_file = create_test_file(source, self.owner, content)
        self.photo = create_test_photo(owner=self.owner, main_file=main_file)
        self.hidden = create_test_photo(owner=self.owner, hidden=True)
        self.share = create_test_library_share(
            owner=self.owner, recipient=self.recipient
        )
        self.addCleanup(delete_copies, self.photo.image_hash)

    def test_thumbnails_are_served_to_the_recipient_only(self):
        url = f"/media/thumbnails_big/{self.photo.image_hash}"
        response = client_for(self.recipient).get(url)
        self.assertEqual(response.status_code, 200)
        self.assertIn("thumbnails_big", response["X-Accel-Redirect"])
        self.assertEqual(client_for(self.stranger).get(url).status_code, 404)

    def test_a_hidden_photo_is_not_served(self):
        url = f"/media/thumbnails_big/{self.hidden.image_hash}"
        self.assertEqual(client_for(self.recipient).get(url).status_code, 404)

    def test_without_originals_the_download_is_a_copy_without_metadata(self):
        self.assertTrue(_has_gps(_exiftool_json(self.photo.main_file.path)))
        response = client_for(self.recipient).get(
            f"/media/photos/{self.photo.image_hash}"
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "image/jpeg")
        self.assertEqual(
            response["X-Accel-Redirect"],
            f"/protected_media/{COPIES_DIR}/{self.owner.pk}/{library_copy_name(self.photo)}",
        )
        self.assertNotIn("Content-Disposition", response)
        copy = os.path.join(
            self.media_root,
            COPIES_DIR,
            str(self.owner.pk),
            library_copy_name(self.photo),
        )
        tags = _exiftool_json(copy)
        self.assertFalse(_has_gps(tags), tags)
        self.assertNotIn("SecretCam", json.dumps(tags))
        self.assertEqual(tags.get("File:ImageWidth"), 64)

    def test_a_panorama_copy_keeps_its_full_width(self):
        source = os.path.join(self.media_root, "originals", "panorama.jpg")
        pyvips.Image.black(12000, 40).write_to_file(source)
        with open(source, "rb") as handle:
            main_file = create_test_file(source, self.owner, handle.read())
        panorama = create_test_photo(owner=self.owner, main_file=main_file)
        self.addCleanup(delete_copies, panorama.image_hash)
        response = client_for(self.recipient).get(
            f"/media/photos/{panorama.image_hash}"
        )
        self.assertEqual(response.status_code, 200)
        copy = os.path.join(
            self.media_root,
            COPIES_DIR,
            str(self.owner.pk),
            library_copy_name(panorama),
        )
        self.assertEqual(pyvips.Image.new_from_file(copy).width, 12000)

    def test_with_originals_the_original_is_served_without_its_name(self):
        self.share.share_originals = True
        self.share.save()
        response = client_for(self.recipient).get(
            f"/media/photos/{self.photo.image_hash}"
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn("with-gps.jpg", response["X-Accel-Redirect"])
        self.assertNotIn("Content-Disposition", response)

    def test_revoking_ends_media_access_at_once(self):
        client = client_for(self.recipient)
        urls = [
            f"/media/thumbnails_big/{self.photo.image_hash}",
            f"/media/photos/{self.photo.image_hash}",
        ]
        for url in urls:
            self.assertEqual(client.get(url).status_code, 200, url)
        self.share.delete()
        for url in urls:
            self.assertEqual(client.get(url).status_code, 404, url)

    def test_a_still_has_no_video_file_to_serve(self):
        response = client_for(self.recipient).get(
            f"/media/video/{self.photo.image_hash}"
        )
        self.assertEqual(response.status_code, 404)

    def lock_path(self):
        lock = copies.copy_lock_path(self.owner.pk, self.photo.image_hash)
        os.makedirs(os.path.dirname(lock), exist_ok=True)
        return lock

    def hold_lock(self):
        handle = open(self.lock_path(), "a+b")
        self.addCleanup(handle.close)
        self.assertTrue(try_lock(handle))
        return handle

    def test_a_copy_another_request_is_making_is_a_503_at_once(self):
        holder = self.hold_lock()
        url = f"/media/photos/{self.photo.image_hash}"
        started = time.monotonic()
        response = client_for(self.recipient).get(url)
        self.assertLess(time.monotonic() - started, 5)
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response["Retry-After"], "30")
        holder.close()
        self.assertEqual(client_for(self.recipient).get(url).status_code, 200)

    def test_a_lock_held_for_long_is_never_taken_over(self):
        self.hold_lock()
        old = time.time() - 3600
        os.utime(self.lock_path(), (old, old))
        url = f"/media/photos/{self.photo.image_hash}"
        self.assertEqual(client_for(self.recipient).get(url).status_code, 503)
        self.assertTrue(os.path.exists(self.lock_path()))

    def test_a_lock_file_a_killed_request_left_does_not_block(self):
        open(self.lock_path(), "w").close()
        url = f"/media/photos/{self.photo.image_hash}"
        self.assertEqual(client_for(self.recipient).get(url).status_code, 200)

    def test_a_recipient_makes_a_bounded_number_of_new_copies(self):
        url = f"/media/photos/{self.photo.image_hash}"
        with patch.object(copies, "COPIES_PER_HOUR", 0):
            self.assertEqual(client_for(self.recipient).get(url).status_code, 503)
        self.assertEqual(client_for(self.recipient).get(url).status_code, 200)
        # A copy already made is served whatever the count.
        with patch.object(copies, "COPIES_PER_HOUR", 0):
            self.assertEqual(client_for(self.recipient).get(url).status_code, 200)

    def test_the_count_is_kept_on_the_share_for_every_worker(self):
        source = os.path.join(self.media_root, "originals", "second.jpg")
        pyvips.Image.black(32, 24).write_to_file(source)
        with open(source, "rb") as handle:
            main_file = create_test_file(source, self.owner, handle.read())
        second = create_test_photo(owner=self.owner, main_file=main_file)
        self.addCleanup(delete_copies, second.image_hash)
        with patch.object(copies, "COPIES_PER_HOUR", 1):
            self.assertEqual(
                client_for(self.recipient)
                .get(f"/media/photos/{self.photo.image_hash}")
                .status_code,
                200,
            )
            self.share.refresh_from_db()
            self.assertEqual(self.share.copies_made, 1)
            # The second new copy this hour is over the bound.
            self.assertEqual(
                client_for(self.recipient)
                .get(f"/media/photos/{second.image_hash}")
                .status_code,
                503,
            )
            # A new hour starts a new count.
            self.share.copies_hour = self.share.copies_hour - datetime.timedelta(
                hours=1
            )
            self.share.save()
            self.assertEqual(
                client_for(self.recipient)
                .get(f"/media/photos/{second.image_hash}")
                .status_code,
                200,
            )

    def test_the_last_share_ending_removes_the_owners_copies(self):
        self.assertEqual(
            client_for(self.recipient)
            .get(f"/media/photos/{self.photo.image_hash}")
            .status_code,
            200,
        )
        copy_dir = os.path.join(self.media_root, COPIES_DIR, str(self.owner.pk))
        self.assertTrue(os.listdir(copy_dir))
        api = APIClient()
        api.force_authenticate(user=self.owner)
        response = api.delete(f"/api/library-shares/{self.share.pk}/")
        self.assertEqual(response.status_code, 204)
        run_queued()
        self.assertFalse(os.path.exists(copy_dir))

    def test_a_cascade_removes_the_owners_copies_too(self):
        self.assertEqual(
            client_for(self.recipient)
            .get(f"/media/photos/{self.photo.image_hash}")
            .status_code,
            200,
        )
        copy_dir = os.path.join(self.media_root, COPIES_DIR, str(self.owner.pk))
        other = create_test_user()
        create_test_library_share(owner=self.owner, recipient=other)
        self.recipient.delete()
        run_queued()
        self.assertTrue(os.path.exists(copy_dir))
        other.delete()
        run_queued()
        self.assertFalse(os.path.exists(copy_dir))

    def test_a_copy_made_after_the_last_share_ended_is_removed(self):
        url = f"/media/photos/{self.photo.image_hash}"
        copy_dir = os.path.join(self.media_root, COPIES_DIR, str(self.owner.pk))
        real_make = copies._make

        def make_while_the_share_ends(*args):
            self.share.delete()
            run_queued()
            return real_make(*args)

        with patch.object(copies, "_make", side_effect=make_while_the_share_ends):
            response = client_for(self.recipient).get(url)

        self.assertEqual(response.status_code, 404)
        self.assertEqual([], os.listdir(copy_dir) if os.path.isdir(copy_dir) else [])

    def copies_on_disk(self):
        folder = os.path.join(self.media_root, COPIES_DIR, str(self.owner.pk))
        return os.listdir(folder) if os.path.isdir(folder) else []

    def copy_path(self, name):
        return os.path.join(self.media_root, COPIES_DIR, str(self.owner.pk), name)

    def get_the_copy(self):
        return client_for(self.recipient).get(f"/media/photos/{self.photo.image_hash}")

    def replace_the_file(self, width, height):
        path = self.photo.main_file.path
        pyvips.Image.black(width, height).write_to_file(path)
        self.photo.main_file.rekey(
            calculate_hash(self.owner, path), self.photo.main_file.type
        )
        self.photo.refresh_from_db()

    def keep_a_copy_of_1_7_0(self):
        name = f"{self.photo.image_hash}.jpg"
        os.makedirs(os.path.dirname(self.copy_path(name)), exist_ok=True)
        pyvips.Image.black(64, 48).write_to_file(self.copy_path(name))
        later = time.time() + 60
        os.utime(self.copy_path(name), (later, later))
        return name

    def test_a_replaced_file_gets_a_new_copy_and_the_old_one_goes(self):
        url = f"/media/photos/{self.photo.image_hash}"
        self.assertEqual(client_for(self.recipient).get(url).status_code, 200)
        first = self.copies_on_disk()
        self.replace_the_file(80, 40)

        response = client_for(self.recipient).get(url)

        self.assertEqual(response.status_code, 200)
        name = library_copy_name(self.photo)
        self.assertNotEqual([name], first)
        self.assertEqual([name], self.copies_on_disk())
        self.assertTrue(response["X-Accel-Redirect"].endswith(name))
        self.assertEqual(80, pyvips.Image.new_from_file(self.copy_path(name)).width)

    def test_the_copy_goes_as_soon_as_the_file_is_replaced(self):
        for edited in (False, True):
            with self.subTest(edited=edited):
                self.assertEqual(200, self.get_the_copy().status_code)
                self.assertEqual(1, len(self.copies_on_disk()))
                if edited:
                    create_test_photo_edit(
                        self.photo, rendition=PhotoEdit.Rendition.READY
                    )
                self.replace_the_file(80 + edited, 40)
                with self.captureOnCommitCallbacks(execute=True):
                    with transaction.atomic():
                        _become_new_picture(self.photo, self.photo.main_file_id)
                self.assertEqual([], self.copies_on_disk())
                self.photo.refresh_from_db()

    def test_a_copy_of_1_7_0_is_made_again(self):
        self.keep_a_copy_of_1_7_0()
        self.assert_copy_is_of_width(64)
        self.share.refresh_from_db()
        self.assertEqual(1, self.share.copies_made)

    def assert_copy_is_of_width(self, width):
        self.assertEqual(200, self.get_the_copy().status_code)
        (name,) = self.copies_on_disk()
        self.assertEqual(library_copy_name(self.photo), name)
        self.assertEqual(width, pyvips.Image.new_from_file(self.copy_path(name)).width)

    def add_an_older_variant(self, width):
        path = os.path.join(self.media_root, "originals", f"{width}.jpg")
        pyvips.Image.black(width, 40).write_to_file(path)
        with open(path, "rb") as handle:
            variant = create_test_file(path, self.owner, handle.read())
        long_ago = time.time() - 86400
        os.utime(path, (long_ago, long_ago))
        self.photo.files.add(self.photo.main_file, variant)
        return variant

    def make_main(self, file):
        client = APIClient()
        client.force_authenticate(user=self.owner)
        response = client.post(
            f"/api/photos/{self.photo.image_hash}/main-file/",
            {"file_hash": file.hash},
            format="json",
        )
        self.assertEqual(200, response.status_code, response.content)
        self.photo.refresh_from_db()

    def test_another_main_file_gets_its_own_copy(self):
        first = self.photo.main_file
        variant = self.add_an_older_variant(80)
        self.assert_copy_is_of_width(64)
        self.make_main(variant)
        self.assert_copy_is_of_width(80)
        self.make_main(first)
        self.assert_copy_is_of_width(64)

    def test_a_file_standing_in_for_a_missing_one_gets_its_own_copy(self):
        variant = self.add_an_older_variant(80)
        self.assert_copy_is_of_width(64)
        os.remove(self.photo.main_file.path)
        detach_missing_files(self.photo, [self.photo.main_file])
        self.photo.refresh_from_db()
        self.assertEqual(variant, self.photo.main_file)
        self.assert_copy_is_of_width(80)

    def test_photos_of_two_owners_with_one_hash_each_get_a_copy(self):
        for _ in range(2):
            other = create_test_user()
            path = os.path.join(self.media_root, "originals", f"{other.pk}.jpg")
            pyvips.Image.black(64, 48).write_to_file(path)
            file = create_test_file(path, other)
            photo = create_test_photo(owner=other, main_file=file)
            Photo.objects.filter(pk=photo.pk).update(image_hash="a" * 32)
            photo.refresh_from_db()
            with self.subTest(owner=other.pk):
                made = copies.ensure_copy(photo, path, 0, lambda: True)
                self.assertEqual(library_copy_name(photo), os.path.basename(made))

    def test_a_copy_begun_before_the_file_changed_is_not_taken_over(self):
        real_write = copies._write_still

        def write_while_the_file_is_replaced(source, part):
            real_write(source, part)
            time.sleep(0.05)
            pyvips.Image.black(80, 40).write_to_file(source)
            time.sleep(0.05)

        with patch.object(copies, "_write_still", write_while_the_file_is_replaced):
            self.assertEqual(200, self.get_the_copy().status_code)
        self.replace_the_file(80, 40)
        self.assertEqual(200, self.get_the_copy().status_code)

        (name,) = self.copies_on_disk()
        self.assertEqual(80, pyvips.Image.new_from_file(self.copy_path(name)).width)

    def test_an_original_that_is_offline_keeps_its_copy(self):
        self.assertEqual(200, self.get_the_copy().status_code)
        os.rename(self.photo.main_file.path, self.photo.main_file.path + ".offline")
        self.assertEqual(200, self.get_the_copy().status_code)

    def test_an_offline_original_never_shows_the_picture_it_replaced(self):
        self.assertEqual(200, self.get_the_copy().status_code)
        self.replace_the_file(80, 40)
        os.rename(self.photo.main_file.path, self.photo.main_file.path + ".offline")
        self.assertEqual(404, self.get_the_copy().status_code)

    def test_an_offline_original_has_no_copy_of_1_7_0(self):
        self.keep_a_copy_of_1_7_0()
        os.rename(self.photo.main_file.path, self.photo.main_file.path + ".offline")
        self.assertEqual(404, self.get_the_copy().status_code)

    def test_a_drive_with_changing_file_times_gets_one_copy(self):
        self.replace_the_file(80, 40)
        for seconds in (10, 20, 30):
            at = time.time() + seconds
            os.utime(self.photo.main_file.path, (at, at))
            self.assertEqual(200, self.get_the_copy().status_code)
        self.share.refresh_from_db()
        self.assertEqual(1, self.share.copies_made)
        self.assertEqual([library_copy_name(self.photo)], self.copies_on_disk())

    def turn_in_the_file(self):
        with self.captureOnCommitCallbacks(execute=True):
            photo_writer._adopt_written_orientation(self.photo, 1, 6)

    def test_a_turn_written_to_the_file_drops_the_copy(self):
        self.assertEqual(200, self.get_the_copy().status_code)
        self.turn_in_the_file()
        self.assertEqual([], self.copies_on_disk())

    def test_a_copy_of_the_file_before_its_turn_is_not_kept(self):
        PhotoMetadata.objects.create(photo=self.photo, orientation=1)
        real_make = copies._make

        def make_while_the_photo_is_turned(*args):
            made = real_make(*args)
            self.turn_in_the_file()
            pyvips.Image.black(64, 48).write_to_file(made)
            return made

        with patch.object(copies, "_make", side_effect=make_while_the_photo_is_turned):
            response = self.get_the_copy()

        self.assertEqual(503, response.status_code)
        self.assertEqual([], self.copies_on_disk())

    def test_a_turn_whose_copy_could_not_be_deleted_serves_a_new_copy(self):
        PhotoMetadata.objects.create(photo=self.photo, orientation=1)
        first = self.get_the_copy()
        self.assertEqual(200, first.status_code)
        with patch.object(copies, "_remove"):
            self.turn_in_the_file()
        self.assertEqual(1, len(self.copies_on_disk()))
        self.photo.refresh_from_db()

        response = self.get_the_copy()

        self.assertEqual(200, response.status_code)
        turned = library_copy_name(self.photo)
        self.assertNotEqual(first["X-Accel-Redirect"], response["X-Accel-Redirect"])
        self.assertTrue(response["X-Accel-Redirect"].endswith(turned))
        self.assertTrue(os.path.exists(self.copy_path(turned)))

    def test_a_copy_that_could_not_be_deleted_goes_with_the_next_cleanup(self):
        PhotoMetadata.objects.create(photo=self.photo, orientation=1)
        self.assertEqual(200, self.get_the_copy().status_code)
        stale = self.copies_on_disk()
        with patch.object(copies, "_remove"):
            self.turn_in_the_file()
        self.photo.refresh_from_db()
        self.replace_the_file(80, 40)
        with patch.object(copies, "_remove"):
            self.assertEqual(200, self.get_the_copy().status_code)
        current = library_copy_name(self.photo)
        self.assertEqual(2, len(self.copies_on_disk()))
        long_ago = time.time() - 2 * copies.ABANDONED_AFTER_SECONDS
        for name in self.copies_on_disk():
            os.utime(self.copy_path(name), (long_ago, long_ago))

        cleanup_deleted_photos()

        self.assertEqual([current], self.copies_on_disk())
        self.assertNotIn(current, stale)

    def test_the_cleanup_keeps_only_the_copy_of_the_shown_edit(self):
        create_test_photo_edit(self.photo, rendition=PhotoEdit.Rendition.READY)
        edited = os.path.join(self.media_root, "edits", "rendition.jpg")
        os.makedirs(os.path.dirname(edited), exist_ok=True)
        pyvips.Image.black(32, 24).write_to_file(edited)
        with patch("api.editing.files.rendition_path", return_value=edited):
            self.assertEqual(200, self.get_the_copy().status_code)
            names = self.copies_on_disk()
            self.assertEqual(1, len(names))
            unedited = f"{self.photo.image_hash}.{copies.content_tag(self.photo)}.jpg"
            open(self.copy_path(unedited), "w").close()
            long_ago = time.time() - 2 * copies.ABANDONED_AFTER_SECONDS
            for name in self.copies_on_disk():
                os.utime(self.copy_path(name), (long_ago, long_ago))

            cleanup_deleted_photos()

        self.assertEqual(names, self.copies_on_disk())

    def test_a_folder_that_cannot_be_made_answers_like_a_full_disk(self):
        full = OSError(28, "No space left on device")
        read_only = OSError(30, "Read-only file system")
        with patch.object(copies, "_write_still", side_effect=full):
            on_a_full_disk = self.get_the_copy()
        with patch.object(copies.os, "makedirs", side_effect=read_only):
            on_a_read_only_disk = self.get_the_copy()
        with patch.object(copies, "_copy_lock", side_effect=PermissionError(13, "")):
            without_permission = self.get_the_copy()

        self.assertEqual(404, on_a_full_disk.status_code)
        self.assertEqual(404, on_a_read_only_disk.status_code)
        self.assertEqual(404, without_permission.status_code)

    def test_the_daily_cleanup_removes_what_belongs_to_no_photo(self):
        self.assertEqual(200, self.get_the_copy().status_code)
        kept = library_copy_name(self.photo)
        orphan = f"{'0' * 32}{self.owner.pk}.jpg"
        part = f"{self.photo.image_hash}.{'1' * 32}.part.jpg"
        fresh = f"{self.photo.image_hash}.{'2' * 32}.part.jpg"
        of_1_7_0 = f"{self.photo.image_hash}.jpg"
        for name in (orphan, part, fresh, of_1_7_0):
            open(self.copy_path(name), "w").close()
        long_ago = time.time() - 2 * copies.ABANDONED_AFTER_SECONDS
        for name in (kept, orphan, part, of_1_7_0):
            os.utime(self.copy_path(name), (long_ago, long_ago))

        cleanup_deleted_photos()

        self.assertCountEqual([kept, fresh], self.copies_on_disk())

    def test_a_copy_finished_after_the_photo_was_purged_is_removed(self):
        real_make = copies._make

        def make_while_the_photo_goes(*args):
            Photo.objects.filter(pk=self.photo.pk).delete()
            delete_copies(self.photo.image_hash)
            return real_make(*args)

        with patch.object(copies, "_make", side_effect=make_while_the_photo_goes):
            response = client_for(self.recipient).get(
                f"/media/photos/{self.photo.image_hash}"
            )

        self.assertEqual(response.status_code, 404)
        self.assertEqual([], self.copies_on_disk())

    def test_a_missing_original_has_no_copy(self):
        os.remove(self.photo.main_file.path)
        response = client_for(self.recipient).get(
            f"/media/photos/{self.photo.image_hash}"
        )
        self.assertEqual(response.status_code, 404)

    def test_the_forget_job_outlives_the_request_that_queued_it(self):
        self.assertEqual(
            client_for(self.recipient)
            .get(f"/media/photos/{self.photo.image_hash}")
            .status_code,
            200,
        )
        copy_dir = os.path.join(self.media_root, COPIES_DIR, str(self.owner.pk))
        with self.captureOnCommitCallbacks(execute=False) as callbacks:
            self.share.delete()
        self.assertEqual([], callbacks)
        run_queued()
        self.assertFalse(os.path.exists(copy_dir))

    def test_the_forget_job_keeps_the_copies_of_a_library_shared_again(self):
        self.assertEqual(
            client_for(self.recipient)
            .get(f"/media/photos/{self.photo.image_hash}")
            .status_code,
            200,
        )
        copy_dir = os.path.join(self.media_root, COPIES_DIR, str(self.owner.pk))
        self.share.delete()
        create_test_library_share(owner=self.owner, recipient=self.recipient)
        run_queued()
        self.assertTrue(os.listdir(copy_dir))

    def test_the_recipient_gets_no_embedded_motion_video_without_originals(self):
        response = client_for(self.recipient).get(
            f"/media/embedded_media/{self.photo.image_hash}"
        )
        self.assertEqual(response.status_code, 404)


@override_settings(SERVE_FRONTEND=True)
class LibraryVideoCopyTest(TestCase):
    """A video's copy is remuxed without the recorded location (direct mode)."""

    def setUp(self):
        self.media_root = tempfile.mkdtemp(prefix="lp-2731-video-")
        self.addCleanup(shutil.rmtree, self.media_root, True)
        settings_override = override_settings(MEDIA_ROOT=self.media_root)
        settings_override.enable()
        self.addCleanup(settings_override.disable)
        self.owner = create_test_user()
        self.recipient = create_test_user()
        source = os.path.join(self.media_root, "clip.mp4")
        binaries.run_tool(
            "ffmpeg",
            [
                "-nostdin",
                "-loglevel",
                "error",
                "-f",
                "lavfi",
                "-i",
                "testsrc=size=64x48:rate=5:duration=1",
                "-metadata",
                "location=+47.9900+011.3400/",
                "-pix_fmt",
                "yuv420p",
                source,
            ],
            timeout=120,
        )
        with open(source, "rb") as handle:
            content = handle.read()
        main_file = create_test_file(source, self.owner, content)
        self.photo = create_test_photo(
            owner=self.owner, main_file=main_file, video=True
        )
        self.share = create_test_library_share(
            owner=self.owner, recipient=self.recipient
        )
        self.addCleanup(delete_copies, self.photo.image_hash)

    def test_the_video_path_plays_the_copy_or_the_original(self):
        client = client_for(self.recipient)
        copy = os.path.join(
            self.media_root,
            COPIES_DIR,
            str(self.owner.pk),
            library_copy_name(self.photo),
        )
        response = client.get(f"/media/video/{self.photo.image_hash}")
        self.assertEqual(response.status_code, 200)
        response.close()
        self.assertTrue(os.path.exists(copy))
        delete_copies(self.photo.image_hash)
        self.share.share_originals = True
        self.share.save()
        response = client.get(f"/media/video/{self.photo.image_hash}")
        self.assertEqual(response.status_code, 200)
        response.close()
        # The original itself: no copy made.
        self.assertFalse(os.path.exists(copy))

    def test_a_conversion_is_never_served_without_originals(self):
        # A cached conversion made before conversions dropped the metadata
        # still carries the location: the copy is served instead.
        self.recipient.transcode_videos = True
        self.recipient.save()
        response = client_for(self.recipient).get(
            f"/media/photos/{self.photo.image_hash}"
        )
        self.assertEqual(response.status_code, 200)
        response.close()
        copy = os.path.join(
            self.media_root,
            COPIES_DIR,
            str(self.owner.pk),
            library_copy_name(self.photo),
        )
        self.assertTrue(os.path.exists(copy))

    def test_the_copy_has_no_location(self):
        self.assertTrue(_has_gps(_exiftool_json(self.photo.main_file.path)))
        response = client_for(self.recipient).get(
            f"/media/photos/{self.photo.image_hash}"
        )
        self.assertEqual(response.status_code, 200)
        response.close()
        copy = os.path.join(
            self.media_root,
            COPIES_DIR,
            str(self.owner.pk),
            library_copy_name(self.photo),
        )
        self.assertTrue(os.path.exists(copy))
        tags = _exiftool_json(copy)
        self.assertFalse(_has_gps(tags), tags)


class CopyLockStripesTest(SimpleTestCase):
    def test_every_copy_takes_one_of_a_fixed_number_of_lock_files(self):
        locks = {
            copies.copy_lock_path(owner, str(number))
            for owner in range(4)
            for number in range(2000)
        }

        self.assertLessEqual(len(locks), copies.COPY_LOCK_STRIPES)
        self.assertEqual(copies.copy_lock_path(1, "a"), copies.copy_lock_path(1, "a"))
