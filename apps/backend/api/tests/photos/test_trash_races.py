import glob
import os
import shutil
import tempfile
from datetime import timedelta
from unittest import mock

from constance.test import override_config
from django.core.management import call_command
from django.db.models import QuerySet
from django.test import TestCase
from django.utils import timezone

from api.albums import auto_albums
from api.models import File, LongRunningJob, Photo, PhotoStack
from api.models.duplicate import Duplicate
from api.models.photo import restore_photos, trash_photos
from api.photos import files
from api.photos.retention import empty_expired_trash
from api.tests.utils import (
    create_test_duplicate,
    create_test_file,
    create_test_job,
    create_test_photo,
    create_test_stack,
    create_test_user,
)
from api.timeline.photos import shown_in_stack_q


class RemovingTheStackPrimaryTest(TestCase):
    def test_the_stack_gets_a_new_primary_among_the_rest(self):
        user = create_test_user()
        primary, second, third = (create_test_photo(owner=user) for _ in range(3))
        stack = create_test_stack(
            owner=user,
            stack_type=PhotoStack.StackType.BURST_SEQUENCE,
            primary_photo=primary,
        )
        stack.photos.add(primary, second, third)

        trash_photos(Photo.objects.filter(pk=primary.pk))
        self.assertTrue(files.remove_photo(Photo.objects.get(pk=primary.pk)))

        stack.refresh_from_db()
        self.assertIn(stack.primary_photo_id, {second.pk, third.pk})
        shown = Photo.objects.filter(pk__in=[second.pk, third.pk]).filter(
            shown_in_stack_q()
        )
        self.assertEqual(shown.count(), 1)

    def test_another_members_removal_keeps_the_primary(self):
        user = create_test_user()
        primary, second, third = (create_test_photo(owner=user) for _ in range(3))
        stack = create_test_stack(
            owner=user,
            stack_type=PhotoStack.StackType.BURST_SEQUENCE,
            primary_photo=primary,
        )
        stack.photos.add(primary, second, third)

        trash_photos(Photo.objects.filter(pk=third.pk))
        self.assertTrue(files.remove_photo(Photo.objects.get(pk=third.pk)))

        stack.refresh_from_db()
        self.assertEqual(stack.primary_photo_id, primary.pk)


class DeleteMissingRecheckTest(TestCase):
    def test_a_photo_a_scan_relinked_after_the_snapshot_is_kept(self):
        user = create_test_user()
        photo = create_test_photo(owner=user)
        file = photo.main_file
        photo.files.remove(file)
        File.objects.filter(pk=file.pk).update(missing=True)
        gone = create_test_photo(owner=user)
        gone.files.remove(gone.main_file)
        File.objects.filter(pk=gone.main_file.pk).update(missing=True)
        job = create_test_job(user, LongRunningJob.JOB_DELETE_MISSING_PHOTOS)
        real_progress = LongRunningJob.update_progress
        relinked: list[bool] = []

        def scan_relinks_after_the_snapshot(lrj, *args, **kwargs):
            if not relinked:
                File.objects.filter(pk=file.pk).update(missing=False)
                Photo.objects.get(pk=photo.pk).files.add(file)
                relinked.append(True)
            return real_progress(lrj, *args, **kwargs)

        with mock.patch.object(
            LongRunningJob, "update_progress", scan_relinks_after_the_snapshot
        ):
            auto_albums.delete_missing_photos(user, job.job_id)

        self.assertTrue(relinked)
        self.assertTrue(Photo.objects.filter(pk=photo.pk).exists())
        self.assertEqual(list(File.objects.get(pk=file.pk).photo_set.all()), [photo])
        self.assertFalse(Photo.objects.filter(pk=gone.pk).exists())


