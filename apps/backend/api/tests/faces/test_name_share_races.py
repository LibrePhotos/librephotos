from collections.abc import Callable
from functools import partial
from typing import Any
from unittest.mock import patch

import numpy as np
from django.test import TransactionTestCase
from rest_framework.test import APIClient

from api.faces import name_answers, name_matching
from api.faces.labels import relabel_faces
from api.faces.merge import merge_people
from api.faces.name_matching import match_shared_names, request_name_matching
from api.models import (
    Face,
    NameRejection,
    NameShare,
    NameSuggestion,
    Person,
)
from api.tests.utils import (
    create_test_face,
    create_test_name_share,
    create_test_name_suggestion,
    create_test_person,
    create_test_photo,
    create_test_user,
)

URL = "/api/faces/name-suggestions/"


class NameShareRaceTest(TransactionTestCase):
    def setUp(self) -> None:
        self.anna, self.ben = create_test_user(), create_test_user()
        self.share = create_test_name_share(self.anna, self.ben)
        vector = np.eye(1, 512)[0].tobytes().hex()
        self.vector = {"encoding": vector, "encoded_by": "buffalo_sc"}
        self.gerda = self.named("Gerda")
        self.source_id = self.gerda.pk
        self.face = self.own_face()
        create_test_name_suggestion(self.face, self.gerda)
        self.client_ben = APIClient()
        self.client_ben.force_authenticate(user=self.ben)

    def named(self, name: str) -> Person:
        person = create_test_person(cluster_owner=self.anna, name=name)
        for _ in range(3):
            photo = create_test_photo(owner=self.anna)
            create_test_face(photo=photo, person=person, **self.vector)
        return person

    def own_face(self) -> Face:
        return create_test_face(photo=create_test_photo(owner=self.ben), **self.vector)

    def meanwhile(
        self, module: Any, step: str, change: Callable[[], object], before: bool = True
    ) -> Any:
        real = getattr(module, step)
        done: list[bool] = []

        def interleaved(*args: Any, **kwargs: Any) -> Any:
            if before and not done:
                done.append(True)
                change()
            answer = real(*args, **kwargs)
            if not before and not done:
                done.append(True)
                change()
            return answer

        return patch.object(module, step, interleaved)

    def answer(self, action: str, **body: object) -> Any:
        url = f"{URL}{self.source_id}/{action}/"
        if action == "accept":
            body = {"name": "Gerda", **body}
        return self.client_ben.post(url, body, format="json")

    def match(self) -> None:
        request_name_matching([self.ben.pk])
        match_shared_names(self.ben.pk)

    def end_share(self) -> None:
        request_name_matching([self.ben.pk])
        NameShare.objects.filter(pk=self.share.pk).delete()

    def person_of_face(self) -> Person | None:
        return Face.objects.get(pk=self.face.pk).person

    def test_a_yes_to_a_shown_name_counts_when_the_share_ends_meanwhile(self) -> None:
        with self.meanwhile(name_answers, "_person_to_name", self.share.delete):
            response = self.answer("accept")

        self.assertEqual(200, response.status_code, response.content)
        person = self.person_of_face()
        assert person is not None
        self.assertEqual(("Gerda", self.ben), (person.name, person.cluster_owner))
        self.assertEqual(404, self.answer("accept").status_code)

    def test_a_yes_after_the_person_is_gone_is_the_usual_404(self) -> None:
        with self.meanwhile(name_answers, "_person_to_name", self.gerda.delete):
            response = self.answer("accept")

        self.assertEqual(404, response.status_code, response.content)
        self.assertEqual(
            self.answer("reject").content, response.content, "a difference tells"
        )
        self.assertIsNone(self.person_of_face())
        self.assertFalse(Face.objects.filter(person__cluster_owner=self.ben).exists())

    def test_a_name_given_meanwhile_is_kept(self) -> None:
        heinz = create_test_person(cluster_owner=self.ben, name="Heinz")
        faces = Face.objects.filter(pk=self.face.pk)
        named = partial(relabel_faces, self.ben, faces, heinz)
        with self.meanwhile(name_answers, "relabel_faces", named):
            response = self.answer("accept")

        self.assertEqual(404, response.status_code)
        self.assertEqual(heinz, self.person_of_face())

    def test_a_target_merged_away_meanwhile_is_named_again(self) -> None:
        other = create_test_person(cluster_owner=self.ben, name="Other")

        def merge() -> None:
            merge_people(self.ben, Person.objects.get(name="Oma"), other)

        with self.meanwhile(name_answers, "_label", merge):
            response = self.answer("accept", name="Oma")

        self.assertEqual(200, response.status_code, response.content)
        person = self.person_of_face()
        assert person is not None
        self.assertEqual("Oma", person.name)

    def test_a_no_to_a_person_gone_meanwhile_is_a_404(self) -> None:
        with self.meanwhile(name_answers, "_lock_for_rejection", self.gerda.delete):
            response = self.answer("reject")

        self.assertEqual(404, response.status_code)
        self.assertFalse(NameRejection.objects.exists())

    def test_a_run_never_writes_after_the_share_ended(self) -> None:
        NameSuggestion.objects.all().delete()
        with self.meanwhile(name_matching, "_store", self.end_share):
            self.match()

        self.assertFalse(NameSuggestion.objects.exists())

    def test_a_person_gone_while_names_are_compared_is_left_out(self) -> None:
        self.named("Heinz")
        with self.meanwhile(name_matching, "_store", self.gerda.delete):
            self.match()

        self.assertFalse(NameSuggestion.objects.exists())

    def test_a_face_gone_while_names_are_compared_is_left_out(self) -> None:
        kept = self.own_face()
        with self.meanwhile(name_matching, "_store", self.face.delete):
            self.match()

        self.assertEqual(kept.pk, NameSuggestion.objects.get().face_id)

    def test_a_no_given_while_names_are_compared_holds(self) -> None:
        def refuse() -> None:
            self.assertEqual(200, self.answer("reject").status_code)

        with self.meanwhile(name_matching, "_matches_of", refuse, before=False):
            self.match()

        self.assertEqual([], self.client_ben.get(URL).json()["results"])
        self.match()
        self.assertEqual([], self.client_ben.get(URL).json()["results"])

    def test_a_yes_given_while_names_are_compared_can_be_undone(self) -> None:
        answers: list[dict[str, Any]] = []

        def accept() -> None:
            answers.append(self.answer("accept").json())

        with self.meanwhile(name_matching, "_store", accept):
            self.match()
        self.client_ben.post(
            "/api/restore-face-labels/",
            {"faces": answers[0]["previous"]},
            format="json",
        )

        self.assertEqual(1, len(self.client_ben.get(URL).json()["results"]))
