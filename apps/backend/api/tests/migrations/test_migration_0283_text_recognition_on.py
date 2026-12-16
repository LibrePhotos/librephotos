from importlib import import_module

from constance import config as site_config
from constance.codecs import dumps
from django.apps import apps
from django.test import TestCase

from api.tests.utils import create_test_photo, create_test_photo_ocr, create_test_user

migration = import_module("api.migrations.0283_text_recognition_on")


class TextRecognitionOnMigrationTest(TestCase):
    def test_a_server_that_never_used_it_gets_it(self) -> None:
        for off in ("None", "none"):
            with self.subTest(stored=off):
                site_config.OCR_MODEL = off

                migration.turn_on_where_never_used(apps, None)

                self.assertEqual("ppocrv6_small", site_config.OCR_MODEL)

    def test_a_server_that_turned_it_off_again_keeps_it_off(self) -> None:
        create_test_photo_ocr(create_test_photo(owner=create_test_user()))
        site_config.OCR_MODEL = "none"

        migration.turn_on_where_never_used(apps, None)

        self.assertEqual("none", site_config.OCR_MODEL)

    def test_an_old_process_cannot_store_its_default_again(self) -> None:
        create_test_user()
        stored = apps.get_model("constance", "Constance").objects
        stored.filter(key="OCR_MODEL").delete()

        migration.turn_on_where_never_used(apps, None)

        self.assertEqual(
            dumps("ppocrv6_small"), stored.get(key="OCR_MODEL").value
        )

    def test_another_model_stays(self) -> None:
        site_config.OCR_MODEL = "ppocrv6_medium"

        migration.turn_on_where_never_used(apps, None)

        self.assertEqual("ppocrv6_medium", site_config.OCR_MODEL)
