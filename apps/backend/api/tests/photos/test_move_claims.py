import errno
import os
import stat
import unittest
import uuid
from collections.abc import Callable
from datetime import timedelta
from unittest.mock import patch

from django.utils import timezone
from rest_framework.test import APIClient

from api.jobs.store import func_path
from api.metadata.file_claim import FILE_READ_LEASE, claim_file, release_file
from api.models import (
    File,
    LongRunningJob,
    PendingMove,
    PendingMoveFile,
    Photo,
    QueuedTask,
)
from api.photos import files, moves, no_replace, pending_moves, renames
from api.photos.files import (
    FileBusyError,
    MoveOutcome,
    move_photo_files,
    rename_photo_files,
)
from api.photos.move_sweep import finish_pending_moves
from api.photos.no_replace import (
    NotHeldError,
    cannot_link,
    move_without_replacing,
    place,
)
from api.tests.photos.move_fixtures import LibraryTestCase
from api.tests.queue_recorder import recording_queue
from api.tests.utils import create_test_job

REAL_LINK = os.link
OLD_MTIME_NS = 1_500_000_000_000_000_000


class KilledError(BaseException):
    pass


def _link_within_a_folder(source: str, dest: str) -> None:
    if os.path.dirname(source) != os.path.dirname(dest):
        raise OSError(errno.EXDEV, "Invalid cross-device link")
    REAL_LINK(source, dest)


def _expire_pending_moves() -> None:
    PendingMove.objects.update(held_until=timezone.now() - timedelta(seconds=1))


def _writer(photo: Photo) -> uuid.UUID | None:
    return Photo.objects.values_list("file_writer", flat=True).get(pk=photo.pk)


class MoveTakesTheFileClaim(LibraryTestCase):
    def test_a_move_waits_for_a_writer_holding_the_claim(self) -> None:
        photo = self.photo()
        self.assertTrue(claim_file(photo, uuid.uuid4(), FILE_READ_LEASE))

        with self.assertRaises(FileBusyError) as busy:
            move_photo_files(Photo.objects.get(pk=photo.pk), self.target, "skip")

        self.assertGreater(busy.exception.until, timezone.now())
        self.assertEqual(["IMG_1.jpg"], os.listdir(self.source))
        self.assertFalse(PendingMove.objects.exists())

    def test_a_rename_waits_for_a_writer_holding_the_claim(self) -> None:
        photo = self.photo()
        self.assertTrue(claim_file(photo, uuid.uuid4(), FILE_READ_LEASE))

        with self.assertRaises(FileBusyError):
            rename_photo_files(Photo.objects.get(pk=photo.pk), "IMG_2")

        self.assertEqual(["IMG_1.jpg"], os.listdir(self.source))

    def test_no_writer_claims_the_file_while_it_moves(self) -> None:
        photo = self.photo()
        real_move = files.move_without_replacing
        claims: list[bool] = []

        def write_meanwhile(
            source: str,
            dest: str,
            staging: str | None = None,
            held: Callable[[], bool] | None = None,
            noted: no_replace.Noted | None = None,
        ) -> None:
            claims.append(
                claim_file(
                    Photo.objects.get(pk=photo.pk), uuid.uuid4(), FILE_READ_LEASE
                )
            )
            real_move(source, dest, staging, held, noted)

        with patch.object(files, "move_without_replacing", write_meanwhile):
            self.assertIs(
                MoveOutcome.MOVED, move_photo_files(photo, self.target, "skip")
            )

        self.assertEqual([False], claims)
        self.assertIsNone(_writer(photo))

    def test_a_writer_loaded_before_the_move_writes_at_the_new_path(self) -> None:
        photo = self.photo()
        loaded_before = Photo.objects.select_related("main_file").get(pk=photo.pk)

        move_photo_files(Photo.objects.get(pk=photo.pk), self.target, "skip")

        self.assertTrue(claim_file(loaded_before, uuid.uuid4(), FILE_READ_LEASE))
        assert loaded_before.main_file is not None
        self.assertEqual(
            os.path.join(self.target, "IMG_1.jpg"), loaded_before.main_file.path
        )

    def test_a_clean_failure_releases_the_claim(self) -> None:
        photo = self.photo()
        with patch.object(
            files, "record_new_paths", side_effect=RuntimeError("database gone")
        ):
            with self.assertRaises(files.MoveError):
                move_photo_files(photo, self.target, "skip")
        self.assertIsNone(_writer(photo))

    def test_a_killed_move_keeps_the_claim_until_the_sweep_settles_it(self) -> None:
        raw = self.file(self.source, "IMG_1.CR2", File.RAW_FILE)
        photo = self.photo(variants=(raw,))
        real_move = files.move_without_replacing
        calls: list[str] = []

        def killed_second(
            source: str,
            dest: str,
            staging: str | None = None,
            held: Callable[[], bool] | None = None,
            noted: no_replace.Noted | None = None,
        ) -> None:
            calls.append(source)
            if len(calls) == 2:
                raise KilledError
            real_move(source, dest, staging, held, noted)

        with patch.object(files, "move_without_replacing", killed_second):
            with self.assertRaises(KilledError):
                move_photo_files(photo, self.target, "skip")

        holder = PendingMove.objects.get().holder
        self.assertEqual(holder, _writer(photo))
        self.assertFalse(claim_file(photo, uuid.uuid4(), FILE_READ_LEASE))

        _expire_pending_moves()
        self.assertEqual(1, finish_pending_moves())
        self.assertIsNone(_writer(photo))

    def test_the_sweep_waits_for_a_writer_holding_the_claim(self) -> None:
        photo = self.photo()
        with patch.object(files, "_carry_out", side_effect=KilledError):
            with self.assertRaises(KilledError):
                move_photo_files(photo, self.target, "skip")
        _expire_pending_moves()
        writer = uuid.uuid4()
        Photo.objects.filter(pk=photo.pk).update(
            file_writer=writer, file_writer_until=timezone.now() + FILE_READ_LEASE
        )

        self.assertEqual(0, finish_pending_moves())
        self.assertTrue(PendingMove.objects.exists())
        self.assertEqual(writer, _writer(photo))

        release_file(photo, writer)
        self.assertEqual(1, finish_pending_moves())
        self.assertFalse(PendingMove.objects.exists())

    def test_a_name_another_move_took_after_the_plan_gets_a_free_name(self) -> None:
        photo = self.photo()
        other = self.photo("IMG_9.jpg")
        taken = os.path.join(self.target, "IMG_1.jpg")
        pending_moves.begin(other, {other.main_file.path: taken}, (), uuid.uuid4())
        real = pending_moves.is_destination
        asked: list[str] = []

        def missed_once(path: str) -> bool:
            asked.append(path)
            return False if len(asked) == 1 else real(path)

        with patch.object(pending_moves, "is_destination", side_effect=missed_once):
            self.assertIs(
                MoveOutcome.MOVED, move_photo_files(photo, self.target, "rename")
            )

        self.assertEqual(["IMG_1 (1).jpg"], os.listdir(self.target))


