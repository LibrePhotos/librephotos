from unittest.mock import patch

from django.db.models.query import QuerySet
from django.test import TestCase
from rest_framework.test import APIClient

from api.models.person import Person, get_or_create_person
from api.serializers.person import PersonSerializer
from api.tests.utils import create_test_person, create_test_user


def person_url(person: Person) -> str:
    return f"/api/persons/{person.pk}/"


class TwoCallersAtOnceTest(TestCase):
    def test_a_caller_that_missed_the_lookup_gets_the_person_the_other_made(
        self,
    ) -> None:
        user = create_test_user()
        real_get = QuerySet.get
        competitor: list[Person] = []

        def miss_while_the_other_creates(
            queryset: QuerySet[Person], *args: object, **kwargs: object
        ) -> Person:
            if (
                queryset.model is Person
                and kwargs.get("name") == "Anna"
                and not competitor
            ):
                competitor.append(
                    Person.objects.create(  # raw-create: the other caller's insert
                        name="Anna", cluster_owner=user, kind=Person.KIND_USER
                    )
                )
                raise Person.DoesNotExist
            return real_get(queryset, *args, **kwargs)

        with patch.object(QuerySet, "get", miss_while_the_other_creates):
            person = get_or_create_person("Anna", user, Person.KIND_USER)

        self.assertEqual(person.pk, competitor[0].pk)
        self.assertEqual(1, Person.objects.owned_by(user).filter(name="Anna").count())
        self.assertEqual(person, get_or_create_person("Anna", user, Person.KIND_USER))

    def test_two_users_each_have_their_own_person_of_a_name(self) -> None:
        first, second = create_test_user(), create_test_user()

        anna = get_or_create_person("Anna", first, Person.KIND_USER)
        other_anna = get_or_create_person("Anna", second, Person.KIND_USER)

        self.assertNotEqual(anna.pk, other_anna.pk)

    def test_a_cluster_may_share_a_name_with_a_named_person(self) -> None:
        user = create_test_user()

        named = get_or_create_person("Unknown 1", user, Person.KIND_USER)
        cluster = get_or_create_person("Unknown 1", user, Person.KIND_CLUSTER)

        self.assertNotEqual(named.pk, cluster.pk)


class RenameTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        self.anna = create_test_person(name="Anna", cluster_owner=self.user)
        self.ana = create_test_person(name="Ana", cluster_owner=self.user)

    def rename(self, person: Person, name: str) -> tuple[int, dict[str, object]]:
        response = self.client.patch(
            person_url(person), {"newPersonName": name}, format="json"
        )
        return response.status_code, response.json()

    def test_a_rename_to_the_name_of_another_person_is_refused(self) -> None:
        status, body = self.rename(self.ana, "Anna")

        self.assertEqual(400, status, body)
        self.assertEqual(
            [
                {
                    "field": "newPersonName",
                    "message": "Person 'Anna' already exists.",
                    "code": "unique",
                }
            ],
            body["errors"],
        )
        self.ana.refresh_from_db()
        self.assertEqual("Ana", self.ana.name)

    def test_a_rename_racing_another_is_refused_by_the_constraint(self) -> None:
        with patch.object(PersonSerializer, "_name_taken", return_value=False):
            status, body = self.rename(self.ana, "Anna")

        self.assertEqual(400, status, body)
        self.assertEqual("unique", body["errors"][0]["code"])
        self.ana.refresh_from_db()
        self.assertEqual("Ana", self.ana.name)

    def test_a_rename_to_its_own_name_or_a_free_one_is_saved(self) -> None:
        self.assertEqual(200, self.rename(self.anna, "Anna")[0])
        status, body = self.rename(self.ana, "Hanna")

        self.assertEqual(200, status, body)
        self.ana.refresh_from_db()
        self.assertEqual("Hanna", self.ana.name)

    def test_another_users_person_of_that_name_does_not_count(self) -> None:
        create_test_person(name="Hanna", cluster_owner=create_test_user())

        self.assertEqual(200, self.rename(self.ana, "Hanna")[0])
