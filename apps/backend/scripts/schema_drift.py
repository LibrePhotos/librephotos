from __future__ import annotations

from collections.abc import Iterator
from typing import Any

from django.apps import apps
from django.db.backends.base.base import BaseDatabaseWrapper
from django.db.models import Field, ForeignKey, Model, UniqueConstraint


def _columns(model: type[Model], names: tuple[str, ...] | list[str]) -> tuple[str, ...]:
    return tuple(sorted(model._meta.get_field(name).column for name in names))


def _unique_together(model: type[Model]) -> Iterator[tuple[str, ...]]:
    for field in model._meta.local_fields:
        if field.unique:
            yield (field.column,)
    for names in model._meta.unique_together:
        yield _columns(model, names)
    for constraint in model._meta.constraints:
        plain = isinstance(constraint, UniqueConstraint) and constraint.fields
        if plain and constraint.condition is None:
            yield _columns(model, constraint.fields)


def _named(model: type[Model]) -> Iterator[str]:
    for index in model._meta.indexes:
        yield index.name
    for constraint in model._meta.constraints:
        yield constraint.name


def _has_foreign_key(field: Field[Any, Any]) -> bool:
    return isinstance(field, ForeignKey) and field.db_constraint


def _unusable_indexes(
    connection: BaseDatabaseWrapper, table: str
) -> tuple[set[str], set[str]]:
    with connection.cursor() as cursor:
        if connection.vendor == "sqlite":
            cursor.execute(f'PRAGMA index_list("{table}")')
            return {row[1] for row in cursor.fetchall() if row[4]}, set()
        if connection.vendor != "postgresql":
            return set(), set()
        cursor.execute(
            "SELECT found.relname, pg_index.indisvalid FROM pg_index"
            " JOIN pg_class found ON found.oid = pg_index.indexrelid"
            " WHERE pg_index.indrelid = %s::regclass"
            " AND (NOT pg_index.indisvalid OR pg_index.indpred IS NOT NULL)",
            [table],
        )
        rows = cursor.fetchall()
    return {name for name, _ in rows}, {name for name, valid in rows if not valid}


def _drift_of(
    model: type[Model], connection: BaseDatabaseWrapper
) -> Iterator[tuple[str, str]]:
    table = model._meta.db_table
    partial = {
        entry.name
        for entry in (*model._meta.constraints, *model._meta.indexes)
        if getattr(entry, "condition", None) is not None
    }
    unusable, invalid = _unusable_indexes(connection, table)
    with connection.cursor() as cursor:
        constraints = connection.introspection.get_constraints(cursor, table)
        columns = {
            column.name: column
            for column in connection.introspection.get_table_description(cursor, table)
        }
    found = [
        entry
        for name, entry in constraints.items()
        if entry["columns"]
        and None not in entry["columns"]
        and name not in partial
        and name not in unusable
    ]
    enforced = [entry for entry in found if entry["unique"] or entry["primary_key"]]
    unique = {tuple(sorted(entry["columns"])) for entry in enforced}
    led_by = {entry["columns"][0] for entry in found if entry["index"]}
    led_by |= {entry["columns"][0] for entry in enforced}
    references = {
        entry["columns"][0]: entry["foreign_key"][0]
        for entry in found
        if entry["foreign_key"]
    }
    for wanted in _unique_together(model):
        if wanted not in unique:
            yield table, f"no unique index on {', '.join(wanted)}"
    for name in _named(model):
        if name not in constraints:
            yield table, f"no constraint or index {name}"
    for name in sorted(invalid):
        yield table, f"index {name} is invalid"
    for field in model._meta.local_fields:
        column = columns.get(field.column)
        if column is None:
            yield table, f"no column {field.column}"
            continue
        if bool(column.null_ok) != field.null and not field.primary_key:
            yield (
                table,
                f"{field.column} is {'NULL' if column.null_ok else 'NOT NULL'}",
            )
        if field.db_index and field.column not in led_by:
            yield table, f"no index on {field.column}"
        if _has_foreign_key(field):
            target = field.related_model._meta.db_table
            if references.get(field.column) != target:
                yield table, f"no foreign key from {field.column} to {target}"


def schema_drift(connection: BaseDatabaseWrapper) -> list[str]:
    return sorted(
        f"{table}: {problem}"
        for model in apps.get_models(include_auto_created=True)
        if model._meta.managed and not model._meta.proxy
        for table, problem in _drift_of(model, connection)
    )
