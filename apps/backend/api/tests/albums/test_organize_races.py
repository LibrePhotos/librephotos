import datetime
import uuid
from unittest.mock import patch

from django.test import TestCase
from rest_framework.test import APIClient

from api.albums import auto_albums, comments, members
from api.albums.auto_albums import generate_event_albums, regenerate_event_titles
from api.models import AlbumAuto, AlbumComment, AlbumLike, AlbumUser, LongRunningJob
from api.serializers.album_auto import AlbumAutoEditSerializer
from api.tests.utils import (
    create_test_album_auto,
    create_test_album_user,
    create_test_job,
    create_test_photo,
    create_test_user,
)


def _client(user: object) -> APIClient:
    client = APIClient()
    client.force_authenticate(user)
    return client


class EventCoverAndTitleTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.first = create_test_photo(owner=self.user)
        self.second = create_test_photo(owner=self.user)
        self.album = create_test_album_auto(owner=self.user, title="old")
        self.album.photos.add(self.first, self.second)

    def test_a_cover_picked_while_the_titles_regenerate_is_kept(self) -> None:
        real_generate = AlbumAuto._generate_title
        answers: list[int] = []

        def pick_then_generate(album: AlbumAuto) -> None:
            if not answers:
                answers.append(
                    _client(self.user)
                    .patch(
                        f"/api/albums/auto/{self.album.id}/",
                        {"cover_photo": str(self.second.id)},
                        format="json",
                    )
                    .status_code
                )
            real_generate(album)

        with patch.object(AlbumAuto, "_generate_title", pick_then_generate):
            regenerate_event_titles(self.user, uuid.uuid4())

        self.album.refresh_from_db()
        self.assertEqual([200], answers)
        self.assertEqual(self.second.pk, self.album.cover_photo_id)
        self.assertNotEqual("old", self.album.title)

    def test_a_cover_pick_does_not_put_back_an_older_title(self) -> None:
        real_validate = AlbumAutoEditSerializer.validate_cover_photo
        regenerated: list[str] = []

        def regenerate_then_validate(
            serializer: AlbumAutoEditSerializer, photo: object
        ) -> object:
            if not regenerated:
                fresh = AlbumAuto.objects.get(pk=self.album.pk)
                fresh._generate_title()
                regenerated.append(fresh.title)
            return real_validate(serializer, photo)

        with patch.object(
            AlbumAutoEditSerializer, "validate_cover_photo", regenerate_then_validate
        ):
            response = _client(self.user).patch(
                f"/api/albums/auto/{self.album.id}/",
                {"cover_photo": str(self.second.id)},
                format="json",
            )

        self.assertEqual(200, response.status_code)
        self.album.refresh_from_db()
        self.assertEqual(regenerated, [self.album.title])
        self.assertNotEqual("old", self.album.title)
        self.assertEqual(self.second.pk, self.album.cover_photo_id)


class EventDeletedDuringGenerationTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        taken = datetime.datetime(2024, 5, 1, 12, tzinfo=datetime.UTC)
        for minutes in (0, 30):
            create_test_photo(
                owner=self.user,
                exif_timestamp=taken + datetime.timedelta(minutes=minutes),
            )

    def _job(self, job_type: int) -> LongRunningJob:
        return create_test_job(self.user, job_type)

    def test_the_title_run_skips_a_deleted_event(self) -> None:
        job = self._job(LongRunningJob.JOB_GENERATE_AUTO_ALBUMS)
        generate_event_albums(self.user, job.job_id)
        album = AlbumAuto.objects.get(owner=self.user)
        real_check = LongRunningJob.stop_if_cancelled

        def deleted_meanwhile(run: LongRunningJob) -> None:
            AlbumAuto.objects.filter(pk=album.pk).delete()
            real_check(run)

        titles = self._job(LongRunningJob.JOB_GENERATE_AUTO_ALBUM_TITLES)
        with patch.object(LongRunningJob, "stop_if_cancelled", deleted_meanwhile):
            regenerate_event_titles(self.user, titles.job_id)

        titles.refresh_from_db()
        self.assertFalse(titles.failed, titles.result)
        self.assertTrue(titles.finished)
        self.assertFalse(AlbumAuto.objects.filter(pk=album.pk).exists())

    def test_the_event_run_skips_a_deleted_event(self) -> None:
        real_find = auto_albums._event_album
        deleted: list[int] = []

        def deleted_meanwhile(
            *args: object, **kwargs: object
        ) -> tuple[AlbumAuto, bool]:
            album, changed = real_find(*args, **kwargs)
            deleted.append(album.pk)
            AlbumAuto.objects.filter(pk=album.pk).delete()
            return album, changed

        job = self._job(LongRunningJob.JOB_GENERATE_AUTO_ALBUMS)
        with patch.object(auto_albums, "_event_album", deleted_meanwhile):
            generate_event_albums(self.user, job.job_id)

        job.refresh_from_db()
        self.assertEqual(1, len(deleted))
        self.assertFalse(job.failed, job.result)
        self.assertFalse(AlbumAuto.objects.filter(pk=deleted[0]).exists())


