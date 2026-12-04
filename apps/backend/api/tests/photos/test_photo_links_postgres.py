import importlib
import os
import shutil
import tempfile
from unittest.mock import patch

from django.db import connection, transaction
from django.test import TransactionTestCase, override_settings
from rest_framework.test import APIClient

from api.directory_watcher import file_handlers
from api.models import Photo
from api.tests.derived_race_threads import HeldRace
from api.tests.utils import create_test_file, create_test_photo, create_test_user

migration = importlib.import_module("api.migrations.0273_photo_link_unique_indexes")


class PhotoLinksPostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("two connections and row locks need PostgreSQL")
        self.folder = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.folder, True)
        self.owner = create_test_user(scan_directory=self.folder)
        self.friend = create_test_user()
        self.file = create_test_file(self.path("a.jpg"), self.owner, b"picture")
        self.photo = create_test_photo(owner=self.owner, main_file=self.file)
        self.photo.files.set([self.file])
        self.race = HeldRace()

    def path(self, name):
        return os.path.join(self.folder, name)

    def links(self, file):
        return Photo.files.through.objects.filter(photo=self.photo, file=file).count()

    def held(self, work):
        def run():
            with transaction.atomic():
                answer = work()
                self.race.hold_once()
            return answer

        return run

    def both_at_once(self, work):
        self.race.run(self.held(work), work)
        self.assertTrue(self.race.blocked)
        self.assertEqual({"holder", "waiter"}, self.race.finished)

    def test_a_sidecar_read_twice_at_once_is_linked_once(self):
        sidecar = create_test_file(self.path("a.xmp"), self.owner, b"<x:xmpmeta/>")

        self.both_at_once(
            lambda: file_handlers.create_new_image(self.owner, sidecar.path)
        )

        self.assertEqual(1, self.links(sidecar))

    @override_settings(FEATURE_PROCESS_EMBEDDED_MEDIA=True)
    def test_a_motion_clip_found_twice_at_once_is_linked_once(self):
        clip = create_test_file(self.path("a_motion.mp4"), self.owner, b"clip")
        for name, answer in (
            ("has_embedded_motion_video", True),
            ("extract_embedded_motion_video", clip.path),
        ):
            found = patch.object(file_handlers, name, return_value=answer)
            found.start()
            self.addCleanup(found.stop)

        self.both_at_once(
            lambda: (
                file_handlers._attach_embedded_motion_video(
                    self.owner, self.photo, self.file
                )
                is not None
            )
        )

        self.assertEqual(1, self.links(clip))
        self.assertEqual([clip], list(self.file.embedded_media.all()))

    def test_a_photo_shared_twice_at_once_is_shared_once(self):
        def share():
            client = APIClient(raise_request_exception=False)
            client.force_authenticate(user=self.owner)
            body = {
                "image_hashes": [self.photo.image_hash],
                "val_shared": True,
                "target_user_id": self.friend.pk,
            }
            response = client.post("/api/photosedit/share/", body, format="json")
            return response.status_code, response.json()["count"]

        self.both_at_once(share)

        self.assertEqual({"holder": (200, 1), "waiter": (200, 0)}, self.race.answers)
        self.assertEqual([self.friend], list(self.photo.shared_to.all()))

    def test_a_link_added_while_the_indexes_are_made_is_no_second_one(self):
        with connection.schema_editor() as editor:
            migration.drop_unique_indexes(None, editor)
        self.addCleanup(self.add_the_indexes)

        self.race.run(
            self.held(lambda: self.photo.files.add(self.file)), self.add_the_indexes
        )

        self.assertTrue(self.race.blocked)
        self.assertEqual({"holder", "waiter"}, self.race.finished)
        self.assertEqual(1, self.links(self.file))
        self.assertTrue(
            migration._is_unique(connection, "api_photo_files", {"photo_id", "file_id"})
        )

    def add_the_indexes(self):
        with connection.schema_editor(atomic=False) as editor:
            migration.add_unique_indexes(None, editor)
