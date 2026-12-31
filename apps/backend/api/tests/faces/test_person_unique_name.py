from unittest.mock import patch

from django.db import IntegrityError, transaction
from django.db.models import QuerySet
from django.test import TestCase
from rest_framework.test import APIClient

from api.faces.people import is_cluster_label
from api.faces.photo_faces import _get_or_create_named_person
from api.models import User
from api.models import person as person_model
from api.models.person import (
    Person,
    get_or_create_person,
    normalize_person_name,
    people_named,
)
from api.tests.utils import (
    create_test_face,
    create_test_person,
    create_test_photo,
    create_test_user,
)


def person_url(person: Person) -> str:
    return f"/api/persons/{person.pk}/"


class TwoCallersAtOnceTest(TestCase):
    def test_a_caller_that_missed_the_lookup_gets_the_person_the_other_made(
        self,
    ) -> None:
        user = create_test_user()
        real_find = person_model._find_person
        competitor: list[Person] = []

        def miss_while_the_other_creates(
            name: str, owner: User | None, kind: str
        ) -> Person | None:
            if not competitor and normalize_person_name(name) == "anna":
                competitor.append(
                    Person.objects.create(  # raw-create: the other caller's insert
                        name="anna", cluster_owner=user, kind=Person.KIND_USER
                    )
                )
                return None
            return real_find(name, owner, kind)

        with patch.object(person_model, "_find_person", miss_while_the_other_creates):
            person = get_or_create_person("Anna", user, Person.KIND_USER)

        self.assertEqual(person.pk, competitor[0].pk)
        self.assertEqual(1, Person.objects.owned_by(user).count())
        self.assertEqual(person, get_or_create_person("ANNA", user, Person.KIND_USER))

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


class NormalizedPersonNameTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def test_case_whitespace_nfc_and_casefold_variants_reuse_the_same_person(
        self,
    ) -> None:
        anna = get_or_create_person("Anna", self.user, Person.KIND_USER)
        for variant in ("anna", "ANNA", " Anna ", "  anna\t"):
            with self.subTest(variant=variant):
                self.assertEqual(
                    anna.pk,
                    get_or_create_person(variant, self.user, Person.KIND_USER).pk,
                )

        cafe = get_or_create_person("Café", self.user, Person.KIND_USER)
        self.assertEqual(
            cafe.pk, get_or_create_person("cafe\u0301", self.user, Person.KIND_USER).pk
        )

        aenna = get_or_create_person("Änna", self.user, Person.KIND_USER)
        self.assertEqual(
            aenna.pk, get_or_create_person("änna", self.user, Person.KIND_USER).pk
        )

        strasse = get_or_create_person("Straße", self.user, Person.KIND_USER)
        self.assertEqual(
            strasse.pk, get_or_create_person("STRASSE", self.user, Person.KIND_USER).pk
        )

    def test_labelfaces_finds_existing_person_regardless_of_case_or_whitespace(
        self,
    ) -> None:
        anna = create_test_person(name="Anna", cluster_owner=self.user)
        photo = create_test_photo(owner=self.user)
        face = create_test_face(photo=photo)

        response = self.client.post(
            "/api/labelfaces",
            {"face_ids": [face.pk], "person_name": " anna "},
            format="json",
        )

        self.assertEqual(200, response.status_code, response.content)
        face.refresh_from_db()
        self.assertEqual(anna.pk, face.person_id)
        self.assertEqual(1, Person.objects.owned_by(self.user).count())

    def test_xmp_region_name_finds_existing_person_and_skips_blank(self) -> None:
        anna = create_test_person(name="Anna", cluster_owner=self.user)
        photo = create_test_photo(owner=self.user)

        self.assertEqual(anna, _get_or_create_named_person(photo, "anna"))
        self.assertEqual(anna, _get_or_create_named_person(photo, " Anna "))
        self.assertIsNone(_get_or_create_named_person(photo, "   "))

    def test_cluster_label_check_is_case_insensitive(self) -> None:
        create_test_person(
            name="Unknown 001", cluster_owner=self.user, kind=Person.KIND_CLUSTER
        )

        self.assertTrue(is_cluster_label(self.user, "unknown 001"))
        self.assertTrue(is_cluster_label(self.user, " Unknown 001 "))
        self.assertFalse(is_cluster_label(self.user, "Anna"))

    def test_database_constraint_rejects_case_and_whitespace_duplicates(self) -> None:
        create_test_person(name="Anna", cluster_owner=self.user)

        for duplicate in ("anna", " Anna ", "ANNA"):
            with (
                self.subTest(duplicate=duplicate),
                self.assertRaises(IntegrityError),
                transaction.atomic(),
            ):
                Person.objects.create(  # raw-create: constraint test
                    name=duplicate, cluster_owner=self.user, kind=Person.KIND_USER
                )


class NameKeyTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()

    def person(self, name: str) -> Person:
        return create_test_person(name=name, cluster_owner=self.user)

    def key_of(self, person: Person) -> str:
        return Person.objects.values_list("name_key", flat=True).get(pk=person.pk)

    def rename_as_the_release_before(self, person: Person, name: str) -> None:
        QuerySet(Person).filter(pk=person.pk).update(name=name)

    def insert_as_the_release_before(self, name: str) -> Person:
        person = self.person(name)
        QuerySet(Person).filter(pk=person.pk).update(name_key="")
        return person

    def named(self, name: str) -> Person:
        return get_or_create_person(name, self.user, Person.KIND_USER)

    def test_every_way_to_write_a_name_writes_its_key(self) -> None:
        anna = self.person(" Anna ")
        self.assertEqual("anna", self.key_of(anna))

        anna.name = "BEA"
        anna.save()
        self.assertEqual("bea", self.key_of(anna))

        anna.name = "Cleo"
        anna.save(update_fields=["name"])
        self.assertEqual("cleo", self.key_of(anna))

        Person.objects.filter(pk=anna.pk).update(name="DORA")
        self.assertEqual("dora", self.key_of(anna))

        anna.name = "Stra\u00dfe"
        Person.objects.bulk_update([anna], ["name"])
        self.assertEqual("strasse", self.key_of(anna))

        [eva] = Person.objects.bulk_create(  # raw-create: bulk_create writes the key
            [Person(name="E\u0301va", kind=Person.KIND_USER, cluster_owner=self.user)]
        )
        self.assertEqual("\u00e9va", self.key_of(eva))

    def test_a_write_of_other_columns_leaves_the_key_alone(self) -> None:
        anna = self.insert_as_the_release_before("Anna")

        anna.save(update_fields=["face_count"])
        Person.objects.filter(pk=anna.pk).update(face_count=1)
        Person.objects.bulk_update([anna], ["face_count"])

        self.assertEqual("", self.key_of(anna))

    def test_a_dotted_capital_i_makes_a_person_of_its_own(self) -> None:
        for first, second in (("Ibrahim", "\u0130brahim"), ("\u0130pek", "Ipek")):
            with self.subTest(first=first):
                self.assertNotEqual(self.named(first).pk, self.named(second).pk)
                self.assertEqual(self.named(first).pk, self.named(first).pk)

    def test_a_lookup_is_one_query_whether_it_finds_a_person_or_not(self) -> None:
        for number in range(3):
            self.person(f"Person {number}")
        people = Person.objects.owned_by(self.user)

        for name, found in (("PERSON 1", 1), ("Nobody", 0)):
            with self.subTest(name), self.assertNumQueries(1):
                self.assertEqual(found, len(people_named(people, name)))

    def test_a_person_the_release_before_made_is_found(self) -> None:
        anna = self.insert_as_the_release_before("Anna")

        self.assertEqual(anna.pk, self.named("anna").pk)

    def test_of_two_people_of_a_name_the_one_with_a_key_is_found(self) -> None:
        self.insert_as_the_release_before("ANNA")
        anna = self.person("Anna")

        self.assertEqual(anna.pk, self.named("anna").pk)
        self.assertEqual(anna.pk, self.named("ANNA").pk)

    def test_a_name_the_release_before_changed_is_free_again(self) -> None:
        bob = self.person("Anna")
        self.rename_as_the_release_before(bob, "Bob")

        anna = self.named("anna")

        self.assertNotEqual(bob.pk, anna.pk)
        self.assertEqual("anna", self.key_of(anna))
        self.assertEqual(bob.pk, self.named("BOB").pk)

    def test_an_outdated_key_does_not_hold_up_a_rename(self) -> None:
        bob, eva = self.person("Anna"), self.person("Eva")
        self.rename_as_the_release_before(bob, "Bob")
        client = APIClient()
        client.force_authenticate(user=self.user)

        response = client.patch(
            person_url(eva), {"newPersonName": "Anna"}, format="json"
        )

        self.assertEqual(200, response.status_code, response.content)
        self.assertEqual("anna", self.key_of(eva))

    def test_a_key_that_got_outdated_after_the_lookup_is_looked_at_again(self) -> None:
        bob = self.person("Anna")
        self.rename_as_the_release_before(bob, "Bob")
        real_find = person_model._find_person
        missed: list[str] = []

        def miss_once(name: str, owner: User | None, kind: str) -> Person | None:
            if not missed:
                missed.append(name)
                return None
            return real_find(name, owner, kind)

        with patch.object(person_model, "_find_person", miss_once):
            anna = self.named("Anna")

        self.assertNotEqual(bob.pk, anna.pk)
        self.assertEqual(2, Person.objects.owned_by(self.user).count())

    def test_a_create_that_keeps_failing_ends(self) -> None:
        self.person("Anna")

        with (
            patch.object(person_model, "_find_person", return_value=None),
            self.assertRaises(IntegrityError),
        ):
            self.named("Anna")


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

    def test_a_rename_to_a_case_or_unicode_variant_is_refused(self) -> None:
        create_test_person(name="Straße", cluster_owner=self.user)
        for taken in ("anna", " Anna ", "STRASSE"):
            with self.subTest(taken=taken):
                status, body = self.rename(self.ana, taken)
                self.assertEqual(400, status, body)
                self.assertEqual("unique", body["errors"][0]["code"])
        self.ana.refresh_from_db()
        self.assertEqual("Ana", self.ana.name)

    def test_a_rename_racing_another_is_refused_by_the_constraint(self) -> None:
        with patch("api.serializers.person.name_taken", return_value=False):
            status, body = self.rename(self.ana, "anna")

        self.assertEqual(400, status, body)
        self.assertEqual("unique", body["errors"][0]["code"])
        self.ana.refresh_from_db()
        self.assertEqual("Ana", self.ana.name)

    def test_a_rename_to_its_own_name_or_a_different_case_is_saved(self) -> None:
        self.assertEqual(200, self.rename(self.anna, "Anna")[0])
        self.assertEqual(200, self.rename(self.anna, "anna")[0])
        self.anna.refresh_from_db()
        self.assertEqual("anna", self.anna.name)

        status, body = self.rename(self.ana, " Hanna ")

        self.assertEqual(200, status, body)
        self.ana.refresh_from_db()
        self.assertEqual("Hanna", self.ana.name)

    def test_another_users_person_of_that_name_does_not_count(self) -> None:
        create_test_person(name="Hanna", cluster_owner=create_test_user())

        self.assertEqual(200, self.rename(self.ana, "hanna")[0])
