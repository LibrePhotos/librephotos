import threading
import time
from collections.abc import Callable
from typing import Any
from unittest.mock import patch

import numpy as np
from django.db import DatabaseError, connection
from django.db.models.query import QuerySet
from django.test import TransactionTestCase

from api.faces import classify, labels
from api.faces.classify import ClusterPlan, _Classifiers, classify_face_page
from api.faces.labels import relabel_faces
from api.faces.merge import merge_people
from api.faces.people import delete_people
from api.models import Face, LongRunningJob, Person
from api.models.cluster import get_unknown_cluster
from api.models.person import refresh_person_face_counts
from api.models.user import User
from api.tests.faces.test_face_prediction_writes import stub_classifier
from api.tests.utils import (
    create_test_cluster,
    create_test_face,
    create_test_job,
    create_test_person,
    create_test_photo,
    create_test_user,
)

WAIT_SECONDS = 60
HOLDER = "holder"
WAITER = "waiter"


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
    work: Callable[[], object],
    pids: dict[str, int],
    errors: list[BaseException],
) -> threading.Thread:
    connected = threading.Event()

    def run() -> None:
        try:
            pids[name] = backend_pid()
            connected.set()
            work()
        except (DatabaseError, TimeoutError) as error:
            errors.append(error)
        finally:
            connected.set()
            connection.close()

    thread = threading.Thread(target=run, name=name)
    thread.start()
    connected.wait(WAIT_SECONDS)
    return thread


