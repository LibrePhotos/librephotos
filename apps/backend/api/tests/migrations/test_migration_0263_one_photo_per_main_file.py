import datetime
import importlib
import uuid
from types import SimpleNamespace

from django.db import connection
from django.db.migrations.loader import MigrationLoader
from django.test import TestCase
from django.utils import timezone

from api.models import DeletionLog, Face, Photo, User
from api.models.album_comment import AlbumLike
from api.models.album_user import AlbumUserPhoto
from api.models.pending_move import PendingMove, PendingMoveFile
from api.models.photo_edit import PhotoEdit
from api.models.user import get_deleted_user
from api.photos import pending_moves

from ..utils import (
    create_test_album_like,
    create_test_album_user,
    create_test_face,
    create_test_metadata_edit,
    create_test_person,
    create_test_photo,
    create_test_photo_edit,
    create_test_tag,
    create_test_user,
    drop_one_photo_per_main_file,
)

MIGRATION_NAME = "0263_one_photo_per_main_file"
migration = importlib.import_module(f"api.migrations.{MIGRATION_NAME}")

BOX = {
    "location_top": 10,
    "location_bottom": 90,
    "location_left": 20,
    "location_right": 80,
}


class OnePhotoPerMainFileMigrationTest(TestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        state = MigrationLoader(connection).project_state(("api", MIGRATION_NAME))
        cls.state_apps = state.apps

    def setUp(self):
        self.user = create_test_user()
        now = timezone.now()
        self.first = create_test_photo(
            owner=self.user, added_on=now - datetime.timedelta(days=7)
        )
        self.file = self.first.main_file
        drop_one_photo_per_main_file()
        self.second = create_test_photo(
            owner=self.user, main_file=self.file, rating=3, added_on=now
        )

    def run_merge(self):
        editor = SimpleNamespace(
            connection=connection,
            execute=lambda sql: connection.cursor().execute(sql),
        )
        migration.merge_photos_sharing_a_main_file(self.state_apps, editor)

    def kept(self):
        return list(
            Photo.objects.filter(main_file=self.file).values_list("pk", flat=True)
        )

    def test_the_oldest_stays_and_takes_the_highest_rating(self):
        self.run_merge()

        self.assertEqual([self.first.pk], self.kept())
        self.first.refresh_from_db()
        self.assertEqual(3, self.first.rating)

    def test_a_photo_with_an_edit_stays(self):
        create_test_photo_edit(self.second)

        self.run_merge()

        self.assertEqual([self.second.pk], self.kept())

    def test_the_photo_with_more_metadata_edits_stays(self):
        create_test_metadata_edit(self.second, "caption")

        self.run_merge()

        self.assertEqual([self.second.pk], self.kept())

    def test_a_photo_in_the_trash_loses(self):
        create_test_photo_edit(self.first)
        Photo.objects.filter(pk=self.first.pk).update(in_trashcan=True)

        self.run_merge()

        self.assertEqual([self.second.pk], self.kept())
        self.assertTrue(PhotoEdit.objects.filter(photo_id=self.second.pk).exists())

    def test_album_links_and_likes_move_without_doubles(self):
        both = create_test_album_user(owner=self.user)
        both.photos.add(self.first, self.second)
        only_second = create_test_album_user(owner=self.user)
        only_second.photos.add(self.second)
        create_test_album_like(both, self.first, self.user)
        create_test_album_like(both, self.second, self.user)
        tag = create_test_tag(owner=self.user)
        tag.photos.add(self.second)

        self.run_merge()

        links = AlbumUserPhoto.objects.filter(photo_id=self.first.pk)
        self.assertEqual(
            {both.pk, only_second.pk}, set(links.values_list("albumuser_id", flat=True))
        )
        self.assertEqual(1, AlbumLike.objects.filter(photo_id=self.first.pk).count())
        tag.refresh_from_db()
        self.assertEqual(1, tag.photo_count)
        self.assertEqual([self.first.pk], [p.pk for p in tag.photos.all()])

    def test_a_labelled_face_of_a_dropped_photo_wins(self):
        person = create_test_person(cluster_owner=self.user)
        create_test_face(photo=self.first, **BOX)
        labelled = create_test_face(photo=self.second, person=person, **BOX)

        self.run_merge()

        self.assertEqual(
            [labelled.pk],
            list(Face.objects.filter(photo=self.first).values_list("pk", flat=True)),
        )

    def test_sync_clients_are_told_the_dropped_photo_is_gone(self):
        self.run_merge()

        self.assertTrue(
            DeletionLog.objects.filter(
                entity="photo", entity_id=str(self.second.pk), owner=self.user
            ).exists()
        )

    def test_other_owners_stay_alone(self):
        theirs = create_test_photo(owner=create_test_user(), main_file=self.file)

        self.run_merge()

        self.assertTrue(Photo.objects.filter(pk=theirs.pk).exists())

    def test_the_photos_of_different_deleted_users_stay_apart(self):
        viewer = create_test_user()
        self.second.shared_to.add(viewer)
        Photo.objects.update(owner=get_deleted_user())

        self.run_merge()

        self.assertEqual({self.first.pk, self.second.pk}, set(self.kept()))
        self.assertEqual([self.second], list(viewer.photo_shared_to.all()))

    def begin_move(self, photo, name):
        return pending_moves.begin(
            photo, {f"/old/{name}": f"/new/{name}"}, [f"/old/{name}"], uuid.uuid4()
        )

    def test_a_photo_with_a_pending_move_stays(self):
        self.begin_move(self.second, "b.jpg")

        self.run_merge()

        self.assertEqual([self.second.pk], self.kept())
        move = PendingMove.objects.get()
        self.assertEqual(self.second.pk, move.photo_id)
        self.assertEqual(1, PendingMoveFile.objects.filter(move=move).count())

    def test_the_pending_move_of_a_dropped_photo_moves_to_the_kept_one(self):
        self.begin_move(self.second, "b.jpg")
        Photo.objects.filter(pk=self.second.pk).update(in_trashcan=True)

        self.run_merge()

        self.assertEqual([self.first.pk], self.kept())
        move = PendingMove.objects.get()
        self.assertEqual(self.first.pk, move.photo_id)
        self.assertEqual(["/new/b.jpg"], [f.dest for f in move.files.all()])

    def test_two_pending_moves_stop_the_migration(self):
        self.begin_move(self.first, "a.jpg")
        self.begin_move(self.second, "b.jpg")

        with self.assertRaises(RuntimeError) as raised:
            self.run_merge()

        self.assertIn(str(self.first.pk), str(raised.exception))
        self.assertIn(str(self.second.pk), str(raised.exception))
        self.assertIn("previous LibrePhotos version", str(raised.exception))
        self.assertEqual(2, Photo.objects.filter(main_file=self.file).count())
        self.assertEqual(2, PendingMove.objects.count())

    def test_a_new_rating_is_queued_for_write_back(self):
        User.objects.filter(pk=self.user.pk).update(
            save_metadata_to_disk=User.SaveMetadata.SIDECAR_FILE
        )

        self.run_merge()

        self.first.refresh_from_db()
        self.assertEqual(3, self.first.rating)
        self.assertEqual(self.first.rating_edits_written + 1, self.first.rating_edits)

    def test_a_new_rating_is_not_queued_without_write_back(self):
        self.run_merge()

        self.first.refresh_from_db()
        self.assertEqual(3, self.first.rating)
        self.assertEqual(1, self.first.rating_edits)
        self.assertEqual(self.first.rating_edits_written, self.first.rating_edits)
