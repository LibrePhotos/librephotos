from unittest.mock import patch

import numpy as np
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from api.faces import name_matching
from api.faces.groups import delete_person_group, set_person_groups
from api.faces.hidden_people import set_people_hidden
from api.faces.merge import merge_people
from api.faces.name_answers import NotSuggestedError, restore_name
from api.faces.name_matching import (
    match_shared_names,
    request_after_training,
    request_name_matching,
)
from api.faces.name_vectors import NamedVectors, VectorSpace
from api.faces.shared_names import SuggestionView, suggested_face_ids
from api.models import (
    Face,
    NameMatching,
    NameRejection,
    NameSuggestion,
    Person,
    PersonGroup,
)
from api.models.cluster import Cluster
from api.models.task_queue import QueuedTask
from api.tests.utils import (
    create_test_face,
    create_test_name_rejection,
    create_test_name_share,
    create_test_name_suggestion,
    create_test_person,
    create_test_person_group,
    create_test_photo,
    create_test_user,
)

MODEL = "buffalo_sc"
LENGTH = 512


def axis(number: int) -> np.ndarray:
    vector = np.zeros(LENGTH)
    vector[number] = 1.0
    return vector


def near(person: int, similarity: float, other: int = LENGTH - 1) -> np.ndarray:
    return similarity * axis(person) + np.sqrt(1 - similarity**2) * axis(other)


class NameMatchingCase(TestCase):
    def setUp(self) -> None:
        self.anna = create_test_user()
        self.ben = create_test_user()
        self.share = create_test_name_share(self.anna, self.ben)

    def face(self, owner, vector, model=MODEL, **kwargs) -> Face:
        return create_test_face(
            photo=create_test_photo(owner=owner),
            encoding=(20 * vector).tobytes().hex(),
            encoded_by=model,
            **kwargs,
        )

    def named(self, owner, name, vector, faces=3, **kwargs) -> Person:
        person = create_test_person(cluster_owner=owner, name=name)
        for _ in range(faces):
            self.face(owner, vector, person=person, **kwargs)
        return person

    def unnamed_group(self, *vectors) -> list[Face]:
        person = create_test_person(cluster_owner=self.ben, kind=Person.KIND_CLUSTER)
        cluster = Cluster(owner=self.ben, person=person, cluster_id=1)
        cluster.set_mean_encoding(np.sum(vectors, axis=0))
        cluster.save()
        return [
            self.face(
                self.ben,
                vector,
                cluster=cluster,
                cluster_person=person,
                cluster_probability=0.9,
            )
            for vector in vectors
        ]

    def match(self) -> dict[int, int]:
        request_name_matching([self.ben.pk])
        request = NameMatching.objects.get(user=self.ben).requests
        match_shared_names(self.ben.pk, request)
        rows = NameSuggestion.objects.values_list("face_id", "source_person_id")
        return dict(rows)


