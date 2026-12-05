import os
import shutil
import tempfile
from unittest import mock

from django.conf import settings
from django.test import override_settings
from rest_framework.test import APIClient, APITestCase

from api.models import LibraryShare
from api.models.user import get_default_public_sharing_settings
from api.stacks.live_photo import (
    GOOGLE_PIXEL_MP4_SIGNATURES,
    JPEG_EOI_MARKER,
    SAMSUNG_MOTION_MARKER,
    extract_embedded_motion_video,
    has_embedded_motion_video,
)
from api.tests.utils import (
    create_test_file,
    create_test_library_share,
    create_test_photo,
    create_test_user,
)
from api.views.media import MediaServingView

JPEG_MAGIC_NUMBER = b"\xff\xd8\xff"
JPEG = JPEG_MAGIC_NUMBER + b"\xde\xad\xfa\xce" + JPEG_EOI_MARKER
MP4_DATA = b"\xca\xfe\xfe\xed"
MP4_PREFIX = b"\x00\x00\x00\x18"
MP4 = MP4_PREFIX + b"ftypmp42" + MP4_DATA
RANDOM_BYTES = b"\x13\x37\xc0\xde"


class EmbeddedMediaTest(APITestCase):
    def setUp(self):
        # A per-test media root: /tmp is C:\tmp on Windows and may not exist.
        media_root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media_root, ignore_errors=True)
        settings_override = override_settings(MEDIA_ROOT=media_root)
        settings_override.enable()
        self.addCleanup(settings_override.disable)
        self.test_image_path = os.path.join(media_root, "test_file.jpeg")
        self.test_video_path = os.path.join(media_root, "test_file.mp4")
        self.user = create_test_user()
        self.client = APIClient()

    def test_should_not_process_non_jpeg_files(self):
        file = create_test_file(self.test_video_path, self.user, MP4)
        actual = has_embedded_motion_video(file.path)
        self.assertFalse(actual)

    def test_google_pixel_motion_photo_signatures(self):
        for signature in GOOGLE_PIXEL_MP4_SIGNATURES:
            content = JPEG + MP4_PREFIX + signature + MP4_DATA
            file = create_test_file(self.test_image_path, self.user, content)
            actual = has_embedded_motion_video(file.path)
            self.assertTrue(actual)

    def test_samsung_motion_photo_signature(self):
        content = JPEG + SAMSUNG_MOTION_MARKER + MP4_DATA
        file = create_test_file(self.test_image_path, self.user, content)
        actual = has_embedded_motion_video(file.path)
        self.assertTrue(actual)

    def test_other_content_should_not_report_as_having_embedded_media(self):
        file = create_test_file(self.test_image_path, self.user, RANDOM_BYTES)
        actual = has_embedded_motion_video(file.path)
        self.assertFalse(actual)

    def test_extract_embedded_media_from_google_motion_photo(self):
        for signature in GOOGLE_PIXEL_MP4_SIGNATURES:
            content = JPEG + MP4_PREFIX + signature + MP4_DATA
            file = create_test_file(self.test_image_path, self.user, content)
            path = extract_embedded_motion_video(file.path, file.hash)
            expected = os.path.join(
                settings.MEDIA_ROOT, "embedded_media", f"{file.hash}_motion.mp4"
            )
            self.assertEqual(path, expected)
            with open(path, "rb") as f:
                contents = f.read()
                self.assertEqual(MP4_PREFIX + signature + MP4_DATA, contents)

    def test_extract_embedded_media_from_samsung_motion_photo(self):
        content = JPEG + SAMSUNG_MOTION_MARKER + MP4
        file = create_test_file(self.test_image_path, self.user, content)
        path = extract_embedded_motion_video(file.path, file.hash)
        expected = os.path.join(
            settings.MEDIA_ROOT, "embedded_media", f"{file.hash}_motion.mp4"
        )
        self.assertEqual(expected, path)
        with open(path, "rb") as f:
            contents = f.read()
            self.assertEqual(MP4, contents)

    def test_fetch_embedded_media_as_owner(self):
        self.client.force_authenticate(user=self.user)
        embedded_media = create_test_file(self.test_video_path, self.user, MP4)
        photo = create_test_photo(owner=self.user)
        photo.main_file.embedded_media.add(embedded_media)
        response = self.client.get(f"/media/embedded_media/{photo.pk}")
        self.assertEqual(response.status_code, 200)

    def test_fetch_embedded_media_as_anonymous_when_photo_is_public(self):
        # The clip comes out of the original: only with every public switch on.
        self.user.public_sharing_defaults = dict.fromkeys(
            get_default_public_sharing_settings(), True
        )
        self.user.save()
        self.client.force_authenticate(user=None)
        embedded_media = create_test_file(self.test_video_path, self.user, MP4)
        photo = create_test_photo(owner=self.user, public=True)
        photo.main_file.embedded_media.add(embedded_media)

        response = self.client.get(f"/media/embedded_media/{photo.pk}")
        self.assertEqual(response.status_code, 200)

    def test_fetch_embedded_media_as_anonymous_when_photo_is_private(self):
        self.client.force_authenticate(user=None)
        embedded_media = create_test_file(self.test_video_path, self.user, MP4)
        photo = create_test_photo(owner=self.user, public=False)
        photo.main_file.embedded_media.add(embedded_media)

        # An anonymous caller gets the sign-in refusal, the same answer as for a
        # hash that matches nothing (GHSA-hq2w-x39h-8wmp).
        response = self.client.get(f"/media/embedded_media/{photo.pk}")
        self.assertEqual(response.status_code, 403)

    def test_fetch_embedded_media_when_photo_does_not_have_embedded_media(self):
        self.client.force_authenticate(user=self.user)
        photo = create_test_photo(owner=self.user)

        response = self.client.get(f"/media/embedded_media/{photo.pk}")
        self.assertEqual(response.status_code, 404)

    @override_settings(SERVE_FRONTEND=True)
    def test_fetch_embedded_media_uses_actual_file_path(self):
        """Embedded media should be served using the actual File.path from the
        database, not a hardcoded filename pattern like '{hash}_1.mp4'.

        This is a regression test for a bug where the extraction code saved
        files as '{hash}_motion.mp4' but the view looked for '{hash}_1.mp4'.
        """
        self.client.force_authenticate(user=self.user)
        # Use a path with _motion.mp4 suffix to mimic the new extraction naming
        motion_video_path = os.path.join(
            settings.MEDIA_ROOT, "embedded_media", "testhash_motion.mp4"
        )
        os.makedirs(os.path.dirname(motion_video_path), exist_ok=True)
        embedded_media = create_test_file(motion_video_path, self.user, MP4)
        photo = create_test_photo(owner=self.user)
        photo.main_file.embedded_media.add(embedded_media)

        response = self.client.get(f"/media/embedded_media/{photo.pk}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "video/mp4")


class EmbeddedMediaOfASharedLibraryTest(APITestCase):
    def setUp(self):
        media_root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media_root, ignore_errors=True)
        settings_override = override_settings(MEDIA_ROOT=media_root)
        settings_override.enable()
        self.addCleanup(settings_override.disable)
        self.owner = create_test_user()
        self.recipient = create_test_user()
        embedded = create_test_file(
            os.path.join(media_root, "motion.mp4"), self.owner, MP4
        )
        self.photo = create_test_photo(owner=self.owner)
        self.photo.main_file.embedded_media.add(embedded)
        self.share = create_test_library_share(
            owner=self.owner, recipient=self.recipient
        )
        self.client.force_authenticate(user=self.recipient)

    def test_no_motion_video_without_originals(self):
        response = self.client.get(f"/media/embedded_media/{self.photo.pk}")
        self.assertIn(response.status_code, (403, 404))

    def test_no_motion_video_when_the_recipient_leaves_during_the_request(self):
        real = MediaServingView._may_access
        left = []

        def access_then_leave(view, *args, **kwargs):
            allowed = real(view, *args, **kwargs)
            if not left:
                left.append(True)
                LibraryShare.objects.filter(pk=self.share.pk).delete()
            return allowed

        with mock.patch.object(MediaServingView, "_may_access", access_then_leave):
            response = self.client.get(f"/media/embedded_media/{self.photo.pk}")
        self.assertEqual(left, [True])
        self.assertIn(response.status_code, (403, 404))
