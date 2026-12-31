import datetime
import importlib
from types import SimpleNamespace

from django.db import IntegrityError, connection, transaction
from django.db.migrations.executor import MigrationExecutor
from django.db.migrations.loader import MigrationLoader
from django.test import TestCase, TransactionTestCase
from django.utils import timezone

from api.models import (
    Cluster,
    DeletionLog,
    Face,
    NameAcceptance,
    NameRejection,
    NameSuggestion,
    Person,
    Photo,
    User,
)
from api.models.different_people import DifferentPeople, remember_different
from api.models.person import get_or_create_person
from api.models.person_share import PersonShare, PersonSharePhoto

from api.faces.person_shares import pending_photos, photos_seen_through_people

from ..utils import (
    create_test_cluster,
    create_test_face,
    create_test_person,
    create_test_person_group,
    create_test_person_share,
    create_test_person_share_photo,
    create_test_photo,
    create_test_user,
)

MIGRATION_NAME = "0297_normalize_person_name"
migration = importlib.import_module(f"api.migrations.{MIGRATION_NAME}")
BEFORE = migration.Migration.dependencies[0]
AFTER = ("api", MIGRATION_NAME)


def drop_unique_person_name() -> None:
    with connection.cursor() as cursor:
        cursor.execute("DROP INDEX unique_person_name_per_owner_and_kind")


