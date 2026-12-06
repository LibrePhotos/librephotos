import threading
from multiprocessing.context import SpawnProcess
from unittest import TestCase as PlainTestCase
from unittest.mock import Mock, patch

from constance import config
from constance.test import override_config
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from api.jobs import parallel, store
from api.jobs.pool import Pool, PoolSettings
from api.jobs.queue import enqueue_task
from api.jobs.worker import EXIT_IDLE, EXIT_PARKED, Worker
from api.jobs.worker_settings import WorkerSettings
from api.models import LongRunningJob, WorkerProcess
from api.models.task_queue import GEOCODE_QUEUE
from api.runtime import supervisor
from api.runtime.capacity import (
    BALANCED,
    FAST,
    GENTLE,
    MB,
    OCR_MB,
    Capacity,
    low_on_memory,
    plan_workers,
)
from api.tests.utils import create_test_job, create_test_user

GB = 1024 * MB


def machine(cores: int, total_gb: float, available_gb: float) -> Capacity:
    return Capacity(
        cores=cores,
        cpu_source="host",
        ram_total=int(total_gb * GB),
        ram_available=int(available_gb * GB),
        ram_source="host",
    )


class SidecarMemoryTest(TestCase):
    def test_text_recognition_costs_what_its_model_needs(self):
        for model, expected in OCR_MB.items():
            with self.subTest(model), override_config(OCR_MODEL=model):
                self.assertEqual(expected, parallel.sidecar_mb("ocr"))
        with override_config(OCR_MODEL="none"):
            self.assertEqual(OCR_MB["ppocrv6_small"], parallel.sidecar_mb("ocr"))


class PlanTest(PlainTestCase):
    def plan(self, found, intention=BALANCED, sqlite=False, override=None):
        return plan_workers(found, intention, sqlite=sqlite, override=override)

    def test_the_worked_examples(self):
        cases = [
            ("raspberry pi 4 GB", machine(4, 4, 3), BALANCED, 1, "memory", False),
            ("vps 2 vcpu 8 GB", machine(2, 8, 6), BALANCED, 1, "intention", True),
            ("vps 4 vcpu 8 GB", machine(4, 8, 7), BALANCED, 2, "intention", True),
            ("vps 8 vcpu 16 GB", machine(8, 16, 14), BALANCED, 4, "intention", True),
            (
                "laptop 16 threads 32 GB",
                machine(16, 32, 21),
                BALANCED,
                4,
                "intention",
                True,
            ),
            ("laptop fast", machine(16, 32, 21), FAST, 8, "intention", True),
            ("gentle", machine(16, 32, 21), GENTLE, 1, "intention", True),
            (
                "container 2 GB on a big host",
                machine(32, 2, 1.5),
                FAST,
                1,
                "memory",
                False,
            ),
        ]
        for name, found, intention, workers, limited_by, fits in cases:
            with self.subTest(name):
                planned = self.plan(found, intention)
                self.assertEqual(
                    (workers, limited_by, fits),
                    (planned.workers, planned.limited_by, planned.fits),
                )
                self.assertGreaterEqual(planned.heavy_workers, 1)
                self.assertLessEqual(planned.heavy_workers, planned.workers)

    def test_sqlite_has_one_writer(self):
        planned = self.plan(machine(32, 128, 120), FAST, sqlite=True)

        self.assertEqual((4, "database"), (planned.workers, planned.limited_by))

    def test_worker_concurrency_wins(self):
        planned = self.plan(machine(4, 4, 1), FAST, override=6)

        self.assertEqual((6, "setting"), (planned.workers, planned.limited_by))

    def test_low_memory(self):
        self.assertTrue(low_on_memory(machine(4, 8, 0.4)))
        self.assertTrue(low_on_memory(machine(4, 64, 6)))
        self.assertFalse(low_on_memory(machine(4, 8, 4)))


class SizerTest(TestCase):
    def test_the_width_follows_the_intention_without_a_restart(self):
        sizer = parallel.Sizer(ceiling=8)
        with (
            override_settings(TASK_WORKERS=None),
            patch.object(parallel.capacity, "detect", return_value=machine(16, 32, 21)),
        ):
            with override_config(PARALLEL_WORKERS=GENTLE):
                self.assertEqual((1, 1), sizer())
            with override_config(PARALLEL_WORKERS=BALANCED):
                self.assertEqual(4, sizer()[0])

    def test_low_memory_takes_one_worker_away_a_round(self):
        sizer = parallel.Sizer(ceiling=4)
        tight = machine(16, 32, 1)
        with (
            override_settings(TASK_WORKERS=4),
            patch.object(parallel.capacity, "detect", return_value=tight),
        ):
            widths = [sizer()[0] for _ in range(5)]

        self.assertEqual([3, 2, 1, 1, 1], widths)

    def test_a_stopped_worker_comes_back_only_with_room_for_it(self):
        sizer = parallel.Sizer(ceiling=4)
        with override_settings(TASK_WORKERS=4):
            widths = []
            for available_gb in (1, 3.5, 3.5, 4, 4):
                found = machine(16, 32, available_gb)
                with patch.object(parallel.capacity, "detect", return_value=found):
                    widths.append(sizer()[0])

        self.assertEqual([3, 3, 3, 4, 4], widths)

    def test_the_pool_hands_the_width_to_its_workers(self):
        pool = Pool(PoolSettings(workers=4, sizer=lambda: (9, 2)))

        pool.resize()

        self.assertEqual([4, 2], list(pool.limits))


