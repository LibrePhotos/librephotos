import threading
import time
from collections.abc import Callable
from unittest.mock import patch

from django.db import connection
from django.test import TransactionTestCase

from api.models import Photo, Tag
from api.tests.utils import create_test_photo, create_test_tag, create_test_user

WAIT_SECONDS = 60
HOLDER = "first-add"


def waiting_locks() -> int:
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT count(*) FROM pg_stat_activity"
            " WHERE wait_event_type = 'Lock' AND datname = current_database()"
        )
        return int(cursor.fetchone()[0])


def in_thread(name: str, work: Callable[[], None]) -> threading.Thread:
    def run() -> None:
        try:
            work()
        finally:
            connection.close()

    thread = threading.Thread(target=run, name=name)
    thread.start()
    return thread


class TagPhotoCountPostgresTest(TransactionTestCase):
    def setUp(self) -> None:
        if connection.vendor != "postgresql":
            self.skipTest("READ COMMITTED lost update; SQLite serializes the adds")

    def wait_for_a_waiter(self) -> bool:
        deadline = time.monotonic() + WAIT_SECONDS
        while time.monotonic() < deadline:
            if waiting_locks() >= 1:
                return True
            time.sleep(0.05)
        return False

    def test_two_adds_at_once_count_both_photos(self) -> None:
        user = create_test_user()
        tag = create_test_tag(name="t", owner=user)
        first, second = create_test_photo(owner=user), create_test_photo(owner=user)
        paused = threading.Event()
        release = threading.Event()
        real_save = Tag.save

        def save_then_hold(instance: Tag, *args: object, **kwargs: object) -> None:
            real_save(instance, *args, **kwargs)
            if threading.current_thread().name == HOLDER and not paused.is_set():
                paused.set()
                if not release.wait(WAIT_SECONDS):
                    raise TimeoutError("the test never let the first add commit")

        def add(photo: Photo) -> Callable[[], None]:
            return lambda: Tag.objects.get(pk=tag.pk).photos.add(photo)

        with patch.object(Tag, "save", save_then_hold):
            holder = in_thread(HOLDER, add(first))
            try:
                self.assertTrue(paused.wait(WAIT_SECONDS))
                waiter = in_thread("second-add", add(second))
                try:
                    self.assertTrue(self.wait_for_a_waiter())
                finally:
                    release.set()
                    waiter.join(WAIT_SECONDS)
            finally:
                release.set()
                holder.join(WAIT_SECONDS)

        tag.refresh_from_db()
        self.assertEqual(2, tag.photos.count())
        self.assertEqual(2, tag.photo_count)