class NameMatchingTest(NameMatchingCase):
    def test_a_relative_on_one_photo_is_found_among_many_strangers(self):
        gerda = self.named(self.anna, "Gerda", axis(0))
        self.named(self.anna, "Heinz", axis(1))
        for number in range(2, 60):
            self.face(self.ben, near(number, 0.8, other=number + 100))
        face = self.face(self.ben, near(0, 0.55))

        self.assertEqual({face.pk: gerda.pk}, self.match())

    def test_a_stranger_gets_no_name(self):
        self.named(self.anna, "Gerda", axis(0))
        self.face(self.ben, near(0, 0.49))
        self.face(self.ben, axis(5))

        self.assertEqual({}, self.match())

    def test_the_closest_person_is_suggested(self):
        self.named(self.anna, "Gerda", axis(0))
        heinz = self.named(self.anna, "Heinz", axis(1))
        face = self.face(self.ben, near(0, 0.6, other=1))

        self.assertEqual({face.pk: heinz.pk}, self.match())

    def test_vectors_of_another_model_are_never_compared(self):
        self.named(self.anna, "Gerda", axis(0), model="buffalo_l")
        self.face(self.ben, axis(0))
        self.face(self.ben, axis(0)[:128], model="buffalo_l")
        self.assertEqual({}, self.match())
        same = self.face(self.ben, axis(0), model="buffalo_l")

        self.assertEqual([same.pk], list(self.match()))

    def test_a_person_needs_three_faces_of_the_compared_model(self):
        person = self.named(self.anna, "Gerda", axis(0), faces=2)
        self.face(self.anna, axis(0), model="buffalo_l", person=person)
        self.face(self.ben, axis(0))
        self.assertEqual({}, self.match())
        self.face(self.anna, axis(0), person=person)

        self.assertEqual(1, len(self.match()))

    def test_a_group_gets_the_groups_name_where_the_face_agrees(self):
        gerda = self.named(self.anna, "Gerda", axis(0))
        close, weak, stranger = self.unnamed_group(
            near(0, 0.95), near(0, 0.42, other=7), near(0, 0.3, other=8)
        )

        self.assertEqual({close.pk: gerda.pk, weak.pk: gerda.pk}, self.match())
        self.assertNotIn(stranger.pk, self.match())

    def test_a_group_of_somebody_else_does_not_help_a_face(self):
        gerda = self.named(self.anna, "Gerda", axis(0))
        sure, unsure = self.unnamed_group(
            near(0, 0.6, other=3), near(0, 0.45, other=3), axis(3), axis(3), axis(3)
        )[:2]

        self.assertEqual({sure.pk: gerda.pk}, self.match())
        self.assertNotIn(unsure.pk, self.match())

    def test_somebody_the_recipient_named_already_is_not_suggested(self):
        self.named(self.anna, "Gerda", axis(0))
        heinz = self.named(self.anna, "Heinz", axis(1))
        self.named(self.ben, "Grandma", near(0, 0.6), faces=1)
        self.face(self.ben, axis(0))
        other = self.face(self.ben, axis(1))

        self.assertEqual({other.pk: heinz.pk}, self.match())

    def test_a_no_leaves_the_next_closest(self):
        gerda = self.named(self.anna, "Gerda", axis(0))
        heinz = self.named(self.anna, "Heinz", axis(1))
        face = self.face(self.ben, near(0, 0.8, other=1))
        self.assertEqual({face.pk: gerda.pk}, self.match())
        create_test_name_rejection(face, gerda)
        self.assertEqual({face.pk: heinz.pk}, self.match())
        create_test_name_rejection(face, heinz)

        self.assertEqual({}, self.match())

    def test_only_unnamed_faces_on_shown_photos_are_matched(self):
        self.named(self.anna, "Gerda", axis(0))
        own = create_test_person(cluster_owner=self.ben)
        self.face(self.ben, axis(0), deleted=True)
        hidden = self.face(self.ben, axis(0))
        hidden.photo.__class__.objects.filter(pk=hidden.photo_id).update(hidden=True)
        self.assertEqual({}, self.match())
        self.face(self.ben, axis(9), person=own)
        self.assertEqual({}, self.match())

    def test_what_is_not_shared_any_more_is_forgotten(self):
        self.named(self.anna, "Gerda", axis(0))
        self.named(self.anna, "Heinz", axis(1))
        faces = [self.face(self.ben, axis(number)) for number in (0, 1)]
        self.assertEqual(2, len(self.match()))
        group = create_test_person_group(
            self.anna, persons=[Person.objects.get(name="Heinz")]
        )
        self.share.everyone = False
        self.share.save()
        self.share.groups.set([group])
        self.assertEqual([faces[1].pk], list(self.match()))
        self.share.delete()

        self.assertEqual({}, self.match())

    def test_naming_a_face_keeps_its_suggestion_for_an_undo(self):
        gerda = self.named(self.anna, "Gerda", axis(0))
        face = self.face(self.ben, axis(0))
        self.match()
        Face.objects.filter(pk=face.pk).update(
            person=self.named(self.ben, "Gerda", axis(0), faces=1)
        )

        self.assertEqual({face.pk: gerda.pk}, self.match())

    def test_only_the_newest_request_runs(self):
        self.named(self.anna, "Gerda", axis(0))
        self.face(self.ben, axis(0))
        request_name_matching([self.ben.pk])
        request_name_matching([self.ben.pk])

        self.assertIsNone(match_shared_names(self.ben.pk, 1))
        self.assertIsNone(match_shared_names(999999, 2))
        self.assertFalse(NameSuggestion.objects.exists())
        self.assertEqual(1, match_shared_names(self.ben.pk, 2))

    def test_a_run_stops_when_the_share_changes_meanwhile(self):
        self.named(self.anna, "Gerda", axis(0))
        self.face(self.ben, axis(0))
        matches_of = name_matching._matches_of

        def ask_again(page, names):
            request_name_matching([self.ben.pk])
            return matches_of(page, names)

        with patch.object(name_matching, "_matches_of", ask_again):
            self.assertEqual({}, self.match())


