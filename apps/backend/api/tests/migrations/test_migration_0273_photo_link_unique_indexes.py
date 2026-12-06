import datetime
import importlib
import os
from unittest import skipUnless
from unittest.mock import patch

from constance.test import override_config
from django.db import connection
from django.test import TestCase
from django.utils import timezone

from api.models import Photo
from api.photos.retention import empty_expired_trash

from ..utils import create_test_file, create_test_photo, create_test_user

migration = importlib.import_module("api.migrations.0273_photo_link_unique_indexes")


class SchemaEditor:
    connection = connection

    def execute(self, sql, params=()):
        with connection.cursor() as cursor:
            cursor.execute(sql, params or None)


def drop_the_unique_indexes():
    for _, table, column in migration.UNIQUE_LINKS:
        with connection.cursor() as cursor:
            constraints = connection.introspection.get_constraints(cursor, table)
            for name, entry in constraints.items():
                if entry["unique"] and set(entry["columns"]) == {"photo_id", column}:
                    cursor.execute(f'DROP INDEX "{name}"')


def add_the_unique_indexes():
    connection.check_constraints()
    migration.add_unique_indexes(None, SchemaEditor())


class PhotoLinkUniqueIndexesTest(TestCase):
    def setUp(self):
        self.owner = create_test_user()
        self.friend = create_test_user()
        self.file = create_test_file(None, self.owner, b"picture")
        self.photo = create_test_photo(owner=self.owner, main_file=self.file)
        self.photo.files.set([self.file])
        self.photo.shared_to.add(self.friend)
        drop_the_unique_indexes()
        self.files = Photo.files.through.objects.filter(photo=self.photo)
        self.shares = Photo.shared_to.through.objects.filter(photo=self.photo)

    def link_again(self):
        files, shares = self.files.model, self.shares.model
        files.objects.create(photo=self.photo, file=self.file)
        shares.objects.create(photo=self.photo, user=self.friend)

    def unique(self):
        return [
            migration._is_unique(connection, table, {"photo_id", column})
            for _, table, column in migration.UNIQUE_LINKS
        ]

    def test_the_oldest_of_each_link_stays(self):
        kept = [self.files.get().pk, self.shares.get().pk]
        self.link_again()
        self.link_again()
        other = create_test_file(None, self.owner)
        self.photo.files.add(other)

        add_the_unique_indexes()

        self.assertEqual(kept[0], self.files.get(file=self.file).pk)
        self.assertEqual(kept[1], self.shares.get().pk)
        self.assertEqual({self.file, other}, set(self.photo.files.all()))

    def test_a_link_added_again_is_the_one_that_is_there(self):
        add_the_unique_indexes()

        self.photo.files.add(self.file)
        self.photo.shared_to.add(self.friend)

        self.assertEqual([True, True], self.unique())
        self.assertEqual((1, 1), (self.files.count(), self.shares.count()))

    def test_it_can_run_twice_and_back(self):
        add_the_unique_indexes()
        add_the_unique_indexes()
        self.assertEqual([True, True], self.unique())

        migration.drop_unique_indexes(None, SchemaEditor())
        self.assertEqual([False, False], self.unique())

        self.link_again()
        add_the_unique_indexes()
        self.assertEqual((1, 1), (self.files.count(), self.shares.count()))

    def test_an_index_that_is_there_under_another_name_is_kept(self):
        add_the_unique_indexes()

        with patch.object(migration, "_delete_repeated_links") as delete:
            add_the_unique_indexes()

        delete.assert_not_called()

    def index_every_link(self, sql):
        connection.check_constraints()
        for index, table, column in migration.UNIQUE_LINKS:
            with connection.cursor() as cursor:
                cursor.execute(sql.format(index=index, table=table, column=column))

    def assert_repaired(self):
        self.assertEqual((1, 1), (self.files.count(), self.shares.count()))
        self.assertEqual([True, True], self.unique())

    def test_a_partial_unique_index_does_not_count(self):
        self.link_again()
        self.index_every_link(
            'CREATE UNIQUE INDEX "{table}_some" ON "{table}" ("photo_id", "{column}")'
            ' WHERE "id" < 0'
        )

        add_the_unique_indexes()

        self.assert_repaired()

    @skipUnless(connection.vendor == "postgresql", "only PostgreSQL has invalid indexes")
    def test_an_invalid_unique_index_does_not_count(self):
        self.index_every_link(
            'CREATE UNIQUE INDEX "{table}_repair" ON "{table}" ("photo_id", "{column}")'
        )
        self.index_every_link(
            "UPDATE pg_index SET indisvalid = false, indisready = false"
            " WHERE indexrelid = '{table}_repair'::regclass"
        )
        self.link_again()

        add_the_unique_indexes()

        self.assert_repaired()

    def test_a_plain_index_under_its_name_stops_it(self):
        self.index_every_link(
            'CREATE INDEX "{index}" ON "{table}" ("photo_id", "{column}")'
        )

        with self.assertRaisesMessage(RuntimeError, "DROP INDEX"):
            add_the_unique_indexes()

    @override_config(TRASH_RETENTION_DAYS=30)
    def test_the_retention_deletes_a_photo_it_failed_on(self):
        self.link_again()
        trashed = timezone.now() - datetime.timedelta(days=31)
        Photo.objects.filter(pk=self.photo.pk).update(
            in_trashcan=True, trashed_at=trashed
        )
        self.assertEqual(0, empty_expired_trash())
        self.assertTrue(os.path.exists(self.file.path))

        add_the_unique_indexes()

        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(1, empty_expired_trash())
        self.assertFalse(os.path.exists(self.file.path))
        self.photo.refresh_from_db()
        self.assertTrue(self.photo.removed)
