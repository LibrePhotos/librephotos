from __future__ import annotations

import os
from datetime import timedelta
from unittest import mock

from django.utils import timezone
from rest_framework.test import APIClient

from api.editing import files, renditions, trims
from api.models import PhotoEdit
from api.models.thumbnail import Thumbnail
from api.tests.editing.edited_photo import jpeg_bytes, quadrants
from api.tests.editing.trimmed_video import (
    RATE,
    SECONDS,
    TrimmedVideoTestCase,
    video_packets,
)
from api.tests.utils import create_test_file, create_test_photo, create_test_user


class TrimApiTest(TrimmedVideoTestCase):
    def edit(self) -> PhotoEdit:
        return PhotoEdit.objects.get(pk=self.photo.pk)

    def test_a_video_never_trimmed(self):
        response = self.client.get(self.url())
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIsNone(data["start"])
        self.assertIsNone(data["end"])
        self.assertFalse(data["exact"])
        self.assertEqual(data["version"], 0)
        self.assertEqual(data["rendition"], "none")
        self.assertAlmostEqual(data["duration"], SECONDS)
        self.assertFalse(PhotoEdit.objects.filter(pk=self.photo.pk).exists())

    def test_a_fast_trim_starts_at_the_keyframe_and_is_queued(self):
        data = self.trim(2.5, 6.0)
        self.assertAlmostEqual(data["start"], 2.0, delta=0.01)
        self.assertEqual(data["end"], 6.0)
        self.assertFalse(data["exact"])
        self.assertEqual(data["version"], 1)
        self.assertEqual(data["rendition"], "pending")
        self.assertEqual(self.queued, [(self.photo.pk, 1)])

    def test_an_exact_trim_keeps_its_start(self):
        data = self.trim(2.5, 6.0, exact=True)
        self.assertEqual((data["start"], data["exact"]), (2.5, True))

    def test_the_cut_is_published_with_new_thumbnails(self):
        revision = Thumbnail.objects.get(pk=self.photo.pk).revision
        self.trim(2.5, 6.0)
        self.run_queued()
        edit = self.edit()
        self.assertEqual(edit.rendition, PhotoEdit.Rendition.READY)
        cut = files.cut_on_disk(self.photo.image_hash, edit.version)
        assert cut is not None
        self.assertTrue(cut.endswith(".trim1.mp4"))
        self.assertAlmostEqual(len(video_packets(cut)) / RATE, 4.0, delta=0.1)
        self.assertEqual((edit.width, edit.height), (160, 120))
        self.assertGreater(Thumbnail.objects.get(pk=self.photo.pk).revision, revision)

    def test_a_cut_of_an_older_version_writes_nothing(self):
        self.trim(2.5, 6.0)
        older = self.queued.pop()
        self.trim(1.0, 3.0, exact=True)
        with self.captureOnCommitCallbacks(execute=True):
            trims.cut_trim(*older)
        self.assertEqual(self.edit().rendition, PhotoEdit.Rendition.PENDING)
        self.assertEqual(files.cuts_on_disk(self.photo.image_hash), [])
        self.run_queued()
        self.assertEqual(
            [version for version, _ in files.cuts_on_disk(self.photo.image_hash)], [2]
        )

    def test_a_newer_cut_removes_the_older_one(self):
        self.trim(2.5, 6.0)
        self.run_queued()
        self.trim(1.0, 3.0)
        self.assertEqual(len(files.cuts_on_disk(self.photo.image_hash)), 1)
        self.run_queued()
        self.assertEqual(
            [version for version, _ in files.cuts_on_disk(self.photo.image_hash)], [2]
        )

    def test_a_cut_that_fails_is_marked_failed(self):
        self.trim(2.5, 6.0)
        with mock.patch.object(trims, "_run", return_value=False):
            self.run_queued()
        self.assertEqual(self.edit().rendition, PhotoEdit.Rendition.FAILED)

    def test_streams_that_cannot_be_copied_are_cut_exactly(self):
        self.trim(2.5, 6.0)
        real = trims._run

        def copy_fails(command: list[str], part: str, timeout: float) -> bool:
            if "copy" in command:
                return False
            return real(command, part, timeout)

        with mock.patch.object(trims, "_run", side_effect=copy_fails):
            self.run_queued()
        edit = self.edit()
        self.assertEqual(edit.rendition, PhotoEdit.Rendition.READY)
        self.assertTrue(edit.trim_exact)

    def test_revert_removes_the_cut(self):
        self.trim(2.5, 6.0)
        self.run_queued()
        response = self.revert()
        self.assertEqual(response.status_code, 204)
        edit = self.edit()
        self.assertEqual(edit.version, 2)
        self.assertEqual(edit.rendition, PhotoEdit.Rendition.NONE)
        self.assertIsNone(edit.trim_start)
        self.assertEqual(files.cuts_on_disk(self.photo.image_hash), [])
        data = self.client.get(self.url()).json()
        self.assertEqual((data["start"], data["version"]), (None, 2))

    def test_revert_of_a_video_never_trimmed(self):
        self.assertEqual(self.revert().status_code, 204)
        self.assertFalse(PhotoEdit.objects.filter(pk=self.photo.pk).exists())

    def test_invalid_trims(self):
        for start, end in (
            (-1.0, 3.0),
            (2.0, 2.05),
            (5.0, 4.0),
            (2.0, SECONDS + 1),
            (0.0, SECONDS),
        ):
            with self.subTest(start=start, end=end):
                response = self.put({"start": start, "end": end})
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json()["errors"][0]["code"], "invalid_trim")
        self.assertEqual(self.queued, [])

    def test_a_photo_is_not_a_video(self):
        folder = os.path.join(self.media, "library", str(self.owner.pk))
        main_file = create_test_file(
            os.path.join(folder, "p.jpg"), self.owner, jpeg_bytes(quadrants())
        )
        still = create_test_photo(owner=self.owner, main_file=main_file)
        response = self.put({"start": 1.0, "end": 2.0}, still)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["errors"][0]["code"], "not_a_video")

    def test_a_missing_file(self):
        os.remove(self.photo.main_file.path)
        response = self.put({"start": 1.0, "end": 2.0})
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["errors"][0]["code"], "file_missing")

    def test_someone_else_gets_a_404(self):
        client = APIClient()
        client.force_authenticate(user=create_test_user())
        self.assertEqual(client.get(self.url()).status_code, 404)
        response = client.put(self.url(), {"start": 1, "end": 2}, format="json")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(client.delete(self.url()).status_code, 404)

    def test_base_version(self):
        self.trim(2.5, 6.0)
        response = self.put({"start": 1.0, "end": 3.0, "base_version": 0})
        self.assertEqual(response.status_code, 409)
        error = response.json()["errors"][0]
        self.assertEqual((error["code"], error["version"]), ("edit_moved_on", "1"))
        self.assertEqual(
            self.put({"start": 1.0, "end": 3.0, "base_version": 1}).status_code, 200
        )

    def test_the_photo_edit_route_still_refuses_videos(self):
        response = self.client.put(
            f"/api/photos/{self.photo.pk}/edit/",
            {"settings": {"version": 1}, "history": [], "history_cursor": -1},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["errors"][0]["code"], "not_editable")

    def test_a_photo_edit_revert_leaves_the_trim(self):
        self.trim(2.5, 6.0)
        self.run_queued()
        with self.captureOnCommitCallbacks(execute=True):
            self.client.delete(f"/api/photos/{self.photo.pk}/edit/")
        self.assertTrue(self.edit().trimmed)

    def test_a_lost_cut_is_failed_by_the_sweep(self):
        self.trim(2.5, 6.0)
        self.queued.clear()
        PhotoEdit.objects.filter(pk=self.photo.pk).update(
            updated_at=timezone.now() - timedelta(hours=2)
        )
        self.assertEqual(renditions.fail_lost_renditions(), 1)
        self.assertEqual(self.edit().rendition, PhotoEdit.Rendition.FAILED)

    def test_the_sweep_leaves_a_queued_cut(self):
        self.trim(2.5, 6.0)
        PhotoEdit.objects.filter(pk=self.photo.pk).update(
            updated_at=timezone.now() - timedelta(hours=2)
        )
        with mock.patch.object(
            renditions,
            "open_dedupe_keys",
            side_effect=lambda prefix: (
                {renditions.trim_key(self.photo.pk, 1)}
                if prefix == renditions.TRIM_KEY_PREFIX
                else set()
            ),
        ):
            self.assertEqual(renditions.fail_lost_renditions(), 0)

    def test_deleting_the_photo_deletes_the_cut(self):
        self.trim(2.5, 6.0)
        self.run_queued()
        with self.captureOnCommitCallbacks(execute=True):
            self.photo.delete()
        self.assertEqual(files.cuts_on_disk(self.photo.image_hash), [])


