import os
import shutil
import tempfile
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from api.models.file import File
from api.models.long_running_job import LongRunningJob
from api.photos.zip_downloads import FILES_NOT_FOUND
from api.tests.utils import (
    create_test_file,
    create_test_photo,
    create_test_photos,
    create_test_user,
)


class PhotoListWithoutTimestampTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = create_test_user()
        self.client.force_authenticate(user=self.user)

    @patch("shutil.disk_usage")
    def test_download(self, patched_shutil):
        # test download function when we have enough storage
        patched_shutil.return_value.free = 500000000
        now = timezone.now()
        create_test_photos(number_of_photos=1, owner=self.user, added_on=now, size=100)

        response = self.client.get("/api/photos/notimestamp/")
        img_hash = response.json()["results"][0]["url"]
        datadict = {"owner": self.user, "image_hashes": [img_hash]}

        response_2 = self.client.post("/api/photos/download", data=datadict)
        lrr_job = LongRunningJob.objects.all()[0]
        self.assertEqual(lrr_job.job_id, response_2.json()["job_id"])
        self.assertEqual(response_2.status_code, 200)

        # test download function when we dont have enough storage
        patched_shutil.return_value.free = 0
        response_3 = self.client.post("/api/photos/download", data=datadict)
        self.assertEqual(response_3.status_code, 507)


class ZipJobStatusTest(TestCase):
    """Failed and cancelled jobs are finished too; they used to poll as SUCCESS."""

    def setUp(self):
        self.client = APIClient()
        self.user = create_test_user()
        self.client.force_authenticate(user=self.user)
        self.job = LongRunningJob.create_job(
            user=self.user, job_type=LongRunningJob.JOB_DOWNLOAD_PHOTOS
        )

    def _poll(self):
        return self.client.get("/api/photos/download", {"job_id": self.job.job_id})

    def test_a_finished_job_is_a_success(self):
        self.job.complete()
        response = self._poll()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "SUCCESS")

    def test_a_success_says_how_many_files_the_archive_holds(self):
        self.job.complete(result={"files_included": 2, "files_total": 3})
        body = self._poll().json()
        self.assertEqual((body["files_included"], body["files_total"]), (2, 3))

    def test_a_job_that_found_no_file_says_so(self):
        self.job.fail(error="gone", details={"reason": FILES_NOT_FOUND})
        body = self._poll().json()
        self.assertEqual(body["status"], "FAILURE")
        self.assertTrue(body["files_not_found"])

    def test_a_failed_job_is_a_failure(self):
        self.job.fail(error=OSError("No space left on device"))
        response = self._poll()
        # Not a 500: the web client shows an error toast for each one it polls.
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "FAILURE")
        self.assertIn("No space left", response.json()["result"]["error"])
        self.assertFalse(response.json()["files_not_found"])

    def test_a_cancelled_job_is_a_failure(self):
        self.job.cancel()
        self.assertEqual(self._poll().json()["status"], "FAILURE")


class SinglePhotoDownloadTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = create_test_user()
        self.client.force_authenticate(user=self.user)
        self.folder = tempfile.mkdtemp(prefix="lp-single-")
        self.addCleanup(shutil.rmtree, self.folder, ignore_errors=True)
        job_patcher = patch(
            "api.views.zip_downloads.create_download_job", return_value="job"
        )
        self.create_job = job_patcher.start()
        self.addCleanup(job_patcher.stop)
        self.photo = create_test_photo(owner=self.user)
        self.main = self._file("IMG_1.jpg", b"main")
        self.photo.main_file = self.main
        self.photo.save()
        self.photo.files.add(self.main)

    def _file(self, name, content, kind=File.IMAGE):
        file_obj = create_test_file(os.path.join(self.folder, name), self.user, content)
        file_obj.type = kind
        file_obj.save()
        return file_obj

    def _download(self, **data):
        body = {"image_hashes": [self.photo.image_hash], "allow_single_file": True}
        return self.client.post(
            "/api/photos/download", data={**body, **data}, format="json"
        )

    def _assert_archive(self, response):
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json()["file"])
        self.assertEqual(response.json()["job_id"], "job")

    def test_one_photo_with_one_file_is_that_file(self):
        response = self._download()
        self.assertEqual(
            response.json(),
            {
                "job_id": None,
                "url": None,
                "file": {
                    "image_hash": self.photo.image_hash,
                    "name": "IMG_1.jpg",
                    "video": False,
                },
            },
        )
        self.create_job.assert_not_called()

    def test_a_client_that_does_not_ask_gets_the_archive(self):
        self._assert_archive(self._download(allow_single_file=False))

    def test_two_photos_stay_an_archive(self):
        other = create_test_photo(owner=self.user)
        hashes = [self.photo.image_hash, other.image_hash]
        self._assert_archive(self._download(image_hashes=hashes))

    def test_a_raw_next_to_its_jpeg_stays_an_archive(self):
        self.photo.files.add(self._file("IMG_1.CR2", b"raw", File.RAW_FILE))
        self._assert_archive(self._download())

    def test_the_video_of_a_live_photo_stays_in_an_archive(self):
        self.main.embedded_media.add(self._file("IMG_1.mov", b"clip", File.VIDEO))
        self._assert_archive(self._download())

    def test_a_sidecar_next_to_the_file_stays_in_an_archive(self):
        with open(os.path.join(self.folder, "IMG_1.jpg.xmp"), "w") as handle:
            handle.write("<x:xmpmeta/>")
        self._assert_archive(self._download())

    def test_a_missing_file_is_left_to_the_job_which_says_so(self):
        os.remove(self.main.path)
        self._assert_archive(self._download())

    def test_someone_elses_photo_is_not_found(self):
        self.photo.owner = create_test_user()
        self.photo.save()
        self.assertEqual(self._download().status_code, 404)


