import errno
import hashlib
import os
import uuid
from collections.abc import Callable
from datetime import timedelta
from io import StringIO
from unittest.mock import patch

from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone

from api.drf.exceptions import JobAlreadyRunning
from api.jobs.queue import reserve_job
from api.models import (
    File,
    LongRunningJob,
    PendingMove,
    PendingMoveFile,
    Photo,
    TaskSchedule,
)
from api.photos import files, move_sweep, no_replace, pending_moves
from api.photos.files import (
    FileBusyError,
    MoveError,
    MoveOutcome,
    is_taken,
    move_photo_files,
    rename_photo_files,
)
from api.photos.move_sweep import finish_pending_moves
from api.photos.no_replace import move_without_replacing, place
from api.tests.photos.move_fixtures import LibraryTestCase
from api.tests.utils import create_test_job, create_test_user

REAL_LINK = os.link


class KilledError(BaseException):
    pass


def _md5(path: str) -> str:
    with open(path, "rb") as handle:
        return hashlib.md5(handle.read()).hexdigest()


def _contents(root: str) -> set[str]:
    return {
        _md5(os.path.join(folder, name))
        for folder, _, names in os.walk(root)
        for name in names
    }


def _expire_pending_moves() -> None:
    PendingMove.objects.update(held_until=timezone.now() - timedelta(seconds=1))


def _link_within_a_folder(source: str, dest: str) -> None:
    if os.path.dirname(source) != os.path.dirname(dest):
        raise OSError(errno.EXDEV, "Invalid cross-device link")
    REAL_LINK(source, dest)


def _killed_at(call: int) -> Callable[..., None]:
    real_move = files.move_without_replacing
    calls: list[str] = []

    def move(
        source: str,
        dest: str,
        staging: str | None = None,
        held: Callable[[], bool] | None = None,
        noted: no_replace.Noted | None = None,
    ) -> None:
        calls.append(source)
        if len(calls) == call:
            raise KilledError
        real_move(source, dest, staging, held, noted)

    return move


class MoveAndRenameRefuseEachOther(TestCase):
    def test_a_rename_is_refused_while_a_move_runs(self) -> None:
        user = create_test_user()
        reserve_job(user, LongRunningJob.JOB_MOVE_PHOTOS)
        with self.assertRaises(JobAlreadyRunning):
            reserve_job(user, LongRunningJob.JOB_RENAME_PHOTOS)

    def test_a_move_is_refused_while_a_rename_runs(self) -> None:
        user = create_test_user()
        reserve_job(user, LongRunningJob.JOB_RENAME_PHOTOS)
        with self.assertRaises(JobAlreadyRunning):
            reserve_job(user, LongRunningJob.JOB_MOVE_PHOTOS)


