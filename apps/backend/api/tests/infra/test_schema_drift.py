import importlib.util
from pathlib import Path
from unittest import skipUnless

from django.db import connection
from django.test import TestCase

BACKEND = Path(__file__).resolve().parents[3]
_spec = importlib.util.spec_from_file_location(
    "_schema_drift_script", BACKEND / "scripts" / "schema_drift.py"
)
assert _spec is not None and _spec.loader is not None
script = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(script)


class SchemaDriftTest(TestCase):
    def test_the_database_has_what_the_models_say(self) -> None:
        self.assertEqual([], script.schema_drift(connection))

    def test_what_is_missing_is_named(self) -> None:
        with connection.cursor() as cursor:
            found = connection.introspection.get_constraints(
                cursor, "api_photo_shared_to"
            )
            for name, entry in found.items():
                if entry["unique"] and not entry["primary_key"]:
                    cursor.execute(f'DROP INDEX "{name}"')
            cursor.execute("DROP INDEX one_photo_per_main_file")

        self.assertEqual(
            [
                "api_photo: no constraint or index one_photo_per_main_file",
                "api_photo_shared_to: no unique index on photo_id, user_id",
            ],
            script.schema_drift(connection),
        )

    def replace_the_shares_index(self, sql: str) -> None:
        with connection.cursor() as cursor:
            found = connection.introspection.get_constraints(
                cursor, "api_photo_shared_to"
            )
            for name, entry in found.items():
                if entry["unique"] and not entry["primary_key"]:
                    cursor.execute(f'DROP INDEX "{name}"')
            cursor.execute(
                'CREATE UNIQUE INDEX "shares_once" ON "api_photo_shared_to"'
                f' ("photo_id", "user_id"){sql}'
            )

    def test_a_partial_unique_index_is_no_unique_index(self) -> None:
        self.replace_the_shares_index(' WHERE "id" < 0')

        self.assertEqual(
            ["api_photo_shared_to: no unique index on photo_id, user_id"],
            script.schema_drift(connection),
        )

    @skipUnless(
        connection.vendor == "postgresql", "only PostgreSQL has invalid indexes"
    )
    def test_an_invalid_unique_index_is_named(self) -> None:
        self.replace_the_shares_index("")
        with connection.cursor() as cursor:
            cursor.execute(
                "UPDATE pg_index SET indisvalid = false"
                " WHERE indexrelid = 'shares_once'::regclass"
            )

        self.assertEqual(
            [
                "api_photo_shared_to: index shares_once is invalid",
                "api_photo_shared_to: no unique index on photo_id, user_id",
            ],
            script.schema_drift(connection),
        )
