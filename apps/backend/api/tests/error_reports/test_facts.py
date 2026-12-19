import tempfile
from pathlib import Path
from unittest import mock

from django.test import SimpleTestCase, override_settings

from api.error_reports import facts
from api.error_reports.facts import (
    ServerFacts,
    arch_name,
    build_release,
    checkout_commit,
    install_name,
    kernel_version,
    operating_system,
    process_role,
    typed_in_shell,
)
from api.error_reports.scrub import JsonObject

COMMANDS = {"scan": "api", "migrate": "django", "shell": "django", "run_workers": "api"}
SHA = "36c95c9c7f0a1b2c3d4e5f60718293a4b5c6d7e8"


def stack(*frames: JsonObject) -> JsonObject:
    return {
        "exception": {"values": [{"type": "E", "stacktrace": {"frames": list(frames)}}]}
    }


class ProcessRoleTest(SimpleTestCase):
    def test_roles_of_the_docker_and_source_processes(self) -> None:
        cases = [
            (
                ["/code/librephotos/web_server.py", "librephotos.asgi:application"],
                "web",
            ),
            (["manage.py", "run_workers"], "worker"),
            (["manage.py", "runserver", "0.0.0.0:8001"], "web"),
            (["manage.py", "scan", "--full"], "scan"),
            (["manage.py", "shell", "-c", "1/0"], "shell"),
            (["manage.py", "made_up_command"], "other"),
            (["-c"], "other"),
            ([], "other"),
        ]
        for argv, role in cases:
            with self.subTest(argv=argv):
                self.assertEqual(process_role(argv, COMMANDS, app=False), role)

    def test_roles_of_the_desktop_app_processes(self) -> None:
        cases = [
            (["C:\\Program Files\\LibrePhotos\\librephotos.exe"], "web"),
            (["librephotos", "--data-dir", "D:\\Fotos", "run", "--no-browser"], "web"),
            (["librephotos-worker.exe", "manage", "run_workers"], "worker"),
            (["librephotos.exe", "manage", "migrate", "--noinput"], "migrate"),
            (
                [
                    "librephotos-thumbnails.exe",
                    "service",
                    "thumbnail",
                    "--replica",
                    "1",
                ],
                "thumbnail",
            ),
            (["librephotos.exe", "service"], "other"),
            (["librephotos.exe", "service", "../../Users/anna"], "unknown"),
        ]
        for argv, role in cases:
            with self.subTest(argv=argv):
                self.assertEqual(process_role(argv, COMMANDS, app=True), role)


class PlatformFactsTest(SimpleTestCase):
    def test_install_types_are_named_for_the_reader(self) -> None:
        self.assertEqual(
            [
                install_name(kind)
                for kind in ("docker", "windows", "macos", "linux", "source", "x")
            ],
            ["docker", "windows-app", "mac-app", "linux-app", "source", "unknown"],
        )

    def test_architectures_share_one_spelling(self) -> None:
        self.assertEqual(
            [
                arch_name(machine)
                for machine in ("AMD64", "x86_64", "aarch64", "arm64", "")
            ],
            ["x86_64", "x86_64", "arm64", "arm64", "unknown"],
        )

    def test_a_kernel_keeps_its_number_and_a_known_flavour_only(self) -> None:
        self.assertEqual(kernel_version("6.8.0-45-generic"), "6.8.0")
        self.assertEqual(
            kernel_version("6.6.87.2-microsoft-standard-WSL2"), "6.6.87-wsl2"
        )
        self.assertEqual(kernel_version("6.10.14-linuxkit"), "6.10.14-linuxkit")
        self.assertEqual(kernel_version("5.15.0-photos-nas-anna"), "5.15.0")
        self.assertEqual(kernel_version("custom"), "unknown")

    def test_each_system_reports_the_version_people_know(self) -> None:
        self.assertEqual(
            operating_system("Windows", "11", "10.0.26100", ""),
            ("Windows", "10.0.26100"),
        )
        self.assertEqual(
            operating_system("Darwin", "24.1.0", "", "15.1"), ("macOS", "15.1")
        )
        self.assertEqual(
            operating_system("Linux", "6.8.0-45-generic", "#45-Ubuntu", ""),
            ("Linux", "6.8.0"),
        )
        self.assertEqual(
            operating_system("FreeBSD", "14.1", "", ""), ("unknown", "14.1")
        )

    def test_server_facts_name_this_process(self) -> None:
        facts.server_facts.cache_clear()
        self.addCleanup(facts.server_facts.cache_clear)
        with (
            override_settings(INSTALL_TYPE="docker"),
            mock.patch.object(facts.sys, "argv", ["manage.py", "run_workers"]),
        ):
            found = facts.server_facts()
        self.assertEqual(found.install, "docker")
        self.assertEqual(found.database, "sqlite")
        self.assertEqual(found.role, "worker")
        self.assertIn(found.os_tag, ("linux", "windows", "macos"))
        self.assertEqual(found.runtime, "CPython")


