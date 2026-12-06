import sqlite3
import uuid
from contextlib import contextmanager
from unittest import skipUnless

from django.db import connection
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import Photo
from api.tests.utils import create_test_photos, create_test_user


@contextmanager
def variable_limit(limit):
    connection.ensure_connection()
    raw = connection.connection
    before = raw.getlimit(sqlite3.SQLITE_LIMIT_VARIABLE_NUMBER)
    raw.setlimit(sqlite3.SQLITE_LIMIT_VARIABLE_NUMBER, limit)
    try:
        yield
    finally:
        raw.setlimit(sqlite3.SQLITE_LIMIT_VARIABLE_NUMBER, before)


@skipUnless(connection.vendor == "sqlite", "SQLite's limit on bound variables")
class LongInListTest(TestCase):
    def setUp(self):
        self.user = create_test_user()

    def test_more_ids_than_sqlite_binds_in_one_statement(self):
        photo = create_test_photos(number_of_photos=1, owner=self.user)[0]
        ids = [uuid.uuid4() for _ in range(40_000)] + [photo.pk]

        self.assertEqual(
            [photo.pk],
            list(Photo.objects.filter(pk__in=ids).values_list("pk", flat=True)),
        )
        self.assertFalse(Photo.objects.filter(pk__in=ids).exclude(pk=photo.pk).exists())

    def test_a_long_list_matches_what_a_short_one_matches(self):
        photos = create_test_photos(number_of_photos=30, owner=self.user)
        hashes = [photo.image_hash for photo in photos[:20]]
        pks = [photo.pk for photo in photos[:20]]

        with variable_limit(20):
            by_hash = set(
                Photo.objects.filter(image_hash__in=hashes).values_list("pk", flat=True)
            )
            by_pk = set(Photo.objects.filter(pk__in=pks).values_list("pk", flat=True))
            left = set(Photo.objects.exclude(pk__in=pks).values_list("pk", flat=True))

        self.assertEqual(set(pks), by_hash)
        self.assertEqual(set(pks), by_pk)
        self.assertEqual({photo.pk for photo in photos[20:]}, left)

    def test_recently_added_lists_a_day_with_more_photos_than_sqlite_binds(self):
        create_test_photos(
            number_of_photos=30, owner=self.user, added_on=timezone.now()
        )
        client = APIClient()
        client.force_authenticate(user=self.user)

        with variable_limit(20):
            response = client.get("/api/photos/recentlyadded/")

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(30, len(response.json()["results"]))
