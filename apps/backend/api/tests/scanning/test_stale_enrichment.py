import uuid
from types import SimpleNamespace
from unittest import mock

import numpy as np
import requests
from django.test import TestCase

from api.classification import captioning
from api.directory_watcher import processing_jobs as pj
from api.directory_watcher.generated_content import discard_generated_content
from api.models import AlbumThing, Photo, PhotoOcr
from api.models.photo import CategorySource
from api.models.photo_caption import PhotoCaption
from api.search import embedding_jobs, semantic
from api.search.semantic import OPENCLIP, TAG_THING_TYPE
from api.tests.utils import create_test_photo, create_test_photo_ocr, create_test_user

ENGINE = "rapidocr"
OLD_TEXT = "TEXT OF THE OLD PICTURE"


def ocr_reply(text):
    return SimpleNamespace(
        json=lambda: {
            "text": text,
            "blocks": [],
            "image_width": 10,
            "image_height": 10,
            "text_area_fraction": 0.3,
        }
    )


def replace_picture(photo):
    fresh = Photo.objects.get(pk=photo.pk)
    discard_generated_content(fresh)
    Photo.objects.filter(pk=photo.pk).update(image_hash=uuid.uuid4().hex)


def user_sets_category(photo, **flags):
    Photo.objects.filter(pk=photo.pk).update(
        category_source=CategorySource.USER, **flags
    )


class OcrAgainstReplacedPictureTest(TestCase):
    def setUp(self):
        self.user = create_test_user()

    def run_ocr(self, photo, during_call, text=OLD_TEXT):
        def post(*args, **kwargs):
            during_call()
            return ocr_reply(text)

        with (
            mock.patch.object(pj, "active_ocr_model", return_value=ENGINE),
            mock.patch.object(pj.sidecars, "post", side_effect=post),
            mock.patch.object(
                pj, "ocr_image_source", return_value=photo.main_file.path
            ),
        ):
            pj._run_ocr_for_photo(photo, uuid.uuid4())

    def test_text_read_from_a_replaced_picture_is_not_stored(self):
        photo = create_test_photo(owner=self.user)
        create_test_photo_ocr(photo, text="old", engine=ENGINE)
        loaded = Photo.objects.get(pk=photo.pk)

        self.run_ocr(loaded, lambda: replace_picture(photo))

        self.assertFalse(PhotoOcr.objects.filter(photo=photo).exists())
        self.assertTrue(
            pj.photos_needing_ocr(self.user, ENGINE).filter(pk=photo.pk).exists()
        )

    def test_text_of_the_unchanged_picture_is_stored(self):
        photo = create_test_photo(owner=self.user)

        self.run_ocr(Photo.objects.get(pk=photo.pk), lambda: None, "NEW TEXT")

        self.assertEqual("NEW TEXT", PhotoOcr.objects.get(photo=photo).text)

    def test_a_category_the_user_set_during_the_call_is_kept(self):
        photo = create_test_photo(owner=self.user)
        loaded = Photo.objects.get(pk=photo.pk)

        with mock.patch.object(pj, "classify_document", return_value=True):
            self.run_ocr(
                loaded,
                lambda: user_sets_category(
                    photo, is_screenshot=True, is_document=False
                ),
                "INVOICE 2026 TOTAL",
            )

        row = Photo.objects.get(pk=photo.pk)
        self.assertEqual(CategorySource.USER, row.category_source)
        self.assertFalse(row.is_document)
        self.assertTrue(row.is_screenshot)