class BusyPhotosAreRequeued(LibraryTestCase):
    def setUp(self) -> None:
        super().setUp()
        queue = recording_queue()
        queue.start()
        self.addCleanup(queue.stop)

    def queued(self, func: Callable[..., object]) -> list[QueuedTask]:
        return list(QueuedTask.objects.filter(func=func_path(func)))

    def test_the_move_job_requeues_a_busy_photo_for_the_end_of_the_claim(
        self,
    ) -> None:
        photo = self.photo()
        claim_file(photo, uuid.uuid4(), FILE_READ_LEASE)
        until = Photo.objects.get(pk=photo.pk).file_writer_until
        job = create_test_job(self.user, LongRunningJob.JOB_MOVE_PHOTOS)

        moves.move_photos_job(self.user, [photo.pk], self.target, "skip", job.job_id)

        job.refresh_from_db()
        self.assertTrue(job.finished)
        self.assertEqual(0, job.result["moved"])
        self.assertEqual(1, job.result["busy"])
        [retry] = self.queued(moves.start_busy_moves)
        self.assertEqual(until, retry.run_after)

        Photo.objects.update(file_writer=None, file_writer_until=None)
        moves.start_busy_moves(self.user, [photo.pk], self.target, "skip")
        self.assertEqual(1, len(self.queued(moves.move_photos_job)))

    def test_busy_moves_of_one_photo_to_two_folders_both_wait(self) -> None:
        photo = self.photo()
        until = timezone.now() + FILE_READ_LEASE
        other = self.folder("c")

        moves.requeue_busy_moves(self.user, {photo.pk: until}, self.target, "skip")
        moves.requeue_busy_moves(self.user, {photo.pk: until}, other, "skip")
        moves.requeue_busy_moves(self.user, {photo.pk: until}, other, "skip")

        self.assertEqual(2, len(self.queued(moves.start_busy_moves)))

    def test_a_retry_that_finds_a_move_running_waits_a_minute(self) -> None:
        photo = self.photo()
        create_test_job(self.user, LongRunningJob.JOB_MOVE_PHOTOS)

        moves.start_busy_moves(self.user, [photo.pk], self.target, "skip")

        self.assertEqual([], self.queued(moves.move_photos_job))
        [retry] = self.queued(moves.start_busy_moves)
        self.assertGreater(retry.run_after, timezone.now() + timedelta(seconds=30))

    def test_the_rename_job_requeues_a_busy_photo(self) -> None:
        photo = self.photo()
        claim_file(photo, uuid.uuid4(), FILE_READ_LEASE)
        job = create_test_job(self.user, LongRunningJob.JOB_RENAME_PHOTOS)

        renames.rename_photos_job(self.user, [photo.pk], "IMG_2", job.job_id)

        self.assertEqual(1, len(self.queued(renames.start_busy_renames)))

    def test_a_request_with_a_busy_photo_is_a_409(self) -> None:
        photo = self.photo()
        claim_file(photo, uuid.uuid4(), FILE_READ_LEASE)
        client = APIClient()
        client.force_authenticate(user=self.user)

        moved = client.post(
            "/api/photos/move/",
            {"image_hashes": [photo.image_hash], "target_folder": self.target},
            format="json",
        )
        renamed = client.post(
            "/api/photos/rename/",
            {"image_hashes": [photo.image_hash], "pattern": "{year}"},
            format="json",
        )

        self.assertEqual(409, moved.status_code, moved.content[:300])
        self.assertEqual(409, renamed.status_code, renamed.content[:300])
        self.assertIn("file_busy", moved.content.decode())
        self.assertIn("file_busy", renamed.content.decode())
        self.assertEqual(["IMG_1.jpg"], os.listdir(self.source))


