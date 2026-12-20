from django.db import transaction
from django.test import TestCase
from rest_framework.test import APIClient

from api.models import Face, NameRejection, NameShare, NameSuggestion, Person
from api.tests.utils import (
    create_test_face,
    create_test_name_rejection,
    create_test_name_share,
    create_test_name_suggestion,
    create_test_person,
    create_test_person_group,
    create_test_photo,
    create_test_shared_person,
    create_test_stack,
    create_test_user,
)

URL = "/api/faces/name-suggestions/"


class NameSuggestionCase(TestCase):
    def setUp(self) -> None:
        self.anna = create_test_user(first_name="Anna")
        self.ben = create_test_user()
        self.share = create_test_name_share(self.anna, self.ben)
        self.gerda = create_test_shared_person(self.anna, "Gerda")
        self.client_ben = self.client_of(self.ben)

    def client_of(self, user) -> APIClient:
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    def own_face(self, **kwargs) -> Face:
        return create_test_face(photo=create_test_photo(owner=self.ben), **kwargs)

    def suggested(self, person: Person | None = None, **kwargs) -> Face:
        face = self.own_face(**kwargs)
        create_test_name_suggestion(face, person or self.gerda)
        return face

    def names(self, **params) -> list[dict]:
        return self.client_ben.get(URL, params).json()["results"]

    def answer(self, action: str, source: int | None = None, **body):
        source = source or self.gerda.pk
        return self.client_ben.post(f"{URL}{source}/{action}/", body, format="json")

    def faces(self, **params):
        view = {"min_confidence": 0.7, "shared_names": "true"}
        return self.client_ben.get("/api/faces/", {**view, **params})

    def ids(self, response) -> list[int]:
        self.assertEqual(200, response.status_code, response.content)
        return [face["id"] for face in response.json()["results"]]


