from unittest.mock import patch

import numpy as np
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext

from api.faces import name_matching, name_vectors
from api.faces.name_matching import (
    match_shared_names,
    request_name_matching,
)
from api.faces.name_vectors import NamedVectors, VectorSpace
from api.models import (
    Face,
    NameSuggestion,
    Person,
)
from api.models.cluster import Cluster
from api.tests.utils import (
    create_test_face,
    create_test_name_rejection,
    create_test_name_share,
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
        match_shared_names(self.ben.pk)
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

    def test_a_run_that_started_later_is_the_one_that_writes(self):
        self.named(self.anna, "Gerda", axis(0))
        self.face(self.ben, axis(0))
        matches_of = name_matching._matches_of
        answers: list[int | None] = []

        def start_again(page, names):
            if not answers:
                answers.append(None)
                answers[0] = match_shared_names(self.ben.pk)
            return matches_of(page, names)

        request_name_matching([self.ben.pk])
        with patch.object(name_matching, "_matches_of", start_again):
            self.assertIsNone(match_shared_names(self.ben.pk))

        self.assertEqual([1], answers)
        self.assertIsNone(match_shared_names(999999))

    def test_a_run_stops_when_the_share_changes_meanwhile(self):
        self.named(self.anna, "Gerda", axis(0))
        self.face(self.ben, axis(0))
        matches_of = name_matching._matches_of

        def ask_again(page, names):
            request_name_matching([self.ben.pk])
            return matches_of(page, names)

        with patch.object(name_matching, "_matches_of", ask_again):
            self.assertEqual({}, self.match())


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
            match_shared_names(self.ben.pk)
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

    def test_a_person_is_the_mean_of_the_newest_faces(self):
        with patch.object(name_vectors, "FACES_PER_PERSON", 3):
            person = self.named(self.anna, "Gerda", axis(3), faces=4)
            for _ in range(3):
                self.face(self.anna, axis(0), person=person)
            face = self.face(self.ben, axis(0))
            self.face(self.ben, axis(3))

            self.assertEqual({face.pk: person.pk}, self.match())

    def test_at_most_so_many_names_are_compared_those_with_most_faces_first(self):
        few = self.named(self.anna, "Few", axis(1))
        many = self.named(self.anna, "Many", axis(0), faces=4)
        faces = {
            name.pk: self.face(self.ben, axis(n)) for n, name in enumerate((many, few))
        }
        with patch.object(name_matching, "MAX_COMPARED_NAMES", 1):
            self.assertEqual({faces[many.pk].pk: many.pk}, self.match())

    def test_a_group_of_faces_from_two_models_has_no_name(self):
        gerda = self.named(self.anna, "Gerda", axis(0))
        for _ in range(3):
            self.face(self.anna, axis(0), "buffalo_l", person=gerda)
        faces = self.unnamed_group(*[near(0, 0.45, other=n) for n in range(20, 26)])
        self.assertEqual(6, len(self.match()))

        Face.objects.filter(pk=faces[0].pk).update(encoded_by="buffalo_l")

        self.assertEqual({}, self.match())


def unit_rows(rows: np.ndarray) -> np.ndarray:
    return (rows / np.linalg.norm(rows, axis=1, keepdims=True)).astype(np.float32)