class ClassifyMediaAgainstUserCategoryTest(TestCase):
    def setUp(self):
        self.user = create_test_user()

    def test_a_category_the_user_set_during_the_job_is_kept(self):
        photo = create_test_photo(owner=self.user, is_screenshot=True)
        real_classify = pj.detect_document

        def user_corrects_then_detect(listed):
            user_sets_category(photo, is_screenshot=True, is_document=False)
            return real_classify(listed)

        with (
            mock.patch("api.classification.screenshots.classify", return_value=False),
            mock.patch.object(
                pj, "detect_document", side_effect=user_corrects_then_detect
            ),
        ):
            pj.classify_media(self.user, uuid.uuid4())

        row = Photo.objects.get(pk=photo.pk)
        self.assertEqual(CategorySource.USER, row.category_source)
        self.assertTrue(row.is_screenshot)

    def test_photos_the_user_did_not_set_get_the_detected_flags(self):
        photo = create_test_photo(owner=self.user, is_screenshot=True)

        with mock.patch("api.classification.screenshots.classify", return_value=False):
            pj.classify_media(self.user, uuid.uuid4())

        self.assertFalse(Photo.objects.get(pk=photo.pk).is_screenshot)


class EmbeddingAgainstReplacedPictureTest(TestCase):
    def setUp(self):
        self.user = create_test_user()

    def embed(self, photo, during_call):
        def create(paths, with_tags=False):
            during_call()
            return [np.array([3.0, 4.0])], [5.0], [["cat"]]

        with mock.patch.object(
            embedding_jobs, "create_clip_embeddings", side_effect=create
        ):
            return embedding_jobs.store_clip_embeddings([photo], with_tags=True)

    def test_an_embedding_of_a_replaced_picture_is_not_stored(self):
        photo = create_test_photo(owner=self.user)
        loaded = Photo.objects.select_related("thumbnail").get(pk=photo.pk)

        self.embed(loaded, lambda: replace_picture(photo))

        row = Photo.objects.get(pk=photo.pk)
        self.assertIsNone(row.clip_embeddings)
        self.assertIsNone(row.clip_embeddings_model)
        caption = PhotoCaption.objects.filter(photo=photo).first()
        self.assertIsNone(((caption and caption.captions_json) or {}).get(OPENCLIP))
        self.assertTrue(
            Photo.objects.filter(
                embedding_jobs.needs_search_embedding(), pk=photo.pk
            ).exists()
        )

    def test_an_embedding_of_the_unchanged_picture_is_stored(self):
        photo = create_test_photo(owner=self.user)
        loaded = Photo.objects.select_related("thumbnail").get(pk=photo.pk)

        self.embed(loaded, lambda: None)

        row = Photo.objects.get(pk=photo.pk)
        self.assertEqual([3.0, 4.0], row.clip_embeddings)
        self.assertEqual(OPENCLIP, row.clip_embeddings_model)


class OcrAgainstModelSwitchTest(TestCase):
    def setUp(self):
        self.photo = create_test_photo(owner=create_test_user())
        self.selected = "ppocrv6_small"

    def read(self, during_call=lambda: None, response=None):
        def post(service, path, json, timeout):
            self.sent = json
            during_call()
            if isinstance(response, Exception):
                raise response
            return ocr_reply(f"read by {json['model']}")

        with (
            mock.patch.object(
                pj, "active_ocr_model", side_effect=lambda: self.selected
            ),
            mock.patch.object(pj.sidecars, "post", side_effect=post),
            mock.patch.object(pj, "ocr_image_source", return_value="photo.jpg"),
        ):
            pj.generate_ocr_job(self.photo.pk, str(uuid.uuid4()))

    def select(self, model):
        self.selected = model

    def stored(self):
        row = PhotoOcr.objects.filter(photo=self.photo).first()
        return None if row is None else (row.engine, row.text)

    def test_the_service_is_asked_for_the_selected_model(self):
        self.select("ppocrv6_medium")
        self.read()
        self.assertEqual("ppocrv6_medium", self.sent["model"])
        self.assertEqual(("ppocrv6_medium", "read by ppocrv6_medium"), self.stored())

    def test_a_late_answer_does_not_replace_the_new_models_text(self):
        def switch_and_read():
            self.select("ppocrv6_medium")
            self.read()

        self.read(switch_and_read)

        self.assertEqual(("ppocrv6_medium", "read by ppocrv6_medium"), self.stored())

    def test_no_text_is_stored_once_text_recognition_is_off(self):
        self.read(lambda: self.select(None))
        self.assertIsNone(self.stored())

    def test_a_model_not_downloaded_yet_costs_the_photo_no_attempt(self):
        answer = requests.Response()
        answer.status_code = 424
        answer._content = b'{"error": "not downloaded yet"}'

        self.read(response=requests.HTTPError(response=answer))

        self.assertEqual(0, Photo.objects.get(pk=self.photo.pk).ocr_failures)


