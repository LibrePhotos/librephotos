import pyvips
from django.test import SimpleTestCase

from api.tests.stubs import load_backend_file


class OperationCacheTest(SimpleTestCase):
    def setUp(self):
        before = pyvips.cache_get_max()
        self.addCleanup(pyvips.cache_set_max, before)

    def test_the_backend_keeps_no_decoded_image_between_photos(self):
        pyvips.cache_set_max(100)

        load_backend_file("api/thumbnails/decoding.py", name="decoding_cache_test")

        self.assertEqual(0, pyvips.cache_get_max())

    def test_the_thumbnail_service_keeps_none_either(self):
        pyvips.cache_set_max(100)

        load_backend_file("service/thumbnail/main.py", name="thumbnail_cache_test")

        self.assertEqual(0, pyvips.cache_get_max())