class MergeCaseVariantPeopleMigrationTest(TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        super().setUpClass()
        state = MigrationLoader(connection).project_state(BEFORE)
        cls.state_apps = state.apps

    def setUp(self) -> None:
        drop_unique_person_name()
        self.user = create_test_user()

    def person(self, name: str, user: User | None = None, **kwargs: object) -> Person:
        return create_test_person(name=name, cluster_owner=user or self.user, **kwargs)

    def label_twice(self, photo: Photo, person: Person) -> None:
        for _ in range(2):
            create_test_face(photo=photo, person=person)

    def run_merge(self) -> None:
        editor = SimpleNamespace(
            connection=connection,
            execute=lambda sql: connection.cursor().execute(sql),
        )
        migration.merge_duplicate_people(self.state_apps, editor)

    def remaining(self, user: User | None = None) -> list[int]:
        return list(
            Person.objects.owned_by(user or self.user)
            .order_by("pk")
            .values_list("pk", flat=True)
        )

    def test_case_whitespace_and_nfc_variants_merge_into_kept_person(self) -> None:
        first = self.person(" Anna ")
        second = self.person("anna")
        third = self.person("ANNA")

        self.run_merge()

        self.assertEqual([first.pk], self.remaining())
        first.refresh_from_db()
        self.assertEqual("Anna", first.name)
        for dropped in (second, third):
            self.assertTrue(
                DeletionLog.objects.filter(
                    entity=DeletionLog.ENTITY_PERSON,
                    entity_id=str(dropped.pk),
                    owner=self.user,
                ).exists()
            )

    def test_unicode_casefold_and_nfc_duplicates_merge(self) -> None:
        cafe = self.person("Café")
        nfd = self.person("cafe\u0301")
        strasse = self.person("Straße")
        upper = self.person("STRASSE")
        aenna = self.person("Änna")
        lower_aenna = self.person("änna")

        self.run_merge()

        self.assertEqual({cafe.pk, strasse.pk, aenna.pk}, set(self.remaining()))
        for dropped in (nfd, upper, lower_aenna):
            self.assertFalse(Person.objects.filter(pk=dropped.pk).exists())

    def test_people_without_a_name_are_not_one_person(self) -> None:
        blank = [self.person(name) for name in (" ", "  ")]

        self.run_merge()

        self.assertEqual([person.pk for person in blank], self.remaining())

    def test_the_shared_person_wins_then_most_labelled_faces(self) -> None:
        plain = self.person("Anna")
        more_faces = self.person("anna")
        shared = self.person("ANNA")
        photo = create_test_photo(owner=self.user)
        create_test_face(photo=photo, person=more_faces)
        create_test_face(photo=photo, person=more_faces)
        create_test_person_share(shared, create_test_user())

        self.run_merge()

        self.assertEqual([shared.pk], self.remaining())
        self.assertFalse(Person.objects.filter(pk=plain.pk).exists())
        self.assertFalse(Person.objects.filter(pk=more_faces.pk).exists())
        shared.refresh_from_db()
        self.assertEqual(2, shared.face_count)

    def test_faces_clusters_groups_shares_covers_and_rejections_are_preserved(
        self,
    ) -> None:
        keep = self.person("Anna", share_location=True, share_other_people=True)
        drop_photo = create_test_photo(owner=self.user)
        born = datetime.date(1990, 1, 2)
        drop = self.person(
            "anna",
            cover_photo=drop_photo,
            birth_date=born,
            first_shared_at=timezone.now(),
        )
        photo = create_test_photo(owner=self.user)
        self.label_twice(photo, keep)
        labelled = create_test_face(photo=photo, person=drop)
        suggested = create_test_face(
            photo=photo, cluster_person=drop, classification_person=drop
        )
        cluster = create_test_cluster(owner=self.user, person=drop)
        group = create_test_person_group(self.user, persons=[drop])
        bob, carol = create_test_user(), create_test_user()
        create_test_person_share(keep, bob)
        create_test_person_share(drop, carol)
        kept_share_photo = create_test_photo(owner=self.user)
        dropped_share_photo = create_test_photo(owner=self.user)
        create_test_person_share_photo(keep, kept_share_photo)
        create_test_person_share_photo(drop, dropped_share_photo)
        rejected = create_test_face(photo=photo)
        rejected.rejected_persons.add(drop)
        relabelled = create_test_face(photo=photo, person=drop)
        relabelled.rejected_persons.add(keep)

        self.run_merge()

        keep.refresh_from_db()
        labelled.refresh_from_db()
        suggested.refresh_from_db()
        self.assertEqual(keep.pk, labelled.person_id)
        self.assertEqual(keep.pk, suggested.cluster_person_id)
        self.assertEqual(keep.pk, suggested.classification_person_id)
        self.assertEqual(keep.pk, Cluster.objects.get(pk=cluster.pk).person_id)
        self.assertEqual([keep.pk], list(group.persons.values_list("pk", flat=True)))
        self.assertEqual(4, keep.face_count)
        self.assertEqual(drop_photo.pk, keep.cover_photo_id)
        self.assertEqual(born, keep.birth_date)
        self.assertIsNone(keep.first_shared_at)
        self.assertEqual(
            [bob.pk], list(PersonShare.objects.values_list("recipient_id", flat=True))
        )
        self.assertEqual(
            [(keep.pk, kept_share_photo.pk)],
            list(PersonSharePhoto.objects.values_list("person_id", "photo_id")),
        )
        self.assertEqual(
            [keep.pk], list(rejected.rejected_persons.values_list("pk", flat=True))
        )
        self.assertEqual([], list(relabelled.rejected_persons.all()))
        self.assertEqual(keep.pk, Face.objects.get(pk=relabelled.pk).person_id)

    def labelled_photo(self, person: Person) -> Photo:
        photo = create_test_photo(owner=self.user)
        create_test_face(photo=photo, person=person)
        return photo

    def names(self) -> dict[int, str]:
        return dict(Person.objects.owned_by(self.user).values_list("pk", "name"))

    def marks(self) -> set[tuple[int, int]]:
        return DifferentPeople.objects.owned_by(self.user).pair_ids()

    def test_answers_about_shared_names_follow_the_kept_person(self) -> None:
        keep, drop, third = (self.person(name) for name in ("Anna", "anna", "ANNA"))
        self.label_twice(create_test_photo(owner=self.user), keep)
        carol, bob = create_test_user(), create_test_user()
        carols_photo = create_test_photo(owner=carol)
        accepted, rejected, suggested, refused = (
            create_test_face(photo=carols_photo) for _ in range(4)
        )
        carols_anna = self.person("Anna C", user=carol)
        by_carol = NameAcceptance.objects.create(
            face=accepted, source_person=drop, person=carols_anna
        )
        mine = create_test_face(photo=create_test_photo(owner=self.user), person=drop)
        by_me = NameAcceptance.objects.create(
            face=mine, source_person=self.person("Anna", user=bob), person=drop
        )
        for person in (keep, drop, third):
            NameRejection.objects.create(face=rejected, source_person=person)
        NameRejection.objects.create(face=refused, source_person=keep)
        for face in (suggested, refused):
            NameSuggestion.objects.create(
                face=face, source_person=drop, similarity=0.9
            )

        self.run_merge()

        by_carol.refresh_from_db()
        by_me.refresh_from_db()
        self.assertEqual(
            (keep.pk, carols_anna.pk), (by_carol.source_person_id, by_carol.person_id)
        )
        self.assertEqual(keep.pk, by_me.person_id)
        self.assertEqual(
            {(rejected.pk, keep.pk), (refused.pk, keep.pk)},
            set(NameRejection.objects.values_list("face", "source_person")),
        )
        self.assertEqual(2, NameRejection.objects.count())
        self.assertEqual(
            [(suggested.pk, keep.pk)],
            list(NameSuggestion.objects.values_list("face", "source_person")),
        )

    def test_a_face_that_is_not_one_of_them_is_not_suggested_for_the_other(
        self,
    ) -> None:
        keep, drop = self.person("Anna"), self.person("anna")
        self.label_twice(create_test_photo(owner=self.user), keep)
        face = create_test_face(
            photo=create_test_photo(owner=self.user),
            cluster_person=drop,
            classification_person=drop,
        )
        face.rejected_persons.add(keep)

        self.run_merge()

        face.refresh_from_db()
        self.assertIsNone(face.cluster_person_id)
        self.assertIsNone(face.classification_person_id)

    def test_marks_as_different_from_others_follow_the_kept_person(self) -> None:
        cleo = self.person("Cleo")
        drop, keep = self.person("anna"), self.person("Anna")
        dora = self.person("Dora")
        self.label_twice(create_test_photo(owner=self.user), keep)
        for person, other in ((cleo, drop), (cleo, keep), (drop, dora)):
            remember_different(self.user, person.pk, other.pk)

        self.run_merge()

        self.assertEqual({cleo.pk, keep.pk, dora.pk}, set(self.remaining()))
        self.assertEqual({(cleo.pk, keep.pk), (keep.pk, dora.pk)}, self.marks())

    def test_people_marked_as_different_from_each_other_stay_two(self) -> None:
        smaller, larger = self.person("anna"), self.person(" Anna ")
        taken = self.person("Anna (2)")
        self.label_twice(create_test_photo(owner=self.user), larger)
        remember_different(self.user, smaller.pk, larger.pk)

        self.run_merge()

        self.assertEqual(
            {smaller.pk: "anna (3)", larger.pk: " Anna ", taken.pk: "Anna (2)"},
            self.names(),
        )
        self.assertEqual({(smaller.pk, larger.pk)}, self.marks())
        self.assertFalse(DeletionLog.objects.filter(owner=self.user).exists())

    def test_only_the_marked_pair_of_a_larger_group_stays_apart(self) -> None:
        first, second, third, fourth = (
            self.person(name) for name in ("Anna", "anna", "ANNA", "aNNa")
        )
        for person, faces in ((first, 4), (second, 3), (third, 2), (fourth, 1)):
            photo = create_test_photo(owner=self.user)
            for _ in range(faces):
                create_test_face(photo=photo, person=person)
        remember_different(self.user, first.pk, second.pk)
        remember_different(self.user, third.pk, fourth.pk)

        self.run_merge()

        self.assertEqual({first.pk: "Anna", second.pk: "anna (2)"}, self.names())
        self.assertEqual({(first.pk, second.pk)}, self.marks())
        self.assertEqual(6, Face.objects.filter(person=first).count())
        self.assertEqual(4, Face.objects.filter(person=second).count())

    def test_three_people_all_marked_as_different_stay_three(self) -> None:
        people = [self.person(name) for name in ("Anna", "anna", "ANNA")]
        ids = [person.pk for person in people]
        for first, second in ((0, 1), (0, 2), (1, 2)):
            remember_different(self.user, ids[first], ids[second])

        self.run_merge()

        self.assertEqual(
            dict(zip(ids, ("Anna", "anna (2)", "ANNA (3)"), strict=True)), self.names()
        )
        self.assertEqual(3, len(self.marks()))

    def test_a_free_name_fits_the_longest_name(self) -> None:
        smaller, larger = self.person("a" * 128), self.person("A" * 128)
        self.label_twice(create_test_photo(owner=self.user), larger)
        remember_different(self.user, smaller.pk, larger.pk)

        self.run_merge()

        smaller.refresh_from_db()
        self.assertEqual("a" * 124 + " (2)", smaller.name)

    def test_a_name_that_nfc_makes_too_long_stays_as_it_is(self) -> None:
        longer_in_nfc = "\u0958" * 28
        kept = self.person("a" * 100 + longer_in_nfc)
        self.person("A" * 100 + longer_in_nfc)

        self.run_merge()

        self.assertEqual([kept.pk], self.remaining())
        kept.refresh_from_db()
        self.assertEqual("a" * 100 + longer_in_nfc, kept.name)

    def test_the_merged_person_is_hidden_only_when_all_of_them_were(self) -> None:
        for kept_hidden, dropped_hidden, expected in (
            (True, True, True),
            (True, False, False),
            (False, True, False),
            (False, False, False),
        ):
            with self.subTest(kept=kept_hidden, dropped=dropped_hidden):
                user = create_test_user()
                keep = self.person("Anna", user=user, hidden=kept_hidden)
                self.person("anna", user=user, hidden=dropped_hidden)
                self.label_twice(create_test_photo(owner=user), keep)

                self.run_merge()

                keep.refresh_from_db()
                self.assertEqual([keep.pk], self.remaining(user))
                self.assertEqual(expected, keep.hidden)

    def seen_by(self, viewer: User) -> set[object]:
        return set(photos_seen_through_people(viewer).values_list("pk", flat=True))

    def test_a_viewer_of_both_people_keeps_the_photos_of_both(self) -> None:
        keep, drop = self.person("Anna"), self.person("anna", share_location=True)
        bob, carol = create_test_user(), create_test_user()
        for person, viewer in ((keep, bob), (drop, bob), (drop, carol)):
            create_test_person_share(person, viewer)
        kept_photo, dropped_photo = self.labelled_photo(keep), self.labelled_photo(drop)
        waiting, declined = self.labelled_photo(drop), self.labelled_photo(drop)
        create_test_face(photo=self.labelled_photo(keep), person=keep)
        self.label_twice(create_test_photo(owner=self.user), keep)
        create_test_person_share_photo(keep, kept_photo)
        create_test_person_share_photo(drop, dropped_photo)
        create_test_person_share_photo(drop, declined, status=PersonSharePhoto.DECLINED)
        before = self.seen_by(bob)

        self.run_merge()

        self.assertEqual([keep.pk], self.remaining())
        self.assertEqual({kept_photo.pk, dropped_photo.pk}, before)
        self.assertEqual(before, self.seen_by(bob))
        self.assertEqual(set(), self.seen_by(carol))
        self.assertIn(waiting.pk, pending_photos(keep).values_list("pk", flat=True))
        self.assertNotIn(declined.pk, pending_photos(keep).values_list("pk", flat=True))

    def test_nobody_sees_a_photo_or_a_detail_they_did_not_see_before(self) -> None:
        for name, kept, dropped, also_shared in (
            ("a viewer the other was not shared with", {}, {}, False),
            ("the location", {"share_location": True}, {}, True),
            ("other people", {"share_other_people": True}, {}, True),
        ):
            with self.subTest(name):
                self.user = create_test_user()
                keep = self.person("Anna", **kept)
                drop = self.person("anna", **dropped)
                bob = create_test_user()
                create_test_person_share(keep, bob)
                if also_shared:
                    create_test_person_share(drop, bob)
                self.label_twice(create_test_photo(owner=self.user), keep)
                photo = self.labelled_photo(drop)
                create_test_person_share_photo(drop, photo)

                self.run_merge()

                self.assertEqual([keep.pk], self.remaining())
                self.assertEqual(set(), self.seen_by(bob))
                self.assertEqual([photo.pk], self.waiting_among(keep, [photo]))

    def waiting_among(self, person: Person, photos: list[Photo]) -> list[object]:
        pending = pending_photos(person).filter(pk__in=[photo.pk for photo in photos])
        return list(pending.values_list("pk", flat=True))

    def test_an_approval_of_a_photo_the_kept_person_left_is_asked_again(self) -> None:
        keep, drop = self.person("Anna"), self.person("anna")
        bob = create_test_user()
        create_test_person_share(keep, bob)
        self.label_twice(create_test_photo(owner=self.user), keep)
        photo = self.labelled_photo(drop)
        create_test_person_share_photo(keep, photo)
        self.assertEqual(set(), self.seen_by(bob))

        self.run_merge()

        self.assertEqual(set(), self.seen_by(bob))
        self.assertEqual([photo.pk], self.waiting_among(keep, [photo]))

    def test_an_approval_for_the_other_person_does_not_answer_for_the_kept_one(
        self,
    ) -> None:
        keep, drop = self.person("Anna"), self.person("anna")
        bob = create_test_user()
        for person in (keep, drop):
            create_test_person_share(person, bob)
        relabelled = self.labelled_photo(keep)
        create_test_person_share_photo(drop, relabelled)
        self.assertEqual(set(), self.seen_by(bob))

        self.run_merge()

        self.assertEqual([keep.pk], self.remaining())
        self.assertEqual(set(), self.seen_by(bob))
        self.assertEqual([relabelled.pk], self.waiting_among(keep, [relabelled]))

    def test_every_relation_to_a_person_is_known_to_the_merge(self) -> None:
        person = self.state_apps.get_model("api", "Person")
        relations = {
            (relation.related_model.__name__, relation.field.name)
            for relation in person._meta.get_fields(include_hidden=True)
            if relation.auto_created and relation.is_relation
        }

        self.assertEqual(
            {
                ("Cluster", "person"),
                ("DifferentPeople", "other"),
                ("DifferentPeople", "person"),
                ("Face", "classification_person"),
                ("Face", "cluster_person"),
                ("Face", "person"),
                ("Face", "rejected_persons"),
                ("Face_rejected_persons", "person"),
                ("NameAcceptance", "person"),
                ("NameAcceptance", "source_person"),
                ("NameRejection", "source_person"),
                ("NameSuggestion", "source_person"),
                ("PersonShare", "person"),
                ("PersonSharePhoto", "person"),
                ("Person_groups", "person"),
            },
            relations,
        )

    def test_other_users_other_kinds_and_ownerless_stay(self) -> None:
        other_user = create_test_user()
        mine = self.person("Anna")
        theirs = self.person("anna", user=other_user)
        cluster = self.person("anna", kind=Person.KIND_CLUSTER)
        ownerless = [
            create_test_person(name="Anna", cluster_owner=None),
            create_test_person(name="anna", cluster_owner=None),
        ]

        self.run_merge()

        for person in [mine, theirs, cluster, *ownerless]:
            self.assertTrue(Person.objects.filter(pk=person.pk).exists())


class MigrateWithCaseVariantDuplicatesTest(TransactionTestCase):
    def migrate(self, target: tuple[str, str]) -> MigrationExecutor:
        executor = MigrationExecutor(connection)
        executor.migrate([target])
        return MigrationExecutor(connection)

    def _migrate_to_latest(self) -> None:
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes("api"))

    def test_the_functional_index_goes_on_after_case_variants_merge(self) -> None:
        self.addCleanup(self._migrate_to_latest)
        old_apps = self.migrate(BEFORE).loader.project_state(BEFORE).apps
        old_user = old_apps.get_model("api", "User")
        old_person = old_apps.get_model("api", "Person")
        old_face = old_apps.get_model("api", "Face")
        owner = old_user.objects.create(username="old")  # raw-create: model before 0297
        kept = old_person.objects.create(  # raw-create: case variant 0297 merges
            name="Anna", kind="USER", cluster_owner=owner
        )
        merged = old_person.objects.create(  # raw-create: case variant 0297 merges
            name=" anna ", kind="USER", cluster_owner=owner
        )
        face = old_face.objects.create(  # raw-create: model before 0297
            cluster_person=merged,
            encoding="",
            location_top=0,
            location_bottom=1,
            location_left=0,
            location_right=1,
        )

        self.migrate(AFTER)

        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT id FROM api_person WHERE cluster_owner_id = %s", [owner.pk]
            )
            self.assertEqual([(kept.pk,)], cursor.fetchall())
            cursor.execute(
                "SELECT cluster_person_id FROM api_face WHERE id = %s", [face.pk]
            )
            self.assertEqual([(kept.pk,)], cursor.fetchall())

        with self.assertRaises(IntegrityError), transaction.atomic():
            Person.objects.create(  # raw-create: constraint test
                name="ANNA", cluster_owner_id=owner.pk, kind=Person.KIND_USER
            )

    def test_names_only_postgres_lowers_to_the_same_stay_two(self) -> None:
        self.addCleanup(self._migrate_to_latest)
        self.addCleanup(Person.objects.all().delete)
        old_apps = self.migrate(BEFORE).loader.project_state(BEFORE).apps
        owner = old_apps.get_model("api", "User").objects.create(  # raw-create: old
            username="old"
        )
        old_person = old_apps.get_model("api", "Person")
        for name in ("Ibrahim", "\u0130brahim", "IBRAHIM"):
            old_person.objects.create(  # raw-create: model before 0297
                name=name, kind="USER", cluster_owner=owner
            )

        self.migrate(AFTER)

        self.assertEqual(
            {("Ibrahim", "ibrahim"), ("\u0130brahim", "i\u0307brahim")},
            set(Person.objects.values_list("name", "name_key")),
        )
        user = User.objects.get(pk=owner.pk)
        self.assertEqual(
            2,
            len(
                {
                    get_or_create_person(name, user, Person.KIND_USER).pk
                    for name in ("Ibrahim", "\u0130brahim", "\u0130BRAHIM")
                }
            ),
        )

    def test_the_release_before_still_names_people(self) -> None:
        self.addCleanup(self._migrate_to_latest)
        self.addCleanup(Person.objects.all().delete)
        old_apps = self.migrate(BEFORE).loader.project_state(BEFORE).apps
        old_person = old_apps.get_model("api", "Person").objects
        owner = create_test_user()
        self.migrate(AFTER)
        anna, bob = (
            old_person.create(  # raw-create: an insert of the release before
                name=name, kind="USER", cluster_owner_id=owner.pk
            )
            for name in ("Anna", "Bob")
        )

        found = get_or_create_person(" ANNA ", owner, Person.KIND_USER)

        self.assertEqual(anna.pk, found.pk)
        self.assertEqual(2, Person.objects.owned_by(owner).count())
        self.assertEqual(
            bob.pk, get_or_create_person("bob", owner, Person.KIND_USER).pk
        )
