import ast
import re
import unittest
from collections.abc import Callable, Iterator
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[3]
REPO_ROOT = Path(__file__).resolve().parents[5]
TESTS_ROOT = BACKEND_ROOT / "api" / "tests"
WORKFLOW = REPO_ROOT / ".github" / "workflows" / "test-backend.yml"
ENGINES = {
    "postgresql": "django.db.backends.postgresql",
    "sqlite": "django.db.backends.sqlite3",
}
DEPTH = 8

Definition = ast.expr | ast.FunctionDef
Value = str | tuple[object, ...]


def call_name(node: ast.AST) -> str:
    if isinstance(node, ast.Call):
        return call_name(node.func)
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        return node.attr
    return ""


def is_connection(node: ast.expr) -> bool:
    if isinstance(node, ast.Name):
        return node.id == "connection"
    if isinstance(node, ast.Attribute):
        return node.attr == "connection"
    return isinstance(node, ast.Subscript) and call_name(node.value) == "connections"


def is_vendor(node: ast.expr) -> bool:
    return (
        isinstance(node, ast.Attribute)
        and node.attr == "vendor"
        and is_connection(node.value)
    )


def is_engine(node: ast.expr) -> bool:
    return (
        isinstance(node, ast.Subscript)
        and isinstance(node.slice, ast.Constant)
        and node.slice.value == "ENGINE"
    )


def returned(function: ast.FunctionDef) -> ast.expr | None:
    statements = [
        statement
        for statement in function.body
        if not isinstance(statement, (ast.Import, ast.ImportFrom))
    ]
    if len(statements) == 1 and isinstance(statements[0], ast.Return):
        return statements[0].value
    return None


def kleene(values: list[bool | None], decisive: bool) -> bool | None:
    if decisive in values:
        return decisive
    if None in values:
        return None
    return not decisive


def compared(op: ast.cmpop, left: Value, right: Value) -> bool | None:
    if isinstance(op, (ast.Eq, ast.NotEq)):
        return (left == right) == isinstance(op, ast.Eq)
    if not isinstance(op, (ast.In, ast.NotIn)):
        return None
    if isinstance(right, tuple) or (isinstance(left, str) and isinstance(right, str)):
        return (left in right) == isinstance(op, ast.In)
    return None


class Scope:
    def __init__(self, tree: ast.Module, load: Callable[[str], Scope | None]):
        self.load = load
        self.definitions: dict[str, Definition] = {}
        self.imported: dict[str, tuple[str, str]] = {}
        for statement in tree.body:
            self.define(statement)

    def define(self, statement: ast.stmt) -> None:
        if isinstance(statement, ast.FunctionDef):
            self.definitions[statement.name] = statement
        elif isinstance(statement, ast.Assign) and len(statement.targets) == 1:
            target = statement.targets[0]
            if isinstance(target, ast.Name):
                self.definitions[target.id] = statement.value
        elif isinstance(statement, ast.ImportFrom) and statement.module:
            for alias in statement.names:
                name = alias.asname or alias.name
                self.imported[name] = (statement.module, alias.name)

    def resolve(self, name: str) -> tuple[Scope, Definition] | None:
        if name in self.definitions:
            return self, self.definitions[name]
        module, original = self.imported.get(name, ("", ""))
        other = self.load(module) if module.startswith("api.tests") else None
        if other is not None and original in other.definitions:
            return other, other.definitions[original]
        return None

    def expression(self, node: ast.expr) -> tuple[Scope, ast.expr] | None:
        named = isinstance(node, ast.Name)
        called = isinstance(node, ast.Call) and not node.args and not node.keywords
        found = self.resolve(call_name(node)) if named or called else None
        if found is None:
            return None
        scope, definition = found
        if named and isinstance(definition, ast.expr):
            return scope, definition
        if called and isinstance(definition, ast.FunctionDef):
            body = returned(definition)
            return None if body is None else (scope, body)
        return None

    def value(self, node: ast.expr, vendor: str, depth: int) -> Value | None:
        if is_vendor(node):
            return vendor
        if is_engine(node):
            return ENGINES[vendor]
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            return node.value
        if isinstance(node, (ast.Tuple, ast.List, ast.Set)):
            items = [self.value(item, vendor, depth) for item in node.elts]
            return None if None in items else tuple(items)
        found = self.expression(node) if depth < DEPTH else None
        if found is None:
            return None
        return found[0].value(found[1], vendor, depth + 1)

    def truth(self, node: ast.expr, vendor: str, depth: int = 0) -> bool | None:
        if isinstance(node, ast.BoolOp):
            values = [self.truth(value, vendor, depth) for value in node.values]
            return kleene(values, isinstance(node.op, ast.Or))
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.Not):
            inner = self.truth(node.operand, vendor, depth)
            return None if inner is None else not inner
        if isinstance(node, ast.Compare) and len(node.ops) == 1:
            return self.comparison(node, vendor, depth)
        if isinstance(node, ast.Constant) and isinstance(node.value, bool):
            return node.value
        found = self.expression(node) if depth < DEPTH else None
        if found is None:
            return None
        return found[0].truth(found[1], vendor, depth + 1)

    def comparison(self, node: ast.Compare, vendor: str, depth: int) -> bool | None:
        left = self.value(node.left, vendor, depth)
        right = self.value(node.comparators[0], vendor, depth)
        if left is None or right is None:
            return None
        return compared(node.ops[0], left, right)

    def skips_on(self, test: ast.expr, skip_when: bool, vendor: str) -> bool | None:
        truth = self.truth(test, vendor)
        return None if truth is None else truth == skip_when


