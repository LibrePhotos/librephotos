import os
import uuid
from unittest import mock

from django.db import connection, transaction
from django.test import TransactionTestCase

from api.directory_watcher import file_handlers
from api.metadata.file_claim import claim_file
from api.models import File, Photo, album_thing
from api.models.album_thing import set_photo_album_things
from api.photos import files, outside_library, pending_moves
from api.search.semantic import TAG_THING_TYPE
from api.tests.derived_race_threads import HOLDER, WAITER, HeldRace
from api.tests.photos.test_outside_library import NEW, OLD, photo_at
from api.tests.utils import create_test_user


class LibraryTrashPostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("two connections; SQLite serializes the two transactions")
        self.user = create_test_user(scan_directory=NEW)
        self.photo = photo_at(self.user, OLD, "a.jpg")

    def trash(self):
        return outside_library._trash_still_outside(self.user, [self.photo.pk])

    def holding_trash(self, race):
        real_trash = outside_library._trash

        def hold_then_trash(photos):
            race.hold_once()
            return real_trash(photos)

        return mock.patch.object(outside_library, "_trash", hold_then_trash)

    def test_a_move_into_the_library_waits_for_the_step_and_is_refused(self):
        race = HeldRace()

        def move():
            photo = Photo.objects.get(pk=self.photo.pk)
            with self.assertRaises(files.MoveRefusedError):
                files.move_photo_files(photo, NEW, "rename")

        with self.holding_trash(race):
            race.run(hold=self.trash, wait=move)

        self.assertEqual({HOLDER, WAITER}, race.finished)
        self.assertTrue(race.blocked)
        self.assertTrue(Photo.objects.get(pk=self.photo.pk).in_trashcan)

    def test_a_move_that_is_recording_its_paths_keeps_its_photo(self):
        race = HeldRace()
        source = self.photo.main_file.path
        dest = os.path.join(NEW, "a.jpg")
        claim = uuid.uuid4()
        self.assertTrue(claim_file(self.photo, claim, pending_moves.MOVE_LEASE))
        journal = pending_moves.begin(self.photo, {source: dest}, [], claim)

        def finish():
            with transaction.atomic():
                self.assertTrue(journal.end())
                files.record_new_paths(self.photo, {source: dest}, [])
                race.hold_once()

        race.run(hold=finish, wait=self.trash)

        self.assertEqual({HOLDER, WAITER}, race.finished)
        self.assertTrue(race.blocked)
        self.assertFalse(Photo.objects.get(pk=self.photo.pk).in_trashcan)

    def test_find_things_of_a_photo_in_the_same_album_does_not_deadlock(self):
        set_photo_album_things(self.photo, ["dog"], TAG_THING_TYPE)
        self.photo.album_thing_cover_photos.clear()
        other = photo_at(self.user, NEW, "b.jpg")
        race = HeldRace()
        real_cover = album_thing.update_default_cover_photo

        def hold_then_cover(album):
            race.hold_once()
            real_cover(album)

        def find_things():
            with transaction.atomic():
                list(Photo.objects.select_for_update(no_key=True).filter(pk=other.pk))
                set_photo_album_things(other, ["dog"], TAG_THING_TYPE)

        with mock.patch.object(
            album_thing, "update_default_cover_photo", hold_then_cover
        ):
            race.run(hold=find_things, wait=self.trash)

        self.assertEqual({HOLDER, WAITER}, race.finished)
        self.assertTrue(Photo.objects.get(pk=self.photo.pk).in_trashcan)

    def test_recording_a_move_waits_for_a_rekey_instead_of_deadlocking(self):
        race = HeldRace()
        file = self.photo.main_file
        dest = os.path.join(NEW, "a.jpg")

        def rekey():
            with transaction.atomic():
                holders = file_handlers._holders(file)
                file_handlers.lock_edits_and_photos(holders)
                race.hold_once()
                return file_handlers._lock_holders(file, holders)

        def record():
            with transaction.atomic():
                files.record_new_paths(
                    Photo.objects.get(pk=self.photo.pk), {file.path: dest}, []
                )

        race.run(hold=rekey, wait=record)

        self.assertEqual({HOLDER, WAITER}, race.finished)
        self.assertTrue(race.blocked)
        self.assertEqual(dest, File.objects.get(pk=file.pk).path)
