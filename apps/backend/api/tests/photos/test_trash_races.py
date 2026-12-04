import contextlib
import glob
import os
import shutil
import tempfile
from datetime import UTC, datetime, timedelta
from unittest import mock

from constance.test import override_config
from django.core.management import call_command
from django.db.models import QuerySet
from django.db.models.functions import Now
from django.test import TestCase
from django.utils import timezone

from api.albums import auto_albums
from api.directory_watcher.utils import walk_directory
from api.models import (
    File,
    LongRunningJob,
    Photo,
    PhotoStack,
    StagedDeletion,
    TaskSchedule,
)
from api.models.duplicate import Duplicate
from api.models.photo import restore_photos, trash_photos
from api.models.staged_deletion import STAGING_LEASE
from api.photos import files
from api.photos.media_files import (
    StagedForDeletionError,
    get_or_create_file,
    is_valid_media,
)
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

    def test_the_new_primary_is_not_a_member_in_the_trash(self):
        user = create_test_user()
        base = datetime(2024, 1, 1, tzinfo=UTC)
        primary, trashed, live = (
            create_test_photo(owner=user, exif_timestamp=base + timedelta(seconds=i))
            for i in range(3)
        )
        stack = create_test_stack(
            owner=user,
            stack_type=PhotoStack.StackType.BURST_SEQUENCE,
            primary_photo=primary,
        )
        stack.photos.add(primary, trashed, live)
        Photo.objects.filter(pk=live.pk).update(
            exif_timestamp=base - timedelta(seconds=5)
        )
        trash_photos(Photo.objects.filter(pk__in=[primary.pk, trashed.pk]))

        self.assertTrue(files.remove_photo(Photo.objects.get(pk=primary.pk)))

        stack.refresh_from_db()
        self.assertEqual(stack.primary_photo_id, live.pk)
        shown = Photo.objects.filter(in_trashcan=False).filter(shown_in_stack_q())
        self.assertTrue(shown.filter(pk=live.pk).exists())

    def test_a_member_in_the_trash_is_the_primary_when_no_other_is_left(self):
        user = create_test_user()
        primary, first, second = (create_test_photo(owner=user) for _ in range(3))
        stack = create_test_stack(
            owner=user,
            stack_type=PhotoStack.StackType.MANUAL,
            primary_photo=primary,
        )
        stack.photos.add(primary, first, second)
        trash_photos(Photo.objects.filter(pk__in=[primary.pk, first.pk, second.pk]))

        self.assertTrue(files.remove_photo(Photo.objects.get(pk=primary.pk)))

        stack.refresh_from_db()
        self.assertIn(stack.primary_photo_id, {first.pk, second.pk})

    def test_restoring_a_member_while_the_primary_is_in_the_trash_shows_it(self):
        user = create_test_user()
        primary, member = (create_test_photo(owner=user) for _ in range(2))
        stack = create_test_stack(
            owner=user,
            stack_type=PhotoStack.StackType.MANUAL,
            primary_photo=primary,
        )
        stack.photos.add(primary, member)
        trash_photos(Photo.objects.filter(pk__in=[primary.pk, member.pk]))

        restore_photos(Photo.objects.filter(pk=member.pk))

        stack.refresh_from_db()
        self.assertEqual(stack.primary_photo_id, member.pk)

    def test_restoring_locks_the_stacks_it_may_change(self):
        user = create_test_user()
        primary, member = (create_test_photo(owner=user) for _ in range(2))
        stack = create_test_stack(
            owner=user,
            stack_type=PhotoStack.StackType.MANUAL,
            primary_photo=primary,
        )
        stack.photos.add(primary, member)
        trash_photos(Photo.objects.filter(pk__in=[primary.pk, member.pk]))
        real_lock = QuerySet.select_for_update
        locked: list[type] = []

        def record(queryset, *args, **kwargs):
            locked.append(queryset.model)
            return real_lock(queryset, *args, **kwargs)

        with mock.patch.object(QuerySet, "select_for_update", record):
            restore_photos(Photo.objects.filter(pk=member.pk))

        self.assertEqual(locked, [Photo, PhotoStack])

    def test_restoring_the_primary_keeps_it(self):
        user = create_test_user()
        primary, member = (create_test_photo(owner=user) for _ in range(2))
        stack = create_test_stack(
            owner=user,
            stack_type=PhotoStack.StackType.MANUAL,
            primary_photo=primary,
        )
        stack.photos.add(primary, member)
        trash_photos(Photo.objects.filter(pk=primary.pk))

        restore_photos(Photo.objects.filter(pk=primary.pk))

        stack.refresh_from_db()
        self.assertEqual(stack.primary_photo_id, primary.pk)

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
        os.remove(gone.main_file.path)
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