def skips(statement: ast.stmt) -> bool:
    if isinstance(statement, ast.Expr) and isinstance(statement.value, ast.Call):
        return call_name(statement.value) == "skipTest"
    if isinstance(statement, ast.Raise) and statement.exc is not None:
        return call_name(statement.exc) == "SkipTest"
    return False


def skip_guards(tree: ast.AST) -> Iterator[tuple[ast.expr, bool]]:
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and node.args:
            name = call_name(node)
            if name in ("skipIf", "skipUnless"):
                yield node.args[0], name == "skipIf"
        elif isinstance(node, ast.If):
            if any(skips(statement) for statement in node.body):
                yield node.test, True
            if any(skips(statement) for statement in node.orelse):
                yield node.test, False


class TestModules:
    def __init__(self, read: Callable[[str], str | None]):
        self.read = read
        self.scopes: dict[str, Scope | None] = {}

    def load(self, module: str) -> Scope | None:
        if module not in self.scopes:
            source = self.read(module)
            self.scopes[module] = (
                None if source is None else Scope(ast.parse(source), self.load)
            )
        return self.scopes[module]

    def needs_postgres(self, module: str) -> bool:
        scope = self.load(module)
        if scope is None:
            return False
        tree = ast.parse(self.read(module) or "")
        return any(
            scope.skips_on(test, skip_when, "sqlite") is True
            and scope.skips_on(test, skip_when, "postgresql") is not True
            for test, skip_when in skip_guards(tree)
        )


def read_test_module(module: str) -> str | None:
    path = BACKEND_ROOT.joinpath(*module.split(".")).with_suffix(".py")
    return path.read_text(encoding="utf-8") if path.is_file() else None


def postgres_job_modules() -> set[str]:
    lines = WORKFLOW.read_text(encoding="utf-8").splitlines()
    start = lines.index("  task-queue-postgres:")
    end = len(lines)
    for index in range(start + 1, len(lines)):
        line = lines[index]
        if line.startswith("  ") and not line.startswith("    ") and line.strip():
            end = index
            break
    job = "\n".join(lines[start:end])
    return set(re.findall(r"api\.tests(?:\.[A-Za-z0-9_]+)+", job))


def module_name(path: Path) -> str:
    relative = path.relative_to(BACKEND_ROOT).with_suffix("")
    return ".".join(relative.parts)


def postgres_only(source: str, **others: str) -> bool:
    sources = {"api.tests.subject": source} | {
        f"api.tests.{name}": text for name, text in others.items()
    }
    return TestModules(sources.get).needs_postgres("api.tests.subject")


