"""A changed scan directory and the photos it leaves outside (#2036).

Changing a user's scan directory re-assigns nothing. The user edit dialog
asks how many of the user's photos the new folder leaves outside
(``GET /api/manage/user/<id>/scan-directory-impact/``) and can start a job
that moves them to the user's trash
(``POST /api/manage/user/<id>/trash-photos-outside-library/``). Files are
never touched, other users' photos never move.
"""

import os
import uuid
from datetime import timedelta
from unittest.mock import patch

from django.conf import settings
from django.test import TestCase
from rest_framework.test import APIClient

from api.metadata.file_claim import claim_file, release_file
from api.models import File, LongRunningJob, Photo, User
from api.models.long_running_job import JobCancelledError
from api.photos import outside_library
from api.photos.outside_library import (
    photos_outside_library,
    trash_photos_outside_library_job,
)
from api.photos.paths import nextcloud_media_root
from api.photos.pending_moves import begin
from api.tests.queue_recorder import QueueRecorder
from api.tests.utils import (
    api_error,
    create_test_file,
    create_test_job,
    create_test_library_folder,
    create_test_photo,
    create_test_tag,
    create_test_user,
)

# Normalised, as the scan stores the paths it walks from a saved scan directory.
ROOT = os.path.normpath(os.path.abspath(settings.DATA_ROOT))
OLD = os.path.join(ROOT, "photos", "wrong")
NEW = os.path.join(ROOT, "photos", "sam")


def photo_at(owner, *parts, **fields):
    path = os.path.join(*parts)
    return create_test_photo(
        owner=owner, main_file=create_test_file(path, owner), **fields
    )


class PhotosOutsideLibraryTest(TestCase):
    def setUp(self):
        self.sam = create_test_user(scan_directory=NEW)
        self.inside = photo_at(self.sam, NEW, "2024", "a.jpg")
        self.outside = photo_at(self.sam, OLD, "b.jpg")

    def outside_ids(self, *args):
        return set(photos_outside_library(self.sam, *args).values_list("pk", flat=True))

    def test_photos_below_the_scan_directory_are_inside(self):
        self.assertEqual(self.outside_ids(), {self.outside.pk})

    def test_a_proposed_scan_directory_counts_instead_of_the_stored_one(self):
        self.assertEqual(self.outside_ids(OLD), {self.inside.pk})
        # A parent of both holds both.
        self.assertEqual(self.outside_ids(os.path.join(ROOT, "photos")), set())

    def test_a_sibling_sharing_the_prefix_is_outside(self):
        sibling = photo_at(self.sam, NEW + "2", "c.jpg")
        self.assertIn(sibling.pk, self.outside_ids())

    def test_the_upload_folder_is_part_of_the_library(self):
        uploads = os.path.join(ROOT, "uploads", "sam")
        uploaded = photo_at(self.sam, uploads, "phone", "d.jpg")
        self.assertIn(uploaded.pk, self.outside_ids())
        self.assertNotIn(uploaded.pk, self.outside_ids(NEW, uploads))
        # The default upload folder is inside the scan directory.
        default_upload = photo_at(self.sam, NEW, "uploads", "e.jpg")
        self.assertNotIn(default_upload.pk, self.outside_ids(NEW, ""))

    def test_a_further_library_folder_is_part_of_the_library(self):
        extra = os.path.join(ROOT, "family")
        in_extra = photo_at(self.sam, extra, "g.jpg")
        self.assertIn(in_extra.pk, self.outside_ids())
        create_test_library_folder(self.sam, extra)
        self.assertNotIn(in_extra.pk, self.outside_ids())
        # It stays in the library the dialog would give the user.
        self.assertNotIn(in_extra.pk, self.outside_ids(OLD))

    def test_nextcloud_copies_are_never_outside(self):
        copy = photo_at(self.sam, nextcloud_media_root(), str(self.sam.id), "f.jpg")
        self.assertNotIn(copy.pk, self.outside_ids())

    def test_trashed_and_removed_photos_are_left_out(self):
        photo_at(self.sam, OLD, "g.jpg", in_trashcan=True)
        photo_at(self.sam, OLD, "h.jpg", removed=True)
        self.assertEqual(self.outside_ids(), {self.outside.pk})

    def test_other_users_photos_never_count(self):
        mira = create_test_user(scan_directory=OLD)
        photo_at(mira, NEW, "i.jpg")
        self.assertEqual(self.outside_ids(), {self.outside.pk})

    def test_without_a_scan_directory_nothing_is_outside(self):
        self.sam.scan_directory = ""
        self.assertEqual(self.outside_ids(), set())


