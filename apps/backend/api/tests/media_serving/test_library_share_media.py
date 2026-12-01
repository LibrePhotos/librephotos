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
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from api.runtime import binaries
from api.sharing import copies
from api.sharing.copies import COPIES_DIR, delete_copies
from api.tests.queue_recorder import run_queued
from api.tests.utils import (
    create_test_file,
    create_test_library_share,
    create_test_photo,
    create_test_user,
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
            f"/protected_media/{COPIES_DIR}/{self.owner.pk}/{self.photo.image_hash}.jpg",
        )
        self.assertNotIn("Content-Disposition", response)
        copy = os.path.join(
            self.media_root,
            COPIES_DIR,
            str(self.owner.pk),
            f"{self.photo.image_hash}.jpg",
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
            f"{panorama.image_hash}.jpg",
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
        lock = copies.copy_lock_path(self.owner.pk, f"{self.photo.image_hash}.jpg")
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
            f"{self.photo.image_hash}.mp4",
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
            f"{self.photo.image_hash}.mp4",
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
            f"{self.photo.image_hash}.mp4",
        )
        self.assertTrue(os.path.exists(copy))
        tags = _exiftool_json(copy)
        self.assertFalse(_has_gps(tags), tags)


class CopyLockStripesTest(SimpleTestCase):
    def test_every_copy_takes_one_of_a_fixed_number_of_lock_files(self):
        locks = {
            copies.copy_lock_path(owner, f"{number}.jpg")
            for owner in range(4)
            for number in range(2000)
        }

        self.assertLessEqual(len(locks), copies.COPY_LOCK_STRIPES)
        self.assertEqual(
            copies.copy_lock_path(1, "a.jpg"), copies.copy_lock_path(1, "a.jpg")
        )
