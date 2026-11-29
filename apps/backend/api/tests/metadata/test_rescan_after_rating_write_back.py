import uuid
from collections.abc import Callable
from datetime import timedelta
from unittest.mock import ANY, patch

from django.db import connection
from django.test import TransactionTestCase
from django.utils import timezone

from api.metadata import edits
from api.metadata.jobs import write_photo_ratings
from api.metadata.photo_writer import FIELD_WRITERS, RATING_WRITE_TRIES
from api.metadata.tags import Tags
from api.metadata.writer import WRITE_BYTES_PER_SECOND, WRITE_TIMEOUT_SECONDS
from api.models import Photo
from api.models.photo_metadata import PhotoMetadata
from api.models.task_queue import QueuedTask
from api.models.user import User
from api.tests.metadata.test_rescan_merge import FileStandIn, RescanTestCase
from api.tests.queue_recorder import run_queued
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
            rating_writer=uuid.uuid4(), rating_writer_until=until
        )

    def queued_rating_writes(self) -> list[QueuedTask]:
        return list(
            QueuedTask.objects.filter(func="api.metadata.jobs.write_photo_ratings")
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
        self.assertIsNone(photo.rating_writer)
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

        with (
            patch("api.metadata.photo_writer.write_metadata", side_effect=self.land),
            patch("django.utils.timezone.now", return_value=ends + timedelta(1)),
        ):
            self.assertEqual(1, run_queued())

        self.assertEqual(2, self.file.values["rating"])
        self.assertEqual((1, 1), self.counters())
        self.assertIsNone(Photo.objects.get(pk=self.photo.pk).rating_writer)

    def test_a_claim_past_its_end_is_taken_over(self) -> None:
        self.rate(2)
        self.claim_for_another_job(timezone.now() - timedelta(seconds=1))

        self.run_job(self.queued.pop(0))

        self.assertEqual(2, self.file.values["rating"])
        self.assertIsNone(Photo.objects.get(pk=self.photo.pk).rating_writer)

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
            patch("api.jobs.queue.enqueue_task_at") as requeue,
        ):
            write_photo_ratings(self.queued.pop(0), True)

        self.assertEqual(RATING_WRITE_TRIES, write.call_count)
        requeue.assert_called_once_with(
            write_photo_ratings, [self.photo.pk], True, at=ANY
        )

    def test_another_job_waits_out_a_write_as_long_as_exiftools_timeout(
        self,
    ) -> None:
        self.rate(2)
        first = self.queued.pop(0)
        written: list[object] = []
        started = timezone.now()

        def another_job_near_the_timeout() -> None:
            self.queued.clear()
            self.rate(0)
            timeout = WRITE_TIMEOUT_SECONDS + A_LONG_VIDEO / WRITE_BYTES_PER_SECOND
            with patch(
                "django.utils.timezone.now",
                return_value=started + timedelta(seconds=timeout - 1),
            ):
                write_photo_ratings(self.queued.pop(0), True)

        self.during_write = another_job_near_the_timeout
        with (
            patch("api.metadata.writer.os.path.getsize", return_value=A_LONG_VIDEO),
            patch(
                "api.metadata.photo_writer.write_metadata",
                side_effect=self.recording_writes(written),
            ),
        ):
            write_photo_ratings(first, True)

        self.assertEqual([2, 0], written)
        self.assertEqual(0, self.file.values["rating"])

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
        self.assertIsNotNone(Photo.objects.get(pk=self.photo.pk).rating_writer)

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
        from api.metadata import rating_claim

        self.rate(2)
        release = rating_claim.release_rating_write

        def edit_then_release(photo, claim) -> None:
            self.rate(0)
            release(photo, claim)

        with patch(
            "api.metadata.photo_writer.release_rating_write",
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
        self.user.save_metadata_to_disk = User.SaveMetadata.OFF
        self.user.save(update_fields=["save_metadata_to_disk"])

        self.assertEqual(1, write_pending_ratings())

        self.assertEqual([], self.queued_rating_writes())
        self.assertEqual((1, 1), self.counters())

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
