from collections.abc import Callable
from unittest.mock import patch

from django.db import connection
from django.test import TransactionTestCase

from api.faces.labels import recreate_search_captions
from api.geocode import photo_location
from api.metadata import edits
from api.models.photo import Photo
from api.models.photo_caption import PhotoCaption
from api.models.photo_search import PhotoSearch
from api.tests.derived_race_threads import HeldRace
from api.tests.utils import create_test_photo, create_test_user

PLACE = {
    "features": [{"text": "Zürich", "center": [8.54, 47.37]}],
    "address": "Zürich, Schweiz",
}


class SearchRebuildLockPostgresTest(TransactionTestCase):
    def setUp(self) -> None:
        if connection.vendor != "postgresql":
            self.skipTest("two connections and row locks need PostgreSQL")
        self.user = create_test_user()
        self.photo = create_test_photo(
            owner=self.user, exif_gps_lat=47.37, exif_gps_lon=8.54
        )
        PhotoCaption.objects.get_or_create(photo=self.photo)
        PhotoSearch.objects.get_or_create(photo=self.photo)
        self.race = HeldRace()
        real_rebuild = PhotoSearch.recreate_search_captions

        def rebuild_then_hold(search: PhotoSearch) -> None:
            real_rebuild(search)
            self.race.hold_once()

        held = patch.object(PhotoSearch, "recreate_search_captions", rebuild_then_hold)
        held.start()
        self.addCleanup(held.stop)

    def write_caption(self) -> None:
        caption = PhotoCaption.objects.get(photo=self.photo)
        caption.set_captions({"user_caption": "río bridge"})

    def waits_for_the_caption(self, wait: Callable[[], object]) -> PhotoSearch:
        self.race.run(self.write_caption, wait)
        self.assertTrue(self.race.blocked)
        self.assertEqual({"holder", "waiter"}, self.race.finished)
        search = PhotoSearch.objects.get(photo=self.photo)
        self.assertIn("río bridge", search.search_captions)
        self.assertIn("rio bridge", search.search_folded)
        return search

    def test_a_face_rebuild_waits_for_a_caption_write(self) -> None:
        loaded = Photo.objects.select_related("caption_instance").get(pk=self.photo.pk)

        self.waits_for_the_caption(lambda: recreate_search_captions([loaded]))

    def test_a_geocoded_place_waits_for_a_caption_write(self) -> None:
        loaded = Photo.objects.get(pk=self.photo.pk)

        with patch.object(photo_location, "reverse_geocode", return_value=dict(PLACE)):
            search = self.waits_for_the_caption(
                lambda: photo_location.geolocate_photo(loaded)
            )

        self.assertEqual("Zürich, Schweiz", search.search_location)
        self.assertIn("zurich", search.search_folded)

    def test_a_location_edit_waits_for_a_caption_write(self) -> None:
        loaded = Photo.objects.get(pk=self.photo.pk)

        with patch.object(edits, "reverse_geocode", return_value=dict(PLACE)):
            search = self.waits_for_the_caption(
                lambda: edits.set_location(loaded, 47.37, 8.54, self.user)
            )

        self.assertEqual("Zürich, Schweiz", search.search_location)
        self.assertIn("zurich", search.search_folded)