class TrashPhotosOutsideLibraryJobTest(TestCase):
    def setUp(self):
        self.sam = create_test_user(scan_directory=NEW)
        self.inside = photo_at(self.sam, NEW, "a.jpg")
        self.outside = [photo_at(self.sam, OLD, f"{n}.jpg") for n in range(3)]
        self.mira = create_test_user(scan_directory=OLD)
        self.miras = photo_at(self.mira, OLD, "m.jpg")

    def run_job(self):
        job = create_test_job(self.sam, LongRunningJob.JOB_TRASH_PHOTOS_OUTSIDE_LIBRARY)
        trash_photos_outside_library_job(self.sam, job_id=job.job_id)
        job.refresh_from_db()
        return job

    def trashed(self):
        return set(Photo.objects.filter(in_trashcan=True).values_list("pk", flat=True))

    def test_moves_only_the_users_photos_outside_to_the_trash(self):
        job = self.run_job()

        self.assertEqual(self.trashed(), {photo.pk for photo in self.outside})
        self.assertTrue(job.finished)
        self.assertFalse(job.failed)
        self.assertEqual(job.result["trashed_count"], 3)
        self.assertEqual(job.result["still_outside_count"], 0)
        self.assertEqual((job.progress_current, job.progress_target), (3, 3))
        # Files and owners stay as they were.
        for photo in self.outside:
            photo.refresh_from_db()
            self.assertEqual(photo.owner, self.sam)
            self.assertIsNotNone(photo.trashed_at)
            self.assertTrue(os.path.basename(photo.main_file.path).endswith(".jpg"))

    def test_refreshes_the_tag_counts(self):
        tag = create_test_tag(self.sam)
        tag.photos.add(self.inside, self.outside[0])
        tag.refresh_from_db()
        self.assertEqual(tag.photo_count, 2)

        self.run_job()

        tag.refresh_from_db()
        self.assertEqual(tag.photo_count, 1)

    def test_works_in_steps_and_stops_on_cancel(self):
        with (
            patch("api.photos.outside_library.BATCH_SIZE", 2),
            patch.object(
                LongRunningJob,
                "stop_if_cancelled",
                side_effect=JobCancelledError("job"),
            ),
        ):
            job = self.run_job()

        # The first step of two photos went through, then the cancel stopped it.
        self.assertEqual(len(self.trashed()), 2)
        self.assertEqual(job.progress_current, 2)

    def test_the_second_pass_stops_on_cancel_too(self):
        Photo.objects.all().delete()
        claim = uuid.uuid4()
        busy = [photo_at(self.sam, OLD, f"busy{n}.jpg") for n in range(2)]
        for photo in busy:
            self.assertTrue(claim_file(photo, claim, timedelta(minutes=10)))
        steps = []

        def stop_if_cancelled(job):
            steps.append(len(self.trashed()))
            if len(steps) == len(busy):
                for photo in busy:
                    release_file(photo, claim)
            if len(steps) > len(busy):
                raise JobCancelledError("job")

        with (
            patch("api.photos.outside_library.BATCH_SIZE", 1),
            patch.object(LongRunningJob, "stop_if_cancelled", stop_if_cancelled),
        ):
            self.run_job()

        self.assertEqual([0, 0, 1], steps)
        self.assertEqual(1, len(self.trashed()))

    def run_job_with(self, after_first_step):
        photos = [photo_at(self.sam, OLD, f"late{n}.jpg") for n in range(2)]
        real_update = LongRunningJob.update_progress
        done = []

        def update_progress(job, current, target=None):
            real_update(job, current, target)
            if current and not done:
                first = set(self.trashed()) & {photo.pk for photo in photos}
                done.append(first)
                after_first_step(next(p for p in photos if p.pk not in first))

        with (
            patch("api.photos.outside_library.BATCH_SIZE", 1),
            patch.object(LongRunningJob, "update_progress", update_progress),
        ):
            self.run_job()
        self.assertEqual(1, len(done))
        return done[0]

    def test_photos_back_inside_after_the_folder_was_set_back_are_spared(self):
        Photo.objects.all().delete()

        def set_back(photo):
            User.objects.filter(pk=self.sam.pk).update(scan_directory=OLD)

        first = self.run_job_with(set_back)

        self.assertEqual(first, set(self.trashed()))

    def test_a_photo_moved_into_the_library_meanwhile_is_spared(self):
        Photo.objects.all().delete()

        def move_inside(photo):
            File.objects.filter(pk=photo.main_file_id).update(
                path=os.path.join(NEW, "moved.jpg")
            )

        first = self.run_job_with(move_inside)

        self.assertEqual(first, set(self.trashed()))

    def test_a_photo_being_moved_is_left_to_its_move(self):
        Photo.objects.all().delete()
        claim = uuid.uuid4()

        def begin_move(photo):
            self.assertTrue(claim_file(photo, claim, timedelta(minutes=10)))

        first = self.run_job_with(begin_move)

        self.assertEqual(first, set(self.trashed()))

    def test_a_photo_whose_move_was_interrupted_is_left_to_its_sweep(self):
        Photo.objects.all().delete()

        def die_during_move(photo):
            source = photo.main_file.path
            begin(photo, {source: source + ".moved"}, [], uuid.uuid4())

        first = self.run_job_with(die_during_move)

        self.assertEqual(first, set(self.trashed()))

    def test_the_result_counts_the_photos_that_stayed_busy(self):
        self.assertTrue(
            claim_file(self.outside[0], uuid.uuid4(), timedelta(minutes=10))
        )

        job = self.run_job()

        self.assertEqual(2, job.result["trashed_count"])
        self.assertEqual(1, job.result["still_outside_count"])

    def test_a_photo_that_was_busy_is_trashed_at_the_end(self):
        Photo.objects.all().delete()
        claim = uuid.uuid4()
        real_trash = outside_library._trash_still_outside
        busy = photo_at(self.sam, OLD, "busy.jpg")
        self.assertTrue(claim_file(busy, claim, timedelta(minutes=10)))
        steps = []

        def trash_then_release(user, pks):
            steps.append(real_trash(user, pks))
            release_file(busy, claim)
            return steps[-1]

        with patch.object(
            outside_library, "_trash_still_outside", side_effect=trash_then_release
        ):
            job = self.run_job()

        self.assertEqual([0, 1], steps)
        self.assertEqual({busy.pk}, set(self.trashed()))
        self.assertEqual(1, job.result["trashed_count"])

    def test_a_photo_deleted_permanently_meanwhile_is_not_put_in_the_trash(self):
        Photo.objects.all().delete()

        def remove(photo):
            Photo.objects.filter(pk=photo.pk).update(removed=True, main_file=None)

        first = self.run_job_with(remove)

        self.assertEqual(first, set(self.trashed()))

    def test_a_job_cancelled_while_queued_does_nothing(self):
        job = create_test_job(self.sam, LongRunningJob.JOB_TRASH_PHOTOS_OUTSIDE_LIBRARY)
        job.cancel()

        trash_photos_outside_library_job(self.sam, job_id=job.job_id)

        self.assertEqual(self.trashed(), set())