class Never:
    def is_set(self) -> bool:
        return False


def gone_process(exitcode: int) -> Mock:
    process = Mock(spec=SpawnProcess, exitcode=exitcode)
    process.is_alive.return_value = False
    return process


class WorkersOutsideTheWidthTest(TestCase):
    def setUp(self):
        self.pool = Pool(PoolSettings(workers=8, sizer=lambda: (4, 1)))
        self.pool.resize()
        self.started: list[int] = []
        starting = patch.object(self.pool, "start_worker", side_effect=self.start)
        starting.start()
        self.addCleanup(starting.stop)

    def start(self, slot: int) -> None:
        self.started.append(slot)
        self.pool.processes[slot] = gone_process(0)

    def test_the_pool_starts_only_the_workers_of_its_width(self):
        self.pool.start_missing()

        self.assertEqual([0, 1, 2, 3], self.started)

    def test_a_worker_outside_the_width_stops_and_says_so(self):
        worker = Worker(5, Never(), [4, 1], WorkerSettings(poll_seconds=0.01))
        worker._register()

        self.assertEqual(EXIT_PARKED, worker._loop())
        self.assertFalse(WorkerProcess.objects.get(slot=5).active)

    def test_a_stopped_worker_starts_again_only_when_the_width_grows(self):
        self.pool.processes[5] = gone_process(EXIT_PARKED)

        self.pool.replace(5, self.pool.processes[5])
        self.pool.start_missing()
        self.assertEqual([0, 1, 2, 3], self.started)

        self.pool.limits[0] = 6
        self.pool.start_missing()
        self.assertEqual([0, 1, 2, 3, 4, 5], self.started)


class WorkersOnDemandTest(TestCase):
    def setUp(self):
        self.pool = Pool(PoolSettings(workers=8, sizer=lambda: (4, 1), on_demand=True))
        self.pool.resize()
        self.started: list[int] = []
        starting = patch.object(self.pool, "start_worker", side_effect=self.start)
        starting.start()
        self.addCleanup(starting.stop)

    def start(self, slot: int) -> None:
        self.started.append(slot)
        self.pool.processes[slot] = gone_process(0)

    def test_an_empty_queue_starts_no_worker(self):
        self.pool.start_missing()

        self.assertEqual([], self.started)

    def test_queued_tasks_start_one_worker_each_up_to_the_width(self):
        enqueue_task(print)
        enqueue_task(print)
        self.pool.start_missing()
        self.assertEqual([0, 1], self.started)

        for _ in range(5):
            enqueue_task(print)
        self.pool.start_missing()
        self.assertEqual([0, 1, 2, 3], self.started)

    def test_a_capped_queue_wants_no_more_workers_than_its_cap(self):
        for _ in range(5):
            store.add(print, (), {}, store.Placement(queue=GEOCODE_QUEUE))

        self.pool.start_missing()

        self.assertEqual([0], self.started)

    def test_a_warm_worker_stays_without_work(self):
        self.pool.settings.worker.keep_warm = 1

        self.pool.start_missing()

        self.assertEqual([0], self.started)

    def test_an_idle_worker_is_not_started_again_without_work(self):
        enqueue_task(print)
        self.pool.start_missing()
        from api.models import QueuedTask

        QueuedTask.objects.all().delete()
        self.pool.processes[0] = gone_process(EXIT_IDLE)
        self.pool.replace(0, self.pool.processes[0])
        self.pool.start_missing()

        self.assertEqual([0], self.started)
        self.assertEqual({}, self.pool.processes)
        self.assertEqual({}, self.pool.restart_at)


