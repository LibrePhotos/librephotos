import os
import uuid
from datetime import timedelta
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone

from api.jobs.payload import decode_args
from api.metadata import photo_writer
from api.metadata.file_claim import FILE_READ_LEASE, claim_file, release_file
from api.metadata.jobs import (
    retry_keyword_writes,
    retry_rating_writes,
    write_pending_keywords,
    write_photo_keywords,
)
from api.metadata.keyword_pending import KEYWORD_WRITE_MAX_FAILURES
from api.metadata.photo_reader import extract_exif_data
from api.metadata.photo_writer import FIELD_WRITERS
from api.models.photo import Photo
from api.models.photo_metadata import PhotoMetadata
from api.models.tag import Tag
from api.models.task_queue import QueuedTask
from api.models.user import User
from api.tests.metadata.exiftool_harness import RealExifToolTestCase
from api.tests.utils import create_test_photo, create_test_tag, create_test_user

SIDECAR = User.SaveMetadata.SIDECAR_FILE
RETRY_KEYWORDS = "api.metadata.jobs.retry_keyword_writes"
RETRY_RATINGS = "api.metadata.jobs.retry_rating_writes"


def _token() -> uuid.UUID:
    return uuid.uuid4()


def _retries(func: str) -> list[QueuedTask]:
    return list(QueuedTask.objects.filter(func=func).order_by("dedupe_key"))