class TrimmedVideoDetailsTest(TrimmedVideoTestCase):
    def test_details_report_the_trimmed_length_and_the_trim(self):
        self.trim(2.5, 6.0)
        self.run_queued()
        data = self.client.get(f"/api/photos/{self.photo.image_hash}/").json()
        self.assertEqual(data["video_length"], "4.0")
        self.assertEqual(data["trim"], {"start": 2.0, "end": 6.0, "exact": False})
        self.assertEqual(data["edit"]["rendition"], "ready")
        self.assertEqual((data["edit"]["width"], data["edit"]["height"]), (160, 120))

    def test_someone_else_sees_the_length_but_not_the_trim(self):
        self.trim(2.5, 6.0)
        self.run_queued()
        recipient = create_test_user()
        self.photo.shared_to.add(recipient)
        client = APIClient()
        client.force_authenticate(user=recipient)
        data = client.get(f"/api/photos/{self.photo.image_hash}/").json()
        self.assertEqual(data["video_length"], "4.0")
        self.assertIsNone(data["trim"])

    def test_an_untrimmed_video_has_no_trim(self):
        data = self.client.get(f"/api/photos/{self.photo.image_hash}/").json()
        self.assertIsNone(data["trim"])
        self.assertEqual(data["video_length"], str(SECONDS))

    def test_summaries_report_the_trimmed_length(self):
        self.trim(2.5, 6.0, exact=True)
        response = self.client.get(f"/api/photos/{self.photo.image_hash}/summary/")
        self.assertEqual(response.status_code, 200, response.content[:300])
        self.assertEqual(response.json()["photo_summary"]["video_length"], "3.5")

    def test_a_trimmed_video_is_refused_a_rotation_as_any_video(self):
        self.trim(2.5, 6.0)
        self.run_queued()
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(
                "/api/photosedit/rotate/",
                {"image_hash": self.photo.image_hash, "angle": -90},
                format="json",
            )
        self.assertEqual(response.status_code, 400)
        self.photo.refresh_from_db()
        self.assertEqual(self.photo.local_orientation, 1)
        self.assertTrue(PhotoEdit.objects.get(pk=self.photo.pk).trimmed)

    def test_the_sync_feed_reports_the_trimmed_length(self):
        self.trim(2.5, 6.0, exact=True)
        items = self.client.get("/api/sync/photos/").json()["items"]
        found = [item for item in items if item["id"] == str(self.photo.pk)]
        self.assertEqual(found[0]["video_length_ms"], 3500)


