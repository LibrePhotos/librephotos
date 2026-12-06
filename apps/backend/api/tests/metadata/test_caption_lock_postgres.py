import threading
import time
from collections.abc import Callable
from unittest.mock import patch

from django.db import connection
from django.test import TransactionTestCase

from api.metadata import edits
from api.models.photo_caption import PhotoCaption
from api.tests.utils import create_test_photo, create_test_user

WAIT_SECONDS = 60
HOLDER = "caption-job"
WAITER = "user-caption"


def blockers_of(pid: int) -> list[int]:
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_blocking_pids(%s)", [pid])
        return list(cursor.fetchone()[0])


def backend_pid() -> int:
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_backend_pid()")
        return int(cursor.fetchone()[0])


def in_thread(
    name: str,
    work: Callable[[], None],
    pids: dict[str, int],
) -> threading.Thread:
    connected = threading.Event()

    def run() -> None:
        try:
            pids[name] = backend_pid()
            connected.set()
            work()
        finally:
            connected.set()
            connection.close()

    thread = threading.Thread(target=run, name=name)
    thread.start()
    connected.wait(WAIT_SECONDS)
    return thread


class CaptionWritersWaitForEachOtherPostgresTest(TransactionTestCase):
    def setUp(self) -> None:
        if connection.vendor != "postgresql":
            self.skipTest("two connections; SQLite serializes the two transactions")

    def wait_until_blocked_by(self, waiter: int, holder: int) -> bool:
        deadline = time.monotonic() + WAIT_SECONDS
        while time.monotonic() < deadline:
            if holder in blockers_of(waiter):
                return True
            time.sleep(0.05)
        return False

    def test_a_caption_typed_while_the_job_stores_its_caption_is_kept(self) -> None:
        user = create_test_user()
        photo = create_test_photo(owner=user)
        PhotoCaption.objects.get_or_create(photo=photo)
        paused = threading.Event()
        release = threading.Event()
        real_reindex = PhotoCaption.recreate_search_captions

        def reindex_then_wait(caption: PhotoCaption) -> None:
            real_reindex(caption)
            if threading.current_thread().name == HOLDER and not paused.is_set():
                paused.set()
                if not release.wait(WAIT_SECONDS):
                    raise TimeoutError("the test never let the caption job commit")

        def job() -> None:
            caption = PhotoCaption.objects.get(photo=photo)
            caption.store_generated_caption("a dog on a beach")

        def user_edit() -> None:
            edits.set_caption(photo, "my own caption", user)

        pids: dict[str, int] = {}
        with patch.object(PhotoCaption, "recreate_search_captions", reindex_then_wait):
            holder = in_thread(HOLDER, job, pids)
            try:
                self.assertTrue(paused.wait(WAIT_SECONDS))
                waiter = in_thread(WAITER, user_edit, pids)
                try:
                    self.assertTrue(
                        self.wait_until_blocked_by(pids[WAITER], pids[HOLDER])
                    )
                finally:
                    release.set()
                    waiter.join(WAIT_SECONDS)
            finally:
                release.set()
                holder.join(WAIT_SECONDS)

        captions = PhotoCaption.objects.get(photo=photo).captions_json
        self.assertEqual("my own caption", captions["user_caption"])
        self.assertEqual("a dog on a beach", captions["im2txt"])