class ZipFreeSpaceTest(TestCase):
    def test_measures_the_media_root_not_the_root_file_system(self):
        """In the images MEDIA_ROOT is a volume of its own."""
        from django.conf import settings

        from api.views import zip_downloads

        with patch("shutil.disk_usage") as disk_usage:
            disk_usage.return_value.free = 123
            self.assertEqual(zip_downloads._free_space_for_archives(), 123)
        disk_usage.assert_called_once_with(settings.MEDIA_ROOT)


class ZipListPhotosV2SelectAllTest(TestCase):
    """The download endpoint also accepts the select_all + query payload
    shape that the other bulk mutations (favorite/hide/public/delete)
    already support, so that the frontend can offer Download when the
    user has done a server-side "Select All" without enumerating every
    image hash. The async zip task isn't exercised in these tests; we
    inspect the photo set handed to create_download_job instead."""

    def setUp(self):
        self.client = APIClient()
        self.user = create_test_user()
        self.other_user = create_test_user()
        self.client.force_authenticate(user=self.user)

        disk_patcher = patch("shutil.disk_usage")
        patched_disk = disk_patcher.start()
        patched_disk.return_value.free = 500000000
        self.addCleanup(disk_patcher.stop)

        # create_download_job enqueues a django-q AsyncTask; stub it out and
        # capture the photos that would have been zipped instead.
        job_patcher = patch("api.views.zip_downloads.create_download_job")
        self.mock_create_job = job_patcher.start()
        self.mock_create_job.return_value = "fake-job-id"
        self.addCleanup(job_patcher.stop)

    def _queued_hashes(self):
        self.assertTrue(
            self.mock_create_job.called,
            msg="create_download_job was never reached — the view returned early",
        )
        photos = self.mock_create_job.call_args.kwargs["photos"]
        return {photo.image_hash for photo in photos}

    def test_select_all_with_empty_query_includes_all_user_photos(self):
        photos = create_test_photos(number_of_photos=3, owner=self.user, size=100)

        response = self.client.post(
            "/api/photos/download",
            data={"select_all": True, "query": {}},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self._queued_hashes(), {p.image_hash for p in photos})

    def test_select_all_only_includes_requesting_users_photos(self):
        mine = create_test_photos(number_of_photos=2, owner=self.user, size=100)
        create_test_photos(number_of_photos=2, owner=self.other_user, size=100)

        response = self.client.post(
            "/api/photos/download",
            data={"select_all": True, "query": {}},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self._queued_hashes(), {p.image_hash for p in mine})

    def test_select_all_public_query_only_archives_own_photos(self):
        # GHSA-phvg-g65q-rhq3: build_photo_queryset drops the owner filter for
        # a public query, so the download must re-scope to the requester.
        mine = create_test_photos(
            number_of_photos=2, owner=self.user, size=100, public=True
        )
        create_test_photos(
            number_of_photos=3, owner=self.other_user, size=100, public=True
        )

        response = self.client.post(
            "/api/photos/download",
            data={"select_all": True, "query": {"public": True}},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self._queued_hashes(), {p.image_hash for p in mine})

    def test_select_all_respects_excluded_hashes(self):
        photos = create_test_photos(number_of_photos=4, owner=self.user, size=100)
        excluded = [photos[0].image_hash, photos[1].image_hash]

        response = self.client.post(
            "/api/photos/download",
            data={
                "select_all": True,
                "query": {},
                "excluded_hashes": excluded,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self._queued_hashes(), {p.image_hash for p in photos[2:]})

    def test_select_all_applies_query_filters(self):
        videos = create_test_photos(
            number_of_photos=2, owner=self.user, size=100, video=True
        )
        create_test_photos(number_of_photos=3, owner=self.user, size=100, video=False)

        response = self.client.post(
            "/api/photos/download",
            data={"select_all": True, "query": {"video": True}},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self._queued_hashes(), {p.image_hash for p in videos})

    def test_select_all_with_no_matching_photos_returns_404(self):
        # Two videos in the library, but the user's filter says photos-only.
        create_test_photos(number_of_photos=2, owner=self.user, size=100, video=True)

        response = self.client.post(
            "/api/photos/download",
            data={"select_all": True, "query": {"photo": True}},
            format="json",
        )

        self.assertEqual(response.status_code, 404)
        self.assertFalse(self.mock_create_job.called)

    def test_select_all_with_everything_excluded_returns_404(self):
        photos = create_test_photos(number_of_photos=2, owner=self.user, size=100)

        response = self.client.post(
            "/api/photos/download",
            data={
                "select_all": True,
                "query": {},
                "excluded_hashes": [p.image_hash for p in photos],
            },
            format="json",
        )

        self.assertEqual(response.status_code, 404)
        self.assertFalse(self.mock_create_job.called)

    def test_missing_image_hashes_still_rejected_when_select_all_falsy(self):
        # Without select_all the original contract is preserved.
        response = self.client.post(
            "/api/photos/download", data={"select_all": False}, format="json"
        )
        self.assertEqual(response.status_code, 400)
        self.assertFalse(self.mock_create_job.called)

    def test_storage_check_runs_in_select_all_mode(self):
        # If free storage is smaller than the aggregated photo size, the
        # endpoint returns 507 regardless of which payload shape was used.
        create_test_photos(number_of_photos=2, owner=self.user, size=10**9)

        with patch("shutil.disk_usage") as patched_disk:
            patched_disk.return_value.free = 0
            response = self.client.post(
                "/api/photos/download",
                data={"select_all": True, "query": {}},
                format="json",
            )

        self.assertEqual(response.status_code, 507)
        self.assertFalse(self.mock_create_job.called)