def expire_the_leases() -> None:
    StagedDeletion.objects.update(
        staged_at=Now() - STAGING_LEASE - timedelta(minutes=1)
    )


def staged_files(path: str) -> list[str]:
    return glob.glob(path + ".*.librephotos-deleting")


class StagedDeletionSweepTest(TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp(prefix="librephotos-sweep-")
        self.addCleanup(shutil.rmtree, self.root, ignore_errors=True)
        self.user = create_test_user(scan_directory=self.root)

    def _trashed_photo_on_disk(self, root=None, user=None) -> Photo:
        owner = user or self.user
        file = create_test_file(
            os.path.join(root or self.root, "IMG_1.png"), owner, on_disk=True
        )
        photo = create_test_photo(owner=owner, main_file=file, in_trashcan=True)
        photo.files.add(file)
        return photo

    def _killed_after_staging(self, photo: Photo) -> None:
        real_stage = files._stage_for_deletion

        def stage_then_die(paths, journal):
            real_stage(paths, journal)
            raise KeyboardInterrupt

        with mock.patch.object(files, "_stage_for_deletion", stage_then_die):
            with self.assertRaises(KeyboardInterrupt):
                files.remove_photo(photo)

    def test_the_cleaning_service_schedules_the_sweep(self):
        call_command("start_cleaning_service")

        schedule = TaskSchedule.objects.get(func=files.STAGED_SWEEP_FUNC)
        self.assertEqual(schedule.schedule_type, TaskSchedule.MINUTES)
        self.assertEqual(schedule.minutes, 10)

    def test_a_file_renamed_aside_by_a_killed_delete_is_put_back(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path
        self._killed_after_staging(photo)
        self.assertFalse(os.path.exists(path))
        expire_the_leases()

        sweep = files.sweep_staged_deletions()

        self.assertEqual(sweep, files.StagedSweep(1, 0, 0, 0))
        self.assertTrue(os.path.exists(path))
        self.assertEqual(staged_files(path), [])
        self.assertTrue(File.objects.filter(path=path).exists())
        self.assertFalse(StagedDeletion.objects.exists())

    def test_a_staged_file_under_a_nested_library_goes_back_to_its_stored_path(
        self,
    ):
        inner = os.path.join(self.root, "bob")
        os.makedirs(inner)
        bob = create_test_user(scan_directory=inner)
        photo = self._trashed_photo_on_disk(root=inner, user=bob)
        path = photo.main_file.path
        self._killed_after_staging(photo)
        expire_the_leases()

        sweep = files.sweep_staged_deletions()

        self.assertEqual(sweep, files.StagedSweep(1, 0, 0, 0))
        self.assertTrue(os.path.exists(path))
        self.assertEqual(staged_files(path), [])

    def test_a_removal_still_in_its_lease_is_left_to_its_process(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path
        self._killed_after_staging(photo)

        sweep = files.sweep_staged_deletions()

        self.assertEqual(sweep, files.StagedSweep(0, 0, 0, 0))
        self.assertFalse(os.path.exists(path))
        self.assertEqual(len(staged_files(path)), 1)
        self.assertEqual(StagedDeletion.objects.count(), 1)

    def test_a_file_left_aside_after_the_commit_is_deleted(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path

        self.assertTrue(files.remove_photo(photo))
        self.assertEqual(len(staged_files(path)), 1)
        expire_the_leases()

        sweep = files.sweep_staged_deletions()

        self.assertEqual(sweep, files.StagedSweep(0, 1, 0, 0))
        self.assertEqual(os.listdir(self.root), [])
        self.assertFalse(StagedDeletion.objects.exists())

    def test_a_file_whose_path_is_taken_again_is_restored_next_to_it(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path
        self._killed_after_staging(photo)
        [aside] = staged_files(path)
        shutil.copyfile(aside, path)
        expire_the_leases()

        sweep = files.sweep_staged_deletions()

        self.assertEqual(sweep, files.StagedSweep(1, 0, 0, 0))
        self.assertFalse(os.path.exists(aside))
        self.assertTrue(os.path.exists(path))
        self.assertTrue(os.path.exists(os.path.join(self.root, "IMG_1 (restored).png")))
        self.assertFalse(StagedDeletion.objects.exists())

    def test_a_scan_never_indexes_a_staged_file(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path
        self._killed_after_staging(photo)
        [aside] = staged_files(path)

        found: list[str] = []
        walk_directory(self.root, found)

        self.assertEqual(found, [])
        self.assertFalse(is_valid_media(aside, self.user))
        with self.assertRaises(StagedForDeletionError):
            get_or_create_file(aside, self.user)

    def test_a_scan_after_a_killed_delete_and_a_restore_keeps_the_file(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path
        self._killed_after_staging(photo)
        [aside] = staged_files(path)
        restore_photos(Photo.objects.filter(pk=photo.pk))

        with contextlib.suppress(StagedForDeletionError):
            get_or_create_file(aside, self.user)
        expire_the_leases()
        files.sweep_staged_deletions()

        main_file = Photo.objects.get(pk=photo.pk).main_file
        self.assertTrue(os.path.exists(main_file.path))

    def test_a_staged_file_a_copy_took_over_is_kept(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path
        self._killed_after_staging(photo)
        [aside] = staged_files(path)
        File.objects.get(path=path).take_over_copy(aside)
        expire_the_leases()

        sweep = files.sweep_staged_deletions()

        self.assertEqual(sweep, files.StagedSweep(0, 0, 1, 0))
        self.assertTrue(os.path.exists(aside))
        self.assertTrue(File.objects.filter(path=aside).exists())
        self.assertFalse(StagedDeletion.objects.exists())

    def test_a_staged_file_indexed_as_new_after_the_commit_is_kept(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path
        file_hash = photo.main_file.pk
        self.assertTrue(files.remove_photo(photo))
        [aside] = staged_files(path)
        create_test_file(aside, self.user, hash_value=file_hash)
        expire_the_leases()

        sweep = files.sweep_staged_deletions()

        self.assertEqual(sweep, files.StagedSweep(0, 0, 1, 0))
        self.assertTrue(os.path.exists(aside))

    def test_a_staged_file_whose_delete_failed_is_deleted_by_the_sweep(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path

        with (
            mock.patch.object(files.os, "remove", side_effect=PermissionError),
            self.captureOnCommitCallbacks(execute=True),
        ):
            self.assertTrue(files.remove_photo(photo))
        [aside] = staged_files(path)
        self.assertEqual(StagedDeletion.objects.count(), 1)
        found: list[str] = []
        walk_directory(self.root, found)
        self.assertEqual(found, [])
        expire_the_leases()

        sweep = files.sweep_staged_deletions()

        self.assertEqual(sweep, files.StagedSweep(0, 1, 0, 0))
        self.assertEqual(os.listdir(self.root), [])
        self.assertFalse(StagedDeletion.objects.exists())

    def test_a_deleted_file_with_an_exact_copy_elsewhere_stays_deleted(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path
        file_hash = photo.main_file.pk
        self.assertTrue(files.remove_photo(photo))
        [aside] = staged_files(path)
        with open(aside, "rb") as staged:
            content = staged.read()
        os.makedirs(os.path.join(self.root, "copy"))
        copy = create_test_file(
            os.path.join(self.root, "copy", "IMG_1.png"), self.user, content=content
        )
        self.assertEqual(copy.pk, file_hash)
        expire_the_leases()

        sweep = files.sweep_staged_deletions()

        self.assertEqual(sweep, files.StagedSweep(0, 1, 0, 0))
        self.assertFalse(os.path.exists(path))
        self.assertFalse(os.path.exists(aside))
        self.assertTrue(os.path.exists(copy.path))

    def test_a_deleted_file_whose_copies_are_all_gone_is_restored(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path
        file_hash = photo.main_file.pk
        self.assertTrue(files.remove_photo(photo))
        create_test_file(
            os.path.join(self.root, "gone", "IMG_1.png"),
            hash_value=file_hash,
            missing=True,
        )
        expire_the_leases()

        sweep = files.sweep_staged_deletions()

        self.assertEqual(sweep, files.StagedSweep(1, 0, 0, 0))
        self.assertTrue(os.path.exists(path))

    def test_a_restore_name_a_missing_file_holds_is_skipped(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path
        self._killed_after_staging(photo)
        [aside] = staged_files(path)
        shutil.copyfile(aside, path)
        create_test_file(
            os.path.join(self.root, "IMG_1 (restored).png"), self.user, missing=True
        )
        expire_the_leases()

        sweep = files.sweep_staged_deletions()

        self.assertEqual(sweep, files.StagedSweep(1, 0, 0, 0))
        self.assertFalse(
            os.path.exists(os.path.join(self.root, "IMG_1 (restored).png"))
        )
        self.assertTrue(
            os.path.exists(os.path.join(self.root, "IMG_1 (restored 2).png"))
        )

    def test_putting_back_never_overwrites_a_file_at_the_path(self):
        path = os.path.join(self.root, "IMG_2.png")
        aside = f"{path}.{'b' * 32}.librephotos-deleting"
        with open(aside, "wb") as staged:
            staged.write(b"staged")
        with open(path, "wb") as newer:
            newer.write(b"newer")

        files._put_back([(path, aside)])

        with open(path, "rb") as kept:
            self.assertEqual(kept.read(), b"newer")
        self.assertTrue(os.path.exists(aside))

    def test_a_staged_file_that_cannot_be_put_back_keeps_its_row(self):
        photo = self._trashed_photo_on_disk()
        self._killed_after_staging(photo)
        expire_the_leases()

        with mock.patch.object(files.os, "replace", side_effect=PermissionError):
            sweep = files.sweep_staged_deletions()

        self.assertEqual(sweep, files.StagedSweep(0, 0, 0, 1))
        self.assertEqual(StagedDeletion.objects.count(), 1)

    def test_a_committed_removal_leaves_no_journal(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path

        with self.captureOnCommitCallbacks(execute=True):
            self.assertTrue(files.remove_photo(photo))

        self.assertEqual(os.listdir(self.root), [])
        self.assertFalse(StagedDeletion.objects.exists())
        self.assertFalse(File.objects.filter(path=path).exists())

    def test_a_rolled_back_removal_leaves_no_journal(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path

        with mock.patch.object(files.os, "replace", side_effect=PermissionError):
            with self.assertRaises(PermissionError):
                files.remove_photo(photo)

        self.assertTrue(os.path.exists(path))
        self.assertFalse(StagedDeletion.objects.exists())
        photo.refresh_from_db()
        self.assertFalse(photo.removed)

    def test_a_photo_no_longer_in_the_trash_leaves_no_journal(self):
        photo = self._trashed_photo_on_disk()
        restore_photos(Photo.objects.filter(pk=photo.pk))

        self.assertFalse(files.remove_photo(Photo.objects.get(pk=photo.pk)))

        self.assertFalse(StagedDeletion.objects.exists())

    def test_a_removal_whose_journal_a_sweep_settled_stops_before_renaming(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path
        real_journal = files._journal_staging

        def journal_then_sweep(photo, token):
            journal = real_journal(photo, token)
            expire_the_leases()
            files.sweep_staged_deletions()
            return journal

        with mock.patch.object(files, "_journal_staging", journal_then_sweep):
            with self.assertRaises(files.StagingNotJournaledError):
                files.remove_photo(photo)

        self.assertTrue(os.path.exists(path))
        self.assertEqual(staged_files(path), [])
        photo.refresh_from_db()
        self.assertFalse(photo.removed)

    def test_a_file_that_joined_the_photo_after_the_journal_stops_the_removal(self):
        photo = self._trashed_photo_on_disk()
        path = photo.main_file.path
        late = create_test_file(
            os.path.join(self.root, "IMG_1.xmp"), self.user, on_disk=True
        )
        real_journal = files._journal_staging

        def journal_then_link(photo, token):
            journal = real_journal(photo, token)
            photo.files.add(late)
            return journal

        with mock.patch.object(files, "_journal_staging", journal_then_link):
            with self.assertRaises(files.StagingNotJournaledError):
                files.remove_photo(photo)

        self.assertTrue(os.path.exists(path))
        self.assertTrue(os.path.exists(late.path))
        self.assertFalse(StagedDeletion.objects.exists())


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

        self.assertEqual(
            list(dict.fromkeys(locked)),
            [StagedDeletion, Photo, PhotoStack, Duplicate, File],
        )
