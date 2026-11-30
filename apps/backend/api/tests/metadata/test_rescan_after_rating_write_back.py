import uuid
from collections.abc import Callable
from datetime import timedelta
from unittest.mock import patch

from django.db import connection
from django.test import TransactionTestCase
from django.utils import timezone

from api.metadata import edits
from api.metadata.jobs import retry_rating_writes, write_photo_ratings
from api.metadata.photo_writer import FIELD_WRITERS, RATING_WRITE_TRIES
from api.metadata.tags import Tags
from api.metadata.writer import (
    WRITE_BYTES_PER_SECOND,
    WRITE_TIMEOUT_SECONDS,
    MetadataWriteError,
)
from api.models import Photo
from api.models.photo_metadata import PhotoMetadata
from api.models.task_queue import QueuedTask
from api.models.user import User
from api.tests.metadata.test_rescan_merge import FileStandIn, RescanTestCase
from api.tests.queue_recorder import queued_calls, run_queued
from api.tests.utils import create_test_photo, create_test_user

A_LONG_VIDEO = 10 * 1024**3


class FileReadDuring(FileStandIn):
    def __init__(self) -> None:
        super().__init__()
        self.during_read: Callable[[], None] = lambda: None

    def __call__(self, path, tags, **kwargs):
        values = super().__call__(path, tags, **kwargs)
        during_read, self.during_read = self.during_read, lambda: None
        during_read()
        return values