class NameMatchingRequestTest(NameMatchingCase):
    def requests(self) -> int:
        row = NameMatching.objects.filter(user=self.ben).first()
        tasks = QueuedTask.objects.filter(func__endswith="match_shared_names")
        if row is not None:
            self.assertEqual(row.requests, tasks.count())
        return row.requests if row else 0

    def test_a_change_of_who_is_shared_asks_for_matching(self):
        person = create_test_person(cluster_owner=self.anna)
        other = create_test_person(cluster_owner=self.anna)
        shared, private = (create_test_person_group(self.anna) for _ in range(2))
        self.share.everyone = False
        self.share.save()
        self.share.groups.set([shared])

        set_person_groups(person, [private])
        self.assertEqual(0, self.requests())
        set_person_groups(person, [private, shared])
        self.assertEqual(1, self.requests())
        set_person_groups(person, [private, shared])
        self.assertEqual(1, self.requests())
        set_people_hidden(self.anna, [person.pk], True)
        self.assertEqual(2, self.requests())
        merge_people(self.anna, person, other)
        self.assertEqual(3, self.requests())
        delete_person_group(private)
        self.assertEqual(3, self.requests())
        delete_person_group(shared)
        self.assertEqual(4, self.requests())
        self.assertFalse(PersonGroup.objects.exists())

    def test_deleting_a_person_asks_for_matching(self):
        person = create_test_person(cluster_owner=self.anna)
        client = APIClient()
        client.force_authenticate(user=self.anna)

        response = client.delete(f"/api/persons/{person.pk}/")

        self.assertEqual(204, response.status_code)
        self.assertEqual(1, self.requests())

    def test_taking_back_a_no_asks_for_matching(self):
        person = self.named(self.anna, "Gerda", axis(0))
        face = self.face(self.ben, axis(0))
        create_test_name_rejection(face, person)
        view = SuggestionView("clustering", 0.7)
        with self.assertRaises(NotSuggestedError):
            restore_name(self.ben, person.pk, [999999])
        self.assertEqual(0, self.requests())

        restore_name(self.ben, person.pk, [face.pk])

        self.assertEqual(1, self.requests())
        self.assertEqual([], suggested_face_ids(self.ben, person.pk, view))
        self.assertEqual({face.pk: person.pk}, self.match())

    def test_training_of_either_side_asks_for_matching(self):
        request_after_training(create_test_user())
        self.assertEqual(0, self.requests())
        request_after_training(self.ben)
        self.assertEqual(1, self.requests())
        request_after_training(self.anna)
        self.assertEqual(2, self.requests())
        self.assertFalse(NameMatching.objects.filter(user=self.anna).exists())

    def test_a_merge_keeps_the_suggestion_and_the_no(self):
        source, target = (create_test_person(cluster_owner=self.anna) for _ in range(2))
        asked, refused = (self.face(self.ben, axis(0)) for _ in range(2))
        create_test_name_suggestion(asked, source)
        create_test_name_rejection(refused, source)
        create_test_name_rejection(refused, target)

        merge_people(self.anna, source, target)

        self.assertEqual(target, NameSuggestion.objects.get().source_person)
        self.assertEqual(target, NameRejection.objects.get().source_person)

    def test_a_deleted_account_leaves_nothing(self):
        for gone in ("anna", "ben"):
            with self.subTest(gone=gone):
                self.setUp()
                person = create_test_person(cluster_owner=self.anna)
                face = self.face(self.ben, axis(0))
                create_test_name_suggestion(face, person)
                create_test_name_rejection(face, person)
                getattr(self, gone).delete()
                self.assertFalse(NameSuggestion.objects.exists())
                self.assertFalse(NameRejection.objects.exists())


class NameMatchingScaleTest(NameMatchingCase):
    def test_the_queries_grow_with_pages_not_with_people_or_faces(self):
        for number in range(3):
            self.named(self.anna, f"Person {number}", axis(number))
            self.face(self.ben, axis(number))
        request_name_matching([self.ben.pk])
        few = self.queries(1)
        for number in range(3, 12):
            self.named(self.anna, f"Person {number}", axis(number))
            self.face(self.ben, axis(number))
            self.unnamed_group(axis(number), axis(number))
        request_name_matching([self.ben.pk])
        many = self.queries(2)

        self.assertEqual(30, NameSuggestion.objects.count())
        self.assertLessEqual(many, few + 2)

    def queries(self, request: int) -> int:
        with CaptureQueriesContext(connection) as context:
            match_shared_names(self.ben.pk, request)
        return len(context)

    def test_faces_are_compared_in_pages(self):
        self.named(self.anna, "Gerda", axis(0))
        faces = [self.face(self.ben, axis(0)) for _ in range(5)]

        with patch.object(name_matching, "FACES_PER_PAGE", 2):
            self.assertEqual({face.pk for face in faces}, set(self.match()))

    def test_thousands_of_groups_meet_thousands_of_names(self):
        names, groups = 5000, 4000
        rng = np.random.default_rng(0)
        people = unit_rows(rng.normal(size=(names, LENGTH)))
        strangers = unit_rows(rng.normal(size=(groups, LENGTH)))
        strangers[7] = people[4321]
        space = VectorSpace(MODEL, LENGTH * 16)
        known = {space: NamedVectors(list(range(names)), people)}
        means = {space: NamedVectors(list(range(groups)), strangers)}

        with patch.object(name_matching, "unnamed_group_means", return_value=[means]):
            found = name_matching._groups_with_a_name(self.ben, known)

        self.assertEqual({7: 4321}, found)


def unit_rows(rows: np.ndarray) -> np.ndarray:
    return (rows / np.linalg.norm(rows, axis=1, keepdims=True)).astype(np.float32)