class PersonLocksPostgresTest(TransactionTestCase):
    def setUp(self) -> None:
        if connection.vendor != "postgresql":
            self.skipTest("two connections; SQLite serializes the transactions")
        self.user = create_test_user()
        self.photo = create_test_photo(owner=self.user)
        self.sam = create_test_person(name="Sam", cluster_owner=self.user)
        self.tom = create_test_person(name="Tom", cluster_owner=self.user)
        self.zoe = create_test_person(name="Zoe", cluster_owner=self.user)
        self.first = create_test_face(photo=self.photo, person=self.sam)
        self.second = create_test_face(photo=self.photo, person=self.sam)
        refresh_person_face_counts([self.sam.pk])
        self.paused = threading.Event()
        self.release = threading.Event()
        self.errors: list[BaseException] = []

    def hold(self) -> None:
        if threading.current_thread().name == HOLDER and not self.paused.is_set():
            self.paused.set()
            if not self.release.wait(WAIT_SECONDS):
                raise TimeoutError("the test never let the holder commit")

    def wait_until_blocked_by(self, waiter: int, holder: int) -> bool:
        deadline = time.monotonic() + WAIT_SECONDS
        while time.monotonic() < deadline:
            if holder in blockers_of(waiter):
                return True
            time.sleep(0.05)
        return False

    def race(
        self, holder_work: Callable[[], object], waiter_work: Callable[[], object]
    ) -> bool:
        pids: dict[str, int] = {}
        holder = in_thread(HOLDER, holder_work, pids, self.errors)
        try:
            self.assertTrue(self.paused.wait(WAIT_SECONDS))
            waiter = in_thread(WAITER, waiter_work, pids, self.errors)
            try:
                return self.wait_until_blocked_by(pids[WAITER], pids[HOLDER])
            finally:
                self.release.set()
                waiter.join(WAIT_SECONDS)
        finally:
            self.release.set()
            holder.join(WAIT_SECONDS)

    def test_a_merge_waits_for_a_label_of_one_of_its_faces(self) -> None:
        real = labels._update_rejections

        def hold_then_reject(*args: Any) -> list[Person]:
            self.hold()
            return real(*args)

        with patch.object(labels, "_update_rejections", hold_then_reject):
            blocked = self.race(
                lambda: relabel_faces(
                    self.user, Face.objects.filter(pk=self.first.pk), self.zoe
                ),
                lambda: merge_people(self.user, self.sam, self.tom),
            )

        self.assertTrue(blocked)
        self.assertEqual([], self.errors)
        self.assertEqual(self.zoe.pk, Face.objects.get(pk=self.first.pk).person_id)
        self.assertEqual(self.tom.pk, Face.objects.get(pk=self.second.pk).person_id)
        self.assertEqual(1, Person.objects.get(pk=self.tom.pk).face_count)
        self.assertEqual(1, Person.objects.get(pk=self.zoe.pk).face_count)

    def test_a_person_delete_waits_for_a_label_sending_its_face_to_unknown(
        self,
    ) -> None:
        real = labels._update_rejections

        def hold_then_reject(*args: Any) -> list[Person]:
            self.hold()
            return real(*args)

        with patch.object(labels, "_update_rejections", hold_then_reject):
            blocked = self.race(
                lambda: relabel_faces(
                    self.user, Face.objects.filter(pk=self.first.pk), None
                ),
                lambda: delete_people(Person.objects.filter(pk=self.sam.pk)),
            )

        self.assertTrue(blocked)
        self.assertEqual([], self.errors)
        self.assertFalse(Person.objects.filter(pk=self.sam.pk).exists())
        self.assertIsNone(Face.objects.get(pk=self.first.pk).person_id)

    def test_a_person_delete_waits_for_a_training_page_predicting_them(self) -> None:
        unknown = create_test_face(photo=self.photo)
        classifiers = _Classifiers(
            person=stub_classifier([self.zoe.pk, self.tom.pk], [0.2, 0.8]),
            cluster=stub_classifier([self.zoe.pk, self.tom.pk], [0.3, 0.7]),
            unknown_cluster=get_unknown_cluster(user=self.user),
        )
        job = create_test_job(self.user, LongRunningJob.JOB_TRAIN_FACES)
        real = QuerySet.bulk_update

        def hold_then_write(queryset: QuerySet[Face], *args: Any, **kwargs: Any) -> int:
            if queryset.model is Face:
                self.hold()
            return real(queryset, *args, **kwargs)

        with patch.object(QuerySet, "bulk_update", hold_then_write):
            blocked = self.race(
                lambda: classify_face_page(
                    classifiers, [np.zeros(1)], [unknown.pk], job, 1
                ),
                lambda: delete_people(Person.objects.filter(pk=self.tom.pk)),
            )

        self.assertTrue(blocked)
        self.assertEqual([], self.errors)
        self.assertFalse(Person.objects.filter(pk=self.tom.pk).exists())
        face = Face.objects.get(pk=unknown.pk)
        self.assertIsNone(face.cluster_person_id)
        self.assertIsNone(face.classification_person_id)

    def test_a_training_page_waits_for_a_merge_holding_a_suggested_face(self) -> None:
        suggested = self.first
        Face.objects.filter(pk=suggested.pk).update(
            person=None, cluster_person=self.sam
        )
        classifiers = _Classifiers(
            person=stub_classifier([self.zoe.pk, self.tom.pk], [0.8, 0.2]),
            cluster=stub_classifier([self.zoe.pk, self.tom.pk], [0.7, 0.3]),
            unknown_cluster=get_unknown_cluster(user=self.user),
        )
        job = create_test_job(self.user, LongRunningJob.JOB_TRAIN_FACES)
        page = sorted([suggested.pk, self.second.pk])
        real = labels._update_rejections

        def hold_then_reject(*args: Any) -> list[Person]:
            self.hold()
            return real(*args)

        with patch.object(labels, "_update_rejections", hold_then_reject):
            blocked = self.race(
                lambda: merge_people(self.user, self.sam, self.tom),
                lambda: classify_face_page(
                    classifiers, [np.zeros(1) for _ in page], page, job, len(page)
                ),
            )

        self.assertTrue(blocked)
        self.assertEqual([], self.errors)
        self.assertFalse(Person.objects.filter(pk=self.sam.pk).exists())
        self.assertEqual(self.tom.pk, Face.objects.get(pk=self.second.pk).person_id)
        self.assertEqual(
            self.zoe.pk, Face.objects.get(pk=suggested.pk).cluster_person_id
        )

    def test_a_merge_waits_for_a_rebuild_between_its_two_deletes(self) -> None:
        cluster = create_test_cluster(owner=self.user)
        Face.objects.filter(pk=self.first.pk).update(cluster=cluster)
        unknown_one = create_test_person(
            name="Unknown 1", kind=Person.KIND_CLUSTER, cluster_owner=self.user
        )
        suggested = create_test_face(
            photo=self.photo, cluster_person=unknown_one, classification_person=self.sam
        )
        real = classify.delete_clusters

        def hold_then_delete(user: User) -> None:
            self.hold()
            real(user)

        with (
            patch.object(classify, "delete_clusters", hold_then_delete),
            patch.object(classify, "plan_clusters", return_value=ClusterPlan([], 1, 0)),
        ):
            blocked = self.race(
                lambda: classify.create_all_clusters(self.user),
                lambda: merge_people(self.user, self.sam, self.tom),
            )

        self.assertTrue(blocked)
        self.assertEqual([], self.errors)
        self.assertFalse(Person.objects.filter(pk=self.sam.pk).exists())
        self.assertEqual(self.tom.pk, Face.objects.get(pk=self.first.pk).person_id)
        self.assertEqual(
            self.tom.pk, Face.objects.get(pk=suggested.pk).classification_person_id
        )

    def test_a_label_waits_for_a_rebuild_of_a_planned_face_off_the_shown_photos(
        self,
    ) -> None:
        hidden = create_test_photo(owner=self.user, hidden=True)
        planned = create_test_face(photo=hidden)
        real = classify.delete_clusters

        def hold_then_delete(user: User) -> None:
            self.hold()
            real(user)

        with (
            patch.object(classify, "delete_clusters", hold_then_delete),
            patch.object(
                classify,
                "plan_clusters",
                return_value=ClusterPlan([(1, [planned.pk])], 1, 1),
            ),
        ):
            blocked = self.race(
                lambda: classify.create_all_clusters(self.user),
                lambda: relabel_faces(
                    self.user, Face.objects.filter(pk=planned.pk), self.zoe
                ),
            )

        self.assertTrue(blocked)
        self.assertEqual([], self.errors)
        labelled = Face.objects.get(pk=planned.pk)
        self.assertEqual(self.zoe.pk, labelled.person_id)
        self.assertIsNone(labelled.cluster_person_id)
