from unittest.mock import patch

from django.db import transaction

from api.faces import labels
from api.faces.merge import merge_people
from api.models import Face, Person, User
from api.tests.utils import (
    create_test_face,
    create_test_name_suggestion,
    create_test_person,
    create_test_photo,
    create_test_shared_person,
    create_test_stack,
)

from .test_name_suggestions_api import URL, NameSuggestionCase

BOX = {
    "location_top": 10,
    "location_bottom": 60,
    "location_left": 10,
    "location_right": 60,
    "encoding": "0000803f" * 128,
}


class NameAnswerTest(NameSuggestionCase):
    def test_accepting_makes_the_person_and_names_every_face(self):
        faces = [self.suggested(), self.suggested()]
        other = self.suggested(create_test_shared_person(self.anna, "Heinz"))

        response = self.answer("accept")

        self.assertEqual(200, response.status_code, response.content)
        body = response.json()
        person = Person.objects.get(cluster_owner=self.ben, name="Gerda")
        self.assertEqual({"id": person.pk, "name": "Gerda"}, body["person"])
        self.assertCountEqual([face.pk for face in faces], body["face_ids"])
        self.assertCountEqual(
            [
                {
                    "id": face.pk,
                    "person": None,
                    "cluster_person": None,
                    "classification_person": None,
                }
                for face in faces
            ],
            body["previous"],
        )
        self.assertEqual(2, person.face_count)
        other.refresh_from_db()
        self.assertIsNone(other.person)
        self.gerda.refresh_from_db()
        self.assertEqual(self.anna, self.gerda.cluster_owner)
        self.assertEqual(3, self.gerda.faces.count())

    def test_undoing_a_yes_brings_the_suggestion_back(self):
        group = create_test_person(cluster_owner=self.ben, kind=Person.KIND_CLUSTER)
        face = self.suggested(cluster_person=group, cluster_probability=0.9)
        body = self.answer("accept").json()
        self.assertEqual([], self.names())

        self.undo(body)

        face.refresh_from_db()
        self.assertEqual((None, group), (face.person, face.cluster_person))
        self.assertEqual(1, self.names()[0]["face_count"])

    def test_undoing_a_yes_after_the_share_ended_only_unnames(self):
        face = self.suggested()
        body = self.answer("accept").json()
        self.share.delete()

        self.undo(body)

        face.refresh_from_db()
        self.assertIsNone(face.person)
        self.assertEqual([], self.names())
        self.assertEqual([face.pk], self.ids(self.faces(person=0)))

    def test_an_undone_yes_leaves_the_person_a_labelling_leaves(self):
        self.suggested()
        self.undo(self.answer("accept").json())
        labelled = self.client_ben.post(
            "/api/labelfaces",
            {"face_ids": [self.own_face().pk], "person_name": "Heinz"},
            format="json",
        )
        self.undo(labelled.json())

        people = Person.objects.owned_by(self.ben).order_by("name")
        self.assertEqual(
            [("Gerda", 0), ("Heinz", 0)],
            list(people.values_list("name", "face_count")),
        )

    def undo(self, body: dict) -> None:
        response = self.client_ben.post(
            "/api/restore-face-labels/", {"faces": body["previous"]}, format="json"
        )
        self.assertEqual(200, response.status_code, response.content)

    def test_a_name_of_ones_own_is_asked_about(self):
        mine = create_test_person(cluster_owner=self.ben, name="GERDA")
        self.own_face(classification_person=mine)
        face = self.suggested()

        refused = self.answer("accept")

        self.assertEqual(409, refused.status_code)
        (error,) = refused.json()["errors"]
        self.assertEqual("name_taken", error["code"])
        self.assertEqual({"id": mine.pk, "name": "GERDA"}, error["existing_person"])
        accepted = self.answer("accept", person_id=mine.pk)
        self.assertEqual(mine.pk, accepted.json()["person"]["id"])
        face.refresh_from_db()
        self.assertEqual(mine, face.person)

    def test_another_name_may_be_given(self):
        face = self.suggested()
        taken = create_test_person(cluster_owner=self.ben, name="Oma")
        self.own_face(person=taken)

        self.assertEqual(409, self.answer("accept", name="oma").status_code)
        accepted = self.answer("accept", name=" Grandma ", face_ids=[face.pk])

        self.assertEqual("Grandma", accepted.json()["person"]["name"])
        self.assertEqual(1, taken.faces.count())

    def test_a_target_that_is_no_person_of_ones_own_is_refused(self):
        self.suggested()
        group = create_test_person(
            cluster_owner=self.ben, kind=Person.KIND_CLUSTER, name="Unknown 001"
        )

        for person in (self.gerda, group):
            refused = self.answer("accept", person_id=person.pk)
            self.assertEqual(404, refused.status_code)
        for name in ("Unknown 001", Person.UNKNOWN_PERSON_NAME, " "):
            refused = self.answer("accept", name=name)
            self.assertEqual(400, refused.status_code)
        self.assertEqual(1, len(self.names()))

    def test_only_suggested_faces_of_ones_own_are_named(self):
        foreign = create_test_face(photo=create_test_photo(owner=self.anna))
        create_test_name_suggestion(foreign, self.gerda)
        plain = self.own_face()
        ids = [foreign.pk, plain.pk]
        self.assertEqual(404, self.answer("accept", face_ids=ids).status_code)
        chosen, left = self.suggested(), self.suggested()

        accepted = self.answer("accept", face_ids=[*ids, chosen.pk])

        self.assertEqual([chosen.pk], accepted.json()["face_ids"])
        self.assertEqual([left.pk], self.ids(self.faces(suggested_name=self.gerda.pk)))
        for face in (foreign, plain):
            face.refresh_from_db()
            self.assertIsNone(face.person)

    def in_a_burst(self, face: Face, twin: Face) -> None:
        stack = create_test_stack(self.ben, stack_type="burst")
        stack.photos.add(face.photo, twin.photo)

    def test_the_same_face_in_a_burst_is_named_along(self):
        face, twin = self.suggested(**BOX), self.own_face(**BOX)
        self.in_a_burst(face, twin)

        body = self.answer("accept").json()

        self.assertCountEqual([face.pk, twin.pk], body["face_ids"])
        self.assertCountEqual(
            [face.pk, twin.pk], [item["id"] for item in body["previous"]]
        )

    def test_a_no_is_remembered_until_it_is_taken_back(self):
        face, other = self.suggested(), self.suggested()

        refused = self.answer("reject", face_ids=[face.pk])

        self.assertEqual({"face_ids": [face.pk]}, refused.json())
        self.assertEqual([other.pk], self.ids(self.faces(suggested_name=self.gerda.pk)))
        self.assertEqual([face.pk], self.ids(self.faces(person=0)))
        self.assertEqual(404, self.answer("reject", face_ids=[face.pk]).status_code)

        restored = self.answer("restore", face_ids=[face.pk, other.pk, 999999])

        self.assertEqual({"face_ids": [face.pk]}, restored.json())
        self.assertEqual(2, self.names()[0]["face_count"])
        self.assertEqual(404, self.answer("restore", face_ids=[face.pk]).status_code)
        self.assertEqual(
            {"face_ids": [face.pk, other.pk]}, self.answer("reject").json()
        )

    def test_malformed_answers_are_refused(self):
        self.suggested()
        for action, body in (
            ("accept", {"face_ids": []}),
            ("accept", {"face_ids": ["x"]}),
            ("accept", {"analysis_method": "magic"}),
            ("accept", {"name": None}),
            ("accept", {"person_id": 2**63}),
            ("accept", {"face_ids": [2**63]}),
            ("reject", {"face_ids": [10**30]}),
            ("restore", {"face_ids": [2**63]}),
            ("reject", {"face_ids": "x"}),
            ("restore", {}),
        ):
            with self.subTest(action=action, body=body):
                self.assertEqual(400, self.answer(action, **body).status_code)

    def test_a_yes_never_names_a_face_with_a_no_through_a_burst(self):
        face, twin = self.suggested(**BOX), self.suggested(**BOX)
        self.in_a_burst(face, twin)
        self.assertEqual(200, self.answer("reject", face_ids=[twin.pk]).status_code)

        self.assertEqual([face.pk], self.answer("accept").json()["face_ids"])

        twin.refresh_from_db()
        self.assertIsNone(twin.person)

    def test_a_no_counts_for_ones_own_person_in_either_order(self):
        for first, second in (("reject", "accept"), ("accept", "reject")):
            with self.subTest(first=first), transaction.atomic():
                chosen = {"accept": self.suggested(), "reject": self.suggested()}
                bodies = {
                    action: self.answer(action, face_ids=[chosen[action].pk]).json()
                    for action in (first, second)
                }
                person = Person.objects.get(pk=bodies["accept"]["person"]["id"])
                refused = chosen["reject"].rejected_persons
                self.assertEqual([person], list(refused.all()))

                self.answer("restore", face_ids=[chosen["reject"].pk])

                self.assertEqual([], list(refused.all()))
                transaction.set_rollback(True)

    def test_a_no_does_not_count_for_somebody_named_by_hand(self):
        karl = create_test_person(cluster_owner=self.ben, name="Karl")
        named, refused = self.suggested(), self.suggested()
        Face.objects.filter(pk=named.pk).update(person=karl)

        self.assertEqual(200, self.answer("reject").status_code)

        self.assertEqual([], list(refused.rejected_persons.all()))

    def test_a_no_after_a_merge_counts_for_the_person_of_the_yes(self):
        other = create_test_shared_person(self.anna, "Oma Gerda")
        target = create_test_person(cluster_owner=self.ben, name="Grandma")
        yes, no = self.suggested(), self.suggested()
        accepted = self.answer("accept", face_ids=[yes.pk]).json()["person"]["id"]

        merge_people(self.anna, self.gerda, other)
        merge_people(self.ben, Person.objects.get(pk=accepted), target)
        refused = self.answer("reject", other.pk, face_ids=[no.pk])

        self.assertEqual(200, refused.status_code, refused.content)
        self.assertEqual([target], list(no.rejected_persons.all()))

    def test_a_no_outlives_another_name_the_face_had_at_the_yes(self):
        karl = create_test_person(cluster_owner=self.ben, name="Karl")
        refused = self.suggested()
        self.suggested()
        self.answer("reject", face_ids=[refused.pk])
        Face.objects.filter(pk=refused.pk).update(person=karl)

        accepted = self.answer("accept").json()["person"]["id"]

        barred = refused.rejected_persons.values_list("pk", flat=True)
        self.assertEqual([accepted], list(barred))

    def test_the_name_that_was_shown_is_the_one_given(self):
        self.suggested()
        shown = self.names()[0]["name"]
        Person.objects.filter(pk=self.gerda.pk).update(name="Rude word")

        nameless = self.client_ben.post(f"{URL}{self.gerda.pk}/accept/", {})
        self.assertEqual(400, nameless.status_code)
        error = nameless.json()["errors"][0]
        self.assertEqual(("name", "required"), (error["field"], error["code"]))
        accepted = self.answer("accept", name=shown)

        self.assertEqual("Gerda", accepted.json()["person"]["name"])

    def test_a_yes_after_an_undo_asks_nothing(self):
        self.suggested()
        first = self.answer("accept").json()
        self.undo(first)

        self.assertIsNone(self.names()[0]["existing_person"])
        again = self.answer("accept", name="GERDA")

        self.assertEqual(200, again.status_code, again.content)
        self.assertEqual(
            {"id": first["person"]["id"], "name": "GERDA"}, again.json()["person"]
        )

    def test_the_exact_spelling_without_faces_is_taken_first(self):
        create_test_person(cluster_owner=self.ben, name="gerda")
        exact = create_test_person(cluster_owner=self.ben, name="Gerda")
        self.suggested()

        self.assertEqual(exact.pk, self.answer("accept").json()["person"]["id"])
        self.assertTrue(Person.objects.filter(name="gerda").exists())

    def test_ids_beyond_the_database_are_names_that_are_not_there(self):
        self.suggested()
        missing = self.answer("reject", source=999999).content
        for source in (2**63, 10**30):
            for action in ("accept", "reject", "restore"):
                response = self.answer(action, source, face_ids=[1])
                self.assertEqual(404, response.status_code)
                self.assertEqual(missing, response.content)
            self.assertEqual(400, self.faces(suggested_name=source).status_code)

    def test_the_face_tags_of_a_card_are_written_in_the_background(self):
        User.objects.filter(pk=self.ben.pk).update(save_face_tags_to_disk=True)
        self.suggested()
        with (
            patch.object(labels, "queue_face_tags_write", return_value=True) as queued,
            patch.object(labels, "write_face_tags_of") as written,
        ):
            self.assertEqual(200, self.answer("accept").status_code)

        queued.assert_called_once()
        written.assert_not_called()
