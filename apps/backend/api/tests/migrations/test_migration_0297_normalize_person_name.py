import datetime
import importlib
from types import SimpleNamespace

from django.db import IntegrityError, connection, transaction
from django.db.migrations.executor import MigrationExecutor
from django.db.migrations.loader import MigrationLoader
from django.test import TestCase, TransactionTestCase
from django.utils import timezone

from api.models import Cluster, DeletionLog, Face, Person, Photo, User
from api.models.person_share import PersonShare, PersonSharePhoto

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
