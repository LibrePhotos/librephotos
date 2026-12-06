from unittest import mock

from django.db import connection
from django.db.models import QuerySet
from django.test import TransactionTestCase
from rest_framework.test import APIClient

from api.models import DeletionLog, Photo
from api.tests.utils import create_test_photo, create_test_user

URL = "/api/photosedit/share/"


class WritesSeenUnderThePhotoLock:
    def __init__(self):
        self.locked = []
        self.writes = []

    def __enter__(self):
        real_lock = QuerySet.select_for_update
        real_bulk_create = QuerySet.bulk_create
        real_delete = QuerySet.delete
        seen = self

        def lock(queryset, *args, **kwargs):
            if queryset.model is Photo and connection.in_atomic_block:
                seen.locked.append(True)
            return real_lock(queryset, *args, **kwargs)

        def record(queryset):
            if queryset.model in (DeletionLog, Photo.shared_to.through):
                seen.writes.append(
                    (queryset.model, connection.in_atomic_block, bool(seen.locked))
                )

        def bulk_create(queryset, *args, **kwargs):
            record(queryset)
            return real_bulk_create(queryset, *args, **kwargs)

        def delete(queryset, *args, **kwargs):
            record(queryset)
            return real_delete(queryset, *args, **kwargs)

        self.patches = [
            mock.patch.object(QuerySet, "select_for_update", lock),
            mock.patch.object(QuerySet, "bulk_create", bulk_create),
            mock.patch.object(QuerySet, "delete", delete),
        ]
        for patch in self.patches:
            patch.start()
        return self

    def __exit__(self, *exc):
        for patch in reversed(self.patches):
            patch.stop()


class PhotoShareWritesUnderThePhotoLockTest(TransactionTestCase):
    def setUp(self):
        self.owner = create_test_user()
        self.recipient = create_test_user()
        self.photo = create_test_photo(owner=self.owner)
        self.client = APIClient()
        self.client.force_authenticate(self.owner)

    def post(self, shared, target=None):
        body = {
            "image_hashes": [self.photo.image_hash],
            "val_shared": shared,
            "target_user_id": target or self.recipient.id,
        }
        return self.client.post(URL, body, format="json")

    def test_a_share_and_an_unshare_write_under_the_photo_lock(self):
        for shared in (False, True):
            with self.subTest(shared=shared):
                with WritesSeenUnderThePhotoLock() as seen:
                    response = self.post(shared)
                self.assertEqual(response.status_code, 200, response.content)
                self.assertEqual(
                    {model for model, _, _ in seen.writes},
                    {Photo.shared_to.through, DeletionLog},
                )
                self.assertTrue(all(inside for _, inside, _ in seen.writes))
                self.assertTrue(all(locked for _, _, locked in seen.writes))

    def test_the_tombstone_follows_the_last_request(self):
        self.assertEqual(self.post(True).status_code, 200)
        self.assertEqual(self.post(False).status_code, 200)
        tombstones = DeletionLog.objects.owned_by(self.recipient).filter(
            entity=DeletionLog.ENTITY_PHOTO, entity_id=str(self.photo.pk)
        )
        self.assertEqual(tombstones.count(), 1)
        self.assertEqual(self.post(True).status_code, 200)
        self.assertEqual(tombstones.count(), 0)

    def test_an_unknown_recipient_is_a_404(self):
        unknown = max(self.owner.pk, self.recipient.pk) + 1000
        for shared in (True, False):
            with self.subTest(shared=shared):
                self.assertEqual(self.post(shared, unknown).status_code, 404)
