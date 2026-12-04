import os
import tempfile
from collections.abc import Callable
from unittest.mock import patch

from django.db.backends.utils import CursorWrapper
from django.test import TestCase, override_settings
from django.utils import timezone

from api.directory_watcher import scan_photos
from api.directory_watcher.file_handlers import handle_file_group, handle_new_image
from api.jobs import pool as pool_module
from api.jobs import store
from api.jobs import worker as worker_module
from api.jobs.pool import Pool, PoolSettings
from api.jobs.queue import Task, enqueue_pieces, enqueue_task
from api.jobs.worker import Worker
from api.jobs.worker_settings import WorkerSettings
from api.models import LongRunningJob, Photo, QueuedTask
from api.models.task_queue import FAILED, QUEUED
from api.runtime import ml_models
from api.search import embedding_jobs
from api.search.embedding_jobs import batch_calculate_clip_embedding
from api.tests.utils import (
    create_test_job,
    create_test_photo,
    create_test_user,
)

EVENINGS = 5


def work(job_id: str) -> None:
    job = LongRunningJob.objects.get(job_id=job_id)
    claimed = LongRunningJob.claim(job.started_by, job.job_type, job_id)
    assert claimed is not None
    claimed.complete()


class Stop:
    def __init__(self) -> None:
        self.asked = False

    def is_set(self) -> bool:
        return self.asked


class BusyUntilKilled:
    pid = os.getpid()
    exitcode = None

    def __init__(self) -> None:
        self.alive = True

    def is_alive(self) -> bool:
        return self.alive

    def join(self, timeout: float | None = None) -> None:
        return None

    def kill(self, pid: int) -> None:
        self.alive = False


class CrashesOnItsOwn(BusyUntilKilled):
    exitcode = -11

    def is_alive(self) -> bool:
        return False


class QuitTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.job = create_test_job(
            self.user, LongRunningJob.JOB_CALCULATE_CLIP_EMBEDDINGS
        )
        self.task = store.add(work, (), {"job_id": self.job.job_id})

    def an_evening(self, process: BusyUntilKilled) -> None:
        QueuedTask.objects.update(run_after=timezone.now())
        pool = Pool(PoolSettings(workers=1))
        pool.processes[0] = process
        claimed = store.claim(pool.worker_name(0, process.pid), ["default"])
        self.assertIsNotNone(claimed)
        self.assertIsNotNone(
            LongRunningJob.claim(self.user, self.job.job_type, self.job.job_id)
        )
        with (
            patch.object(pool_module, "kill_tree", side_effect=process.kill),
            patch.object(pool_module, "STOP_GRACE_SECONDS", 0.0),
            patch.object(pool_module.db.connections, "close_all"),
        ):
            pool.shutdown()

    def test_quitting_again_and_again_never_fails_the_job(self) -> None:
        for _ in range(EVENINGS):
            self.an_evening(BusyUntilKilled())

        task = QueuedTask.objects.get()
        self.job.refresh_from_db()
        self.assertEqual((QUEUED, 0), (task.status, task.attempts))
        self.assertEqual((False, None), (self.job.finished, self.job.started_at))

        claimed = store.claim("host:0:1", ["default"])
        assert claimed is not None
        worker_module.run_task(claimed)
        self.job.refresh_from_db()
        self.assertEqual((True, False), (self.job.finished, self.job.failed))

    def test_a_worker_that_crashes_while_it_stops_uses_up_an_attempt(self) -> None:
        for _ in range(3):
            self.an_evening(CrashesOnItsOwn())

        self.assertEqual(FAILED, QueuedTask.objects.get().status)
        self.job.refresh_from_db()
        self.assertTrue(self.job.failed)


class KilledError(BaseException):
    pass


queue_staged = store._queue_staged


def killed_in_the_middle(cursor: CursorWrapper, job_id: str) -> None:
    queue_staged(cursor, job_id)
    raise KilledError


