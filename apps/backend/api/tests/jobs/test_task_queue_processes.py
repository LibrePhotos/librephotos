import json
import multiprocessing
import subprocess
import sys
import tempfile
from collections import defaultdict
from pathlib import Path
from unittest import skipUnless
from unittest.mock import patch

from django.db import connection
from django.test import TestCase, TransactionTestCase

import api
from api.tests.jobs import multiprocess_queue
from librephotos.settings._sqlite import sqlite_database

WORKERS = 4
TASKS = 1000
WORKER_SECONDS = 240.0
LEASE_LONGER_THAN_THE_TEST = WORKER_SECONDS * 10
SHORT_LEASE = 2.0


class RealProcessesClaimTest(TransactionTestCase):
    def setUp(self):
        self.context = multiprocessing.get_context("spawn")
        self.out_dir = tempfile.mkdtemp()
        if connection.vendor == "sqlite":
            self.database = sqlite_database(str(Path(self.out_dir) / "queue.sqlite3"))
        else:
            self.database = {"NAME": connection.settings_dict["NAME"]}

    def _start(self, target, *args):
        process = self.context.Process(target=target, args=(self.database, *args))
        process.start()
        return process

    def _enqueue(self, tasks: int) -> None:
        if connection.vendor == "sqlite":
            setup = self._start(multiprocess_queue.prepare_sqlite, tasks, self.out_dir)
            setup.join(120)
            self.assertEqual(0, setup.exitcode)
        else:
            multiprocess_queue.enqueue(tasks, self.out_dir)

    def _runs(self) -> dict[int, list[dict[str, object]]]:
        runs: dict[int, list[dict[str, object]]] = defaultdict(list)
        for path in Path(self.out_dir).glob("runs-*.jsonl"):
            for line in path.read_text(encoding="ascii").splitlines():
                run = json.loads(line)
                runs[run["index"]].append(run)
        return runs

    def test_every_task_runs_once_across_processes(self):
        self._enqueue(TASKS)

        workers = [
            self._start(
                multiprocess_queue.run_worker,
                slot,
                WORKER_SECONDS,
                LEASE_LONGER_THAN_THE_TEST,
            )
            for slot in range(WORKERS)
        ]
        for worker in workers:
            worker.join(WORKER_SECONDS + 60)

        runs = self._runs()
        twice = [made for made in runs.values() if len(made) > 1]
        self.assertEqual([], twice, json.dumps(twice, indent=2))
        self.assertEqual([0] * WORKERS, [worker.exitcode for worker in workers])
        self.assertEqual(set(range(TASKS)), set(runs))
        self.assertGreater(len({made[0]["worker"] for made in runs.values()}), 1)

    def test_a_lease_starts_once_the_database_is_free(self):
        self._enqueue(0)

        writer = self._start(
            multiprocess_queue.write_leases_behind_a_lock, SHORT_LEASE, self.out_dir
        )
        writer.join(120)

        self.assertEqual(0, writer.exitcode)
        left = json.loads(Path(self.out_dir, "lease-left.json").read_text("ascii"))
        too_short = {key: value for key, value in left.items() if value < SHORT_LEASE}
        self.assertEqual({}, too_short)

    def test_a_task_whose_worker_died_runs_again_once(self):
        self._enqueue(0)
        if connection.vendor == "sqlite":
            enqueue = self._start(_enqueue_crash_sqlite, self.out_dir)
            enqueue.join(60)
        else:
            multiprocess_queue.enqueue_crash(self.out_dir)

        crashing = self._start(multiprocess_queue.run_worker, 0, 60, SHORT_LEASE)
        crashing.join(90)
        survivor = self._start(multiprocess_queue.run_worker, 1, 60, SHORT_LEASE)
        survivor.join(90)

        runs = self._runs()
        self.assertTrue((Path(self.out_dir) / "crashed").exists())
        self.assertEqual((9, 0), (crashing.exitcode, survivor.exitcode))
        self.assertEqual(1, len(runs[-1]), runs[-1])


def _enqueue_crash_sqlite(database, out_dir):
    multiprocess_queue.configure(database, 600)
    multiprocess_queue.enqueue_crash(out_dir)


class SpawnEntryTest(TestCase):
    def test_the_worker_entry_loads_no_model_before_django_is_set_up(self):
        script = (
            "import sys, api.jobs.worker_entry; sys.exit('api.models' in sys.modules)"
        )
        backend = Path(api.__file__).resolve().parent.parent
        completed = subprocess.run(
            [sys.executable, "-c", script], cwd=backend, check=False
        )

        self.assertEqual(0, completed.returncode)

    def test_workers_are_never_a_fork_of_the_supervisor(self):
        from api.jobs.pool import Pool, PoolSettings

        pool = Pool(PoolSettings(workers=1))

        expected = "forkserver" if sys.platform == "linux" else "spawn"
        self.assertEqual(expected, pool.context.get_start_method())

    def test_spawn_starts_the_workers_where_there_is_no_fork_server(self):
        from api.jobs import pool

        with patch.object(pool, "forks_workers", return_value=False):
            self.assertEqual("spawn", pool.worker_start().context.get_start_method())

    @skipUnless(sys.platform == "linux", "the fork server is Linux only")
    def test_the_fork_server_loads_django_and_the_task_modules_once(self):
        from api.jobs import pool

        start = pool.worker_start()
        queue = start.context.Queue()
        process = start.process(target=_loaded_before_start, args=(queue,))
        process.start()
        loaded = queue.get(timeout=120)
        process.join(30)

        self.assertEqual(0, process.exitcode)
        self.assertEqual({"preloaded": True, "frozen": True}, loaded)


def _loaded_before_start(queue: multiprocessing.Queue) -> None:
    import gc

    queue.put(
        {
            "preloaded": all(
                name in sys.modules
                for name in (
                    "api.jobs.worker_preload",
                    "api.directory_watcher",
                    "api.thumbnails.decoding",
                )
            ),
            "frozen": gc.get_freeze_count() > 0,
        }
    )