class GonePhotosStay(LibraryTestCase):
    def test_a_photo_in_the_trash_is_refused(self) -> None:
        photo = self.photo()
        Photo.objects.filter(pk=photo.pk).update(in_trashcan=True)
        trashed = Photo.objects.get(pk=photo.pk)

        self.assertEqual(moves.REFUSED_IN_TRASH, moves.refusal(trashed))
        plan = moves.MovePlan({self.target: [trashed]})
        self.assertEqual({moves.REFUSED_IN_TRASH: 1}, moves.preview_move(plan).refused)
        self.assertEqual(1, moves.move_photos(plan, "skip").refused)
        self.assertEqual(["IMG_1.jpg"], os.listdir(self.source))

    def test_a_photo_trashed_after_the_check_is_refused_under_the_claim(self) -> None:
        photo = self.photo()
        loaded = Photo.objects.select_related("main_file").get(pk=photo.pk)
        self.assertIsNone(moves.refusal(loaded))
        Photo.objects.filter(pk=photo.pk).update(in_trashcan=True)

        with self.assertRaises(files.MoveRefusedError):
            move_photo_files(loaded, self.target, "skip")

        self.assertEqual(["IMG_1.jpg"], os.listdir(self.source))
        self.assertIsNone(_writer(photo))

    def test_a_photo_removed_after_the_check_is_counted_not_raised(self) -> None:
        photo = self.photo()
        loaded = Photo.objects.select_related("main_file").get(pk=photo.pk)
        Photo.objects.filter(pk=photo.pk).update(
            in_trashcan=True, removed=True, main_file=None
        )

        moved = moves.move_photos(moves.MovePlan({self.target: [loaded]}), "skip")
        renamed = renames.rename_photos([loaded], "IMG_2")

        self.assertEqual((1, 0), (moved.refused, moved.failed))
        self.assertEqual((1, 0), (renamed.refused, renamed.failed))
        self.assertEqual(["IMG_1.jpg"], os.listdir(self.source))


