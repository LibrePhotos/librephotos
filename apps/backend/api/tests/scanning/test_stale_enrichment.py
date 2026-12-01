import uuid
from types import SimpleNamespace
from unittest import mock

import numpy as np
from django.test import TestCase

from api.directory_watcher import processing_jobs as pj
from api.directory_watcher.generated_content import discard_generated_content
from api.models import Photo, PhotoOcr
from api.models.photo import CategorySource
from api.models.photo_caption import PhotoCaption
from api.search import embedding_jobs
from api.search.semantic import OPENCLIP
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
            pj._run_ocr_for_photo(photo)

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
