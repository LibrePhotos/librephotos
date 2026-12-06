import threading
import time
from collections.abc import Callable
from unittest.mock import patch

from django.db import connection, transaction
from django.db.models import Model, QuerySet
from django.test import TransactionTestCase
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from api.models import Duplicate, Photo, PhotoStack
from api.models.photo import restore_photos, trash_photos
from api.photos.row_locks import lock_edits_and_photos
from api.tests.utils import (
    create_test_duplicate,
    create_test_photo,
    create_test_stack,
    create_test_user,
)

WAIT_SECONDS = 30
HOLDER = "holder"


class StackRacesPostgresTest(TransactionTestCase):
    def setUp(self) -> None:
        if connection.vendor != "postgresql":
            self.skipTest("two connections; SQLite serializes the transactions")
        self.user = create_test_user()
        self.photos: list[Photo] = [
            create_test_photo(owner=self.user) for _ in range(4)
        ]
        self.paused = threading.Event()
        self.release = threading.Event()
        self.answers: dict[str, int] = {}

    def _stack(self, *photos: Photo) -> PhotoStack:
        stack = create_test_stack(self.user, stack_type=PhotoStack.StackType.MANUAL)
        stack.photos.add(*photos)
        return stack

    def _post(self, url: str, photos: list[Photo]) -> int:
        client = APIClient()
        client.force_authenticate(self.user)
        sent = {"photo_hashes": [photo.image_hash for photo in photos]}
        return client.post(url, sent, format="json").status_code

    def _delete(self, url: str) -> int:
        client = APIClient()
        client.force_authenticate(self.user)
        return client.delete(url).status_code

    def _hold(self) -> None:
        if threading.current_thread().name == HOLDER and not self.paused.is_set():
            self.paused.set()
            self.release.wait(WAIT_SECONDS)

    def _thread(self, name: str, request: Callable[[], int]) -> threading.Thread:
        def run() -> None:
            try:
                self.answers[name] = request()
            finally:
                connection.close()

        thread = threading.Thread(target=run, name=name)
        thread.start()
        return thread

    def _race(self, first: Callable[[], int], second: Callable[[], int]) -> None:
        delete = PhotoStack.delete

        def hold_then_delete(
            stack: PhotoStack, *args: object, **kwargs: object
        ) -> object:
            self.deleting = stack.pk
            self._hold()
            return delete(stack)

        with patch.object(PhotoStack, "delete", hold_then_delete):
            holder = self._thread(HOLDER, first)
            self.assertTrue(self.paused.wait(WAIT_SECONDS))
            waiter = self._thread("waiter", second)
            deadline = time.monotonic() + WAIT_SECONDS
            while waiter.is_alive() and not self._someone_waits():
                self.assertLess(time.monotonic(), deadline)
                time.sleep(0.05)
            self.release.set()
            holder.join(WAIT_SECONDS)
            waiter.join(WAIT_SECONDS)

    def _someone_waits(self) -> bool:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT count(*) FROM pg_stat_activity"
                " WHERE datname = current_database() AND wait_event_type = 'Lock'"
            )
            return int(cursor.fetchone()[0]) > 0

    def _delete_row(self, photo: Photo) -> int:
        with transaction.atomic():
            lock_edits_and_photos([photo.pk])
            photo.delete()
            self._hold()
        return 204

    def _stacked(self, photos: list[Photo]) -> bool:
        return all(photo.stacks.exists() for photo in photos)

    def test_an_add_that_answered_is_not_deleted_with_the_stack(self) -> None:
        first, second, *new = self.photos
        stack = self._stack(first, second)
        url = f"/api/stacks/{stack.pk}"

        self._race(
            lambda: self._post(f"{url}/remove/", [first]),
            lambda: self._post(f"{url}/add/", new),
        )

        self.assertEqual(self.answers[HOLDER], 200)
        self.assertTrue(self.answers["waiter"] == 404 or self._stacked(new))

    def test_a_photo_added_to_a_stack_being_merged_is_kept_or_refused(self) -> None:
        first, second, third, new = self.photos
        self._stack(first)
        self._stack(second, third)

        self._race(
            lambda: self._post("/api/stacks/merge/", [first, second]),
            lambda: self._post(f"/api/stacks/{self.deleting}/add/", [new]),
        )

        self.assertEqual(self.answers[HOLDER], 200)
        self.assertEqual(PhotoStack.objects.count(), 1)
        self.assertTrue(self.answers["waiter"] == 404 or self._stacked([new]))
        self.assertTrue(self._stacked([first, second, third]))

    def test_an_add_to_a_stack_being_deleted_is_refused(self) -> None:
        first, second, *new = self.photos
        for end in ("", "/delete"):
            with self.subTest(end=end):
                self.paused.clear()
                self.release.clear()
                url = f"/api/stacks/{self._stack(first, second).pk}"

                self._race(
                    lambda url=url, end=end: self._delete(url + end),
                    lambda url=url: self._post(f"{url}/add/", new),
                )

                self.assertEqual(self.answers, {HOLDER: 200, "waiter": 404})
                self.assertFalse(PhotoStack.objects.exists())

    def test_photos_stacked_while_stacks_merge_are_in_one_stack(self) -> None:
        first, second, third, new = self.photos
        self._stack(first)
        self._stack(second, third)

        self._race(
            lambda: self._post("/api/stacks/merge/", [first, second]),
            lambda: self._post("/api/stacks/manual/", [second, new]),
        )

        self.assertEqual(self.answers, {HOLDER: 200, "waiter": 201})
        stacks = [set(photo.stacks.values_list("pk")) for photo in self.photos]
        self.assertEqual(stacks, [stacks[0]] * 4)
        self.assertEqual(len(stacks[0]), 1)

    def test_a_merge_goes_on_without_a_photo_that_is_deleted(self) -> None:
        first, second, third, fourth = self.photos
        self._stack(first, second)
        self._stack(third, fourth)

        self._race(
            lambda: self._delete_row(second),
            lambda: self._post("/api/stacks/merge/", [first, third]),
        )

        self.assertEqual(self.answers, {HOLDER: 204, "waiter": 200})
        members = set(PhotoStack.objects.get().photos.all())
        self.assertEqual(members, {first, third, fourth})

    def test_trash_and_restore_lock_the_photos_in_the_order_stacks_do(self) -> None:
        self._stack(*self.photos)
        for move in (trash_photos, restore_photos):
            with (
                self.subTest(move=move.__name__),
                CaptureQueriesContext(connection) as queries,
            ):
                move(Photo.objects.owned_by(self.user))
                sql = [query["sql"] for query in queries]
                locks = [line for line in sql if "FOR NO KEY UPDATE" in line]
                self.assertRegex(locks[0], r"ORDER BY \S+ ASC FOR NO KEY UPDATE")
                writes = [line for line in sql if line.startswith("UPDATE")]
                self.assertLess(sql.index(locks[0]), sql.index(writes[0]))

    def _free_while_reverting(self, group: Duplicate) -> list[Photo]:
        free: list[Photo] = []

        def look() -> int:
            with transaction.atomic():
                rows = Photo.objects.select_for_update(no_key=True, skip_locked=True)
                free.extend(rows.filter(owner=self.user))
            return 200

        def hold_and_look(*args: object) -> int:
            self._thread("looker", look).join(WAIT_SECONDS)
            return 0

        with patch.object(Duplicate, "_undo_resolution", hold_and_look):
            group.revert()
        return free

    def _resolved_group(self, *photos: Photo) -> Duplicate:
        group = create_test_duplicate(
            self.user, review_status=Duplicate.ReviewStatus.RESOLVED
        )
        group.photos.add(*photos)
        return group

    def test_a_duplicate_group_locks_the_stacks_of_its_photos_with_them(self) -> None:
        first, second, third, fourth = self.photos
        self._stack(first, third)

        free = self._free_while_reverting(self._resolved_group(second, third))

        self.assertEqual(free, [fourth])

    def test_a_photo_that_joins_the_group_meanwhile_is_locked_too(self) -> None:
        first, second, third, fourth = self.photos
        group = self._resolved_group(second, third)
        select_for_update = QuerySet.select_for_update
        joined: list[Photo] = []

        def join() -> int:
            group.photos.add(first)
            return 200

        def join_then_lock(
            rows: QuerySet[Model], *args: bool, **kwargs: bool
        ) -> QuerySet[Model]:
            if rows.model is Duplicate and not joined:
                joined.append(first)
                self._thread("detection", join).join(WAIT_SECONDS)
            return select_for_update(rows, *args, **kwargs)

        with patch.object(QuerySet, "select_for_update", join_then_lock):
            free = self._free_while_reverting(group)

        self.assertEqual(joined, [first])
        self.assertEqual(free, [fourth])
