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

    def in_a_burst(self, face: Face, twin: Face) -> None:
        stack = create_test_stack(self.ben, stack_type="burst")
        stack.photos.add(face.photo, twin.photo)

    def names(self, **params) -> list[dict]:
        return self.client_ben.get(URL, params).json()["results"]

    def answer(self, action: str, source: int | None = None, **body):
        source = source or self.gerda.pk
        if action == "accept" and "person_id" not in body:
            body = {"name": self.gerda.name, **body}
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
        create_test_person(cluster_owner=self.ben, name="GERDA")
        self.own_face(person=own)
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
            body = {"face_ids": [face.pk], "name": "Gerda"}
            response = client.post(url, body, format="json")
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

    def test_a_name_that_labels_an_unnamed_group_is_not_suggested(self):
        face = self.suggested()
        create_test_person(
            cluster_owner=self.ben, kind=Person.KIND_CLUSTER, name="Unnamed person 3"
        )
        self.assertEqual(1, len(self.names()))
        Person.objects.filter(pk=self.gerda.pk).update(name="Unnamed person 3")

        self.assertEqual([], self.names())
        self.assertEqual(404, self.answer("accept", name="Oma").status_code)
        self.assertEqual([face.pk], self.ids(self.faces(person=0)))
        self.assertEqual(0, self.review_count())
