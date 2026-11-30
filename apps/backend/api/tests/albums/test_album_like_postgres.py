import threading
import time
from collections.abc import Callable
from unittest.mock import patch

from django.db import connection
from django.test import TransactionTestCase
from rest_framework.test import APIClient

from api.albums import comments
from api.models import AlbumLike, AlbumUser, Photo
from api.models.user import User
from api.tests.utils import create_test_album_user, create_test_photo, create_test_user

WAIT_SECONDS = 60
HOLDER = "first-like"
WAITER = "second-like"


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
    work: Callable[[], int],
    answers: dict[str, int],
    pids: dict[str, int],
) -> threading.Thread:
    connected = threading.Event()

    def run() -> None:
        try:
            pids[name] = backend_pid()
            connected.set()
            answers[name] = work()
        finally:
            connected.set()
            connection.close()

    thread = threading.Thread(target=run, name=name)
    thread.start()
    connected.wait(WAIT_SECONDS)
    return thread


class DoubleTappedLikePostgresTest(TransactionTestCase):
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

    def test_two_likes_at_once_give_one_like_and_no_error(self) -> None:
        owner = create_test_user()
        member = create_test_user()
        photo = create_test_photo(owner=owner)
        album = create_test_album_user(owner=owner)
        album.photos.add(photo)
        album.shared_to.add(member)
        url = f"/api/albums/user/{album.id}/photos/{photo.id}/likes/"
        paused = threading.Event()
        release = threading.Event()
        real_hold = comments._hold_thread

        def hold_then_wait(held: AlbumUser, liked: Photo) -> None:
            real_hold(held, liked)
            if threading.current_thread().name == HOLDER and not paused.is_set():
                paused.set()
                if not release.wait(WAIT_SECONDS):
                    raise TimeoutError("the test never let the first like commit")

        def like(user: User) -> Callable[[], int]:
            def put() -> int:
                client = APIClient()
                client.force_authenticate(user)
                return client.put(url, format="json").status_code

            return put

        answers: dict[str, int] = {}
        pids: dict[str, int] = {}
        with patch.object(comments, "_hold_thread", hold_then_wait):
            holder = in_thread(HOLDER, like(member), answers, pids)
            try:
                self.assertTrue(paused.wait(WAIT_SECONDS))
                waiter = in_thread(WAITER, like(member), answers, pids)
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

        self.assertEqual({HOLDER, WAITER}, set(answers))
        self.assertTrue(all(code < 300 for code in answers.values()), answers)
        self.assertEqual(1, AlbumLike.objects.filter(album=album, user=member).count())
