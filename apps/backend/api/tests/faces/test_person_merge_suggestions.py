from unittest.mock import patch

import numpy as np
from django.db import IntegrityError, connection, transaction
from django.test import SimpleTestCase, TestCase
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from api.faces import merge, merge_suggestions
from api.faces.merge import merge_people
from api.faces.merge_suggestions import MIN_MERGE_SIMILARITY, close_pairs
from api.models import DifferentPeople, Person
from api.models.different_people import (
    different_partners,
    ordered_pair,
    remember_different,
)
from api.models.person import PersonQuerySet
from api.models.user import User
from api.tests.utils import (
    create_test_cluster,
    create_test_face,
    create_test_person,
    create_test_photo,
    create_test_user,
)

SUGGESTIONS_URL = "/api/persons/merge-suggestions/"
DISMISS_URL = "/api/persons/merge-suggestions/dismiss/"


def axis(index: int) -> np.ndarray:
    vector = np.zeros(16)
    vector[index] = 1.0
    return vector


def at_similarity(similarity: float, base: int, away: int) -> np.ndarray:
    return similarity * axis(base) + np.sqrt(1 - similarity**2) * axis(away)


def hex_of(vector: np.ndarray, length: float = 20.0) -> str:
    return (vector * length).astype(np.float64).tobytes().hex()


