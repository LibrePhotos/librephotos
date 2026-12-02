import uuid
from types import SimpleNamespace
from unittest import mock

import numpy as np
from django.db import connection, transaction
from django.test import TransactionTestCase

from api.directory_watcher import processing_jobs as pj
from api.directory_watcher.generated_content import discard_generated_content
from api.models import AlbumThing, Photo, PhotoOcr
from api.models.photo_caption import PhotoCaption
from api.search import embedding_jobs, semantic
from api.search.semantic import OPENCLIP, TAG_THING_TYPE
from api.tests.derived_race_threads import HOLDER, WAITER, HeldRace
from api.tests.scanning.test_stale_enrichment import ENGINE, OLD_TEXT, ocr_reply
from api.tests.utils import create_test_photo, create_test_user


class OcrAgainstRekeyPostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("two connections; SQLite serializes the two transactions")
        self.user = create_test_user()
        self.photo = create_test_photo(owner=self.user)
        self.new_hash = uuid.uuid4().hex

    def rekey(self, race):
        with transaction.atomic():
            fresh = Photo.objects.get(pk=self.photo.pk)
            discard_generated_content(fresh)
            Photo.objects.filter(pk=self.photo.pk).update(image_hash=self.new_hash)
            race.hold_once()

    def store_ocr(self, loaded):
        with (
            mock.patch.object(pj, "active_ocr_model", return_value=ENGINE),
            mock.patch.object(pj.sidecars, "post", return_value=ocr_reply(OLD_TEXT)),
            mock.patch.object(
                pj, "ocr_image_source", return_value=loaded.main_file.path
            ),
        ):
            pj._run_ocr_for_photo(loaded)

    def test_text_of_the_old_picture_waits_for_the_rekey_and_is_dropped(self):
        loaded = Photo.objects.select_related("main_file").get(pk=self.photo.pk)
        race = HeldRace()

        race.run(hold=lambda: self.rekey(race), wait=lambda: self.store_ocr(loaded))

        self.assertEqual({HOLDER, WAITER}, race.finished)
        self.assertTrue(race.blocked)
        self.assertFalse(PhotoOcr.objects.filter(photo=self.photo).exists())
        self.assertEqual(self.new_hash, Photo.objects.get(pk=self.photo.pk).image_hash)


class EmbeddingTagsAgainstRekeyPostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("two connections; SQLite serializes the two transactions")
        self.user = create_test_user()
        self.photo = create_test_photo(owner=self.user)
        self.new_hash = uuid.uuid4().hex

    def rekey(self):
        with transaction.atomic():
            fresh = Photo.objects.select_for_update().get(pk=self.photo.pk)
            discard_generated_content(fresh)
            Photo.objects.filter(pk=self.photo.pk).update(image_hash=self.new_hash)

    def embed(self, loaded, race):
        real_store_tags = embedding_jobs._store_tags_if_missing

        def hold_then_store_tags(photo, tags):
            race.hold_once()
            real_store_tags(photo, tags)

        with (
            mock.patch.object(
                embedding_jobs,
                "create_clip_embeddings",
                return_value=([np.array([3.0, 4.0])], [5.0], [["cat"]]),
            ),
            mock.patch.object(
                embedding_jobs, "_store_tags_if_missing", hold_then_store_tags
            ),
        ):
            embedding_jobs.store_clip_embeddings([loaded], with_tags=True)

    def test_a_rekey_waits_for_the_embedding_and_its_tags_and_drops_both(self):
        loaded = Photo.objects.select_related("thumbnail").get(pk=self.photo.pk)
        race = HeldRace()

        race.run(hold=lambda: self.embed(loaded, race), wait=self.rekey)

        self.assertEqual({HOLDER, WAITER}, race.finished)
        self.assertTrue(race.blocked)
        row = Photo.objects.get(pk=self.photo.pk)
        self.assertIsNone(row.clip_embeddings)
        caption = PhotoCaption.objects.filter(photo=self.photo).first()
        self.assertIsNone(((caption and caption.captions_json) or {}).get(OPENCLIP))
        self.assertFalse(
            AlbumThing.objects.filter(
                photos=self.photo, thing_type=TAG_THING_TYPE
            ).exists()
        )


class ThingsRunsPostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("two connections; SQLite serializes the two transactions")
        self.photo = create_test_photo(owner=create_test_user())
        PhotoCaption.objects.get_or_create(photo=self.photo)

    def find_things(self, things):
        reply = SimpleNamespace(json=lambda: {"tags": {"tags": things}})
        with (
            mock.patch.object(semantic, "feature_enabled", return_value=True),
            mock.patch.object(semantic.sidecars, "post", return_value=reply),
        ):
            semantic.generate_photo_tags(
                PhotoCaption.objects.get(photo=self.photo), force=True
            )

    def test_the_second_run_waits_and_its_things_are_the_albums(self):
        race = HeldRace()
        real_update = PhotoCaption._update_tag_album_things

        def hold_then_update(caption, result):
            race.hold_once()
            real_update(caption, result)

        with mock.patch.object(
            PhotoCaption, "_update_tag_album_things", hold_then_update
        ):
            race.run(
                hold=lambda: self.find_things(["cat"]),
                wait=lambda: self.find_things(["dog"]),
            )

        self.assertEqual({HOLDER, WAITER}, race.finished)
        self.assertTrue(race.blocked)
        caption = PhotoCaption.objects.get(photo=self.photo)
        albums = AlbumThing.objects.filter(photos=self.photo, thing_type=TAG_THING_TYPE)
        self.assertEqual(
            caption.captions_json[OPENCLIP]["tags"],
            list(albums.values_list("title", flat=True)),
        )