class RescanAfterRatingWriteBackTest(RescanTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.file = FileReadDuring()
        self.user.save_metadata_to_disk = User.SaveMetadata.SIDECAR_FILE
        self.user.save(update_fields=["save_metadata_to_disk"])
        self.queued: list[list[object]] = []
        self.during_write: Callable[[], None] = lambda: None
        self.file.values = {"rating": 0}
        self.scan()

    def rate(self, rating: int) -> None:
        with patch(
            "api.metadata.jobs.enqueue_task",
            side_effect=lambda task, photo_ids, use_sidecar: self.queued.append(
                photo_ids
            ),
        ):
            super().rate(rating)

    def land(self, media_file, tags, use_sidecar=True, options=()):
        during_write, self.during_write = self.during_write, lambda: None
        during_write()
        self.file.values["rating"] = tags[Tags.RATING]

    def run_job(self, photo_ids: list[object]) -> None:
        with patch("api.metadata.photo_writer.write_metadata", side_effect=self.land):
            self.assertEqual(0, write_photo_ratings(photo_ids, True))

    def rating(self) -> int:
        return Photo.objects.get(pk=self.photo.pk).rating

    def counters(self) -> tuple[int, int]:
        photo = Photo.objects.get(pk=self.photo.pk)
        return photo.rating_edits, photo.rating_edits_written

    def claim_for_another_job(self, until: object) -> None:
        Photo.objects.filter(pk=self.photo.pk).update(
            file_writer=uuid.uuid4(), file_writer_until=until
        )

    def queued_rating_writes(self) -> list[QueuedTask]:
        return list(
            QueuedTask.objects.filter(
                func__in=[
                    "api.metadata.jobs.write_photo_ratings",
                    "api.metadata.jobs.retry_rating_writes",
                ]
            )
        )

    def recording_writes(self, written: list[object]) -> Callable[..., None]:
        def record(media_file, tags, use_sidecar=True, options=()):
            written.append(tags[Tags.RATING])
            self.land(media_file, tags, use_sidecar, options)

        return record

    def test_a_rating_whose_write_was_lost_survives_the_written_one(self) -> None:
        self.rate(2)
        self.run_job(self.queued.pop(0))
        self.rate(0)
        self.queued.clear()

        self.assertEqual(0, self.scan().rating)

    def test_a_job_that_loaded_an_older_rating_does_not_bring_it_back(self) -> None:
        self.rate(2)
        first = self.queued.pop(0)
        self.during_write = lambda: self.rate(0)
        self.run_job(first)
        self.queued.clear()

        self.assertEqual(0, self.scan().rating)

    def test_a_rating_written_after_the_older_one_is_kept(self) -> None:
        self.rate(2)
        first = self.queued.pop(0)
        self.during_write = lambda: self.rate(0)
        self.run_job(first)
        self.run_job(self.queued.pop(0))

        self.assertEqual(0, self.scan().rating)
        self.assertEqual(0, self.metadata().file_rating)

    def test_a_rating_set_while_the_file_is_read_wins(self) -> None:
        self.file.values = {"rating": 5}

        def rate_and_write() -> None:
            self.rate(3)
            self.run_job(self.queued.pop(0))

        self.file.during_read = rate_and_write

        self.assertEqual(3, self.scan().rating)

    def test_another_apps_rating_is_taken_once_the_write_landed(self) -> None:
        self.rate(2)
        self.run_job(self.queued.pop(0))
        self.assertEqual(2, self.scan().rating)

        self.file.values = {"rating": 4}

        self.assertEqual(4, self.scan().rating)
        self.assertEqual(4, self.metadata().file_rating)

    def test_another_apps_rating_waits_for_a_pending_write(self) -> None:
        self.rate(2)
        self.file.values = {"rating": 4}

        self.assertEqual(2, self.scan().rating)
        self.assertEqual(0, self.metadata().file_rating)

    def test_an_edit_during_the_file_write_is_written_again(self) -> None:
        self.rate(2)
        written: list[object] = []

        def record(media_file, tags, use_sidecar=True, options=()):
            written.append(tags[Tags.RATING])
            self.land(media_file, tags, use_sidecar, options)

        self.during_write = lambda: self.rate(0)
        with patch("api.metadata.photo_writer.write_metadata", side_effect=record):
            self.assertEqual(0, write_photo_ratings(self.queued.pop(0), True))

        photo = Photo.objects.get(pk=self.photo.pk)
        self.assertEqual([2, 0], written)
        self.assertEqual(0, self.file.values["rating"])
        self.assertEqual(photo.rating_edits, photo.rating_edits_written)
        self.assertIsNone(photo.file_writer)
        self.assertEqual(0, self.metadata().file_rating)

    def test_a_job_that_finds_the_photo_claimed_runs_again_when_the_claim_ends(
        self,
    ) -> None:
        self.rate(2)
        ends = timezone.now() + timedelta(minutes=3)
        self.claim_for_another_job(ends)

        self.run_job(self.queued.pop(0))

        self.assertEqual(0, self.file.values["rating"])
        self.assertEqual(
            [ends], [task.run_after for task in self.queued_rating_writes()]
        )

    def test_a_killed_writers_task_writes_once_its_claim_ends(self) -> None:
        self.rate(2)
        ends = timezone.now() + timedelta(minutes=3)
        self.claim_for_another_job(ends)
        self.run_job(self.queued.pop(0))
        Photo.objects.filter(pk=self.photo.pk).update(
            file_writer_until=timezone.now() - timedelta(seconds=1)
        )

        with (
            patch("api.metadata.photo_writer.write_metadata", side_effect=self.land),
            patch("django.utils.timezone.now", return_value=ends + timedelta(1)),
        ):
            self.assertEqual(1, run_queued())

        self.assertEqual(2, self.file.values["rating"])
        self.assertEqual((1, 1), self.counters())
        self.assertIsNone(Photo.objects.get(pk=self.photo.pk).file_writer)

    def test_a_claim_past_its_end_is_taken_over(self) -> None:
        self.rate(2)
        self.claim_for_another_job(timezone.now() - timedelta(seconds=1))

        self.run_job(self.queued.pop(0))

        self.assertEqual(2, self.file.values["rating"])
        self.assertIsNone(Photo.objects.get(pk=self.photo.pk).file_writer)

    def test_a_rating_that_keeps_changing_is_left_to_a_new_job(self) -> None:
        self.rate(2)
        ratings = iter([5, 2, 5, 2])

        def edit_on_every_write(media_file, tags, use_sidecar=True, options=()):
            self.land(media_file, tags, use_sidecar, options)
            super(RescanAfterRatingWriteBackTest, self).rate(next(ratings))

        with (
            patch(
                "api.metadata.photo_writer.write_metadata",
                side_effect=edit_on_every_write,
            ) as write,
            patch("api.metadata.jobs.enqueue_task"),
            patch("api.jobs.queue.enqueue_task") as requeue,
        ):
            write_photo_ratings(self.queued.pop(0), True)

        self.assertEqual(RATING_WRITE_TRIES, write.call_count)
        requeue.assert_called_once_with(retry_rating_writes, [self.photo.pk])

    def test_another_job_waits_out_a_write_as_long_as_exiftools_timeout(
        self,
    ) -> None:
        self.rate(2)
        claim_left: list[timedelta] = []

        def measure_the_claim() -> None:
            until = Photo.objects.get(pk=self.photo.pk).file_writer_until
            claim_left.append(until - timezone.now())

        self.during_write = measure_the_claim
        with patch("api.metadata.writer.os.path.getsize", return_value=A_LONG_VIDEO):
            self.run_job(self.queued.pop(0))

        timeout = WRITE_TIMEOUT_SECONDS + A_LONG_VIDEO / WRITE_BYTES_PER_SECOND
        [left] = claim_left
        self.assertGreater(left, timedelta(seconds=timeout))

    def test_a_retry_after_the_lease_ran_out_renews_the_claim(self) -> None:
        self.rate(2)
        first = self.queued.pop(0)
        written: list[object] = []

        def edit_while_the_lease_runs_out() -> None:
            self.rate(0)
            Photo.objects.filter(pk=self.photo.pk).update(
                file_writer_until=timezone.now() - timedelta(minutes=1)
            )
            self.during_write = another_job_during_the_retry

        def another_job_during_the_retry() -> None:
            write_photo_ratings(self.queued.pop(0), True)

        self.during_write = edit_while_the_lease_runs_out
        with patch(
            "api.metadata.photo_writer.write_metadata",
            side_effect=self.recording_writes(written),
        ):
            write_photo_ratings(first, True)

        self.assertEqual([2, 0], written)
        self.assertEqual(0, self.file.values["rating"])

    def test_a_renewal_without_the_claim_fails(self) -> None:
        from api.metadata import file_claim

        self.rate(2)
        first = self.queued.pop(0)
        written: list[object] = []
        holds = file_claim.holds_file

        def taken_over_before_the_renewal(photo, claim) -> bool:
            held = holds(photo, claim)
            self.claim_for_another_job(timezone.now() + timedelta(minutes=3))
            return held

        self.during_write = lambda: self.rate(0)
        with (
            patch(
                "api.metadata.photo_writer.write_metadata",
                side_effect=self.recording_writes(written),
            ),
            patch(
                "api.metadata.photo_writer.holds_file",
                side_effect=taken_over_before_the_renewal,
            ),
        ):
            write_photo_ratings(first, True)

        self.assertEqual([2], written)

    def test_a_writer_whose_claim_was_taken_over_writes_no_more(self) -> None:
        self.rate(2)
        first = self.queued.pop(0)
        written: list[object] = []

        def edit_and_take_over() -> None:
            self.rate(0)
            self.claim_for_another_job(timezone.now() + timedelta(minutes=3))

        self.during_write = edit_and_take_over
        with patch(
            "api.metadata.photo_writer.write_metadata",
            side_effect=self.recording_writes(written),
        ):
            write_photo_ratings(first, True)

        self.assertEqual([2], written)
        self.assertIsNotNone(Photo.objects.get(pk=self.photo.pk).file_writer)

    def test_a_writer_that_lost_its_claim_during_the_write_marks_it_unwritten(
        self,
    ) -> None:
        self.rate(2)
        first = self.queued.pop(0)
        written: list[object] = []

        def taken_over_and_written() -> None:
            self.claim_for_another_job(timezone.now() + timedelta(minutes=3))
            Photo.objects.filter(pk=self.photo.pk).update(rating_edits_written=1)

        self.during_write = taken_over_and_written
        with patch(
            "api.metadata.photo_writer.write_metadata",
            side_effect=self.recording_writes(written),
        ):
            write_photo_ratings(first, True)

        self.assertEqual([2], written)
        self.assertEqual((2, 1), self.counters())
        self.assertEqual(1, len(self.queued_rating_writes()))
        self.file.values["rating"] = 5
        self.assertEqual(2, self.scan().rating)

    def test_an_edit_after_the_record_is_written_by_a_new_job_right_away(
        self,
    ) -> None:
        from api.metadata import file_claim

        self.rate(2)
        release = file_claim.release_file

        def edit_then_release(photo, claim) -> None:
            self.rate(0)
            release(photo, claim)

        with patch(
            "api.metadata.photo_writer.release_file",
            side_effect=edit_then_release,
        ):
            self.run_job(self.queued.pop(0))

        self.assertEqual(2, self.file.values["rating"])
        [again] = self.queued_rating_writes()
        self.assertLessEqual(again.run_after, timezone.now())
        self.run_job([self.photo.pk])
        self.assertEqual(0, self.file.values["rating"])

    def test_a_restore_during_a_write_is_written_to_the_file(self) -> None:
        self.rate(2)
        first = self.queued.pop(0)
        self.during_write = self.restore_from_file
        self.run_job(first)

        self.assertEqual(0, self.rating())
        self.assertEqual(0, self.file.values["rating"])
        self.assertEqual(0, self.metadata().file_rating)
        edits_made, edits_written = self.counters()
        self.assertEqual(edits_made, edits_written)

    def test_the_sweep_writes_a_rating_nobody_writes(self) -> None:
        from api.metadata.jobs import write_pending_ratings

        self.rate(2)
        self.queued.clear()

        self.assertEqual(1, write_pending_ratings())
        with patch("api.metadata.photo_writer.write_metadata", side_effect=self.land):
            self.assertEqual(1, run_queued())

        self.assertEqual(2, self.file.values["rating"])
        self.assertEqual((1, 1), self.counters())

    def test_the_sweep_leaves_a_photo_a_job_is_writing(self) -> None:
        from api.metadata.jobs import write_pending_ratings

        self.rate(2)
        self.claim_for_another_job(timezone.now() + timedelta(minutes=3))

        self.assertEqual(0, write_pending_ratings())
        self.assertEqual([], self.queued_rating_writes())

    def test_the_sweep_ends_a_pending_write_once_write_back_is_off(self) -> None:
        from api.metadata.jobs import write_pending_ratings

        self.rate(2)
        self.queued.clear()
        self.user.save_metadata_to_disk = User.SaveMetadata.OFF
        self.user.save(update_fields=["save_metadata_to_disk"])

        self.assertEqual(1, write_pending_ratings())
        with patch("api.metadata.photo_writer.write_metadata") as write:
            self.assertEqual(1, run_queued())

        write.assert_not_called()
        self.assertEqual((1, 1), self.counters())

    def test_a_retry_writes_where_the_owner_writes_when_it_runs(self) -> None:
        self.rate(2)
        self.queued.clear()
        retry_rating_writes_later = [self.photo.pk]
        self.user.save_metadata_to_disk = User.SaveMetadata.MEDIA_FILE
        self.user.save(update_fields=["save_metadata_to_disk"])

        with patch("api.metadata.photo_writer.write_metadata") as write:
            self.assertEqual(0, retry_rating_writes(retry_rating_writes_later))

        self.assertFalse(write.call_args.kwargs["use_sidecar"])

    def test_the_sweep_skips_a_photo_whose_write_is_queued_for_later(self) -> None:
        from api.metadata.jobs import write_pending_ratings

        self.rate(2)
        self.claim_for_another_job(timezone.now() + timedelta(minutes=3))
        self.run_job(self.queued.pop(0))
        Photo.objects.filter(pk=self.photo.pk).update(
            file_writer=None, file_writer_until=None
        )

        self.assertEqual(0, write_pending_ratings())
        self.assertEqual(1, len(self.queued_rating_writes()))

    def test_the_sweep_waits_while_rating_writes_are_queued(self) -> None:
        from api.jobs.queue import enqueue_task
        from api.metadata.jobs import write_pending_ratings

        self.rate(2)
        enqueue_task(write_photo_ratings, self.queued.pop(0), True)

        self.assertEqual(0, write_pending_ratings())
        self.assertEqual(1, len(self.queued_rating_writes()))

    def test_the_sweep_takes_at_most_its_limit(self) -> None:
        from api.metadata.jobs import write_pending_ratings

        other = create_test_photo(owner=self.user)
        Photo.objects.filter(pk__in=[self.photo.pk, other.pk]).update(rating_edits=1)

        with patch("api.metadata.jobs.PENDING_WRITES_PER_RUN", 1):
            self.assertEqual(1, write_pending_ratings())

        [task] = self.queued_rating_writes()
        self.assertEqual(1, len(queued_calls()[0].args[0]))
        self.assertEqual("", task.dedupe_key)

    def test_jobs_that_find_the_photo_claimed_queue_one_write(self) -> None:
        self.rate(2)
        ends = timezone.now() + timedelta(minutes=3)
        self.claim_for_another_job(ends)

        self.run_job([self.photo.pk])
        self.run_job([self.photo.pk])

        [task] = self.queued_rating_writes()
        self.assertEqual(f"rating:{self.photo.pk}:{ends.isoformat()}", task.dedupe_key)

    def test_a_running_retry_that_finds_the_photo_claimed_queues_itself_again(
        self,
    ) -> None:
        self.rate(2)
        self.queued.clear()
        self.claim_for_another_job(timezone.now() + timedelta(minutes=3))
        self.run_job([self.photo.pk])
        QueuedTask.objects.update(status="running")
        self.claim_for_another_job(timezone.now() + timedelta(minutes=6))

        self.assertEqual(0, retry_rating_writes([self.photo.pk]))

        self.assertEqual(
            ["queued", "running"],
            sorted(task.status for task in self.queued_rating_writes()),
        )

    def turn_write_back_off(self) -> None:
        self.user.save_metadata_to_disk = User.SaveMetadata.OFF
        self.user.save(update_fields=["save_metadata_to_disk"])

    def land_then_die(self, media_file, tags, use_sidecar=True, options=()):
        self.land(media_file, tags, use_sidecar, options)
        raise RuntimeError("the worker was killed")

    def test_a_rating_set_with_write_back_off_after_a_lost_write_survives(
        self,
    ) -> None:
        self.rate(2)
        with patch(
            "api.metadata.photo_writer.write_metadata", side_effect=self.land_then_die
        ):
            self.assertEqual(1, write_photo_ratings(self.queued.pop(0), True))
        self.turn_write_back_off()

        self.rate(0)

        self.assertIsNone(self.metadata().file_rating)
        self.assertEqual(2, self.file.values["rating"])
        self.assertEqual(0, self.scan().rating)

    def test_a_retry_with_write_back_off_after_a_lost_write_keeps_the_rating(
        self,
    ) -> None:
        self.rate(2)
        with patch(
            "api.metadata.photo_writer.write_metadata", side_effect=self.land_then_die
        ):
            write_photo_ratings(self.queued.pop(0), True)
        self.turn_write_back_off()
        self.file.values["rating"] = 5

        self.assertEqual(0, retry_rating_writes([self.photo.pk]))

        photo = Photo.objects.get(pk=self.photo.pk)
        self.assertEqual(photo.rating_edits, photo.rating_edits_written)
        self.assertEqual(0, photo.rating_write_failures)
        self.assertIsNone(self.metadata().file_rating)
        self.assertEqual(2, self.scan().rating)

    def test_a_job_writes_where_the_owner_writes_when_it_runs(self) -> None:
        self.rate(2)
        self.user.save_metadata_to_disk = User.SaveMetadata.MEDIA_FILE
        self.user.save(update_fields=["save_metadata_to_disk"])

        with patch("api.metadata.photo_writer.write_metadata") as write:
            self.assertEqual(0, write_photo_ratings(self.queued.pop(0), True))

        self.assertFalse(write.call_args.kwargs["use_sidecar"])

    def test_any_error_of_a_write_counts_as_a_failure(self) -> None:
        self.rate(2)
        with patch(
            "api.metadata.photo_writer.write_metadata",
            side_effect=OSError("disk full"),
        ):
            self.assertEqual(1, write_photo_ratings(self.queued.pop(0), True))

        self.assertEqual(1, Photo.objects.get(pk=self.photo.pk).rating_write_failures)

    def test_a_new_rating_resets_the_failures(self) -> None:
        self.rate(2)
        Photo.objects.filter(pk=self.photo.pk).update(rating_write_failures=5)

        self.rate(3)

        self.assertEqual(0, Photo.objects.get(pk=self.photo.pk).rating_write_failures)

    def test_a_restore_resets_the_failures(self) -> None:
        self.rate(2)
        self.queued.clear()
        Photo.objects.filter(pk=self.photo.pk).update(rating_write_failures=5)

        self.restore_from_file()

        self.assertEqual(0, Photo.objects.get(pk=self.photo.pk).rating_write_failures)

    def test_the_sweep_ends_a_failing_write_once_write_back_is_off(self) -> None:
        from api.metadata.jobs import write_pending_ratings
        from api.metadata.rating_claim import RATING_WRITE_MAX_FAILURES

        self.rate(2)
        self.queued.clear()
        Photo.objects.filter(pk=self.photo.pk).update(
            rating_write_failures=RATING_WRITE_MAX_FAILURES
        )
        self.turn_write_back_off()

        self.assertEqual(1, write_pending_ratings())
        run_queued()

        self.assertEqual((1, 1), self.counters())

    def test_a_restore_queues_the_write_of_a_racing_edit_after_its_release(
        self,
    ) -> None:
        claimed_when_queued: list[object] = []

        def queue(user, photo_ids) -> None:
            claimed_when_queued.append(Photo.objects.get(pk=self.photo.pk).file_writer)

        self.file.during_read = lambda: self.rate(3)
        with patch("api.metadata.edits.queue_rating_write", side_effect=queue):
            self.restore_from_file()

        the_edits_own, the_restores = claimed_when_queued
        self.assertIsNotNone(the_edits_own)
        self.assertIsNone(the_restores)

    def test_a_retry_writes_nothing_once_the_rating_was_written(self) -> None:
        self.rate(2)
        self.run_job(self.queued.pop(0))

        with patch("api.metadata.photo_writer.write_metadata") as write:
            self.assertEqual(0, retry_rating_writes([self.photo.pk]))

        write.assert_not_called()

    def test_a_photo_that_keeps_failing_is_left_out_of_the_sweep(self) -> None:
        from api.metadata.jobs import write_pending_ratings
        from api.metadata.rating_claim import RATING_WRITE_MAX_FAILURES

        self.rate(2)
        self.queued.clear()
        refused = MetadataWriteError("sidecar", "read-only file system")
        with patch("api.metadata.photo_writer.write_metadata", side_effect=refused):
            for _ in range(RATING_WRITE_MAX_FAILURES):
                self.assertEqual(1, write_photo_ratings([self.photo.pk], True))

        self.assertEqual(0, write_pending_ratings())
        self.run_job([self.photo.pk])
        self.assertEqual(0, Photo.objects.get(pk=self.photo.pk).rating_write_failures)
        self.assertEqual(2, self.file.values["rating"])

    def test_a_failed_write_is_left_to_the_sweep(self) -> None:
        from api.metadata.jobs import write_pending_ratings

        self.rate(2)
        self.queued.clear()
        refused = MetadataWriteError("sidecar", "read-only file system")
        with patch("api.metadata.photo_writer.write_metadata", side_effect=refused):
            self.assertEqual(1, write_photo_ratings([self.photo.pk], True))

        self.assertEqual([], self.queued_rating_writes())
        self.assertEqual(1, Photo.objects.get(pk=self.photo.pk).rating_write_failures)
        self.assertEqual(1, write_pending_ratings())

    def test_the_cleanup_service_schedules_the_pending_rating_writes(self) -> None:
        from django.core.management import call_command

        from api.metadata.jobs import PENDING_RATINGS_FUNC
        from api.models.task_queue import TaskSchedule

        call_command("start_job_cleanup_service")

        self.assertEqual(
            [TaskSchedule.HOURLY],
            list(
                TaskSchedule.objects.filter(func=PENDING_RATINGS_FUNC).values_list(
                    "schedule_type", flat=True
                )
            ),
        )

    def test_writing_ratings_to_files_during_a_rescan_waits_for_the_read(
        self,
    ) -> None:
        Photo.objects.filter(pk=self.photo.pk).update(rating=3)

        def write_ratings_to_files() -> None:
            photo = Photo.objects.select_related("main_file", "owner").get(
                pk=self.photo.pk
            )
            with patch(
                "api.metadata.photo_writer.write_metadata", side_effect=self.land
            ):
                FIELD_WRITERS["rating"](photo, True)

        self.file.during_read = write_ratings_to_files

        self.assertEqual(3, self.scan().rating)
        self.assertEqual(0, self.file.values["rating"])
        [retry] = self.queued_rating_writes()
        self.assertEqual("api.metadata.jobs.retry_rating_writes", retry.func)
        with patch("api.metadata.photo_writer.write_metadata", side_effect=self.land):
            retry_rating_writes([self.photo.id])
        self.assertEqual(3, self.file.values["rating"])
        self.assertEqual(3, self.scan().rating)

    def test_a_restore_racing_a_rating_edit_keeps_the_edit(self) -> None:
        self.file.during_read = lambda: self.rate(3)

        self.restore_from_file()

        self.assertEqual(3, self.rating())
        edits_made, edits_written = self.counters()
        self.assertNotEqual(edits_made, edits_written)
        self.assertEqual(3, self.scan().rating)

    def test_the_writer_exiftool_stops_with_its_worker(self) -> None:
        from api.metadata import writer

        with patch.object(writer, "ExifToolProcess") as process:
            writer._start_process()

        process.assert_called_once_with(die_with_parent=True)

    def test_a_skipped_write_does_not_pass_for_the_files_rating(self) -> None:
        self.rate(3)
        with patch("api.metadata.photo_writer.keeps_edits", return_value=False):
            self.run_job(self.queued.pop(0))

        self.assertEqual(0, self.metadata().file_rating)
        self.assertEqual(3, self.scan().rating)

    def test_an_older_job_writing_last_writes_the_current_rating(self) -> None:
        self.rate(2)
        self.queued.clear()
        loaded_by_first_job = Photo.objects.select_related("main_file", "owner").get(
            pk=self.photo.pk
        )
        self.rate(0)
        self.run_job(self.queued.pop(0))

        with patch("api.metadata.photo_writer.write_metadata", side_effect=self.land):
            FIELD_WRITERS["rating"](loaded_by_first_job, True)

        self.assertEqual(0, self.file.values["rating"])
        self.assertEqual(0, self.scan().rating)

    def test_restore_from_file_ends_a_pending_write(self) -> None:
        self.rate(2)
        self.queued.clear()
        self.restore_from_file()

        self.file.values = {"rating": 4}

        self.assertEqual(4, self.scan().rating)

    def test_a_title_set_while_the_scan_applies_the_file_stays(self) -> None:
        apply_to_metadata = PhotoMetadata._apply_to_metadata

        def title_set_meanwhile(*args, **kwargs):
            edits.set_text_field(
                Photo.objects.get(pk=self.photo.pk), "title", "Harbour", self.user
            )
            return apply_to_metadata(*args, **kwargs)

        with patch.object(
            PhotoMetadata, "_apply_to_metadata", side_effect=title_set_meanwhile
        ):
            self.scan()

        self.assertEqual("Harbour", self.metadata().title)


class RatingWriteHoldsNoTransactionTest(TransactionTestCase):
    def test_no_transaction_is_open_while_the_file_is_written(self) -> None:
        user = create_test_user(save_metadata_to_disk=User.SaveMetadata.SIDECAR_FILE)
        rated = create_test_photo(owner=user)
        Photo.objects.filter(pk=rated.pk).update(rating=4, rating_edits=1)
        during_write: list[tuple[bool, bool]] = []

        def blocked_in_exiftool(media_file, tags, use_sidecar=True, options=()):
            during_write.append((connection.in_atomic_block, driver_in_transaction()))

        with patch(
            "api.metadata.photo_writer.write_metadata",
            side_effect=blocked_in_exiftool,
        ):
            self.assertEqual(0, write_photo_ratings([rated.pk], True))

        self.assertEqual([(False, False)], during_write)
        self.assertEqual(1, Photo.objects.get(pk=rated.pk).rating_edits_written)


def driver_in_transaction() -> bool:
    if connection.vendor == "sqlite":
        return bool(connection.connection.in_transaction)
    return not connection.get_autocommit()


class RatingWithWriteBackOffTest(RescanTestCase):
    def test_a_rating_set_with_write_back_off_is_not_pending(self) -> None:
        self.rate(2)

        photo = Photo.objects.get(pk=self.photo.pk)
        self.assertEqual(photo.rating_edits, photo.rating_edits_written)

    def test_a_rating_set_with_write_back_off_while_a_job_writes_stays_pending(
        self,
    ) -> None:
        Photo.objects.filter(pk=self.photo.pk).update(
            file_writer=uuid.uuid4(),
            file_writer_until=timezone.now() + timedelta(minutes=3),
        )

        self.rate(2)

        photo = Photo.objects.get(pk=self.photo.pk)
        self.assertEqual((1, 0), (photo.rating_edits, photo.rating_edits_written))
