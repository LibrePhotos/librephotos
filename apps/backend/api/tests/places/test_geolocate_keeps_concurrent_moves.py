from unittest.mock import patch

from django.test import TestCase

from api.geocode.photo_location import geolocate_photo
from api.metadata import edits
from api.models import Photo
from api.models.album_place import AlbumPlace
from api.models.photo import LocationSource
from api.tests.utils import create_test_photo, create_test_user

BERLIN = (52.52, 13.405)
PARIS = (48.8566, 2.3522)


def place(name: str, country: str) -> dict[str, object]:
    return {
        "_v": "1",
        "places": [name, country],
        "address": f"{name}, {country}",
        "features": [{"text": name}, {"text": country}],
    }


PLACES = {BERLIN: place("Berlin", "Germany"), PARIS: place("Paris", "France")}


def geocoder(lat: float, lon: float) -> dict[str, object]:
    return dict(PLACES[(lat, lon)])


class GeolocateKeepsConcurrentMovesTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.photo = create_test_photo(
            owner=self.user,
            exif_gps_lat=BERLIN[0],
            exif_gps_lon=BERLIN[1],
            location_source=LocationSource.FILE,
        )

    def user_moves_to_paris(self) -> None:
        with patch("api.metadata.edits.reverse_geocode", side_effect=geocoder):
            edits.set_location(Photo.objects.get(pk=self.photo.pk), *PARIS, self.user)

    def test_a_move_during_the_lookup_keeps_the_new_place(self) -> None:
        job_view = Photo.objects.get(pk=self.photo.pk)

        def lookup_while_user_moves(lat: float, lon: float) -> dict[str, object]:
            self.user_moves_to_paris()
            return geocoder(lat, lon)

        with patch(
            "api.geocode.photo_location.reverse_geocode",
            side_effect=lookup_while_user_moves,
        ):
            geolocate_photo(job_view)

        photo = Photo.objects.get(pk=self.photo.pk)
        self.assertEqual(PARIS, (photo.exif_gps_lat, photo.exif_gps_lon))
        self.assertEqual(PARIS, (photo.geocoded_lat, photo.geocoded_lon))
        self.assertEqual("Paris", photo.town)
        self.assertEqual(
            ["France", "Paris"],
            sorted(
                AlbumPlace.objects.filter(photos=photo).values_list("title", flat=True)
            ),
        )

    def test_without_a_move_the_lookup_files_the_photo(self) -> None:
        with patch("api.geocode.photo_location.reverse_geocode", side_effect=geocoder):
            geolocate_photo(Photo.objects.get(pk=self.photo.pk))

        photo = Photo.objects.get(pk=self.photo.pk)
        self.assertEqual("Berlin", photo.town)
        self.assertEqual(BERLIN, (photo.geocoded_lat, photo.geocoded_lon))
