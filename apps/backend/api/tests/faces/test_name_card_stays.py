import uuid
from collections import Counter
from collections.abc import Callable
from functools import partial
from unittest.mock import patch

from django.db import transaction
from rest_framework.test import APIClient

from api.faces import name_matching
from api.faces.classify import train_faces
from api.faces.labels import relabel_faces, restore_labels
from api.faces.merge import merge_people
from api.faces.name_answers import AcceptedName, Answer, accept_name
from api.faces.name_matching import match_shared_names
from api.faces.people import delete_people
from api.faces.shared_names import SuggestionView, suggested_face_ids
from api.models import Face, Person
from api.models.task_queue import QueuedTask
from api.tests.utils import create_test_person

from .test_name_matching import NameMatchingCase, axis, near

VIEW = SuggestionView("clustering", 0.7)


class NameCardStaysTest(NameMatchingCase):
    def setUp(self) -> None:
        super().setUp()
        self.gerda = self.named(self.anna, "Gerda", axis(0))
        self.faces = [
            self.face(self.ben, near(0, 0.9, other=number)) for number in range(20, 26)
        ]
        match_shared_names(self.ben.pk)
        self.assertEqual(self.ids(self.faces), self.card())

    def ids(self, faces: list[Face]) -> list[int]:
        return [face.pk for face in faces]

    def card(self, source: Person | None = None) -> list[int]:
        return suggested_face_ids(self.ben, (source or self.gerda).pk, VIEW)

    def accept(
        self, name_or_person: str | int = "Gerda", face: int = 0
    ) -> AcceptedName:
        answer = Answer(name_or_person, [self.faces[face].pk])
        return accept_name(self.ben, self.gerda.pk, VIEW, answer)

    def test_a_yes_to_one_face_keeps_the_question_for_the_others(self):
        grandma = self.named(self.ben, "Grandma", near(0, 0.3, other=40), faces=1)
        for target in ("Gerda", grandma.pk):
            with self.subTest(target=target):
                accepted = self.accept(target)

                match_shared_names(self.ben.pk)
                self.assertEqual(self.ids(self.faces[1:]), self.card())
                self.named(self.anna, f"Else {target}", axis(9))
                match_shared_names(self.ben.pk)
                self.assertEqual(self.ids(self.faces[1:]), self.card())

                restore_labels(self.ben, accepted.previous)

    def test_undoing_the_only_yes_changes_nothing(self):
        accepted = self.accept()
        match_shared_names(self.ben.pk)
        restore_labels(self.ben, accepted.previous)
        self.assertEqual(self.ids(self.faces), self.card())

        match_shared_names(self.ben.pk)

        self.assertEqual(self.ids(self.faces), self.card())

    def test_after_the_undo_a_person_with_other_faces_hides_the_name_again(self):
        grandma = self.named(self.ben, "Grandma", near(0, 0.9, other=40))
        answer = self.accept(grandma.pk)
        match_shared_names(self.ben.pk)
        self.assertEqual(self.ids(self.faces[1:]), self.card())

        restore_labels(self.ben, answer.previous)
        match_shared_names(self.ben.pk)

        self.assertEqual([], self.card())

    def test_a_merge_of_either_side_keeps_the_question(self):
        person = self.accept().person
        grandma = create_test_person(cluster_owner=self.ben, name="Grandma")
        merge_people(self.ben, person, grandma)
        other = self.named(self.anna, "Oma Gerda", axis(8), faces=1)
        merge_people(self.anna, self.gerda, other)

        match_shared_names(self.ben.pk)

        self.assertEqual(self.ids(self.faces[1:]), self.card(other))

    def test_somebody_named_without_a_yes_hides_the_name(self):
        self.accept()
        mine = create_test_person(cluster_owner=self.ben, name="Grandma")
        relabel_faces(self.ben, Face.objects.filter(pk=self.faces[1].pk), mine)

        match_shared_names(self.ben.pk)

        self.assertEqual([], self.card())

    def test_a_yes_to_one_name_does_not_open_another(self):
        looks = near(0, 0.8, other=50)
        twin = self.named(self.anna, "Twin", looks)
        like_the_twin = self.face(self.ben, looks)
        match_shared_names(self.ben.pk)
        self.assertEqual([like_the_twin.pk], self.card(twin))
        self.accept()

        match_shared_names(self.ben.pk)

        self.assertEqual(self.ids([*self.faces[1:], like_the_twin]), self.card())
        self.assertEqual([], self.card(twin))

    def test_a_change_while_a_run_reads_the_people_keeps_the_question(self):
        grandma = self.named(self.ben, "Grandma", axis(7), faces=1)
        person = self.accept(face=1).person
        first, named, *rest = self.ids(self.faces)
        changes = {
            "yes": (partial(self.accept, grandma.pk), rest),
            "merge": (partial(self.merge, person.pk, grandma.pk), [first, *rest]),
            "delete": (
                partial(delete_people, Person.objects.filter(pk=person.pk)),
                [first, named, *rest],
            ),
        }
        for name, (change, left) in changes.items():
            for before in (True, False):
                with self.subTest(change=name, before=before), transaction.atomic():
                    self.match_with(change, before)
                    self.assertEqual(left, self.card())
                    match_shared_names(self.ben.pk)
                    self.assertEqual(left, self.card())
                    transaction.set_rollback(True)

    def merge(self, source_id: int, target_id: int) -> None:
        source, target = (Person.objects.get(pk=pk) for pk in (source_id, target_id))
        merge_people(self.ben, source, target)

    def match_with(self, change: Callable[[], object], before: bool) -> None:
        means = name_matching.person_means

        def changed(*args):
            reads_own_people = len(args) == 2
            if reads_own_people and before:
                change()
            found = means(*args)
            if reads_own_people and not before:
                change()
            return found

        with patch.object(name_matching, "person_means", changed):
            match_shared_names(self.ben.pk)

    def test_only_the_first_yes_to_a_person_asks_for_matching(self):
        tasks = QueuedTask.objects.filter(func__endswith="match_shared_names")
        tasks.delete()
        person = self.accept().person
        self.assertEqual(1, tasks.count())
        tasks.delete()

        self.accept(person.pk, face=1)

        self.assertFalse(tasks.exists())

    def test_after_a_training_every_face_is_in_one_place(self):
        self.named(self.ben, "Heinz", axis(5), faces=4)
        self.named(self.ben, "Karl", axis(6), faces=4)
        person = self.accept().person
        match_shared_names(self.ben.pk)

        self.assertTrue(train_faces(self.ben, uuid.uuid4()))
        match_shared_names(self.ben.pk)

        everywhere = Counter(self.ids(self.faces[1:]))
        by_own, by_name = 0, 0
        for method in ("clustering", "classification"):
            for confidence in (0.0, 0.5, 0.7, 1.0):
                with self.subTest(method=method, confidence=confidence):
                    places = self.places(method, confidence)
                    self.assertEqual(everywhere, sum(places.values(), Counter()))
                    by_own += len(places.get(person.pk, ()))
                    by_name += len(places[-1])
        self.assertGreater(by_own, 0)
        self.assertGreater(by_name, 0)

    def places(self, method: str, confidence: float) -> dict[int, Counter[int]]:
        view = {"analysis_method": method, "min_confidence": confidence}
        groups = self.get("/api/faces/incomplete/", inferred="true", **view)
        names = self.get("/api/faces/name-suggestions/", **view)["results"]
        return {
            -1: sum(
                (self.listed(suggested_name=row["id"], **view) for row in names),
                Counter(),
            ),
            **{
                row["id"]: self.listed(person=row["id"], inferred="true", **view)
                for row in groups
                if row["face_count"]
            },
        }

    def listed(self, **params) -> Counter[int]:
        rows = self.get("/api/faces/", **params)["results"]
        return Counter(row["id"] for row in rows)

    def get(self, url: str, **params):
        client = APIClient()
        client.force_authenticate(user=self.ben)
        response = client.get(url, {"shared_names": "true", **params})
        self.assertEqual(200, response.status_code, response.content)
        return response.json()