class CopyAcrossDevices(LibraryTestCase):
    def test_a_cross_device_move_keeps_the_modification_time(self) -> None:
        source = self.write(os.path.join(self.source, "a.jpg"), b"a")
        os.utime(source, ns=(OLD_MTIME_NS, OLD_MTIME_NS))
        dest = os.path.join(self.target, "a.jpg")

        with patch.object(no_replace.os, "link", side_effect=_link_within_a_folder):
            move_without_replacing(source, dest, os.path.join(self.target, ".m.part"))

        self.assertEqual(OLD_MTIME_NS, os.stat(dest).st_mtime_ns)

    @unittest.skipIf(os.name == "nt", "Windows has no permission bits")
    def test_a_cross_device_move_keeps_the_permissions(self) -> None:
        source = self.write(os.path.join(self.source, "a.jpg"), b"a")
        os.chmod(source, 0o640)
        dest = os.path.join(self.target, "a.jpg")

        with patch.object(no_replace.os, "link", side_effect=_link_within_a_folder):
            move_without_replacing(source, dest, os.path.join(self.target, ".m.part"))

        self.assertEqual(0o640, stat.S_IMODE(os.stat(dest).st_mode))

    def test_a_read_only_file_moves_and_stays_read_only(self) -> None:
        source = self.write(os.path.join(self.source, "a.jpg"), b"a")
        os.chmod(source, stat.S_IREAD)
        dest = os.path.join(self.target, "a.jpg")
        self.addCleanup(lambda: os.path.exists(dest) and os.chmod(dest, stat.S_IWRITE))

        move_without_replacing(source, dest)

        self.assertFalse(os.path.lexists(source))
        self.assertEqual(b"a", open(dest, "rb").read())
        self.assertFalse(os.stat(dest).st_mode & stat.S_IWRITE)

    @unittest.skipIf(os.name != "nt", "only Windows refuses to unlink an open file")
    def test_a_read_only_file_held_open_keeps_one_name(self) -> None:
        source = self.write(os.path.join(self.source, "a.jpg"), b"a")
        os.chmod(source, stat.S_IREAD)
        self.addCleanup(lambda: os.chmod(source, stat.S_IWRITE))
        dest = os.path.join(self.target, "a.jpg")

        with open(source, "rb"):
            with self.assertRaises(PermissionError):
                move_without_replacing(source, dest)

        self.assertFalse(os.path.lexists(dest))
        self.assertFalse(os.stat(source).st_mode & stat.S_IWRITE)

    def test_a_long_copy_renews_the_lease_and_stops_when_it_is_lost(self) -> None:
        source = self.write(os.path.join(self.source, "a.jpg"), b"abcdefghijkl")
        dest = os.path.join(self.target, "a.jpg")
        staging = os.path.join(self.target, ".m.part")
        renewals = iter([True, True, False])

        with (
            patch.object(no_replace, "COPY_CHUNK", 4),
            patch.object(no_replace.os, "link", side_effect=_link_within_a_folder),
        ):
            with self.assertRaises(NotHeldError):
                move_without_replacing(source, dest, staging, lambda: next(renewals))

        self.assertEqual([], os.listdir(self.target))
        self.assertEqual(b"abcdefghijkl", open(source, "rb").read())

    def test_the_staged_copy_stays_when_it_is_the_only_copy(self) -> None:
        source = self.write(os.path.join(self.source, "a.jpg"), b"a")
        dest = os.path.join(self.target, "a.jpg")
        staging = os.path.join(self.target, ".m.part")
        calls: list[str] = []

        def source_gone_then_refused(
            first: str, second: str, noted: no_replace.Noted | None = None
        ) -> bool:
            calls.append(first)
            if len(calls) == 1:
                raise OSError(errno.EXDEV, "Invalid cross-device link")
            os.remove(source)
            raise PermissionError(errno.EACCES, "Permission denied")

        with patch.object(no_replace, "place", side_effect=source_gone_then_refused):
            with self.assertRaises(PermissionError):
                move_without_replacing(source, dest, staging)

        self.assertEqual(b"a", open(staging, "rb").read())

    def test_the_target_folder_is_synced_before_the_source_goes(self) -> None:
        source = self.write(os.path.join(self.source, "a.jpg"), b"a")
        dest = os.path.join(self.target, "a.jpg")
        steps: list[str] = []
        real_unlink = os.unlink

        def unlink(path: str) -> None:
            steps.append("unlink")
            real_unlink(path)

        with (
            patch.object(no_replace, "sync_folder", side_effect=steps.append),
            patch.object(no_replace.os, "unlink", side_effect=unlink),
        ):
            move_without_replacing(source, dest)

        self.assertEqual([self.target, "unlink"], steps)


