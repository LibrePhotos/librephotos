import ast
import re
import unittest
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[3]
REPO_ROOT = Path(__file__).resolve().parents[5]
TESTS_ROOT = BACKEND_ROOT / "api" / "tests"
WORKFLOW = REPO_ROOT / ".github" / "workflows" / "test-backend.yml"


def comparison_with_postgres(node: ast.AST) -> str | None:
    if not isinstance(node, ast.Compare) or len(node.ops) != 1 or len(node.comparators) != 1:
        return None
    left = node.left
    if not isinstance(left, ast.Attribute) or left.attr != "vendor":
        return None
    connection = left.value
    if isinstance(connection, ast.Name):
        if connection.id != "connection":
            return None
    elif isinstance(connection, ast.Attribute):
        if connection.attr != "connection":
            return None
        if not isinstance(connection.value, ast.Name) or connection.value.id != "django.db":
            return None
    else:
        return None
    comparator = node.comparators[0]
    if not isinstance(comparator, ast.Constant) or comparator.value != "postgresql":
        return None
    if isinstance(node.ops[0], ast.Eq):
        return "=="
    if isinstance(node.ops[0], ast.NotEq):
        return "!="
    return None


def call_name(node: ast.AST) -> str:
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        return node.attr
    return ""


def postgres_only_decorator(node: ast.AST) -> bool:
    if not isinstance(node, ast.Call) or not node.args:
        return False
    name = call_name(node.func)
    comparison = comparison_with_postgres(node.args[0])
    if name == "skipUnless":
        return comparison == "=="
    if name == "skipIf":
        return comparison == "!="
    return False


def postgres_only_setup_skip(tree: ast.AST) -> bool:
    for node in ast.walk(tree):
        if not isinstance(node, ast.If) or comparison_with_postgres(node.test) != "!=":
            continue
        for statement in node.body:
            if any(
                isinstance(child, ast.Call) and call_name(child.func) == "skipTest"
                for child in ast.walk(statement)
            ):
                return True
    return False


def module_needs_postgres(tree: ast.AST) -> bool:
    if postgres_only_setup_skip(tree):
        return True
    return any(
        postgres_only_decorator(decorator)
        for node in ast.walk(tree)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
        for decorator in node.decorator_list
    )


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


class PostgresCiCoverageTest(unittest.TestCase):
    def test_every_postgres_only_module_is_listed_in_the_postgres_job(self) -> None:
        listed = postgres_job_modules()
        missing: list[str] = []
        for path in TESTS_ROOT.rglob("test*.py"):
            tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
            if module_needs_postgres(tree):
                name = module_name(path)
                if name not in listed:
                    missing.append(name)
        self.assertEqual(
            missing,
            [],
            "Add these PostgreSQL-only test modules to the task-queue-postgres job: "
            + ", ".join(sorted(missing)),
        )

    def test_detects_skip_unless_decorator(self) -> None:
        tree = ast.parse(
            "@skipUnless(connection.vendor == 'postgresql', 'Postgres')\n"
            "def test_postgres_only(self) -> None:\n"
            "    pass\n"
        )
        self.assertTrue(module_needs_postgres(tree))

    def test_detects_setup_skip(self) -> None:
        tree = ast.parse(
            "def setUp(self) -> None:\n"
            "    if connection.vendor != 'postgresql':\n"
            "        self.skipTest('Postgres')\n"
        )
        self.assertTrue(module_needs_postgres(tree))

    def test_does_not_flag_a_postgres_excluding_decorator(self) -> None:
        tree = ast.parse(
            "@skipIf(connection.vendor == 'postgresql', 'SQLite only')\n"
            "def test_sqlite_only(self) -> None:\n"
            "    pass\n"
        )
        self.assertFalse(module_needs_postgres(tree))
