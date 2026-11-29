import uuid
from collections.abc import Callable
from datetime import timedelta
from unittest.mock import patch

from django.db import connection
from django.test import TransactionTestCase
from django.utils import timezone

from api.metadata import edits
from api.metadata.jobs import write_photo_ratings
from api.metadata.photo_writer import (
    FIELD_WRITERS,
    RATING_WRITE_LEASE,
    RATING_WRITE_TRIES,
)
from api.metadata.tags import Tags
from api.models import Photo
from api.models.photo_metadata import PhotoMetadata
from api.models.user import User
from api.tests.metadata.test_rescan_merge import FileStandIn, RescanTestCase
from api.tests.utils import create_test_photo, create_test_user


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

    def test_a_job_leaves_a_photo_another_job_is_writing(self) -> None:
        self.rate(2)
        Photo.objects.filter(pk=self.photo.pk).update(
            rating_writer=uuid.uuid4(), rating_writer_since=timezone.now()
        )

        self.run_job(self.queued.pop(0))

        self.assertEqual(0, self.file.values["rating"])

    def test_a_claim_older_than_the_lease_is_taken_over(self) -> None:
        self.rate(2)
        Photo.objects.filter(pk=self.photo.pk).update(
            rating_writer=uuid.uuid4(),
            rating_writer_since=timezone.now() - RATING_WRITE_LEASE - timedelta(1),
        )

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
            patch("api.jobs.queue.enqueue_task") as requeue,
        ):
            write_photo_ratings(self.queued.pop(0), True)

        self.assertEqual(RATING_WRITE_TRIES, write.call_count)
        requeue.assert_called_once_with(write_photo_ratings, [self.photo.pk], True)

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
