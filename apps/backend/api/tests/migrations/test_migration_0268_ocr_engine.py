from importlib import import_module

from django.apps import apps
from django.test import TestCase

from api.models import Photo, PhotoOcr
from api.tests.utils import create_test_photo, create_test_photo_ocr, create_test_user

migration = import_module("api.migrations.0268_ocr_text_of_the_small_model")


class OcrEngineMigrationTest(TestCase):
    def setUp(self):
        self.user = create_test_user()

    def read_by(self, engine):
        photo = create_test_photo(owner=self.user)
        create_test_photo_ocr(photo, engine=engine)
        return photo

    def test_text_is_named_after_the_model_that_read_it(self):
        photos = {
            engine: self.read_by(engine)
            for engine in ("ppocrv6_tiny", "ppocrv6_small", "ppocrv6_medium", "other")
        }

        migration.name_the_model_that_read_the_text(apps, None)

        engines = {
            name: PhotoOcr.objects.get(photo=photo).engine
            for name, photo in photos.items()
        }
        self.assertEqual(
            {
                "ppocrv6_tiny": "ppocrv6_small",
                "ppocrv6_small": "ppocrv6_small",
                "ppocrv6_medium": "ppocrv6_small",
                "other": "other",
            },
            engines,
        )

    def test_photos_given_up_on_are_tried_again(self):
        photo = create_test_photo(owner=self.user)
        Photo.objects.filter(pk=photo.pk).update(ocr_failures=3)

        migration.try_failed_photos_again(apps, None)

        self.assertEqual(0, Photo.objects.get(pk=photo.pk).ocr_failures)
