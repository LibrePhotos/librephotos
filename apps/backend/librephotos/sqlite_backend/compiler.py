import json
from collections.abc import Sequence

from django.db.models.expressions import BaseExpression
from django.db.models.lookups import In
from django.db.models.sql import compiler

type Compiled = tuple[str, tuple[str | int, ...]]

LIMIT_SHARE_OF_ONE_LIST = 4


def _json_list(values: Sequence[object]) -> str | None:
    if all(type(value) in (int, str) for value in values):
        return json.dumps(list(values))
    return None


class InListAsJson(compiler.SQLCompiler):
    def compile(self, node: BaseExpression) -> Compiled:
        sql, params = super().compile(node)
        if not isinstance(node, In) or not node.rhs_is_direct_value():
            return sql, params
        limit = self.connection.features.max_query_params
        if limit is None or len(params) <= limit // LIMIT_SHARE_OF_ONE_LIST:
            return sql, params
        lhs_sql, lhs_params = node.process_lhs(self, self.connection)
        values = list(params)[len(lhs_params) :]
        placeholders = ", ".join(["%s"] * len(values))
        if sql != f"{lhs_sql} IN ({placeholders})":
            return sql, params
        encoded = _json_list(values)
        if encoded is None:
            return sql, params
        return (
            f"{lhs_sql} IN (SELECT value FROM json_each(%s))",
            (*lhs_params, encoded),
        )


class SQLCompiler(InListAsJson):
    pass


class SQLInsertCompiler(InListAsJson, compiler.SQLInsertCompiler):
    pass


class SQLDeleteCompiler(InListAsJson, compiler.SQLDeleteCompiler):
    pass


class SQLUpdateCompiler(InListAsJson, compiler.SQLUpdateCompiler):
    pass


class SQLAggregateCompiler(InListAsJson, compiler.SQLAggregateCompiler):
    pass