class CaptionAgainstReplacedPictureTest(TestCase):
    def setUp(self):
        self.photo = create_test_photo(owner=create_test_user())

    def caption(self, during_call):
        def generate(image_path, prompt=None):
            during_call()
            return "a dog on a beach"

        row, _ = PhotoCaption.objects.get_or_create(photo=self.photo)
        with mock.patch.object(captioning, "generate_caption", side_effect=generate):
            return captioning.caption_photo(row)

    def captions(self):
        return PhotoCaption.objects.get(photo=self.photo).captions_json or {}

    def test_the_caption_of_a_replaced_picture_is_not_stored(self):
        self.assertIsNone(self.caption(lambda: replace_picture(self.photo)))

        self.assertNotIn("im2txt", self.captions())
        needing = Photo.objects.filter(pj.needs_caption(), pk=self.photo.pk)
        self.assertTrue(needing.exists())

    def test_the_caption_of_the_same_picture_is_stored_beside_the_users(self):
        def user_types():
            row = PhotoCaption.objects.get(photo=self.photo)
            row.apply_user_caption("our summer")

        self.assertEqual("a dog on a beach", self.caption(user_types))

        self.assertEqual("a dog on a beach", self.captions()["im2txt"])
        self.assertEqual("our summer", self.captions()["user_caption"])

    def test_the_caption_button_reports_that_nothing_was_stored(self):
        row, _ = PhotoCaption.objects.get_or_create(photo=self.photo)
        with (
            mock.patch.object(captioning, "captioning_available", return_value=True),
            mock.patch.object(captioning, "caption_photo", return_value=None),
        ):
            self.assertFalse(captioning.generate_photo_caption(row))


class ThingsAgainstReplacedPictureTest(TestCase):
    def setUp(self):
        self.photo = create_test_photo(owner=create_test_user())

    def find_things(self, during_call):
        def post(*args, **kwargs):
            during_call()
            body = {"tags": {"tags": ["dog"], "embedding": [3.0, 4.0]}}
            return SimpleNamespace(json=lambda: body)

        row, _ = PhotoCaption.objects.get_or_create(photo=self.photo)
        with (
            mock.patch.object(semantic, "feature_enabled", return_value=True),
            mock.patch.object(semantic.sidecars, "post", side_effect=post),
        ):
            semantic.generate_photo_tags(row)

    def things(self):
        albums = AlbumThing.objects.filter(photos=self.photo, thing_type=TAG_THING_TYPE)
        return list(albums.values_list("title", flat=True))

    def test_the_things_of_a_replaced_picture_are_not_stored(self):
        self.find_things(lambda: replace_picture(self.photo))

        self.assertEqual([], self.things())
        row = Photo.objects.get(pk=self.photo.pk)
        self.assertIsNone(row.clip_embeddings)
        needing = Photo.objects.filter(pj.needs_things(), pk=self.photo.pk)
        self.assertTrue(needing.exists())

    def test_the_things_of_the_same_picture_are_stored(self):
        self.find_things(lambda: None)

        self.assertEqual(["dog"], self.things())
        self.assertEqual(
            [3.0, 4.0], Photo.objects.get(pk=self.photo.pk).clip_embeddings
        )
