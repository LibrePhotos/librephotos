import threading
import time
from collections.abc import Callable
from unittest.mock import patch

from django.db import DatabaseError, connection
from django.db.models.signals import post_delete, pre_delete
from django.test import TransactionTestCase
from rest_framework.test import APIClient

from api.faces.classify import ClusterPlan, cluster_all_faces
from api.models import LongRunningJob, Photo, PhotoStack, User
from api.models.user import get_deleted_user
from api.tests.utils import (
    create_test_face,
    create_test_job,
    create_test_photo,
    create_test_user,
)

WAIT_SECONDS = 30
HOLDER = "holder"
HOLD_UID = "test.hold_the_deleted_account"
COUNT_UID = "test.count_the_deletes"


class RequestsWhileAccountIsDeletedPostgresTest(TransactionTestCase):
    def setUp(self) -> None:
        if connection.vendor != "postgresql":
            self.skipTest("two connections; SQLite serializes the transactions")
        self.admin = create_test_user(is_admin=True)
        self.user = create_test_user()
        self.photos: list[Photo] = [
            create_test_photo(owner=self.user) for _ in range(2)
        ]
        self.paused = threading.Event()
        self.release = threading.Event()
        self.answers: dict[str, int] = {}
        self.deletes = 0

    def _client(self, user: User) -> APIClient:
        client = APIClient()
        client.force_authenticate(user)
        return client

    def _delete_account(self) -> int:
        url = f"/api/delete/user/{self.user.pk}/"
        return self._client(self.admin).delete(url).status_code

    def _make_stack(self) -> int:
        sent = {"photo_hashes": [photo.image_hash for photo in self.photos]}
        client = self._client(self.user)
        return client.post("/api/stacks/manual/", sent, format="json").status_code

    def _name_face(self) -> int:
        face = create_test_face(photo=self.photos[0])
        sent = {"face_ids": [face.pk], "person_name": "Anna"}
        client = self._client(self.user)
        return client.post("/api/labelfaces/", sent, format="json").status_code

    def _hold(self, *args: object, **kwargs: object) -> None:
        if threading.current_thread().name == HOLDER and not self.paused.is_set():
            self.paused.set()
            self.release.wait(WAIT_SECONDS)

    def _thread(self, name: str, request: Callable[[], int]) -> threading.Thread:
        def run() -> None:
            try:
                self.answers[name] = request()
            except DatabaseError:
                self.answers[name] = 500
            finally:
                connection.close()

        thread = threading.Thread(target=run, name=name)
        thread.start()
        return thread

    def _someone_waits(self) -> bool:
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT count(*) FROM pg_stat_activity"
                " WHERE datname = current_database() AND wait_event_type = 'Lock'"
            )
            return int(cursor.fetchone()[0]) > 0

    def _count_delete(self, *args: object, **kwargs: object) -> None:
        self.deletes += 1

    def _race(self, first: Callable[[], int], second: Callable[[], int]) -> None:
        pre_delete.connect(self._count_delete, sender=User, dispatch_uid=COUNT_UID)
        self.addCleanup(pre_delete.disconnect, sender=User, dispatch_uid=COUNT_UID)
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

    def _hold_after_the_delete(self) -> None:
        post_delete.connect(self._hold, sender=User, dispatch_uid=HOLD_UID)
        self.addCleanup(post_delete.disconnect, sender=User, dispatch_uid=HOLD_UID)

    def test_a_stack_made_while_the_account_is_deleted_is_refused(self) -> None:
        self._hold_after_the_delete()

        self._race(self._delete_account, self._make_stack)

        self.assertEqual(self.answers, {HOLDER: 204, "waiter": 401})
        self.assertFalse(User.objects.filter(pk=self.user.pk).exists())

    def test_a_face_named_while_the_account_is_deleted_is_refused(self) -> None:
        self._hold_after_the_delete()

        self._race(self._delete_account, self._name_face)

        self.assertEqual(self.answers, {HOLDER: 204, "waiter": 401})

    def test_an_account_whose_stack_is_being_made_is_deleted_at_once(self) -> None:
        create_or_merge = PhotoStack.create_or_merge

        def made_then_held(*args: object, **kwargs: object) -> object:
            stack = create_or_merge(*args, **kwargs)
            self._hold()
            return stack

        with patch.object(PhotoStack, "create_or_merge", made_then_held):
            self._race(self._make_stack, self._delete_account)

        self.assertEqual(self.answers, {HOLDER: 201, "waiter": 204})
        self.assertEqual(self.deletes, 1)
        stack = PhotoStack.objects.get()
        self.assertEqual(stack.owner, get_deleted_user())


class ClusteringOfADeletedAccountTest(TransactionTestCase):
    def test_a_clustering_that_ends_after_the_account_went_does_not_fail(self) -> None:
        user = create_test_user()
        job = create_test_job(user, job_type=LongRunningJob.JOB_CLUSTER_ALL_FACES)

        def account_goes_meanwhile(_: User, __: int) -> ClusterPlan:
            User.objects.get(pk=user.pk).delete()
            return ClusterPlan([], 1, 0)

        with (
            patch("api.faces.classify.feature_enabled", return_value=True),
            patch("api.faces.classify.plan_clusters", account_goes_meanwhile),
            patch("api.faces.classify.enqueue_followup") as followup,
        ):
            self.assertFalse(cluster_all_faces(user, job.job_id))

        job.refresh_from_db()
        self.assertFalse(job.failed)
        self.assertTrue(job.finished)
        followup.assert_not_called()
