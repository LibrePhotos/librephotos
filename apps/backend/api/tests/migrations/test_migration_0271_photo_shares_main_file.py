import importlib
from types import SimpleNamespace

from django.db import IntegrityError, connection, transaction
from django.db.migrations.loader import MigrationLoader
from django.test import TestCase

from api.models import Photo
from api.models.user import get_deleted_user

from ..utils import (
    create_test_photo,
    create_test_user,
    drop_one_photo_per_main_file,
)

MIGRATION_NAME = "0271_photo_shares_main_file"
migration = importlib.import_module(f"api.migrations.{MIGRATION_NAME}")


class PhotoSharesMainFileMigrationTest(TestCase):
    def mark(self):
        state = MigrationLoader(connection).project_state(("api", MIGRATION_NAME))
        editor = SimpleNamespace(
            connection=connection,
            execute=lambda sql: connection.cursor().execute(sql),
        )
        migration.mark_the_shared_files_of_deleted_users(state.apps, editor)

    def test_all_but_one_photo_of_a_file_of_deleted_users_are_marked(self):
        deleted = get_deleted_user()
        drop_one_photo_per_main_file()
        first = create_test_photo(owner=deleted)
        for _ in range(2):
            create_test_photo(owner=deleted, main_file=first.main_file)
        alone = create_test_photo(owner=deleted)
        theirs = create_test_photo(owner=create_test_user(), main_file=first.main_file)

        self.mark()

        marked = Photo.objects.filter(shares_main_file=True)
        self.assertEqual(2, marked.filter(main_file=first.main_file).count())
        self.assertFalse(marked.filter(pk__in=[alone.pk, theirs.pk]).exists())

    def test_one_unmarked_photo_per_main_file_and_owner(self):
        first = create_test_photo(owner=create_test_user())
        again = {"owner": first.owner, "main_file": first.main_file}

        create_test_photo(**again, shares_main_file=True)

        with self.assertRaises(IntegrityError), transaction.atomic():
            create_test_photo(**again)
