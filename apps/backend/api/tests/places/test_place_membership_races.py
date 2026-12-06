from unittest.mock import patch

from django.test import TestCase

from api.models import Photo, User
from api.models.user_place import UserPlace
from api.places import membership
from api.tests.utils import create_test_photo, create_test_user, create_test_user_place

CENTRE = (48.13743, 11.57549)


class PlaceRefreshRacesTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.place = create_test_user_place(
            self.user, "Home", center=CENTRE, radius_m=150
        )
        self.photo = create_test_photo(
            owner=self.user, exif_gps_lat=10.0, exif_gps_lon=10.0
        )
        self.real_lock = membership._lock_owner

    def _linked(self) -> bool:
        return (
            UserPlace.objects.get(pk=self.place.pk)
            .photos.filter(pk=self.photo.pk)
            .exists()
        )

    def test_a_photo_moved_in_before_the_lock_ends_in_the_place(self) -> None:
        moved: list[bool] = []

        def move_then_lock(owner: User) -> None:
            if not moved:
                moved.append(True)
                Photo.objects.filter(pk=self.photo.pk).update(
                    exif_gps_lat=CENTRE[0], exif_gps_lon=CENTRE[1]
                )
                membership.refresh_photo_places([Photo.objects.get(pk=self.photo.pk)])
            self.real_lock(owner)

        with patch.object(membership, "_lock_owner", move_then_lock):
            membership.refresh_user_places(self.user)

        self.assertEqual([True], moved)
        self.assertTrue(self._linked())

    def test_every_refresh_locks_the_owner_first(self) -> None:
        order: list[str] = []
        real_places = membership._smallest_first

        def lock(owner: User) -> None:
            order.append("lock")
            self.real_lock(owner)

        def places(owner: User) -> list[UserPlace]:
            order.append("places")
            return real_places(owner)

        with (
            patch.object(membership, "_lock_owner", lock),
            patch.object(membership, "_smallest_first", places),
        ):
            membership.refresh_user_places(self.user)
            membership.refresh_user_places(self.user, [self.photo.pk])

        self.assertEqual(["lock", "places", "lock", "places"], order)