class IdleWorkerTest(TestCase):
    def test_a_worker_without_work_stops_after_its_idle_time(self):
        settings = WorkerSettings(poll_seconds=0.01, idle_exit_seconds=0.05)
        worker = Worker(1, Never(), [4, 1], settings)
        worker._register()

        self.assertEqual(EXIT_IDLE, worker._loop())
        self.assertFalse(WorkerProcess.objects.get(slot=1).active)

    def test_a_stopped_worker_holds_no_memory_in_the_plan(self):
        settings = WorkerSettings(poll_seconds=0.01, idle_exit_seconds=0.05)
        worker = Worker(1, Never(), [4, 1], settings)
        worker._register()
        running = Worker(2, Never(), [4, 1], WorkerSettings())
        running._register()
        WorkerProcess.objects.update(rss_mb=500)
        worker._loop()

        with patch.object(parallel.supervisor, "sidecar_rss_mb", return_value={}):
            self.assertEqual((500, 0), parallel.held_mb())

    def test_a_warm_worker_does_not_stop_when_idle(self):
        settings = WorkerSettings(idle_exit_seconds=0.01, keep_warm=1)
        worker = Worker(0, Never(), [4, 1], settings)
        worker.idle_since -= 60

        self.assertFalse(worker.idle_too_long())

    def test_work_resets_the_idle_time(self):
        settings = WorkerSettings(idle_exit_seconds=30)
        worker = Worker(1, Never(), [4, 1], settings)
        worker.idle_since -= 60
        self.assertTrue(worker.idle_too_long())

        with patch.object(worker, "run_one", side_effect=[True, False]):
            worker.stop = Mock(is_set=Mock(side_effect=[False, False, True]))
            with patch("api.jobs.worker.time.sleep"):
                worker._loop()

        self.assertFalse(worker.idle_too_long())


class FastFirstImportTest(TestCase):
    def setUp(self):
        self.user = create_test_user()

    @override_config(PARALLEL_WORKERS=FAST)
    def test_fast_falls_back_once_the_queue_was_idle_after_a_library_scan(self):
        watcher = parallel.FastFirstImport(idle_seconds=0)
        enqueue_task(print)
        self.assertFalse(watcher())

        from api.models import QueuedTask

        QueuedTask.objects.all().delete()
        self.assertFalse(watcher())
        scan = create_test_job(self.user, LongRunningJob.JOB_SCAN_PHOTOS)
        scan.complete(result={LongRunningJob.LIBRARY_SCAN: True})

        self.assertTrue(watcher())
        self.assertEqual(BALANCED, config.PARALLEL_WORKERS)


class ParallelWorkersEndpointTest(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = create_test_user(is_admin=True)

    def test_admins_see_what_was_detected_and_what_each_intention_gives(self):
        self.client.force_authenticate(user=self.admin)
        with patch.object(parallel.capacity, "detect", return_value=machine(4, 8, 6)):
            body = self.client.get("/api/parallel-workers/").json()

        self.assertEqual(4, body["capacity"]["cores"])
        self.assertEqual(8192, body["capacity"]["ram_total_mb"])
        self.assertEqual(BALANCED, body["intention"])
        self.assertEqual(
            [GENTLE, BALANCED, FAST], [plan["intention"] for plan in body["plans"]]
        )

    def test_an_admin_picks_an_intention(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.patch(
            "/api/parallel-workers/", {"intention": FAST}, format="json"
        )
        refused = self.client.patch(
            "/api/parallel-workers/", {"intention": "turbo"}, format="json"
        )

        self.assertEqual(
            (200, FAST), (response.status_code, response.json()["intention"])
        )
        self.assertEqual(400, refused.status_code)
        self.assertEqual(FAST, config.PARALLEL_WORKERS)

    def test_other_users_get_nothing(self):
        self.client.force_authenticate(user=create_test_user())

        self.assertEqual(403, self.client.get("/api/parallel-workers/").status_code)
        self.assertEqual(
            403,
            self.client.patch(
                "/api/parallel-workers/", {"intention": FAST}, format="json"
            ).status_code,
        )


class SidecarWatchdogTest(TestCase):
    def test_the_supervisor_runs_the_watchdog_in_one_thread_at_a_time(self):
        started = threading.Event()
        release = threading.Event()
        runs = []

        def watchdog():
            runs.append(1)
            started.set()
            release.wait(5)

        pool = Pool(PoolSettings(workers=1, watchdog=watchdog))
        pool.watch_sidecars()
        started.wait(5)
        pool.watch_sidecars()
        release.set()
        defined_thread = pool.watching
        self.assertIsNotNone(defined_thread)
        defined_thread.join(5)

        self.assertEqual([1], runs)

    def test_each_host_watches_its_own_sidecars(self):
        with patch.object(
            supervisor.socket, "gethostname", side_effect=["host-a", "host-b"]
        ):
            keys = {supervisor.watch_key("tags"), supervisor.watch_key("tags")}

        self.assertEqual({"host-a:tags", "host-b:tags"}, keys)
