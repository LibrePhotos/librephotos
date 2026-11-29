from collections.abc import Callable
from unittest.mock import patch

from api.metadata.jobs import write_photo_ratings
from api.metadata.tags import Tags
from api.models import Photo
from api.models.user import User
from api.tests.metadata.test_rescan_merge import FileStandIn, RescanTestCase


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