class CommentAndPhotoLeavingTest(TestCase):
    def setUp(self) -> None:
        self.owner = create_test_user()
        self.member = create_test_user()
        self.photo = create_test_photo(owner=self.owner)
        self.album = create_test_album_user(owner=self.owner)
        self.album.photos.add(self.photo)
        self.album.shared_to.add(self.member)
        self.url = f"/api/albums/user/{self.album.id}/photos/{self.photo.id}/"

    def _remove(self) -> int:
        return (
            _client(self.owner)
            .patch(
                f"/api/albums/user/edit/{self.album.id}/",
                {"removedPhotos": [self.photo.image_hash]},
                format="json",
            )
            .status_code
        )

    def test_a_comment_posted_while_the_photo_leaves_is_refused(self) -> None:
        real_clean = comments.clean_text
        removals: list[int] = []

        def remove_then_clean(text: str) -> str:
            if not removals:
                removals.append(self._remove())
            return real_clean(text)

        with patch.object(comments, "clean_text", remove_then_clean):
            posted = _client(self.member).post(
                self.url + "comments/", {"text": "nice"}, format="json"
            )

        self.assertEqual([200], removals)
        self.assertEqual(404, posted.status_code)
        self.assertFalse(
            AlbumComment.objects.filter(album=self.album, photo=self.photo).exists()
        )

    def test_a_like_given_while_the_photo_leaves_is_refused(self) -> None:
        real_hold = comments._hold_thread
        removals: list[int] = []

        def remove_then_hold(album: AlbumUser, photo: object) -> None:
            if not removals:
                removals.append(self._remove())
            real_hold(album, photo)

        with patch.object(comments, "_hold_thread", remove_then_hold):
            liked = _client(self.member).put(self.url + "likes/", format="json")

        self.assertEqual([200], removals)
        self.assertEqual(404, liked.status_code)
        self.assertFalse(AlbumLike.objects.filter(album=self.album).exists())

    def test_a_double_tapped_like_is_one_like(self) -> None:
        real_hold = comments._hold_thread
        taps: list[int] = []

        def tap_again(album: AlbumUser, photo: object) -> None:
            real_hold(album, photo)
            if not taps:
                taps.append(0)
                taps[0] = (
                    _client(self.member)
                    .put(self.url + "likes/", format="json")
                    .status_code
                )

        with patch.object(comments, "_hold_thread", tap_again):
            liked = _client(self.member).put(self.url + "likes/", format="json")

        self.assertEqual(1, len(taps))
        self.assertIn(liked.status_code, (200, 201, 204))
        self.assertEqual(
            1, AlbumLike.objects.filter(album=self.album, user=self.member).count()
        )

    def test_every_removal_locks_the_album(self) -> None:
        real_lock = members.lock_album
        locked: list[int] = []

        def record(album: AlbumUser) -> None:
            locked.append(album.pk)
            real_lock(album)

        with patch.object(members, "lock_album", record):
            self.assertEqual(200, self._remove())

        self.assertEqual([self.album.pk], locked)
        self.assertFalse(self.album.photos.filter(pk=self.photo.pk).exists())