class MoveNeverReplacesAFile(LibraryTestCase):
    def test_a_rename_into_the_target_during_the_move_takes_another_name(
        self,
    ) -> None:
        moving = self.photo("X.jpg", folder=self.source)
        renamed = self.photo("Y.jpg", folder=self.target)
        moving_md5 = _md5(moving.main_file.path)
        renamed_md5 = _md5(renamed.main_file.path)
        real_move = files.move_without_replacing
        renames: list[MoveOutcome] = []

        def rename_first(
            source: str,
            dest: str,
            staging: str | None = None,
            held: Callable[[], bool] | None = None,
            noted: no_replace.Noted | None = None,
        ) -> None:
            if not renames:
                renames.append(MoveOutcome.UNCHANGED)
                renames[0] = rename_photo_files(Photo.objects.get(pk=renamed.pk), "X")
            real_move(source, dest, staging, held, noted)

        with patch.object(files, "move_without_replacing", rename_first):
            self.assertIs(
                MoveOutcome.MOVED,
                move_photo_files(Photo.objects.get(pk=moving.pk), self.target, "skip"),
            )

        self.assertEqual([MoveOutcome.MOVED], renames)
        moving.refresh_from_db()
        renamed.refresh_from_db()
        self.assertEqual(os.path.join(self.target, "X.jpg"), moving.main_file.path)
        self.assertEqual(os.path.join(self.target, "X (1).jpg"), renamed.main_file.path)
        self.assertEqual(moving_md5, _md5(moving.main_file.path))
        self.assertEqual(renamed_md5, _md5(renamed.main_file.path))

    def test_a_file_written_into_the_target_after_the_check_keeps_its_bytes(
        self,
    ) -> None:
        moving = self.photo("X.jpg", folder=self.source)
        moving_md5 = _md5(moving.main_file.path)
        destination = os.path.join(self.target, "X.jpg")
        real_check = files._on_disk_or_recorded
        checks: list[bool] = []

        def check_then_write(path: str) -> bool:
            taken = real_check(path)
            if files.path_key(path) == files.path_key(destination):
                checks.append(taken)
                if len(checks) == 2:
                    self.write(destination, b"written by another app")
            return taken

        with patch.object(files, "_on_disk_or_recorded", check_then_write):
            with self.assertRaisesMessage(MoveError, "a file appeared"):
                move_photo_files(Photo.objects.get(pk=moving.pk), self.target, "skip")

        self.assertEqual([False, False], checks)
        self.assertEqual(b"written by another app", open(destination, "rb").read())
        moving.refresh_from_db()
        self.assertEqual(moving_md5, _md5(moving.main_file.path))
        self.assertFalse(PendingMove.objects.exists())

    def test_a_name_a_pending_move_holds_is_taken(self) -> None:
        photo = self.photo()
        dest = os.path.join(self.target, "IMG_1.jpg")
        pending_moves.begin(photo, {photo.main_file.path: dest}, (), uuid.uuid4())
        self.assertTrue(is_taken(dest))
        self.assertFalse(os.path.lexists(dest))

    def test_a_cross_device_move_copies_and_then_removes_the_source(self) -> None:
        raw = self.file(self.source, "IMG_1.CR2", File.RAW_FILE)
        photo = self.photo(variants=(raw,))
        before = _contents(self.root)

        with patch("api.photos.no_replace.os.link", side_effect=_link_within_a_folder):
            self.assertIs(
                MoveOutcome.MOVED, move_photo_files(photo, self.target, "skip")
            )

        self.assertEqual([], os.listdir(self.source))
        self.assertCountEqual(["IMG_1.jpg", "IMG_1.CR2"], os.listdir(self.target))
        self.assertEqual(before, _contents(self.root))
        self.assertFalse(PendingMove.objects.exists())


class MoveWithoutReplacing(LibraryTestCase):
    def test_a_taken_destination_is_refused(self) -> None:
        source = self.write(os.path.join(self.source, "a.jpg"), b"a")
        dest = self.write(os.path.join(self.target, "a.jpg"), b"b")
        with self.assertRaises(FileExistsError):
            move_without_replacing(source, dest)
        self.assertEqual(b"b", open(dest, "rb").read())
        self.assertTrue(os.path.exists(source))

    def test_without_hard_links_the_name_is_reserved_first(self) -> None:
        source = self.write(os.path.join(self.source, "a.jpg"), b"a")
        free = os.path.join(self.target, "free.jpg")
        taken = self.write(os.path.join(self.target, "taken.jpg"), b"b")
        no_links = PermissionError(errno.EPERM, "Operation not permitted")
        with patch("api.photos.no_replace.os.link", side_effect=no_links):
            with self.assertRaises(FileExistsError):
                move_without_replacing(source, taken)
            move_without_replacing(source, free)
        self.assertEqual(b"b", open(taken, "rb").read())
        self.assertEqual(b"a", open(free, "rb").read())
        self.assertFalse(os.path.exists(source))

    def test_a_cross_device_move_needs_a_staging_name(self) -> None:
        source = self.write(os.path.join(self.source, "a.jpg"), b"a")
        dest = os.path.join(self.target, "a.jpg")
        staging = os.path.join(self.target, ".move-a.part")
        with patch("api.photos.no_replace.os.link", side_effect=_link_within_a_folder):
            with self.assertRaises(OSError):
                move_without_replacing(source, dest)
            self.assertFalse(os.path.lexists(dest))
            move_without_replacing(source, dest, staging)
        self.assertEqual(b"a", open(dest, "rb").read())
        self.assertFalse(os.path.lexists(source))
        self.assertFalse(os.path.lexists(staging))

    def test_a_failed_unlink_after_the_link_keeps_the_only_copy(self) -> None:
        source = self.write(os.path.join(self.source, "a.jpg"), b"a")
        dest = os.path.join(self.target, "a.jpg")
        with patch(
            "api.photos.no_replace.os.unlink", side_effect=PermissionError("in use")
        ):
            with self.assertRaises(PermissionError):
                move_without_replacing(source, dest)
        self.assertEqual(b"a", open(source, "rb").read())
        self.assertFalse(os.path.lexists(dest))

    def test_a_refused_rename_keeps_its_error_and_the_source(self) -> None:
        source = self.write(os.path.join(self.source, "a.jpg"), b"a")
        dest = os.path.join(self.target, "a.jpg")
        refused = PermissionError("the reserved name is open elsewhere")
        with (
            patch("api.photos.no_replace.os.link", side_effect=PermissionError),
            patch("api.photos.no_replace.os.replace", side_effect=refused),
            patch("api.photos.no_replace.os.remove", side_effect=PermissionError),
        ):
            with self.assertRaises(PermissionError) as raised:
                place(source, dest)
        self.assertIs(refused, raised.exception)
        self.assertEqual(b"a", open(source, "rb").read())
        self.assertEqual(b"", open(dest, "rb").read())


