import importlib.util
from pathlib import Path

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