class TrimRescanTest(TrimmedVideoTestCase):
    def test_a_changed_file_is_cut_again(self):
        self.trim(2.5, 6.0)
        self.run_queued()
        self.assertTrue(trims.cut_again(self.photo))
        edit = PhotoEdit.objects.get(pk=self.photo.pk)
        self.assertEqual((edit.version, edit.rendition), (2, "pending"))
        self.assertEqual(self.queued, [(self.photo.pk, 2)])

    def test_a_trim_that_no_longer_fits_is_reverted(self):
        self.trim(7.5, 9.5)
        self.run_queued()
        with mock.patch.object(
            trims, "probe", return_value=trims.Probed(0.0, 5.0, 160, 120)
        ):
            self.assertTrue(trims.cut_again(self.photo))
        edit = PhotoEdit.objects.get(pk=self.photo.pk)
        self.assertFalse(edit.trimmed)
        self.assertEqual(edit.rendition, PhotoEdit.Rendition.NONE)

    def test_an_untrimmed_video_is_not_cut_again(self):
        self.assertFalse(trims.cut_again(self.photo))

    def test_a_new_picture_forgets_the_trim(self):
        self.trim(2.5, 6.0)
        self.run_queued()
        renditions.forget_edit(self.photo)
        edit = PhotoEdit.objects.get(pk=self.photo.pk)
        self.assertFalse(edit.trimmed)
        self.assertEqual(edit.version, 2)