class KilledMoveIsSettled(LibraryTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.raw = self.file(self.source, "IMG_1.CR2", File.RAW_FILE)
        self.moving = self.photo(variants=(self.raw,))
        self.both = [
            os.path.join(self.target, name) for name in ("IMG_1.CR2", "IMG_1.jpg")
        ]

    def _killed_move(self, call: int = 2) -> None:
        with patch.object(files, "move_without_replacing", _killed_at(call)):
            with self.assertRaises(KilledError):
                move_photo_files(self.moving, self.target, "skip")

    def _paths(self) -> list[str]:
        return sorted(
            Photo.objects.get(pk=self.moving.pk).files.values_list("path", flat=True)
        )

    def test_the_sweep_moves_the_rest_and_records_every_path(self) -> None:
        self._killed_move()
        _expire_pending_moves()

        self.assertEqual(1, finish_pending_moves())

        self.assertEqual([], os.listdir(self.source))
        self.assertCountEqual(["IMG_1.jpg", "IMG_1.CR2"], os.listdir(self.target))
        self.assertEqual(self.both, self._paths())
        self.assertFalse(PendingMove.objects.exists())

    def test_the_sweep_registers_as_a_move_and_waits_for_a_scan(self) -> None:
        self._killed_move()
        _expire_pending_moves()
        scan = create_test_job(self.user, LongRunningJob.JOB_SCAN_PHOTOS)

        self.assertEqual(0, finish_pending_moves())
        self.assertTrue(PendingMove.objects.exists())

        scan.complete()
        self.assertEqual(1, finish_pending_moves())
        move = LongRunningJob.objects.get(job_type=LongRunningJob.JOB_MOVE_PHOTOS)
        self.assertTrue(move.finished)
        self.assertFalse(move.failed)

    def test_a_move_still_held_is_left_alone(self) -> None:
        self._killed_move()
        self.assertEqual(0, finish_pending_moves())
        self.assertEqual(1, len(os.listdir(self.source)))
        self.assertTrue(PendingMove.objects.exists())

    def test_the_startup_sweep_takes_over_a_move_of_this_host(self) -> None:
        self._killed_move()
        self.assertEqual(1, finish_pending_moves(at_start=True))
        self.assertEqual(self.both, self._paths())

    def test_the_startup_sweep_leaves_a_live_move_of_another_host(self) -> None:
        self._killed_move()
        PendingMove.objects.update(holder_host="elsewhere")
        self.assertEqual(0, finish_pending_moves(at_start=True))
        self.assertTrue(PendingMove.objects.exists())

    def test_a_photo_with_a_pending_move_does_not_move_again(self) -> None:
        self._killed_move()
        with self.assertRaises(FileBusyError):
            move_photo_files(
                Photo.objects.get(pk=self.moving.pk), self.folder("c"), "skip"
            )
        Photo.objects.update(file_writer=None, file_writer_until=None)
        with self.assertRaisesMessage(MoveError, "a pending move holds"):
            move_photo_files(
                Photo.objects.get(pk=self.moving.pk), self.folder("c"), "skip"
            )
        self.assertEqual(1, len(os.listdir(self.source)))

    def test_a_library_offline_keeps_the_pending_move(self) -> None:
        self._killed_move()
        for folder in (self.source, self.target):
            for name in os.listdir(folder):
                os.rename(
                    os.path.join(folder, name), os.path.join(self.root, name + ".off")
                )
        _expire_pending_moves()

        self.assertEqual(0, finish_pending_moves())

        self.assertTrue(PendingMove.objects.exists())

    def test_a_kill_between_link_and_unlink_counts_as_landed(self) -> None:
        real_unlink = os.unlink
        unlinks: list[str] = []

        def killed_unlink(path: str) -> None:
            unlinks.append(path)
            if len(unlinks) == 2:
                raise KilledError
            real_unlink(path)

        with patch("api.photos.no_replace.os.unlink", side_effect=killed_unlink):
            with self.assertRaises(KilledError):
                move_photo_files(self.moving, self.target, "skip")
        self.assertEqual(1, len(os.listdir(self.source)))
        self.assertEqual(2, len(os.listdir(self.target)))
        _expire_pending_moves()

        self.assertEqual(1, finish_pending_moves())

        self.assertEqual([], os.listdir(self.source))
        self.assertEqual(self.both, self._paths())

    def test_a_blocked_forward_move_is_rolled_back(self) -> None:
        self._killed_move()
        moved = os.listdir(self.target)
        pending = [name for name in ("IMG_1.CR2", "IMG_1.jpg") if name not in moved][0]
        foreign = self.write(os.path.join(self.target, pending), b"foreign")
        _expire_pending_moves()

        self.assertEqual(1, finish_pending_moves())

        self.assertCountEqual(["IMG_1.jpg", "IMG_1.CR2"], os.listdir(self.source))
        self.assertEqual([pending], os.listdir(self.target))
        self.assertEqual(b"foreign", open(foreign, "rb").read())
        self.assertEqual(
            sorted(os.path.join(self.source, n) for n in ("IMG_1.CR2", "IMG_1.jpg")),
            self._paths(),
        )
        self.assertFalse(PendingMove.objects.exists())

    def test_a_move_that_can_neither_finish_nor_undo_stays_and_fails_a_job(
        self,
    ) -> None:
        self._killed_move()
        self.write(os.path.join(self.target, "IMG_1.jpg"), b"foreign")
        _expire_pending_moves()

        with patch.object(
            move_sweep,
            "move_without_replacing",
            side_effect=PermissionError(13, "Permission denied"),
        ):
            self.assertEqual(0, finish_pending_moves())

        self.assertTrue(PendingMove.objects.exists())
        self.assertEqual(["IMG_1.CR2", "IMG_1.jpg"], sorted(os.listdir(self.target)))
        move = LongRunningJob.objects.get(job_type=LongRunningJob.JOB_MOVE_PHOTOS)
        self.assertTrue(move.failed)

    def test_a_failed_record_keeps_the_pending_move(self) -> None:
        self._killed_move()
        _expire_pending_moves()

        with patch.object(
            move_sweep, "record_new_paths", side_effect=RuntimeError("unique path")
        ):
            self.assertEqual(0, finish_pending_moves())

        self.assertTrue(PendingMove.objects.exists())
        self.assertEqual(2, PendingMoveFile.objects.count())
        _expire_pending_moves()
        self.assertEqual(1, finish_pending_moves())
        self.assertEqual(self.both, self._paths())

    def test_a_pending_move_of_a_deleted_photo_does_not_stop_the_start(self) -> None:
        self._killed_move()
        with patch.object(
            move_sweep, "_sweep_one", side_effect=PendingMove.DoesNotExist
        ):
            self.assertEqual(0, finish_pending_moves(at_start=True))


class LiveMoverPastItsLease(LibraryTestCase):
    def test_a_sweep_between_two_file_moves_stops_the_mover_without_a_move_back(
        self,
    ) -> None:
        raw = self.file(self.source, "IMG_1.CR2", File.RAW_FILE)
        photo = self.photo(variants=(raw,))
        real_move = files.move_without_replacing
        swept: list[int] = []

        def sweep_after_the_first(
            source: str,
            dest: str,
            staging: str | None = None,
            held: Callable[[], bool] | None = None,
            noted: no_replace.Noted | None = None,
        ) -> None:
            real_move(source, dest, staging, held, noted)
            if not swept:
                _expire_pending_moves()
                swept.append(finish_pending_moves())

        with patch.object(files, "move_without_replacing", sweep_after_the_first):
            with self.assertRaisesMessage(MoveError, "sweep took this move over"):
                move_photo_files(photo, self.target, "skip")

        self.assertEqual([1], swept)
        self.assertEqual([], os.listdir(self.source))
        self.assertCountEqual(["IMG_1.jpg", "IMG_1.CR2"], os.listdir(self.target))
        self.assertEqual(
            sorted(os.path.join(self.target, n) for n in ("IMG_1.CR2", "IMG_1.jpg")),
            sorted(Photo.objects.get(pk=photo.pk).files.values_list("path", flat=True)),
        )
        self.assertFalse(PendingMove.objects.exists())

    def test_a_mover_that_lost_its_lease_does_not_move_back(self) -> None:
        raw = self.file(self.source, "IMG_1.CR2", File.RAW_FILE)
        photo = self.photo(variants=(raw,))
        real_move = files.move_without_replacing
        calls: list[str] = []

        def lose_then_fail(
            source: str,
            dest: str,
            staging: str | None = None,
            held: Callable[[], bool] | None = None,
            noted: no_replace.Noted | None = None,
        ) -> None:
            calls.append(source)
            if len(calls) == 2:
                PendingMove.objects.update(holder=uuid.uuid4())
                raise PermissionError(13, "Permission denied")
            real_move(source, dest, staging, held, noted)

        with patch.object(files, "move_without_replacing", lose_then_fail):
            with self.assertRaises(MoveError):
                move_photo_files(photo, self.target, "skip")

        self.assertEqual(2, len(calls))
        self.assertEqual(1, len(os.listdir(self.target)))
        self.assertTrue(PendingMove.objects.exists())

    def test_a_lease_lost_between_link_and_unlink_removes_the_second_name(
        self,
    ) -> None:
        photo = self.photo()
        with patch.object(
            pending_moves.Journal, "renew", autospec=True, side_effect=[True, False]
        ):
            with self.assertRaisesMessage(MoveError, "sweep took this move over"):
                move_photo_files(photo, self.target, "skip")

        self.assertEqual(["IMG_1.jpg"], os.listdir(self.source))
        self.assertEqual([], os.listdir(self.target))
        self.assertTrue(PendingMove.objects.exists())

    def test_a_clean_failure_leaves_no_pending_move(self) -> None:
        photo = self.photo()
        with patch.object(
            files, "record_new_paths", side_effect=RuntimeError("database gone")
        ):
            with self.assertRaises(MoveError):
                move_photo_files(photo, self.target, "skip")
        self.assertEqual(["IMG_1.jpg"], os.listdir(self.source))
        self.assertFalse(PendingMove.objects.exists())


class PendingMoveSweepIsScheduled(TestCase):
    def test_the_cleanup_service_runs_it_hourly(self) -> None:
        call_command("start_job_cleanup_service")
        schedule = TaskSchedule.objects.get(func=move_sweep.PENDING_MOVES_FUNC)
        self.assertEqual(TaskSchedule.HOURLY, schedule.schedule_type)

    def test_every_start_runs_it_for_this_host(self) -> None:
        with patch(
            "api.management.commands.start_upgrade_tasks.finish_pending_moves",
            return_value=2,
        ) as sweep:
            out = StringIO()
            call_command("start_upgrade_tasks", stdout=out)
        sweep.assert_called_once_with(at_start=True)
        self.assertIn("2 interrupted photo moves", out.getvalue())
