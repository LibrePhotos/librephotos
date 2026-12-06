from django.db import migrations, transaction

UNIQUE_LINKS = [
    ("api_photo_files_photo_id_file_id_uniq", "api_photo_files", "file_id"),
    ("api_photo_shared_to_photo_id_user_id_uniq", "api_photo_shared_to", "user_id"),
]
PHOTO_LINKS = [
    "api_photo_files",
    "api_photo_shared_to",
    "api_albumauto_photos",
    "api_albumplace_photos",
    "api_albumthing_photos",
    "api_albumthing_cover_photos",
    "api_albumuser_photos",
]


def _unusable_indexes(connection, table):
    with connection.cursor() as cursor:
        if connection.vendor == "sqlite":
            cursor.execute(f'PRAGMA index_list("{table}")')
            return {row[1] for row in cursor.fetchall() if row[4]}
        if connection.vendor != "postgresql":
            return set()
        cursor.execute(
            "SELECT found.relname FROM pg_index"
            " JOIN pg_class found ON found.oid = pg_index.indexrelid"
            " WHERE pg_index.indrelid = %s::regclass"
            " AND (NOT pg_index.indisvalid OR pg_index.indpred IS NOT NULL)",
            [table],
        )
        return {name for (name,) in cursor.fetchall()}


def _is_unique(connection, table, columns):
    unusable = _unusable_indexes(connection, table)
    with connection.cursor() as cursor:
        constraints = connection.introspection.get_constraints(cursor, table)
    return any(
        entry["unique"] and set(entry["columns"] or ()) == columns
        for name, entry in constraints.items()
        if name not in unusable
    )


def _may_be_null(connection, table):
    with connection.cursor() as cursor:
        columns = connection.introspection.get_table_description(cursor, table)
    return any(column.name == "photo_id" and column.null_ok for column in columns)


def _lock(schema_editor, table):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute(f'LOCK TABLE "{table}" IN ACCESS EXCLUSIVE MODE')


def _delete_repeated_links(schema_editor, table, column):
    schema_editor.execute(
        f"""
        DELETE FROM "{table}"
        WHERE "id" IN (
            SELECT "id" FROM (
                SELECT "id", ROW_NUMBER() OVER (
                    PARTITION BY "photo_id", "{column}" ORDER BY "id"
                ) AS place
                FROM "{table}"
            ) links
            WHERE links.place > 1
        )
        """
    )


def add_unique_indexes(apps, schema_editor):
    connection = schema_editor.connection
    for index, table, column in UNIQUE_LINKS:
        if _is_unique(connection, table, {"photo_id", column}):
            continue
        with transaction.atomic(using=connection.alias):
            _lock(schema_editor, table)
            _delete_repeated_links(schema_editor, table, column)
            schema_editor.execute(
                f'CREATE UNIQUE INDEX IF NOT EXISTS "{index}"'
                f' ON "{table}" ("photo_id", "{column}")'
            )
            if not _is_unique(connection, table, {"photo_id", column}):
                raise RuntimeError(
                    f'"{table}" has an index called "{index}" that is not a'
                    f" valid unique index on photo_id, {column}. Remove it with"
                    f' DROP INDEX "{index}"; and run the migrations again.'
                )


def drop_unique_indexes(apps, schema_editor):
    for index, _, _ in UNIQUE_LINKS:
        schema_editor.execute(f'DROP INDEX IF EXISTS "{index}"')


def require_a_photo(apps, schema_editor):
    connection = schema_editor.connection
    if connection.vendor != "postgresql":
        return
    for table in PHOTO_LINKS:
        if not _may_be_null(connection, table):
            continue
        with transaction.atomic(using=connection.alias):
            _lock(schema_editor, table)
            schema_editor.execute(f'DELETE FROM "{table}" WHERE "photo_id" IS NULL')
            schema_editor.execute(
                f'ALTER TABLE "{table}" ALTER COLUMN "photo_id" SET NOT NULL'
            )


class Migration(migrations.Migration):
    atomic = False

    dependencies = [
        ("api", "0272_photo_shares_main_file"),
    ]

    operations = [
        migrations.RunPython(add_unique_indexes, drop_unique_indexes),
        migrations.RunPython(require_a_photo, migrations.RunPython.noop),
    ]