class ServerFactsTagsTest(SimpleTestCase):
    def facts(self, role: str) -> ServerFacts:
        return ServerFacts(
            install="docker",
            database="postgresql",
            role=role,
            os_tag="linux",
            os_name="Linux",
            os_version="6.8.0",
            runtime="CPython",
            runtime_version="3.14.2",
            arch="arm64",
        )

    def test_tags_and_contexts(self) -> None:
        self.assertEqual(
            self.facts("worker").tags(),
            {
                "install": "docker",
                "db": "postgresql",
                "role": "worker",
                "os": "linux",
                "arch": "arm64",
            },
        )
        self.assertEqual(
            self.facts("worker").contexts(),
            {
                "os": {"name": "Linux", "version": "6.8.0"},
                "runtime": {"name": "CPython", "version": "3.14.2"},
            },
        )

    def test_the_shell_command_marks_its_reports(self) -> None:
        self.assertEqual(self.facts("shell").tags()["origin"], "shell")
        self.assertNotIn("origin", self.facts("scan").tags())


class TypedInShellTest(SimpleTestCase):
    def test_code_typed_into_python_c_or_stdin(self) -> None:
        for filename in ("<string>", "<stdin>"):
            with self.subTest(filename=filename):
                event = stack(
                    {
                        "filename": filename,
                        "module": "__main__",
                        "function": "<module>",
                    },
                    {"module": "api.models.photo", "function": "save"},
                )
                self.assertTrue(typed_in_shell(event))

    def test_a_spawned_worker_is_not_a_shell(self) -> None:
        event = stack(
            {"filename": "<string>", "module": "__main__", "function": "<module>"},
            {"module": "multiprocessing.spawn", "function": "spawn_main"},
            {"module": "api.jobs.worker_entry", "function": "worker_main"},
        )
        self.assertFalse(typed_in_shell(event))

    def test_ordinary_stacks_and_log_lines(self) -> None:
        self.assertFalse(
            typed_in_shell(
                stack(
                    {"filename": "manage.py", "module": "__main__", "function": "main"}
                )
            )
        )
        self.assertFalse(
            typed_in_shell(
                stack({"filename": "<string>", "module": "api.x", "function": "f"})
            )
        )
        self.assertFalse(typed_in_shell({"logentry": {"message": "boom"}}))
        self.assertFalse(typed_in_shell(stack()))


class ReleaseTest(SimpleTestCase):
    def test_a_release_image_keeps_its_tag(self) -> None:
        self.assertEqual(build_release("1.8.0", SHA), "1.8.0")

    def test_a_dev_build_names_its_commit(self) -> None:
        self.assertEqual(build_release("", SHA), "dev+36c95c9c7f")
        self.assertEqual(build_release("dev", SHA.upper()), "dev+36c95c9c7f")
        self.assertEqual(build_release(" ", "36c95c9"), "dev+36c95c9")

    def test_an_unknown_commit_stays_plain_dev(self) -> None:
        self.assertEqual(build_release("", ""), "dev")
        self.assertEqual(build_release("dev", "unknown"), "dev")
        self.assertEqual(build_release("", "/home/anna/librephotos"), "dev")

    def test_the_release_reads_git_hash_first(self) -> None:
        facts.release.cache_clear()
        self.addCleanup(facts.release.cache_clear)
        with override_settings(IMAGE_TAG="dev", GIT_HASH=SHA):
            self.assertEqual(facts.release(), "dev+36c95c9c7f")
        facts.release.cache_clear()
        with (
            override_settings(IMAGE_TAG="", GIT_HASH=""),
            mock.patch.object(facts, "checkout_commit", return_value=SHA),
        ):
            self.assertEqual(facts.release(), "dev+36c95c9c7f")


class CheckoutCommitTest(SimpleTestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.backend = self.root / "apps" / "backend"
        self.backend.mkdir(parents=True)

    def git(self, head: str) -> Path:
        git = self.root / ".git"
        (git / "refs" / "heads").mkdir(parents=True)
        (git / "HEAD").write_text(head, encoding="utf-8")
        return git

    def test_a_branch_with_a_loose_ref(self) -> None:
        git = self.git("ref: refs/heads/dev\n")
        (git / "refs" / "heads" / "dev").write_text(SHA + "\n", encoding="utf-8")
        self.assertEqual(checkout_commit(self.backend), SHA)

    def test_a_branch_in_packed_refs(self) -> None:
        git = self.git("ref: refs/heads/dev\n")
        (git / "packed-refs").write_text(
            f"# pack-refs with: peeled\n{'a' * 40} refs/heads/main\n{SHA} refs/heads/dev\n",
            encoding="utf-8",
        )
        self.assertEqual(checkout_commit(self.backend), SHA)

    def test_a_detached_head(self) -> None:
        self.git(SHA + "\n")
        self.assertEqual(checkout_commit(self.backend), SHA)

    def test_a_worktree_reads_its_head_and_the_shared_refs(self) -> None:
        main = self.root / "main"
        common = main / ".git"
        (common / "refs" / "heads").mkdir(parents=True)
        (common / "refs" / "heads" / "feature").write_text(SHA, encoding="utf-8")
        own = common / "worktrees" / "wt"
        own.mkdir(parents=True)
        (own / "HEAD").write_text("ref: refs/heads/feature\n", encoding="utf-8")
        (own / "commondir").write_text("../..\n", encoding="utf-8")
        tree = self.root / "wt"
        (tree / "apps").mkdir(parents=True)
        (tree / ".git").write_text(f"gitdir: {own}\n", encoding="utf-8")
        self.assertEqual(checkout_commit(tree / "apps"), SHA)

    def test_no_checkout(self) -> None:
        self.assertEqual(checkout_commit(self.backend), "")
