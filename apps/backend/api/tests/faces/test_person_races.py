import uuid
from collections.abc import Callable
from functools import partial
from typing import Any
from unittest.mock import patch

import numpy as np
import PIL.Image
from django.core.files.storage import default_storage
from django.db import IntegrityError, connection, transaction
from django.test import TestCase, TransactionTestCase
from rest_framework.test import APIClient

from api.faces import classify, labels
from api.faces.classify import ClusterPlan, _Classifiers, classify_face_page
from api.faces.labels import relabel_faces
from api.faces.merge import merge_people
from api.faces.photo_faces import DetectedFace, save_detected_face
from api.models import Face, LongRunningJob, Person, UploadFollowupState
from api.models.cluster import get_unknown_cluster
from api.models.person import refresh_person_face_counts
from api.models.user import User
from api.tests.faces.test_face_prediction_writes import stub_classifier
from api.tests.utils import (
    create_test_face,
    create_test_job,
    create_test_person,
    create_test_photo,
    create_test_user,
)


def starting_now_or_after_the_commit(work: Callable[[], object]) -> None:
    if connection.in_atomic_block:
        transaction.on_commit(work)
    else:
        work()


class PeopleTestCase(TransactionTestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.photo = create_test_photo(owner=self.user)
        self.sam = create_test_person(name="Sam", cluster_owner=self.user)
        self.tom = create_test_person(name="Tom", cluster_owner=self.user)
        self.zoe = create_test_person(name="Zoe", cluster_owner=self.user)
        self.first = create_test_face(photo=self.photo, person=self.sam)
        self.second = create_test_face(photo=self.photo, person=self.sam)
        refresh_person_face_counts([self.sam.pk])

    def person_of(self, face: Face) -> int | None:
        return Face.objects.get(pk=face.pk).person_id

    def face_count(self, person: Person) -> int:
        return Person.objects.get(pk=person.pk).face_count


class MergeRacingALabelTest(PeopleTestCase):
    def test_a_merge_starting_while_a_label_is_written_keeps_the_label_and_counts(
        self,
    ) -> None:
        real = labels._update_rejections
        started: list[bool] = []

        def merge_starts(*args: Any) -> list[Person]:
            if not started:
                started.append(True)
                starting_now_or_after_the_commit(
                    partial(merge_people, self.user, self.sam, self.tom)
                )
            return real(*args)

        with patch.object(labels, "_update_rejections", merge_starts):
            relabel_faces(self.user, Face.objects.filter(pk=self.first.pk), self.zoe)

        self.assertEqual(self.zoe.pk, self.person_of(self.first))
        self.assertEqual(self.tom.pk, self.person_of(self.second))
        self.assertFalse(Person.objects.filter(pk=self.sam.pk).exists())
        self.assertEqual(1, self.face_count(self.tom))
        self.assertEqual(1, self.face_count(self.zoe))

    def test_a_label_as_a_person_merged_away_meanwhile_names_a_new_person(
        self,
    ) -> None:
        client = APIClient()
        client.force_authenticate(user=self.user)
        unknown = create_test_face(photo=self.photo)
        real = labels.relabel_faces
        merged: list[bool] = []

        def merged_before_the_label(
            user: User, faces: Any, person: Person | None, **kwargs: Any
        ) -> Any:
            if not merged and person is not None and person.pk == self.sam.pk:
                merged.append(True)
                merge_people(self.user, self.sam, self.tom)
            return real(user, faces, person, **kwargs)

        with patch("api.views.faces.relabel_faces", merged_before_the_label):
            response = client.post(
                "/api/labelfaces",
                {"person_name": "Sam", "face_ids": [unknown.pk]},
                format="json",
            )

        self.assertEqual(200, response.status_code, response.content)
        new_sam = Person.objects.owned_by(self.user).get(name="Sam")
        self.assertNotEqual(self.sam.pk, new_sam.pk)
        self.assertEqual(new_sam.pk, self.person_of(unknown))
        self.assertEqual(1, self.face_count(new_sam))


class TrainingRacingADeleteTest(PeopleTestCase):
    def test_a_person_deleted_while_a_page_is_classified_is_left_out(self) -> None:
        unknown = create_test_face(photo=self.photo)
        classifiers = _Classifiers(
            person=stub_classifier([self.zoe.pk, self.tom.pk], [0.2, 0.8]),
            cluster=stub_classifier([self.zoe.pk, self.tom.pk], [0.3, 0.7]),
            unknown_cluster=get_unknown_cluster(user=self.user),
        )
        job = create_test_job(self.user, LongRunningJob.JOB_TRAIN_FACES)
        real = classify.assign_face_predictions

        def tom_deleted_meanwhile(face: Face, *args: Any) -> None:
            Person.objects.filter(pk=self.tom.pk).delete()
            real(face, *args)

        with patch.object(classify, "assign_face_predictions", tom_deleted_meanwhile):
            classify_face_page(classifiers, [np.zeros(1)], [unknown.pk], job, 1)

        face = Face.objects.get(pk=unknown.pk)
        self.assertIsNone(face.cluster_person_id)
        self.assertEqual(0.0, face.cluster_probability)
        self.assertIsNone(face.classification_person_id)
        self.assertEqual(0.0, face.classification_probability)


class OlderRebuildCommittingLastTest(TestCase):
    def test_it_keeps_the_newer_watermark_and_clusters(self) -> None:
        user = create_test_user()
        photo = create_test_photo(owner=user)
        create_test_face(photo=photo)
        newest: list[Face] = []

        def newer_rebuild_runs_meanwhile(
            planning_user: User, watermark: int
        ) -> ClusterPlan:
            if not newest:
                newest.append(create_test_face(photo=photo))
                classify.create_all_clusters(user)
                create_test_person(
                    name="Unknown 1", kind=Person.KIND_CLUSTER, cluster_owner=user
                )
            return ClusterPlan([], 1, 0)

        with patch.object(classify, "plan_clusters", newer_rebuild_runs_meanwhile):
            classify.create_all_clusters(user)

        state = UploadFollowupState.objects.get_owned(user, pk=user.pk)
        self.assertEqual(newest[0].pk, state.face_watermark)
        self.assertTrue(Person.objects.owned_by(user).filter(name="Unknown 1").exists())

    def test_a_rebuild_after_the_newest_face_went_keeps_the_watermark(self) -> None:
        user = create_test_user()
        photo = create_test_photo(owner=user)
        create_test_face(photo=photo)
        newest = create_test_face(photo=photo)
        cluster = create_test_person(
            name="Unknown 1", kind=Person.KIND_CLUSTER, cluster_owner=user
        )

        with patch.object(
            classify, "plan_clusters", return_value=ClusterPlan([], 1, 0)
        ):
            classify.create_all_clusters(user)
            Face.objects.filter(pk=newest.pk).delete()
            create_test_person(
                name="Unknown 2", kind=Person.KIND_CLUSTER, cluster_owner=user
            )
            classify.create_all_clusters(user)

        state = UploadFollowupState.objects.get_owned(user, pk=user.pk)
        self.assertEqual(newest.pk, state.face_watermark)
        self.assertFalse(Person.objects.filter(pk=cluster.pk).exists())
        self.assertFalse(
            Person.objects.owned_by(user).filter(name="Unknown 2").exists()
        )


class FaceOfAPersonDeletedMeanwhileTest(PeopleTestCase):
    def test_the_crop_of_a_face_that_failed_to_save_is_deleted(self) -> None:
        gone = Person.objects.get(pk=self.sam.pk)
        Person.objects.filter(pk=self.sam.pk).delete()
        name = f"gone_{uuid.uuid4().hex}.jpg"

        with self.assertRaises(IntegrityError):
            save_detected_face(
                self.photo,
                DetectedFace(PIL.Image.new("RGB", (4, 4)), (0, 4, 4, 0)),
                name,
                gone,
                None,
            )

        self.assertFalse(default_storage.exists(f"faces/{name}"))
        self.assertFalse(Face.objects.filter(photo=self.photo, person=gone.pk).exists())