class ScanQuitWhileItQueuesTest(TestCase):
    PHOTOS = 7

    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        library = os.path.join(folder.name, "photos")
        os.makedirs(library)
        names = [f"{number}.jpg" for number in range(self.PHOTOS)] + ["alone.xmp"]
        for name in names:
            with open(os.path.join(library, name), "wb") as file:
                file.write(name.encode())
        self.user = create_test_user()
        self.user.scan_directory = library
        self.user.save(update_fields=["scan_directory"])
        self.job = create_test_job(self.user, LongRunningJob.JOB_SCAN_PHOTOS)
        self.head = store.add(scan_photos, (self.user, False, self.job.job_id))
        for context in (
            override_settings(MEDIA_ROOT=os.path.join(folder.name, "media")),
            patch.object(store, "ROWS_PER_INSERT", 3),
            patch.object(pool_module, "STOP_GRACE_SECONDS", 0.0),
            patch("api.directory_watcher.scan_jobs.db.connections.close_all"),
        ):
            self.enterContext(context)

    def start_of_the_scan(self) -> None:
        QueuedTask.objects.filter(pk=self.head.pk).update(run_after=timezone.now())
        self.pool = Pool(PoolSettings(workers=1))
        self.process = BusyUntilKilled()
        self.pool.processes[0] = self.process
        claimed = store.claim(self.pool.worker_name(0, self.process.pid), ["default"])
        assert claimed is not None
        self.assertEqual(self.head.pk, claimed.pk)
        worker_module.run_task(claimed)

    def quit(self) -> None:
        with patch.object(pool_module, "kill_tree", side_effect=self.process.kill):
            self.pool.shutdown()
        self.job.refresh_from_db()

    def queued(self) -> list[str]:
        pieces = QueuedTask.objects.exclude(pk=self.head.pk).order_by("pk")
        return [task.func for task in pieces]

    def test_a_stop_in_the_middle_queues_nothing_and_the_scan_starts_again(
        self,
    ) -> None:
        for _ in range(EVENINGS):
            with (
                patch.object(store, "_queue_staged", killed_in_the_middle),
                self.assertRaises(KilledError),
            ):
                self.start_of_the_scan()
            self.assertEqual([], self.queued())
            self.quit()
            self.assertEqual((False, None), (self.job.finished, self.job.started_at))

        self.start_of_the_scan()

        self.job.refresh_from_db()
        self.assertEqual(
            [store.func_path(handle_file_group)] * self.PHOTOS
            + [store.func_path(handle_new_image)],
            self.queued(),
        )
        self.assertEqual(
            (False, self.PHOTOS + 1), (self.job.finished, self.job.progress_target)
        )

    def test_a_stop_right_after_it_queued_everything_keeps_it(self) -> None:
        with (
            patch(
                "api.directory_watcher.scan_jobs.finish_job_if_complete",
                side_effect=KilledError,
            ),
            self.assertRaises(KilledError),
        ):
            self.start_of_the_scan()
        self.quit()
        everything = self.queued()

        self.start_of_the_scan()

        self.job.refresh_from_db()
        self.assertEqual(self.PHOTOS + 1, len(everything))
        self.assertEqual(everything, self.queued())
        self.assertFalse(self.job.finished)


class PiecesTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.job = create_test_job(self.user, LongRunningJob.JOB_SCAN_PHOTOS)

    def rows(self) -> list[dict[str, object]]:
        rows = list(QueuedTask.objects.order_by("pk").values())
        for row in rows:
            for column in ("id", "created_at", "run_after"):
                self.assertIsNotNone(row.pop(column))
        return rows

    def test_the_pieces_are_the_same_rows_as_single_tasks(self) -> None:
        pieces = [
            Task(
                handle_file_group,
                (self.user, [f"C:\\ü '{number}'.jpg"], self.job.job_id),
                {"rebuild_thumbnails": True},
            )
            for number in range(5)
        ]
        pieces.append(Task(handle_new_image, (self.user, "a.xmp", self.job.job_id)))
        for piece in pieces:
            enqueue_task(piece.func, *piece.args, **(piece.kwargs or {}))
        one_by_one = self.rows()
        QueuedTask.objects.all().delete()

        with patch.object(store, "ROWS_PER_INSERT", 2):
            self.assertEqual(6, enqueue_pieces(self.job.job_id, iter(pieces)))

        self.assertEqual(one_by_one, self.rows())

    def test_a_job_that_has_ended_gets_no_pieces(self) -> None:
        self.job.cancel()

        queued = enqueue_pieces(self.job.job_id, [Task(work, (self.job.job_id,))])

        self.assertEqual(0, queued)
        self.assertFalse(QueuedTask.objects.exists())


class SearchEmbeddingsQuitTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        for _ in range(4):
            create_test_photo(owner=self.user)
        self.stop = Stop()
        self.worker = Worker(0, self.stop, [1, 1], WorkerSettings())
        self.batches = 0
        for target, name, value in (
            (embedding_jobs, "BATCH_SIZE", 1),
            (embedding_jobs, "search_model_exists", lambda: True),
            (embedding_jobs, "semantic_shares_tagger", lambda: False),
            (embedding_jobs, "photos_with_existing_thumbnail", list),
            (embedding_jobs, "store_clip_embeddings", self.embed),
            (embedding_jobs, "build_image_similarity_index", lambda *a, **k: None),
            (worker_module, "_state", self.worker.running),
            (worker_module, "_stop", self.stop),
        ):
            patcher = patch.object(target, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def embed(self, photos: list[Photo], with_tags: bool = False) -> list[Photo]:
        self.batches += 1
        Photo.objects.filter(pk__in=[photo.pk for photo in photos]).update(
            clip_embeddings=[1.0], clip_embeddings_model=embedding_jobs.OPENCLIP
        )
        self.stop.asked = self.batches == 1
        return []

    def run_as_task(self, func: Callable[..., object], *args: object) -> None:
        store.add(func, args)
        self.assertTrue(self.worker.run_one())

    def test_it_stops_after_the_photos_at_hand_and_goes_on_with_the_rest(
        self,
    ) -> None:
        job = create_test_job(self.user, LongRunningJob.JOB_CALCULATE_CLIP_EMBEDDINGS)
        store.add(batch_calculate_clip_embedding, (self.user,), {"job_id": job.job_id})

        self.assertTrue(self.worker.run_one())

        job.refresh_from_db()
        task = QueuedTask.objects.get()
        self.assertEqual(1, self.batches)
        self.assertEqual((QUEUED, 0), (task.status, task.attempts))
        self.assertEqual((False, None), (job.finished, job.started_at))

        self.worker.running.drain = ""
        self.assertTrue(self.worker.run_one())

        job.refresh_from_db()
        self.assertEqual(4, self.batches)
        self.assertEqual((True, False), (job.finished, job.failed))

    def test_a_run_without_a_queued_job_leaves_no_running_job(self) -> None:
        self.run_as_task(batch_calculate_clip_embedding, self.user)

        self.assertEqual(QUEUED, QueuedTask.objects.get().status)
        self.assertFalse(LongRunningJob.objects.filter(finished=False).exists())


class ModelDownloadQuitTest(TestCase):
    def test_a_download_stops_between_two_pieces(self) -> None:
        stop = Stop()
        worker = Worker(0, stop, [1, 1], WorkerSettings())
        received: list[bytes] = []

        class Response:
            def iter_content(self, chunk_size: int) -> object:
                yield b"a"
                stop.asked = True
                yield b"b"

        class Target:
            def __enter__(self) -> Target:
                return self

            def __exit__(self, *error: object) -> None:
                return None

            def write(self, data: bytes) -> None:
                received.append(data)

        transfer = ml_models._Transfer(partial_path=ml_models.Path("x"), hasher=None)
        with (
            patch.object(worker_module, "_state", worker.running),
            patch.object(worker_module, "_stop", stop),
            patch("builtins.open", return_value=Target()),
            self.assertRaises(worker_module.WorkerStoppingError),
        ):
            ml_models._stream_to_partial(Response(), transfer, "a model")

        self.assertEqual([b"a"], received)