class PostgresCiCoverageTest(unittest.TestCase):
    def test_every_postgres_only_module_is_listed_in_the_postgres_job(self) -> None:
        listed = postgres_job_modules()
        modules = TestModules(read_test_module)
        missing = sorted(
            name
            for name in map(module_name, TESTS_ROOT.rglob("test*.py"))
            if name not in listed and modules.needs_postgres(name)
        )
        self.assertEqual(
            missing,
            [],
            "Add these PostgreSQL-only test modules to the task-queue-postgres job: "
            + ", ".join(missing),
        )

    def test_the_postgres_job_lists_only_modules_that_exist(self) -> None:
        missing = sorted(
            name for name in postgres_job_modules() if read_test_module(name) is None
        )
        self.assertEqual(missing, [])

    def test_detects_skip_unless_postgresql(self) -> None:
        self.assertTrue(
            postgres_only(
                "@skipUnless(connection.vendor == 'postgresql', 'Postgres')\n"
                "def test_it(self): pass\n"
            )
        )

    def test_detects_a_skip_in_set_up(self) -> None:
        self.assertTrue(
            postgres_only(
                "def setUp(self):\n"
                "    if connection.vendor != 'postgresql':\n"
                "        self.skipTest('Postgres')\n"
            )
        )

    def test_detects_a_skip_on_sqlite(self) -> None:
        self.assertTrue(
            postgres_only(
                "def setUp(self):\n"
                "    if connection.vendor == 'sqlite':\n"
                "        self.skipTest('threads')\n"
            )
        )

    def test_detects_the_module_path_to_the_connection(self) -> None:
        self.assertTrue(
            postgres_only(
                "@unittest.skipIf(django.db.connection.vendor != 'postgresql', 'x')\n"
                "def test_it(self): pass\n"
            )
        )

    def test_detects_a_named_connection(self) -> None:
        self.assertTrue(
            postgres_only(
                "@skipUnless(connections['default'].vendor == 'postgresql', 'x')\n"
                "def test_it(self): pass\n"
            )
        )

    def test_detects_raising_skip_test_in_set_up_class(self) -> None:
        self.assertTrue(
            postgres_only(
                "@classmethod\n"
                "def setUpClass(cls):\n"
                "    if connection.vendor != 'postgresql':\n"
                "        raise unittest.SkipTest('Postgres')\n"
            )
        )

    def test_detects_a_skip_in_the_else_branch(self) -> None:
        self.assertTrue(
            postgres_only(
                "def setUp(self):\n"
                "    if connection.vendor == 'postgresql':\n"
                "        self.lock = True\n"
                "    else:\n"
                "        raise SkipTest\n"
            )
        )

    def test_detects_a_vendor_in_a_tuple(self) -> None:
        self.assertTrue(
            postgres_only(
                "@skipUnless(connection.vendor in ('postgresql',), 'x')\n"
                "def test_it(self): pass\n"
            )
        )

    def test_detects_a_vendor_not_in_a_tuple(self) -> None:
        self.assertTrue(
            postgres_only(
                "@skipIf(connection.vendor not in {'postgresql'}, 'x')\n"
                "def test_it(self): pass\n"
            )
        )

    def test_detects_the_engine_setting(self) -> None:
        self.assertTrue(
            postgres_only(
                "@skipUnless('postgresql' in settings.DATABASES['default']['ENGINE'],"
                " 'x')\n"
                "def test_it(self): pass\n"
            )
        )

    def test_detects_a_constant(self) -> None:
        self.assertTrue(
            postgres_only(
                "ON_SQLITE = connection.vendor == 'sqlite'\n"
                "@skipIf(ON_SQLITE, 'x')\n"
                "def test_it(self): pass\n"
            )
        )

    def test_detects_a_decorator_kept_in_a_name(self) -> None:
        self.assertTrue(
            postgres_only(
                "requires_postgres = skipUnless(connection.vendor == 'postgresql', 'x')\n"
                "@requires_postgres\n"
                "def test_it(self): pass\n"
            )
        )

    def test_detects_a_helper_function(self) -> None:
        self.assertTrue(
            postgres_only(
                "def on_postgres():\n"
                "    from django.db import connection\n"
                "    return connection.vendor == 'postgresql'\n"
                "def setUp(self):\n"
                "    if not on_postgres():\n"
                "        self.skipTest('x')\n"
            )
        )

    def test_detects_a_helper_imported_from_another_test_module(self) -> None:
        self.assertTrue(
            postgres_only(
                "from api.tests.helpers import ON_POSTGRES\n"
                "@skipUnless(ON_POSTGRES, 'x')\n"
                "def test_it(self): pass\n",
                helpers="ON_POSTGRES = connection.vendor == 'postgresql'\n",
            )
        )

    def test_detects_postgresql_combined_with_another_condition(self) -> None:
        self.assertTrue(
            postgres_only(
                "@skipUnless(connection.vendor == 'postgresql' and HAS_TOOL, 'x')\n"
                "def test_it(self): pass\n"
            )
        )

    def test_leaves_out_a_test_that_excludes_postgresql(self) -> None:
        self.assertFalse(
            postgres_only(
                "@skipIf(connection.vendor == 'postgresql', 'SQLite only')\n"
                "def test_it(self): pass\n"
            )
        )

    def test_leaves_out_a_sqlite_only_test(self) -> None:
        self.assertFalse(
            postgres_only(
                "requires_sqlite = skipUnless(connection.vendor == 'sqlite', 'x')\n"
                "@requires_sqlite\n"
                "def test_it(self): pass\n"
            )
        )

    def test_leaves_out_a_vendor_branch_that_does_not_skip(self) -> None:
        self.assertFalse(
            postgres_only(
                "def setUp(self):\n"
                "    if connection.vendor == 'sqlite':\n"
                "        self.database = 'file'\n"
            )
        )

    def test_leaves_out_a_skip_that_is_not_about_the_database(self) -> None:
        self.assertFalse(
            postgres_only(
                "@skipUnless(sys.platform == 'win32', 'Windows')\n"
                "def test_it(self): pass\n"
            )
        )

    def test_leaves_out_a_skip_either_way(self) -> None:
        self.assertFalse(
            postgres_only(
                "@skipUnless(connection.vendor == 'postgresql' or HAS_TOOL, 'x')\n"
                "def test_it(self): pass\n"
            )
        )
