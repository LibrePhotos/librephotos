import importlib

from constance import config as site_config
from django.db import connection
from django.test import TestCase

migration = importlib.import_module("api.migrations.0294_name_share")


class FaceModelBeforeTheUpgradeTest(TestCase):
    def test_the_vectors_there_are_get_the_model_of_the_site(self) -> None:
        self.assertEqual("buffalo_sc", migration.face_model_before_the_upgrade())

        site_config.FACE_RECOGNITION_MODEL = "buffalo_l"

        self.assertEqual("buffalo_l", migration.face_model_before_the_upgrade())

    def test_an_unreadable_setting_counts_as_the_default(self) -> None:
        site_config.FACE_RECOGNITION_MODEL = "buffalo_l"
        with connection.cursor() as cursor:
            cursor.execute(
                "UPDATE constance_constance SET value = 'x' WHERE key = %s",
                ["FACE_RECOGNITION_MODEL"],
            )

        self.assertEqual("buffalo_sc", migration.face_model_before_the_upgrade())
