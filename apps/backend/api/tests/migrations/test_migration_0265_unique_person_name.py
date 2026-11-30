import datetime
import importlib
from types import SimpleNamespace

from django.db import connection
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

MIGRATION_NAME = "0265_unique_person_name"
migration = importlib.import_module(f"api.migrations.{MIGRATION_NAME}")
BEFORE = migration.Migration.dependencies[0]
AFTER = ("api", MIGRATION_NAME)


def drop_unique_person_name() -> None:
    with connection.cursor() as cursor:
        cursor.execute("DROP INDEX unique_person_name_per_owner_and_kind")


class MergeDuplicatePeopleMigrationTest(TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        super().setUpClass()
        state = MigrationLoader(connection).project_state(BEFORE)
        cls.state_apps = state.apps

    def setUp(self) -> None:
        drop_unique_person_name()
        self.user = create_test_user()

    def anna(self, user: User | None = None, **kwargs: object) -> Person:
        return create_test_person(
            name="Anna", cluster_owner=user or self.user, **kwargs
        )

    def label_twice(self, photo: Photo, person: Person) -> None:
        for _ in range(2):
            create_test_face(photo=photo, person=person)

    def run_merge(self) -> None:
        editor = SimpleNamespace(
            connection=connection,
            execute=lambda sql: connection.cursor().execute(sql),
        )
        migration.merge_duplicate_people(self.state_apps, editor)

    def annas(self, user: User | None = None) -> list[int]:
        return list(
            Person.objects.owned_by(user or self.user)
            .filter(name="Anna")
            .values_list("pk", flat=True)
        )

    def test_the_lowest_id_stays_when_nothing_else_decides(self) -> None:
        first, second = self.anna(), self.anna()

        self.run_merge()

        self.assertEqual([first.pk], self.annas())
        self.assertTrue(
            DeletionLog.objects.filter(
                entity=DeletionLog.ENTITY_PERSON,
                entity_id=str(second.pk),
                owner=self.user,
            ).exists()
        )

    def test_the_one_with_the_most_labelled_faces_stays(self) -> None:
        first, second = self.anna(), self.anna()
        photo = create_test_photo(owner=self.user)
        create_test_face(photo=photo, person=second)

        self.run_merge()

        self.assertEqual([second.pk], self.annas())
        self.assertFalse(Person.objects.filter(pk=first.pk).exists())

    def test_a_shared_person_stays(self) -> None:
        first, second = self.anna(), self.anna()
        create_test_face(photo=create_test_photo(owner=self.user), person=first)
        create_test_person_share(second, create_test_user())

        self.run_merge()

        self.assertEqual([second.pk], self.annas())

    def test_faces_clusters_groups_and_counts_move_to_the_kept_person(self) -> None:
        keep, drop = self.anna(), self.anna()
        photo = create_test_photo(owner=self.user)
        self.label_twice(photo, keep)
        labelled = create_test_face(photo=photo, person=drop)
        suggested = create_test_face(
            photo=photo, cluster_person=drop, classification_person=drop
        )
        cluster = create_test_cluster(owner=self.user, person=drop)
        group = create_test_person_group(self.user, persons=[drop])

        self.run_merge()

        labelled.refresh_from_db()
        suggested.refresh_from_db()
        self.assertEqual(keep.pk, labelled.person_id)
        self.assertEqual(keep.pk, suggested.cluster_person_id)
        self.assertEqual(keep.pk, suggested.classification_person_id)
        self.assertEqual(keep.pk, Cluster.objects.get(pk=cluster.pk).person_id)
        self.assertEqual([keep.pk], list(group.persons.values_list("pk", flat=True)))
        keep.refresh_from_db()
        self.assertEqual(3, keep.face_count)

    def test_shares_and_share_decisions_move_and_a_decline_wins(self) -> None:
        keep, drop = self.anna(), self.anna()
        recipient, other = create_test_user(), create_test_user()
        create_test_person_share(keep, recipient)
        create_test_person_share(drop, recipient)
        create_test_person_share(drop, other)
        both = create_test_photo(owner=self.user)
        only_dropped = create_test_photo(owner=self.user)
        create_test_person_share_photo(keep, both)
        create_test_person_share_photo(drop, both, PersonSharePhoto.DECLINED)
        create_test_person_share_photo(drop, only_dropped)

        self.run_merge()

        self.assertEqual(
            {recipient.pk, other.pk},
            set(
                PersonShare.objects.filter(person=keep).values_list(
                    "recipient_id", flat=True
                )
            ),
        )
        self.assertEqual(
            {
                both.pk: PersonSharePhoto.DECLINED,
                only_dropped.pk: PersonSharePhoto.APPROVED,
            },
            dict(
                PersonSharePhoto.objects.filter(person=keep).values_list(
                    "photo_id", "status"
                )
            ),
        )

    def test_rejections_move_and_a_face_labelled_as_the_kept_one_drops_its_own(
        self,
    ) -> None:
        keep, drop = self.anna(), self.anna()
        photo = create_test_photo(owner=self.user)
        self.label_twice(photo, keep)
        rejected = create_test_face(photo=photo)
        rejected.rejected_persons.add(drop)
        relabelled = create_test_face(photo=photo, person=drop)
        relabelled.rejected_persons.add(keep)

        self.run_merge()

        self.assertEqual(
            [keep.pk], list(rejected.rejected_persons.values_list("pk", flat=True))
        )
        self.assertEqual([], list(relabelled.rejected_persons.all()))
        self.assertEqual(keep.pk, Face.objects.get(pk=relabelled.pk).person_id)

    def test_the_kept_person_takes_a_missing_cover_and_birth_date(self) -> None:
        keep = self.anna()
        photo = create_test_photo(owner=self.user)
        born = datetime.date(1990, 1, 2)
        shared_at = timezone.now()
        drop = self.anna(
            cover_photo=photo, birth_date=born, first_shared_at=shared_at
        )

        self.run_merge()

        keep.refresh_from_db()
        self.assertEqual(photo.pk, keep.cover_photo_id)
        self.assertEqual(born, keep.birth_date)
        self.assertEqual(shared_at, keep.first_shared_at)
        self.assertFalse(Person.objects.filter(pk=drop.pk).exists())

    def test_the_kept_person_keeps_its_own_cover_and_birth_date(self) -> None:
        own_photo = create_test_photo(owner=self.user)
        keep = self.anna(cover_photo=own_photo, birth_date=datetime.date(1980, 1, 1))
        self.anna(
            cover_photo=create_test_photo(owner=self.user),
            birth_date=datetime.date(1990, 1, 1),
        )

        self.run_merge()

        keep.refresh_from_db()
        self.assertEqual(own_photo.pk, keep.cover_photo_id)
        self.assertEqual(datetime.date(1980, 1, 1), keep.birth_date)

    def test_other_users_other_kinds_and_people_without_owner_stay(self) -> None:
        other_user = create_test_user()
        mine = self.anna()
        theirs = self.anna(other_user)
        cluster = self.anna(kind=Person.KIND_CLUSTER)
        ownerless = [
            create_test_person(name="Anna", cluster_owner=None) for _ in range(2)
        ]

        self.run_merge()

        for person in [mine, theirs, cluster, *ownerless]:
            self.assertTrue(Person.objects.filter(pk=person.pk).exists())


class MigrateWithDuplicatesTest(TransactionTestCase):
    def migrate(self, target: tuple[str, str]) -> MigrationExecutor:
        executor = MigrationExecutor(connection)
        executor.migrate([target])
        return MigrationExecutor(connection)

    def _migrate_to_latest(self) -> None:
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes("api"))

    def test_the_constraint_goes_on_after_the_duplicates_merge(self) -> None:
        self.addCleanup(self._migrate_to_latest)
        old_apps = self.migrate(BEFORE).loader.project_state(BEFORE).apps
        OldUser = old_apps.get_model("api", "User")
        OldPerson = old_apps.get_model("api", "Person")
        OldFace = old_apps.get_model("api", "Face")
        owner = OldUser.objects.create(username="old")  # raw-create: model before 0265
        kept, merged = (
            OldPerson.objects.create(  # raw-create: duplicates 0265 forbids
                name="Anna", kind="USER", cluster_owner=owner
            )
            for _ in range(2)
        )
        face = OldFace.objects.create(  # raw-create: model before 0265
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
            cursor.execute("SELECT cluster_person_id FROM api_face WHERE id = %s", [face.pk])
            self.assertEqual([(kept.pk,)], cursor.fetchall())