class MergeSuggestionsTestCase(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def named(
        self, name: str, *vectors: np.ndarray, user: User | None = None
    ) -> Person:
        owner = user or self.user
        person = create_test_person(name=name, cluster_owner=owner)
        for vector in vectors:
            create_test_face(
                photo=create_test_photo(owner=owner),
                person=person,
                encoding=hex_of(vector),
                image=f"faces/{name}.jpg",
            )
        Person.objects.filter(pk=person.pk).update(face_count=len(vectors))
        return person

    def unnamed(self, name: str, vector: np.ndarray, faces: int = 1) -> Person:
        person = create_test_person(
            name=name, kind=Person.KIND_CLUSTER, cluster_owner=self.user
        )
        create_test_cluster(
            self.user, person=person, mean_face_encoding=hex_of(vector, 1.0)
        )
        for _ in range(faces):
            create_test_face(
                photo=create_test_photo(owner=self.user),
                cluster_person=person,
                encoding=hex_of(vector),
                image=f"faces/{name}.jpg",
            )
        return person

    def suggestions(self, **params: object) -> list[dict]:
        response = self.client.get(SUGGESTIONS_URL, params)
        self.assertEqual(200, response.status_code, response.content)
        return response.json()["results"]

    def pairs(self, **params: object) -> list[tuple[str, str]]:
        return [
            (found["person"]["name"], found["other"]["name"])
            for found in self.suggestions(**params)
        ]


class MergeSuggestionListTest(MergeSuggestionsTestCase):
    def test_pairs_a_cluster_with_the_named_person_it_looks_like(self) -> None:
        self.named("Anna", axis(0), at_similarity(0.9, 0, 1))
        self.unnamed("Unknown 3", axis(0))
        self.named("Bob", axis(5))

        self.assertEqual([("Anna", "Unknown 3")], self.pairs())

    def test_describes_both_people(self) -> None:
        anna = self.named("Anna", *[axis(0)] * 5)
        cluster = self.unnamed("Unknown 3", axis(0), faces=2)

        [found] = self.suggestions()

        self.assertEqual(
            {
                "id": anna.pk,
                "name": "Anna",
                "kind": Person.KIND_USER,
                "face_count": 5,
                "face_url": "/media/faces/Anna.jpg",
                "sample_face_urls": ["/media/faces/Anna.jpg"] * 4,
            },
            found["person"],
        )
        self.assertEqual(
            {
                "id": cluster.pk,
                "name": "Unknown 3",
                "kind": Person.KIND_CLUSTER,
                "face_count": 2,
                "face_url": "/media/faces/Unknown 3.jpg",
                "sample_face_urls": ["/media/faces/Unknown 3.jpg"] * 2,
            },
            found["other"],
        )
        self.assertEqual(1.0, found["similarity"])

    def test_keeps_the_person_with_more_faces_then_the_older_one(self) -> None:
        self.named("Robert", axis(0))
        self.named("Bob", axis(0), axis(0))
        self.named("Rob", axis(0))

        self.assertEqual(
            {("Bob", "Robert"), ("Bob", "Rob"), ("Robert", "Rob")}, set(self.pairs())
        )

    def test_filters_named_and_unnamed_people(self) -> None:
        self.named("Anna", axis(0))
        self.named("Anne", axis(0))
        self.unnamed("Unknown 1", axis(0))
        self.unnamed("Unknown 2", axis(0))

        self.assertEqual([("Anna", "Anne")], self.pairs(people="named"))
        self.assertEqual([("Unknown 1", "Unknown 2")], self.pairs(people="unnamed"))
        self.assertEqual(6, len(self.pairs(people="all")))
        self.assertEqual(6, len(self.pairs()))

    def test_leaves_out_pairs_below_the_threshold(self) -> None:
        self.named("Anna", axis(0))
        self.named("Close", at_similarity(MIN_MERGE_SIMILARITY + 0.01, 0, 1))
        self.named("Far", at_similarity(MIN_MERGE_SIMILARITY - 0.01, 0, 2))

        self.assertEqual([("Anna", "Close")], self.pairs())

    def test_most_alike_first_and_at_most_the_limit(self) -> None:
        self.named("Anna", axis(0))
        self.named("Anne", at_similarity(0.95, 0, 1))
        self.named("Ann", at_similarity(0.7, 0, 2))

        found = self.suggestions(limit=2)

        self.assertEqual([0.95, 0.7], [pair["similarity"] for pair in found])

    def test_refuses_a_bad_limit_or_filter(self) -> None:
        for params in ({"limit": 0}, {"limit": 201}, {"people": "everyone"}):
            with self.subTest(params=params):
                response = self.client.get(SUGGESTIONS_URL, params)
                self.assertEqual(400, response.status_code)

    def test_leaves_out_dismissed_pairs(self) -> None:
        anna = self.named("Anna", axis(0))
        anne = self.named("Anne", axis(0))
        self.named("Ann", axis(0))
        DifferentPeople.objects.create(
            owner=self.user, person_id=anna.pk, other_id=anne.pk
        )

        self.assertEqual({("Anna", "Ann"), ("Anne", "Ann")}, set(self.pairs()))

    def test_only_the_requesters_people(self) -> None:
        self.named("Anna", axis(0))
        self.named("Anna", axis(0), user=create_test_user())

        self.assertEqual([], self.pairs())

    def test_leaves_out_people_without_faces_and_deleted_faces(self) -> None:
        self.named("Anna", axis(0))
        create_test_person(name="Empty", cluster_owner=self.user)
        deleted = self.named("Deleted", axis(0))
        deleted.faces.update(deleted=True)

        self.assertEqual([], self.pairs())

    def test_leaves_out_a_cluster_whose_faces_were_all_labelled(self) -> None:
        anna = self.named("Anna", axis(0))
        cluster = self.unnamed("Unknown 3", axis(0), faces=2)
        cluster.cluster_faces.update(person=anna)

        self.assertEqual([], self.pairs())

    def test_leaves_out_a_cluster_whose_faces_were_all_deleted(self) -> None:
        self.named("Anna", axis(0))
        cluster = self.unnamed("Unknown 3", axis(0), faces=2)
        cluster.cluster_faces.update(deleted=True)

        self.assertEqual([], self.pairs())

    def test_leaves_out_a_cluster_whose_photos_are_hidden(self) -> None:
        self.named("Anna", axis(0))
        cluster = self.unnamed("Unknown 3", axis(0))
        for face in cluster.cluster_faces.all():
            face.photo.hidden = True
            face.photo.save(update_fields=["hidden"])

        self.assertEqual([], self.pairs())

    def test_the_cover_of_a_cluster_is_never_from_a_hidden_photo(self) -> None:
        self.named("Anna", axis(0))
        cluster = self.unnamed("Unknown 3", axis(0), faces=2)
        first = cluster.cluster_faces.order_by("id").first()
        first.image = "faces/hidden.jpg"
        first.save(update_fields=["image"])
        first.photo.hidden = True
        first.photo.save(update_fields=["hidden"])

        [found] = self.suggestions()

        self.assertEqual("/media/faces/Unknown 3.jpg", found["other"]["face_url"])

    def test_keeps_a_cluster_with_one_face_left_to_label(self) -> None:
        anna = self.named("Anna", axis(0))
        cluster = self.unnamed("Unknown 3", axis(0), faces=3)
        first, *_ = cluster.cluster_faces.order_by("id")
        cluster.cluster_faces.exclude(pk=first.pk).update(person=anna)

        [found] = self.suggestions()

        self.assertEqual(1, found["other"]["face_count"])

    def test_compares_only_the_largest_clusters_above_the_cap(self) -> None:
        self.unnamed("Small", axis(0), faces=1)
        self.unnamed("Large", axis(0), faces=3)
        self.unnamed("Larger", axis(0), faces=4)

        with patch.object(merge_suggestions, "MAX_COMPARED_PEOPLE", 2):
            pairs = self.pairs(people="unnamed")

        self.assertEqual([("Larger", "Large")], pairs)

    def test_compares_only_the_named_people_with_most_faces_above_the_cap(
        self,
    ) -> None:
        self.named("Few", axis(0))
        self.named("More", axis(0), axis(0))
        self.named("Most", axis(0), axis(0), axis(0))
        self.unnamed("Unknown 1", axis(0))

        with patch.object(merge_suggestions, "MAX_COMPARED_PEOPLE", 2):
            pairs = self.pairs()

        self.assertEqual([("Most", "More")], pairs)

    def test_a_named_centroid_uses_only_the_newest_faces(self) -> None:
        self.named("Anna", axis(1), axis(1), axis(1), axis(0), axis(0))
        self.named("Zero", axis(0))

        with patch.object(merge_suggestions, "FACES_PER_NAMED_PERSON", 2):
            pairs = self.pairs()

        self.assertEqual([("Anna", "Zero")], pairs)

    def test_ranks_the_newest_faces_without_reading_their_encodings(self) -> None:
        self.named("Anna", axis(0), axis(0))
        self.named("Anne", axis(0))

        with CaptureQueriesContext(connection) as queries:
            self.pairs(people="named")

        ranked = [
            query["sql"].split("ROW_NUMBER")[0].rsplit("SELECT", 1)[1]
            for query in queries.captured_queries
            if "ROW_NUMBER" in query["sql"]
            and '"api_face"."person_id"' in query["sql"].split("ROW_NUMBER")[1]
        ]
        self.assertTrue(ranked)
        for selected in ranked:
            self.assertNotIn("encoding", selected)

    def test_an_anonymous_request_is_refused(self) -> None:
        self.assertEqual(401, APIClient().get(SUGGESTIONS_URL).status_code)


class DismissMergeSuggestionTest(MergeSuggestionsTestCase):
    def dismiss(self, person: object, other: object) -> object:
        return self.client.post(
            DISMISS_URL,
            {
                "person": getattr(person, "pk", person),
                "other": getattr(other, "pk", other),
            },
            format="json",
        )

    def test_stores_the_pair_once_lower_id_first(self) -> None:
        anna = self.named("Anna", axis(0))
        anne = self.named("Anne", axis(0))

        for _ in range(2):
            self.assertEqual(204, self.dismiss(anne, anna).status_code)

        self.assertEqual(
            [(self.user.pk, anna.pk, anne.pk)],
            list(
                DifferentPeople.objects.values_list("owner_id", "person_id", "other_id")
            ),
        )
        self.assertEqual([], self.pairs())

    def test_dismisses_a_cluster_pair(self) -> None:
        first = self.unnamed("Unknown 1", axis(0))
        second = self.unnamed("Unknown 2", axis(0))

        self.assertEqual(204, self.dismiss(first, second).status_code)
        self.assertEqual([], self.pairs())

    def test_another_users_or_a_missing_person_is_not_found(self) -> None:
        anna = self.named("Anna", axis(0))
        theirs = self.named("Anna", axis(0), user=create_test_user())

        for other in (theirs, 987654):
            with self.subTest(other=other):
                self.assertEqual(404, self.dismiss(anna, other).status_code)
        self.assertFalse(DifferentPeople.objects.exists())

    def test_refuses_one_person_twice_or_a_bad_body(self) -> None:
        anna = self.named("Anna", axis(0))

        self.assertEqual(400, self.dismiss(anna, anna).status_code)
        response = self.client.post(DISMISS_URL, {"person": anna.pk}, format="json")
        self.assertEqual(400, response.status_code)

    def test_a_person_merged_away_before_the_lock_is_not_found(self) -> None:
        anna = self.named("Anna", axis(0))
        anne = self.named("Anne", axis(0))

        def merged_meanwhile(people: PersonQuerySet) -> set[int]:
            return set(people.filter(pk=anna.pk).values_list("pk", flat=True))

        with patch.object(PersonQuerySet, "lock_for_update", merged_meanwhile):
            response = self.dismiss(anna, anne)

        self.assertEqual(404, response.status_code)
        self.assertFalse(DifferentPeople.objects.exists())

    def test_locks_both_people_before_storing_the_pair(self) -> None:
        anna = self.named("Anna", axis(0))
        anne = self.named("Anne", axis(0))
        locked: list[set[int]] = []
        original = PersonQuerySet.lock_for_update

        def spy(people: PersonQuerySet) -> set[int]:
            self.assertFalse(DifferentPeople.objects.exists())
            locked.append(original(people))
            return locked[-1]

        with patch.object(PersonQuerySet, "lock_for_update", spy):
            self.assertEqual(204, self.dismiss(anna, anne).status_code)

        self.assertEqual([{anna.pk, anne.pk}], locked)

    def test_an_anonymous_request_is_refused(self) -> None:
        response = APIClient().post(DISMISS_URL, {"person": 1, "other": 2})

        self.assertEqual(401, response.status_code)


class DifferentPeopleRowTest(MergeSuggestionsTestCase):
    def test_a_pair_is_stored_lower_id_first_and_once(self) -> None:
        anna = self.named("Anna", axis(0))
        anne = self.named("Anne", axis(0))
        DifferentPeople.objects.create(
            owner=self.user, person_id=anna.pk, other_id=anne.pk
        )

        for person, other in ((anna, anne), (anne, anna)):
            with self.subTest(person=person.name), transaction.atomic():
                with self.assertRaises(IntegrityError):
                    DifferentPeople.objects.create(
                        owner=self.user, person=person, other=other
                    )

    def test_goes_with_either_person(self) -> None:
        anna = self.named("Anna", axis(0))
        anne = self.named("Anne", axis(0))
        DifferentPeople.objects.create(
            owner=self.user, person_id=anna.pk, other_id=anne.pk
        )

        anne.delete()

        self.assertFalse(DifferentPeople.objects.exists())


class MergeCarriesDifferentPeopleTest(MergeSuggestionsTestCase):
    def merge(self, target: Person, source: Person) -> None:
        response = self.client.post(
            f"/api/persons/{target.pk}/merge/", {"person": source.pk}, format="json"
        )
        self.assertEqual(200, response.status_code, response.content)

    def test_the_target_keeps_the_sources_answers(self) -> None:
        robert = self.named("Robert", axis(0))
        bob = self.named("Bob", axis(0))
        carol = self.named("Carol", axis(0))
        dave = self.named("Dave", axis(0))
        for first, second in ((bob, carol), (dave, bob), (robert, carol)):
            remember_different(self.user, first.pk, second.pk)

        self.merge(robert, bob)

        self.assertEqual(
            {
                ordered_pair(robert.pk, carol.pk),
                ordered_pair(robert.pk, dave.pk),
            },
            DifferentPeople.objects.pair_ids(),
        )
        self.assertEqual([("Carol", "Dave")], self.pairs())

    def test_drops_the_pair_of_the_two_merged(self) -> None:
        robert = self.named("Robert", axis(0))
        bob = self.named("Bob", axis(0))
        remember_different(self.user, bob.pk, robert.pk)

        self.merge(robert, bob)

        self.assertFalse(DifferentPeople.objects.exists())


class MergeLocksDifferentPeopleTest(MergeSuggestionsTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.robert = self.named("Robert", axis(0))
        self.bob = self.named("Bob", axis(0))
        self.carol = self.named("Carol", axis(0))

    def test_locks_the_sources_partners_with_the_two_merged(self) -> None:
        remember_different(self.user, self.bob.pk, self.carol.pk)
        expected = {self.robert.pk, self.bob.pk, self.carol.pk}
        locked: list[set[int]] = []
        original = PersonQuerySet.lock_for_update

        def spy(people: PersonQuerySet) -> set[int]:
            locked.append(original(people))
            return locked[-1]

        with patch.object(PersonQuerySet, "lock_for_update", spy):
            merge_people(self.user, self.bob, self.robert)

        self.assertEqual(expected, locked[0])

    def test_tries_again_when_a_dismissal_came_before_the_lock(self) -> None:
        remember_different(self.user, self.bob.pk, self.carol.pk)
        reads = [set(), {self.carol.pk}]

        def partners(user: User, person: Person) -> set[int]:
            return reads.pop(0) if reads else {self.carol.pk}

        with patch.object(merge, "different_partners", partners):
            merge_people(self.user, self.bob, self.robert)

        self.assertEqual(
            {ordered_pair(self.robert.pk, self.carol.pk)},
            DifferentPeople.objects.pair_ids(),
        )

    def test_gives_up_when_the_dismissals_keep_changing(self) -> None:
        remember_different(self.user, self.bob.pk, self.carol.pk)
        reads = iter([set(), {self.carol.pk}] * merge.MERGE_ATTEMPTS)

        def partners(user: User, person: Person) -> set[int]:
            return next(reads)

        with patch.object(merge, "different_partners", partners):
            response = self.client.post(
                f"/api/persons/{self.robert.pk}/merge/",
                {"person": self.bob.pk},
                format="json",
            )

        self.assertEqual(409, response.status_code)
        self.assertEqual("merge_race", response.json()["errors"][0]["code"])
        self.assertTrue(Person.objects.filter(pk=self.bob.pk).exists())

    def test_skips_a_partner_deleted_before_the_lock(self) -> None:
        remember_different(self.user, self.bob.pk, self.carol.pk)
        stale = [{self.carol.pk}]

        def partners(user: User, person: Person) -> set[int]:
            if stale:
                Person.objects.filter(pk=self.carol.pk).delete()
                return stale.pop()
            return different_partners(user, person)

        with patch.object(merge, "different_partners", partners):
            merge_people(self.user, self.bob, self.robert)

        self.assertFalse(Person.objects.filter(pk=self.bob.pk).exists())
        self.assertFalse(DifferentPeople.objects.exists())


class ClosePairsTest(SimpleTestCase):
    def test_each_pair_once_across_row_blocks(self) -> None:
        matrix = np.stack([axis(0)] * 3 + [axis(1)] * 2).astype(np.float32)

        with patch.object(merge_suggestions, "SIMILARITY_ROW_BLOCK", 2):
            found = close_pairs(matrix, 0.5)

        self.assertEqual(
            [(0, 1), (0, 2), (1, 2), (3, 4)],
            sorted((first, second) for first, second, _ in found),
        )