class RetentionRetrashedMeanwhileTest(TestCase):
    @override_config(TRASH_RETENTION_DAYS=30)
    def test_a_photo_restored_and_trashed_again_during_the_purge_stays(self):
        user = create_test_user()
        expired = create_test_photo(owner=user, in_trashcan=True)
        retrashed = create_test_photo(owner=user, in_trashcan=True)
        Photo.objects.filter(pk__in=[expired.pk, retrashed.pk]).update(
            trashed_at=timezone.now() - timedelta(days=40)
        )
        real_remove = files.remove_photo
        calls: list[object] = []

        def owner_restores_and_trashes_again(photo, *args, **kwargs):
            if not calls:
                restore_photos(Photo.objects.filter(pk=retrashed.pk))
                trash_photos(Photo.objects.filter(pk=retrashed.pk))
            calls.append(photo.pk)
            return real_remove(photo, *args, **kwargs)

        with mock.patch.object(files, "remove_photo", owner_restores_and_trashes_again):
            removed = empty_expired_trash()

        retrashed.refresh_from_db()
        expired.refresh_from_db()
        self.assertEqual(len(calls), 2)
        self.assertEqual(removed, 1)
        self.assertTrue(expired.removed)
        self.assertFalse(retrashed.removed)
        self.assertTrue(retrashed.in_trashcan)


class StagedDeletionSweepTest(TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp(prefix="librephotos-sweep-")
        self.addCleanup(shutil.rmtree, self.root, ignore_errors=True)
        self.user = create_test_user(scan_directory=self.root)

    def _trashed_photo_on_disk(self) -> Photo:
        file = create_test_file(
            os.path.join(self.root, "IMG_1.png"), self.user, on_disk=True
        )
        photo = create_test_photo(owner=self.user, main_file=file, in_trashcan=True)
        photo.files.add(file)
        return photo

    def test_a_file_renamed_aside_by_a_killed_delete_is_put_back(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path
        real_stage = files._stage_for_deletion

        def stage_then_die(paths):
            real_stage(paths)
            raise KeyboardInterrupt

        with mock.patch.object(files, "_stage_for_deletion", stage_then_die):
            with self.assertRaises(KeyboardInterrupt):
                files.remove_photo(photo)
        self.assertFalse(os.path.exists(path))

        call_command("start_cleaning_service")

        self.assertTrue(os.path.exists(path))
        self.assertEqual(glob.glob(path + ".*.librephotos-deleting"), [])
        self.assertTrue(File.objects.filter(path=path).exists())

    def test_a_file_left_aside_after_the_commit_is_deleted(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path

        self.assertTrue(files.remove_photo(photo))
        self.assertEqual(len(glob.glob(path + ".*.librephotos-deleting")), 1)

        sweep = files.sweep_staged_deletions()

        self.assertEqual(sweep, files.StagedSweep(restored=0, deleted=1, left=0))
        self.assertEqual(os.listdir(self.root), [])

    def test_a_file_whose_path_is_taken_again_is_left_alone(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path
        aside = f"{path}.{'a' * 32}.librephotos-deleting"
        shutil.copyfile(path, aside)

        sweep = files.sweep_staged_deletions()

        self.assertEqual(sweep, files.StagedSweep(restored=0, deleted=0, left=1))
        self.assertTrue(os.path.exists(aside))
        self.assertTrue(os.path.exists(path))


class RemovalLockOrderTest(TestCase):
    def test_groups_are_locked_before_files(self):
        user = create_test_user()
        photo, other, third = (create_test_photo(owner=user) for _ in range(3))
        photo.files.add(photo.main_file)
        stack = create_test_stack(
            owner=user,
            stack_type=PhotoStack.StackType.MANUAL,
            primary_photo=photo,
        )
        stack.photos.add(photo, other, third)
        duplicate = create_test_duplicate(user)
        duplicate.photos.add(photo, other, third)
        trash_photos(Photo.objects.filter(pk=photo.pk))
        real_lock = QuerySet.select_for_update
        locked: list[type] = []

        def record(queryset, *args, **kwargs):
            locked.append(queryset.model)
            return real_lock(queryset, *args, **kwargs)

        with mock.patch.object(QuerySet, "select_for_update", record):
            self.assertTrue(files.remove_photo(Photo.objects.get(pk=photo.pk)))

        self.assertEqual(locked, [PhotoStack, Duplicate, File])