class NameSuggestionListTest(NameSuggestionCase):
    def test_a_name_carries_nothing_about_the_owners_library(self):
        own = create_test_person(cluster_owner=self.ben, name="gerda")
        faces = [self.suggested(), self.suggested()]

        (row,) = self.names()

        owner = row.pop("from")
        self.assertEqual(
            {
                "id": self.gerda.pk,
                "name": "Gerda",
                "face_count": 2,
                "existing_person": {"id": own.pk, "name": "gerda"},
            },
            row,
        )
        self.assertEqual({"id", "username", "first_name", "last_name"}, set(owner))
        listed = self.faces(suggested_name=self.gerda.pk)
        self.assertEqual([faces[1].pk, faces[0].pk], self.ids(listed))
        self.assertEqual(
            {0.0},
            {face["person_label_probability"] for face in listed.json()["results"]},
        )
        self.assertNotIn("similarity", listed.content.decode())

    def test_only_a_covered_person_is_suggested(self):
        group = create_test_person_group(self.anna, persons=[self.gerda])
        self.suggested()
        self.assertEqual(1, len(self.names()))

        uncovered = {
            "hidden": lambda: Person.objects.filter(pk=self.gerda.pk).update(
                hidden=True
            ),
            "two faces": lambda: self.gerda.faces.first().delete(),
            "trashed photo": lambda: (
                self.gerda.faces.first()
                .photo.__class__.objects.filter(faces__person=self.gerda)
                .update(in_trashcan=True)
            ),
            "unnamed group": lambda: Person.objects.filter(pk=self.gerda.pk).update(
                kind=Person.KIND_CLUSTER
            ),
            "no share": lambda: NameShare.objects.all().delete(),
            "another group": lambda: (
                NameShare.objects.filter(pk=self.share.pk).update(everyone=False),
                self.share.groups.set([create_test_person_group(self.anna)]),
            ),
            "other owner": lambda: Person.objects.filter(pk=self.gerda.pk).update(
                cluster_owner=create_test_user()
            ),
            "no owner": lambda: Person.objects.filter(pk=self.gerda.pk).update(
                cluster_owner=None
            ),
        }
        for reason, change in uncovered.items():
            with self.subTest(reason=reason):
                with transaction.atomic():
                    change()
                    self.assert_nothing_is_there()
                    transaction.set_rollback(True)
        NameShare.objects.filter(pk=self.share.pk).update(everyone=False)
        self.share.groups.set([group])
        self.assertEqual(1, len(self.names()))

    def assert_nothing_is_there(self) -> None:
        face = NameSuggestion.objects.get().face_id
        self.assertEqual([], self.names())
        missing = self.answer("reject", source=999999)
        for response in (
            self.answer("accept"),
            self.answer("reject"),
            self.answer("restore", face_ids=[face]),
            self.answer("accept", face_ids=[face]),
        ):
            self.assertEqual(404, response.status_code)
            self.assertEqual(missing.content, response.content)
        self.assertEqual(404, self.faces(suggested_name=self.gerda.pk).status_code)
        self.assertEqual([face], self.ids(self.faces(person=0, inferred="true")))
        self.assertEqual(0, self.review_count())
        self.assertFalse(NameRejection.objects.exists())

    def review_count(self, **params) -> int:
        params = {"shared_names": "true", **params}
        response = self.client_ben.get("/api/faces/review-count/", params)
        return response.json()["suggested"]

    def test_somebody_elses_suggestion_is_not_there(self):
        carla = create_test_user()
        create_test_name_share(self.anna, carla)
        face = self.suggested()

        client = self.client_of(carla)

        self.assertEqual([], client.get(URL).json()["results"])
        for action in ("accept", "reject", "restore"):
            url = f"{URL}{self.gerda.pk}/{action}/"
            response = client.post(url, {"face_ids": [face.pk]}, format="json")
            self.assertEqual(404, response.status_code)
        self.assertEqual(401, APIClient().get(URL).status_code)

    def test_only_unnamed_faces_on_shown_photos_have_a_name_suggested(self):
        mine = create_test_person(cluster_owner=self.ben)
        shown = self.suggested()
        self.suggested(person=self.gerda, deleted=True)
        Face.objects.filter(pk=self.suggested().pk).update(person=mine)
        create_test_name_rejection(self.suggested(), self.gerda)
        hidden = create_test_face(photo=create_test_photo(owner=self.ben, hidden=True))
        create_test_name_suggestion(hidden, self.gerda)

        self.assertEqual([shown.pk], self.ids(self.faces(suggested_name=self.gerda.pk)))
        self.assertEqual(1, self.names()[0]["face_count"])

    def test_an_own_suggestion_goes_first(self):
        mine = create_test_person(cluster_owner=self.ben)
        group = create_test_person(cluster_owner=self.ben, kind=Person.KIND_CLUSTER)
        sure = self.suggested(cluster_person=mine, cluster_probability=0.9)
        unsure = self.suggested(cluster_person=mine, cluster_probability=0.5)
        grouped = self.suggested(cluster_person=group, cluster_probability=0.9)
        trained = self.suggested(
            classification_person=mine, classification_probability=0.9
        )

        self.assertEqual(3, self.names()[0]["face_count"])
        self.assertEqual(
            [trained.pk, grouped.pk, unsure.pk],
            self.ids(self.faces(suggested_name=self.gerda.pk)),
        )
        self.assertEqual([sure.pk], self.ids(self.faces(person=mine.pk)))
        self.assertEqual(2, self.names(min_confidence=0.4)[0]["face_count"])
        self.assertEqual(
            3, self.names(analysis_method="classification")[0]["face_count"]
        )

    def test_suggested_faces_are_counted_once(self):
        group = create_test_person(cluster_owner=self.ben, kind=Person.KIND_CLUSTER)
        kept = self.own_face(cluster_person=group, cluster_probability=0.9)
        self.suggested(cluster_person=group, cluster_probability=0.9)
        self.suggested()
        unknown = self.own_face()

        self.assertEqual([kept.pk], self.ids(self.faces(person=group.pk)))
        self.assertEqual([unknown.pk], self.ids(self.faces(person=0)))
        self.assertEqual(3, self.review_count())
        self.assertEqual({group.pk: 1, 0: 1}, self.incomplete("true"))

    def incomplete(self, shared_names: str) -> dict[int, int]:
        params = {"inferred": "true", "min_confidence": 0.7}
        rows = self.client_ben.get(
            "/api/faces/incomplete/", {**params, "shared_names": shared_names}
        )
        return {row["id"]: row["face_count"] for row in rows.json()}

    def test_a_client_that_does_not_ask_for_shared_names_loses_no_face(self):
        group = create_test_person(cluster_owner=self.ben, kind=Person.KIND_CLUSTER)
        grouped = self.suggested(cluster_person=group, cluster_probability=0.9)
        alone = self.suggested()

        self.assertEqual(
            [grouped.pk], self.ids(self.faces(person=group.pk, shared_names=""))
        )
        self.assertEqual([alone.pk], self.ids(self.faces(person=0, shared_names="")))
        self.assertEqual({group.pk: 1, 0: 1}, self.incomplete(""))
        self.assertEqual(1, self.review_count(shared_names=""))
        self.assertEqual(2, self.review_count())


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

        self.assertEqual(409, self.answer("accept", name="oma").status_code)
        accepted = self.answer("accept", name=" Grandma ", face_ids=[face.pk])

        self.assertEqual("Grandma", accepted.json()["person"]["name"])
        self.assertEqual(0, taken.faces.count())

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

    def test_the_same_face_in_a_burst_is_named_along(self):
        box = {
            "location_top": 10,
            "location_bottom": 60,
            "location_left": 10,
            "location_right": 60,
            "encoding": "0000803f" * 128,
        }
        face, twin = self.suggested(**box), self.own_face(**box)
        stack = create_test_stack(self.ben, stack_type="burst")
        stack.photos.add(face.photo, twin.photo)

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
            ("reject", {"face_ids": "x"}),
            ("restore", {}),
        ):
            with self.subTest(action=action, body=body):
                self.assertEqual(400, self.answer(action, **body).status_code)
