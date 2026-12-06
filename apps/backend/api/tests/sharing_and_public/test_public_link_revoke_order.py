from unittest import mock

from django.db import connection
from django.db.models import QuerySet
from django.test import TransactionTestCase
from rest_framework.test import APIClient

from api.models import AlbumUser, Photo
from api.models.album_user_share import AlbumUserShare
from api.models.photo_share import PhotoShare
from api.tests.utils import create_test_album_user, create_test_photo, create_test_user
from api.views import public_photos


class SavesSeenInsideTheLock:
    def __init__(self, model, locked_model):
        self.model = model
        self.locked_model = locked_model
        self.locks = []
        self.saves = []

    def __enter__(self):
        real_lock = QuerySet.select_for_update
        real_save = self.model.save
        seen = self

        def lock(queryset, *args, **kwargs):
            seen.locks.append((queryset.model, connection.in_atomic_block))
            return real_lock(queryset, *args, **kwargs)

        def save(instance, *args, **kwargs):
            seen.saves.append(
                (connection.in_atomic_block, (self.locked_model, True) in seen.locks)
            )
            return real_save(instance, *args, **kwargs)

        self.patches = [
            mock.patch.object(QuerySet, "select_for_update", lock),
            mock.patch.object(self.model, "save", save),
        ]
        for patch in self.patches:
            patch.start()
        return self

    def __exit__(self, *exc):
        for patch in reversed(self.patches):
            patch.stop()


class PublicLinkWritesHoldTheirParentRowTest(TransactionTestCase):
    def setUp(self):
        self.owner = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.owner)

    def test_every_photo_link_write_loads_and_saves_under_the_photo_lock(self):
        photo = create_test_photo(owner=self.owner)
        for action in ("enable", "rotate", "disable"):
            with self.subTest(action=action):
                with SavesSeenInsideTheLock(PhotoShare, Photo) as seen:
                    response = self.client.post(
                        "/api/photo/share/",
                        {"photo_id": str(photo.pk), "action": action},
                        format="json",
                    )
                self.assertEqual(response.status_code, 200, response.content)
                self.assertEqual(set(seen.saves), {(True, True)})

    def test_every_album_link_write_loads_and_saves_under_the_album_lock(self):
        album = create_test_album_user(owner=self.owner)
        for public in (True, False):
            with self.subTest(public=public):
                with SavesSeenInsideTheLock(AlbumUserShare, AlbumUser) as seen:
                    response = self.client.post(
                        "/api/useralbum/makepublic/",
                        {"album_id": album.pk, "val_public": public},
                        format="json",
                    )
                self.assertEqual(response.status_code, 200, response.content)
                self.assertEqual(set(seen.saves), {(True, True)})


class PublicLinkWritesCheckTheOwnerUnderTheLockTest(TransactionTestCase):
    def setUp(self):
        self.owner = create_test_user()
        self.next_owner = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.owner)

    def test_a_photo_that_changed_owner_before_the_lock_is_refused(self):
        photo = create_test_photo(owner=self.owner)
        real = public_photos._owned_photo

        def owned_then_moved(user, photo_id):
            found = real(user, photo_id)
            Photo.objects.filter(pk=photo.pk).update(owner=self.next_owner)
            return found

        with mock.patch.object(public_photos, "_owned_photo", owned_then_moved):
            response = self.client.post(
                "/api/photo/share/",
                {"photo_id": str(photo.pk), "action": "enable"},
                format="json",
            )
        self.assertEqual(response.status_code, 404, response.content)
        self.assertFalse(PhotoShare.objects.filter(photo=photo, enabled=True).exists())

    def test_an_album_that_changed_owner_before_the_lock_is_refused(self):
        album = create_test_album_user(owner=self.owner)
        real = AlbumUser.objects.get

        def got_then_moved(*args, **kwargs):
            found = real(*args, **kwargs)
            AlbumUser.objects.filter(pk=album.pk).update(owner=self.next_owner)
            return found

        with mock.patch.object(AlbumUser.objects, "get", got_then_moved):
            response = self.client.post(
                "/api/useralbum/makepublic/",
                {"album_id": album.pk, "val_public": True},
                format="json",
            )
        self.assertEqual(response.status_code, 403, response.content)
        self.assertFalse(
            AlbumUserShare.objects.filter(album=album, enabled=True).exists()
        )
