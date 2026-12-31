import threading
import time
from collections.abc import Callable
from unittest.mock import patch

from django.db import connection
from django.test import TransactionTestCase
from rest_framework.test import APIClient

from api.models import Tag
from api.models.user import User
from api.tests.metadata.test_tag_count_postgres import (
    WAIT_SECONDS,
    in_thread,
    waiting_locks,
)
from api.tests.utils import create_test_tag, create_test_user

HOLDER = "first-move"


class TagTreePostgresTest(TransactionTestCase):
    def setUp(self) -> None:
        if connection.vendor != "postgresql":
            self.skipTest("two moves at once; SQLite serializes the transactions")

    def _move(
        self, user: User, tag: Tag, parent: Tag, answers: dict[str, int]
    ) -> Callable[[], None]:
        def run() -> None:
            client = APIClient()
            client.force_authenticate(user)
            response = client.patch(
                f"/api/tags/{tag.pk}/", {"parent": parent.pk}, format="json"
            )
            answers[threading.current_thread().name] = response.status_code

        return run

    def _wait_for_a_waiter(self) -> bool:
        deadline = time.monotonic() + WAIT_SECONDS
        while time.monotonic() < deadline:
            if waiting_locks() >= 1:
                return True
            time.sleep(0.05)
        return False

    def test_two_crossing_moves_at_once_make_no_cycle(self) -> None:
        user = create_test_user()
        a = create_test_tag(name="a", owner=user)
        b = create_test_tag(name="b", owner=user)
        paused = threading.Event()
        release = threading.Event()
        answers: dict[str, int] = {}
        real_save = Tag.save

        def save_then_hold(instance: Tag, *args: object, **kwargs: object) -> None:
            real_save(instance, *args, **kwargs)
            if threading.current_thread().name == HOLDER and not paused.is_set():
                paused.set()
                if not release.wait(WAIT_SECONDS):
                    raise TimeoutError("the test never let the first move commit")

        with patch.object(Tag, "save", save_then_hold):
            holder = in_thread(HOLDER, self._move(user, a, b, answers))
            try:
                self.assertTrue(paused.wait(WAIT_SECONDS))
                waiter = in_thread("second-move", self._move(user, b, a, answers))
                try:
                    self.assertTrue(self._wait_for_a_waiter())
                finally:
                    release.set()
                    waiter.join(WAIT_SECONDS)
            finally:
                release.set()
                holder.join(WAIT_SECONDS)

        self.assertEqual({HOLDER: 200, "second-move": 400}, answers)
        self.assertEqual(
            {a.pk: b.pk, b.pk: None},
            dict(Tag.objects.filter(owner=user).values_list("pk", "parent_id")),
        )