class ScanDirectoryImpactViewTest(TestCase):
    def setUp(self):
        self.admin = create_test_user(is_admin=True)
        self.sam = create_test_user(scan_directory=OLD)
        photo_at(self.sam, OLD, "a.jpg")
        photo_at(self.sam, OLD, "b.jpg")
        photo_at(self.sam, NEW, "c.jpg")
        self.client = APIClient()
        self.client.force_authenticate(user=self.admin)

    def get(self, user_id, **query):
        return self.client.get(
            f"/api/manage/user/{user_id}/scan-directory-impact/", query
        )

    def test_counts_the_photos_a_new_folder_leaves_outside(self):
        response = self.get(self.sam.id, scan_directory=NEW)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"outside_count": 2})
        self.assertEqual(
            self.get(self.sam.id, scan_directory=OLD).json(), {"outside_count": 1}
        )

    def test_changes_nothing(self):
        self.get(self.sam.id, scan_directory=NEW)

        self.sam.refresh_from_db()
        self.assertEqual(self.sam.scan_directory, OLD)
        self.assertFalse(Photo.objects.filter(in_trashcan=True).exists())

    def test_a_folder_outside_the_data_root_is_400(self):
        response = self.get(self.sam.id, scan_directory=os.path.dirname(ROOT))

        self.assertEqual(response.status_code, 400)
        self.assertEqual(api_error(response)["field"], "scan_directory")

    def test_scan_directory_is_required(self):
        self.assertEqual(self.get(self.sam.id).status_code, 400)

    def test_unknown_user_is_404(self):
        self.assertEqual(
            self.get(self.sam.id + 1000, scan_directory=NEW).status_code, 404
        )

    def test_only_admins(self):
        self.client.force_authenticate(user=self.sam)
        self.assertEqual(self.get(self.sam.id, scan_directory=NEW).status_code, 403)


class TrashPhotosOutsideLibraryViewTest(TestCase):
    def setUp(self):
        self.admin = create_test_user(is_admin=True)
        self.sam = create_test_user(scan_directory=NEW)
        self.client = APIClient()
        self.client.force_authenticate(user=self.admin)

    def post(self, user_id):
        with patch("api.jobs.store.add", new_callable=QueueRecorder) as task:
            with self.captureOnCommitCallbacks(execute=True):
                response = self.client.post(
                    f"/api/manage/user/{user_id}/trash-photos-outside-library/"
                )
        self.task = task
        return response

    def test_starts_the_job_as_the_user(self):
        response = self.post(self.sam.id)

        self.assertEqual(response.status_code, 200)
        job = LongRunningJob.objects.get(job_id=response.json()["job_id"])
        self.assertEqual(job.started_by, self.sam)
        self.assertEqual(job.job_type, LongRunningJob.JOB_TRASH_PHOTOS_OUTSIDE_LIBRARY)
        args = self.task.call_args.args
        self.assertIs(args[0], trash_photos_outside_library_job)
        self.assertEqual(args[1], self.sam)

    def test_a_second_start_while_one_runs_is_409(self):
        create_test_job(self.sam, LongRunningJob.JOB_TRASH_PHOTOS_OUTSIDE_LIBRARY)

        response = self.post(self.sam.id)

        self.assertEqual(response.status_code, 409)

    def test_only_admins(self):
        self.client.force_authenticate(user=self.sam)

        self.assertEqual(self.post(self.sam.id).status_code, 403)
        self.assertFalse(LongRunningJob.objects.exists())

    def test_unknown_user_is_404(self):
        self.assertEqual(self.post(self.sam.id + 1000).status_code, 404)