class PlaceholderLeftByAKill(LibraryTestCase):
    def kill_without_hard_links(self, photo: Photo) -> None:
        no_links = PermissionError(errno.EPERM, "Operation not permitted")
        with (
            patch.object(no_replace.os, "link", side_effect=no_links),
            patch.object(no_replace.os, "replace", side_effect=KilledError),
        ):
            with self.assertRaises(KilledError):
                move_photo_files(photo, self.target, "skip")

    def kill_before_the_first_file(self, photo: Photo) -> None:
        with patch.object(files, "move_without_replacing", side_effect=KilledError):
            with self.assertRaises(KilledError):
                move_photo_files(photo, self.target, "skip")

    def test_the_sweep_moves_over_its_own_recorded_placeholder(self) -> None:
        photo = self.photo()
        source = photo.main_file.path
        content = open(source, "rb").read()
        dest = os.path.join(self.target, "IMG_1.jpg")
        self.kill_without_hard_links(photo)
        self.assertEqual(0, os.path.getsize(dest))
        self.assertIsNotNone(PendingMoveFile.objects.get().placeholder)
        _expire_pending_moves()

        self.assertEqual(1, finish_pending_moves())

        self.assertEqual([], os.listdir(self.source))
        self.assertEqual(content, open(dest, "rb").read())
        self.assertEqual(dest, File.objects.get(pk=photo.main_file.pk).path)

    def test_a_foreign_empty_file_at_the_target_survives(self) -> None:
        photo = self.photo()
        dest = os.path.join(self.target, "IMG_1.jpg")
        self.kill_before_the_first_file(photo)
        open(dest, "wb").close()
        _expire_pending_moves()

        finish_pending_moves()

        self.assertTrue(os.path.exists(dest))
        self.assertEqual(0, os.path.getsize(dest))
        self.assertEqual(["IMG_1.jpg"], os.listdir(self.source))
        self.assertFalse(PendingMove.objects.exists())

    def test_an_empty_file_that_replaced_our_placeholder_survives(self) -> None:
        photo = self.photo()
        dest = os.path.join(self.target, "IMG_1.jpg")
        self.kill_without_hard_links(photo)
        os.remove(dest)
        open(dest, "wb").close()
        os.utime(dest, ns=(OLD_MTIME_NS, OLD_MTIME_NS))
        _expire_pending_moves()

        finish_pending_moves()

        self.assertTrue(os.path.exists(dest))
        self.assertEqual(["IMG_1.jpg"], os.listdir(self.source))

    def test_a_foreign_file_with_bytes_still_blocks(self) -> None:
        photo = self.photo()
        source = photo.main_file.path
        dest = self.write(os.path.join(self.target, "IMG_1.jpg"), b"foreign")
        pending_moves.begin(photo, {source: dest}, (), uuid.uuid4())
        _expire_pending_moves()

        finish_pending_moves()

        self.assertEqual(b"foreign", open(dest, "rb").read())
        self.assertEqual(["IMG_1.jpg"], os.listdir(self.source))


class VanishedSource(LibraryTestCase):
    def test_a_vanished_source_leaves_nothing_at_the_target(self) -> None:
        dest = os.path.join(self.target, "a.jpg")
        with self.assertRaises(FileNotFoundError):
            place(os.path.join(self.source, "gone.jpg"), dest)
        self.assertFalse(os.path.lexists(dest))

    def test_a_source_gone_after_a_refused_link_leaves_no_placeholder(self) -> None:
        source = self.write(os.path.join(self.source, "a.jpg"), b"a")
        dest = os.path.join(self.target, "a.jpg")

        def gone_then_no_links(first: str, second: str) -> None:
            os.remove(source)
            raise PermissionError(errno.EPERM, "Operation not permitted")

        with patch.object(no_replace.os, "link", side_effect=gone_then_no_links):
            with self.assertRaises(FileNotFoundError):
                move_without_replacing(source, dest)

        self.assertFalse(os.path.lexists(dest))

    def test_only_a_refused_link_falls_back_to_the_placeholder(self) -> None:
        self.assertTrue(cannot_link(PermissionError(errno.EPERM, "no")))
        self.assertTrue(cannot_link(OSError(errno.EMLINK, "too many links")))
        self.assertTrue(cannot_link(OSError(errno.EOPNOTSUPP, "not supported")))
        self.assertFalse(cannot_link(FileNotFoundError(errno.ENOENT, "gone")))
        self.assertFalse(cannot_link(OSError(errno.EXDEV, "other device")))
        self.assertFalse(cannot_link(OSError(errno.EIO, "disk error")))