class KeywordWriteRacesTest(RealExifToolTestCase):
    def _photo(self, *keywords: str) -> Photo:
        path = self.make_image(".jpg", "races")
        self.tag(path, f"-XMP-dc:Source={os.path.basename(path)}")
        if keywords:
            self.tag(path, *(f"-XMP-dc:Subject={keyword}" for keyword in keywords))
        photo = self.photo_for(path, create_test_user(save_metadata_to_disk=SIDECAR))
        extract_exif_data(photo, commit=True)
        return self._reloaded(photo)

    def _reloaded(self, photo: Photo) -> Photo:
        return Photo.objects.select_related("main_file", "owner").get(pk=photo.pk)

    def _sidecar_value(self, photo: Photo, tag: str) -> object:
        assert photo.main_file is not None
        target = self.sidecar_of(photo.main_file.path)
        if not os.path.exists(target):
            return None
        (value,) = self.read_tags(target, tag).values()
        return value

    def _file_keywords(self, photo: Photo) -> list[str]:
        subject = self._sidecar_value(photo, "XMP-dc:Subject")
        if subject is None:
            return []
        values = subject if isinstance(subject, list) else [subject]
        return sorted(str(value) for value in values)

    def _tags(self, photo: Photo) -> list[str]:
        return sorted(
            Tag.objects.owned_by(photo.owner)
            .filter(photos=photo)
            .values_list("name", flat=True)
        )

    def _remembered(self, photo: Photo) -> list[str]:
        return sorted(PhotoMetadata.objects.get(photo=photo).keywords or [])

    def test_a_removal_written_while_an_add_runs_is_not_undone(self) -> None:
        photo = self._photo()
        tag = create_test_tag(photo.owner, name="Sunset")
        tag.photos.add(photo)
        real_split = photo_writer._split_by_tags
        reads: list[tuple[list[str], list[str]]] = []

        def split_then_remove(
            target: Photo, names: list[str]
        ) -> tuple[list[str], list[str]]:
            split = real_split(target, names)
            reads.append(split)
            if len(reads) == 1:
                tag.photos.remove(photo)
                write_photo_keywords([photo.id], ["Sunset"], True)
            return split

        with patch.object(photo_writer, "_split_by_tags", split_then_remove):
            write_photo_keywords([photo.id], ["Sunset"], True)

        self.assertEqual([(["Sunset"], []), ([], ["Sunset"])], reads)
        self.assertEqual([], self._tags(photo))
        self.assertEqual([], self._file_keywords(photo))
        self.assertEqual([], self._remembered(photo))
        self.assertIsNone(self._reloaded(photo).unwritten_keywords)
        [retry] = _retries(RETRY_KEYWORDS)
        self.assertEqual([[photo.id]], decode_args(retry.args))
        retry_keyword_writes([photo.id])
        self.assertEqual([], self._file_keywords(photo))

    def test_a_rescan_during_the_write_does_not_bring_back_a_removed_tag(
        self,
    ) -> None:
        photo = self._photo()
        tag = create_test_tag(photo.owner, name="Sunset")
        tag.photos.add(photo)
        real_remember = photo_writer._remember_file_keywords
        rescanned: list[list[str]] = []

        def rescan_first(*args: object) -> None:
            if not rescanned:
                tag.photos.remove(photo)
                write_photo_keywords([photo.id], ["Sunset"], True)
                extract_exif_data(self._reloaded(photo), commit=True)
                rescanned.append(self._tags(photo))
            real_remember(*args)

        with patch.object(photo_writer, "_remember_file_keywords", rescan_first):
            write_photo_keywords([photo.id], ["Sunset"], True)

        self.assertEqual([[]], rescanned)
        retry_keyword_writes([photo.id])
        self.assertEqual([], self._tags(photo))
        self.assertEqual([], self._file_keywords(photo))
        extract_exif_data(self._reloaded(photo), commit=True)
        self.assertEqual([], self._tags(photo))

    def test_a_rating_write_during_a_keyword_write_waits_and_both_land(self) -> None:
        photo = self._photo()
        create_test_tag(photo.owner, name="Sunset").photos.add(photo)
        Photo.objects.filter(pk=photo.pk).update(rating=4, rating_edits=1)
        real_tags = photo_writer._keyword_tags
        rated: list[bool] = []

        def rate_meanwhile(*args: object) -> dict[str, object]:
            if not rated:
                FIELD_WRITERS["rating"](self._reloaded(photo), True)
                rated.append(True)
            return real_tags(*args)

        with patch.object(photo_writer, "_keyword_tags", rate_meanwhile):
            write_photo_keywords([photo.id], ["Sunset"], True)

        self.assertEqual(["Sunset"], self._file_keywords(photo))
        self.assertIsNone(self._sidecar_value(photo, "XMP-xmp:Rating"))
        [retry] = _retries(RETRY_RATINGS)
        self.assertEqual([[photo.id]], decode_args(retry.args))
        self.assertEqual(0, retry_rating_writes([photo.id]))
        self.assertEqual(4, self._sidecar_value(photo, "XMP-xmp:Rating"))
        self.assertEqual(["Sunset"], self._file_keywords(photo))
        self.assertWritesLanded()

    def test_a_keyword_write_during_a_rating_write_waits_and_both_land(self) -> None:
        photo = self._photo()
        create_test_tag(photo.owner, name="Sunset").photos.add(photo)
        Photo.objects.filter(pk=photo.pk).update(rating=2, rating_edits=1)
        real_write = photo_writer.write_metadata
        tagged: list[bool] = []

        def tag_meanwhile(*args: object, **kwargs: object) -> None:
            if not tagged:
                write_photo_keywords([photo.id], ["Sunset"], True)
                tagged.append(True)
            real_write(*args, **kwargs)

        with patch.object(photo_writer, "write_metadata", tag_meanwhile):
            FIELD_WRITERS["rating"](self._reloaded(photo), True)

        self.assertEqual(2, self._sidecar_value(photo, "XMP-xmp:Rating"))
        self.assertEqual([], self._file_keywords(photo))
        self.assertEqual(["Sunset"], self._reloaded(photo).unwritten_keywords)
        [retry] = _retries(RETRY_KEYWORDS)
        self.assertEqual(0, retry_keyword_writes([photo.id]))
        self.assertEqual(["Sunset"], self._file_keywords(photo))
        self.assertEqual(2, self._sidecar_value(photo, "XMP-xmp:Rating"))
        self.assertWritesLanded()

    def test_the_read_back_records_only_the_names_it_wrote(self) -> None:
        photo = self._photo("Beach")
        Tag.objects.owned_by(photo.owner).filter(name="Beach").delete()
        PhotoMetadata.objects.filter(photo=photo).update(keywords=None)
        create_test_tag(photo.owner, name="Sunset").photos.add(photo)

        write_photo_keywords([photo.id], ["Sunset"], True)

        self.assertEqual(["Beach", "Sunset"], self._file_keywords(photo))
        self.assertEqual(["Sunset"], self._remembered(photo))
        extract_exif_data(self._reloaded(photo), commit=True)
        self.assertEqual(["Beach", "Sunset"], self._tags(photo))


class KeywordWriteClaimTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user(save_metadata_to_disk=SIDECAR)
        self.photo = create_test_photo(owner=self.user)

    def _row(self) -> Photo:
        return Photo.objects.get(pk=self.photo.pk)

    def test_a_write_while_the_file_is_claimed_waits_for_the_claim_end(self) -> None:
        self.assertTrue(claim_file(self.photo, _token(), timedelta(minutes=3)))
        ends = self._row().file_writer_until
        assert ends is not None
        with patch.object(photo_writer, "_write_split") as write:
            write_photo_keywords([self.photo.id], ["b", "a"], True)

        write.assert_not_called()
        self.assertEqual(["a", "b"], self._row().unwritten_keywords)
        [retry] = _retries(RETRY_KEYWORDS)
        self.assertEqual(
            f"keywords:{self.photo.id}:{ends.isoformat()}", retry.dedupe_key
        )
        self.assertEqual(ends, retry.run_after)

    def test_select_all_jobs_on_claimed_photos_queue_one_retry_per_photo(
        self,
    ) -> None:
        other = create_test_photo(owner=self.user)
        for photo in (self.photo, other):
            claim_file(photo, _token(), timedelta(minutes=3))

        write_photo_keywords([self.photo.id, other.id], ["a"], True)
        write_photo_keywords([self.photo.id, other.id], ["b"], True)

        self.assertEqual(2, len(_retries(RETRY_KEYWORDS)))
        for photo in (self.photo, other):
            self.assertEqual(
                ["a", "b"], Photo.objects.get(pk=photo.pk).unwritten_keywords
            )

    def test_an_expired_claim_is_taken_over(self) -> None:
        stale = _token()
        claim_file(self.photo, stale, timedelta(minutes=3))
        Photo.objects.filter(pk=self.photo.pk).update(
            file_writer_until=timezone.now() - timedelta(seconds=1)
        )
        with patch.object(photo_writer, "_write_split") as write:
            write_photo_keywords([self.photo.id], ["a"], True)

        write.assert_called_once()
        self.assertIsNone(self._row().file_writer)
        self.assertIsNone(self._row().unwritten_keywords)
        self.assertFalse(release_file(self.photo, stale))

    def test_a_failed_write_releases_the_claim_and_stays_pending(self) -> None:
        with (
            patch.object(photo_writer, "_write_split", side_effect=RuntimeError),
            self.assertLogs("api.metadata.jobs", "ERROR"),
        ):
            write_photo_keywords([self.photo.id], ["a"], True)

        row = self._row()
        self.assertIsNone(row.file_writer)
        self.assertEqual(["a"], row.unwritten_keywords)
        self.assertEqual(1, row.keyword_write_failures)

    def test_a_writer_that_lost_its_claim_marks_its_names_unwritten(self) -> None:
        def taken_over(*args: object) -> None:
            Photo.objects.filter(pk=self.photo.pk).update(
                file_writer=_token(), unwritten_keywords=None
            )

        with patch.object(photo_writer, "_write_split", side_effect=taken_over):
            write_photo_keywords([self.photo.id], ["a"], True)

        self.assertEqual(["a"], self._row().unwritten_keywords)
        self.assertEqual(1, len(_retries(RETRY_KEYWORDS)))

    def test_a_writer_that_lost_its_claim_does_not_record_the_keywords(self) -> None:
        PhotoMetadata.objects.update_or_create(
            photo=self.photo, defaults={"keywords": ["old"]}
        )
        with patch(
            "api.metadata.photo_writer.get_metadata",
            return_value=[["new"], None, None, None],
        ):
            photo_writer._remember_file_keywords(self.photo, _token(), ["new"])

        self.assertEqual(["old"], PhotoMetadata.objects.get(photo=self.photo).keywords)

    def test_the_sweep_retries_pending_keywords_of_free_photos(self) -> None:
        claimed = create_test_photo(owner=self.user)
        failed = create_test_photo(owner=self.user)
        Photo.objects.filter(pk__in=[self.photo.pk, claimed.pk, failed.pk]).update(
            unwritten_keywords=["a"]
        )
        Photo.objects.filter(pk=failed.pk).update(
            keyword_write_failures=KEYWORD_WRITE_MAX_FAILURES
        )
        claim_file(claimed, _token(), timedelta(minutes=3))

        self.assertEqual(1, write_pending_keywords())

        [retry] = _retries(RETRY_KEYWORDS)
        self.assertEqual([[self.photo.id]], decode_args(retry.args))
        self.assertEqual(0, write_pending_keywords())

    def test_a_retry_after_write_back_was_turned_off_ends_the_pending_write(
        self,
    ) -> None:
        Photo.objects.filter(pk=self.photo.pk).update(unwritten_keywords=["a"])
        self.user.save_metadata_to_disk = User.SaveMetadata.OFF
        self.user.save(update_fields=["save_metadata_to_disk"])

        with patch.object(photo_writer, "_write_split") as write:
            retry_keyword_writes([self.photo.id])

        write.assert_not_called()
        self.assertIsNone(self._row().unwritten_keywords)


class RescanFileClaimTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user(save_metadata_to_disk=SIDECAR)
        self.photo = create_test_photo(owner=self.user)
        PhotoMetadata.objects.update_or_create(
            photo=self.photo, defaults={"keywords": ["known"]}
        )
        self.claims: list[object] = []

    def _scan(self, keywords: list[str]) -> None:
        def read(photo: Photo) -> dict[str, object]:
            from api.metadata.photo_reader import EXIF_VALUE_NAMES

            self.claims.append(Photo.objects.get(pk=photo.pk).file_writer_until)
            values: dict[str, object] = dict.fromkeys(EXIF_VALUE_NAMES)
            values["xmp_subject"] = keywords
            return values

        with patch("api.metadata.photo_reader.read_file_values", side_effect=read):
            extract_exif_data(
                Photo.objects.select_related("main_file", "owner").get(
                    pk=self.photo.pk
                ),
                commit=True,
            )

    def _tags(self) -> list[str]:
        return sorted(
            Tag.objects.owned_by(self.user)
            .filter(photos=self.photo)
            .values_list("name", flat=True)
        )

    def test_a_rescan_holds_a_short_read_lease(self) -> None:
        before = timezone.now()

        self._scan(["known", "new"])

        [until] = self.claims
        assert until is not None
        self.assertLessEqual(until, timezone.now() + FILE_READ_LEASE)
        self.assertGreater(until, before)
        self.assertIsNone(Photo.objects.get(pk=self.photo.pk).file_writer)
        self.assertEqual(["new"], self._tags())

    def test_a_rescan_while_a_writer_holds_the_file_imports_no_keyword(self) -> None:
        claim_file(self.photo, _token(), timedelta(minutes=3))

        self._scan(["known", "new"])

        self.assertEqual([], self._tags())
        self.assertEqual(
            ["known"], PhotoMetadata.objects.get(photo=self.photo).keywords
        )

    def test_a_rescan_whose_lease_ended_before_the_apply_imports_no_keyword(
        self,
    ) -> None:
        with patch("api.metadata.photo_reader.renew_file", return_value=False):
            self._scan(["known", "new"])

        self.assertEqual([], self._tags())

    def test_a_rescan_of_an_owner_who_does_not_write_takes_no_claim(self) -> None:
        self.user.save_metadata_to_disk = User.SaveMetadata.OFF
        self.user.save(update_fields=["save_metadata_to_disk"])
        claim_file(self.photo, _token(), timedelta(minutes=3))
        updates: list[object] = []
        real_claim = claim_file

        def record(*args: object, **kwargs: object) -> bool:
            updates.append(args)
            return real_claim(*args, **kwargs)

        with patch("api.metadata.photo_reader.claim_file", side_effect=record):
            self._scan(["known", "new"])

        self.assertEqual([], updates)
        self.assertEqual(["new"], self._tags())


class RetryKeyCollisionTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user(save_metadata_to_disk=SIDECAR)
        self.photo = create_test_photo(owner=self.user)
        claim_file(self.photo, _token(), timedelta(minutes=3))
        ends = Photo.objects.get(pk=self.photo.pk).file_writer_until
        assert ends is not None
        self.ends = ends

    def _running_retry(self, kind: str, func: object, *args: object) -> None:
        from api.jobs.queue import enqueue_task_at
        from api.models.task_queue import RUNNING

        key = f"{kind}:{self.photo.id}:{self.ends.isoformat()}"
        enqueue_task_at(func, *args, at=self.ends, dedupe_key=key)
        QueuedTask.objects.filter(dedupe_key=key).update(status=RUNNING)

    def _queued_after_the_claim_end(self, write: object) -> list[QueuedTask]:
        assert callable(write)
        with patch("django.utils.timezone.now", return_value=self.ends):
            write()
        return list(QueuedTask.objects.filter(run_after__gt=self.ends))

    def test_a_field_retry_that_finds_the_claim_held_queues_again(self) -> None:
        from api.metadata.jobs import write_photo_fields

        self._running_retry(
            "caption", write_photo_fields, [self.photo.id], "caption", True
        )
        photo = Photo.objects.select_related("main_file", "owner").get(pk=self.photo.pk)

        [again] = self._queued_after_the_claim_end(
            lambda: FIELD_WRITERS["caption"](photo, True)
        )

        self.assertEqual("api.metadata.jobs.write_photo_fields", again.func)

    def test_a_rating_retry_that_finds_the_claim_held_queues_again(self) -> None:
        Photo.objects.filter(pk=self.photo.pk).update(rating=3, rating_edits=1)
        self._running_retry("rating", retry_rating_writes, [self.photo.id])
        photo = Photo.objects.select_related("main_file", "owner").get(pk=self.photo.pk)

        [again] = self._queued_after_the_claim_end(
            lambda: FIELD_WRITERS["rating"](photo, True)
        )

        self.assertEqual(RETRY_RATINGS, again.func)

    def test_a_keyword_retry_that_finds_the_claim_held_queues_again(self) -> None:
        Photo.objects.filter(pk=self.photo.pk).update(unwritten_keywords=["a"])
        self._running_retry("keywords", retry_keyword_writes, [self.photo.id])

        [again] = self._queued_after_the_claim_end(
            lambda: retry_keyword_writes([self.photo.id])
        )

        self.assertEqual(RETRY_KEYWORDS, again.func)
