from datetime import timedelta

from django.core.cache import cache
from django.db import connection
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from api.models import PhotoShare, User
from api.models.user import get_deleted_user
from api.runtime import own_computer
from api.runtime.own_computer import OwnComputer
from api.tests.utils import (
    create_test_album_share,
    create_test_album_user,
    create_test_photo,
    create_test_user,
)

HERE = "localhost:8000"


class FakeDevices:
    port = 8000

    def __init__(self, is_open: bool) -> None:
        self.is_open = is_open

    def open(self) -> None:
        self.is_open = True

    def close(self) -> None:
        self.is_open = False


@override_settings(ALLOWED_HOSTS=["*"])
class ShowsSharingTest(TestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        self.addCleanup(own_computer.register, None)
        self.owner = create_test_user(is_admin=True)
        self.devices = FakeDevices(is_open=False)
        self.start(self.devices)

    def start(self, devices: FakeDevices | None) -> None:
        own_computer.register(
            OwnComputer(
                keys=None,
                other_devices=devices,
                open_window=lambda: True,
                open_password_window=lambda token: True,
                confirm_owner=lambda reason: "confirmed",
                home_address=lambda: "http://192.168.1.20:8000",
            )
        )

    def shows(self, user: User | None = None, **headers: str) -> bool:
        user = user or self.owner
        client = APIClient(HTTP_HOST=HERE)
        client.force_authenticate(user)
        answer = client.get(f"/api/user/{user.pk}/", **headers)
        self.assertEqual(200, answer.status_code, answer.content)
        return answer.json()["shows_sharing"]

    def test_hidden_while_nobody_else_can_connect_and_nothing_is_shared(self):
        self.assertFalse(self.shows())

    def test_shown_once_other_devices_can_connect_and_hidden_again_after(self):
        self.devices.open()
        self.assertTrue(self.shows())
        self.devices.close()
        self.assertFalse(self.shows())

    def test_shown_on_a_server(self):
        own_computer.register(None)
        self.assertTrue(self.shows())

    def test_shown_with_an_address_of_its_own(self):
        self.start(None)
        self.assertTrue(self.shows())

    def test_shown_to_whoever_comes_another_way(self):
        ways = {
            "another device": {"REMOTE_ADDR": "192.168.1.30"},
            "a name of its own": {"HTTP_HOST": "photos.example"},
            "a tunnel": {"HTTP_CF_CONNECTING_IP": "203.0.113.5"},
        }
        for way, headers in ways.items():
            with self.subTest(way=way):
                self.assertTrue(self.shows(**headers))

    def test_shown_to_both_once_there_is_a_second_account(self):
        second = create_test_user()
        self.assertTrue(self.shows())
        self.assertTrue(self.shows(second))

    def test_an_account_that_is_turned_off_still_counts(self):
        create_test_user(is_active=False)
        self.assertTrue(self.shows())

    def test_the_placeholder_for_deleted_accounts_does_not_count(self):
        get_deleted_user()
        self.assertFalse(self.shows())

    def test_shown_while_something_is_public(self):
        photo = create_test_photo(owner=self.owner)
        PhotoShare.objects.create(photo=photo, enabled=True)
        self.assertTrue(self.shows())

    def test_an_expired_link_can_still_be_given_a_new_date(self):
        photo = create_test_photo(owner=self.owner)
        yesterday = timezone.now() - timedelta(days=1)
        PhotoShare.objects.create(photo=photo, enabled=True, expires_at=yesterday)
        self.assertTrue(self.shows())

    def test_a_revoked_link_is_not_shared(self):
        photo = create_test_photo(owner=self.owner)
        PhotoShare.objects.create(photo=photo, enabled=False)
        self.assertFalse(self.shows())

    def test_shown_while_an_album_has_a_public_link(self):
        create_test_album_share(create_test_album_user(owner=self.owner))
        self.assertTrue(self.shows())

    def test_shown_while_a_photo_is_public(self):
        create_test_photo(owner=self.owner, public=True)
        self.assertTrue(self.shows())

    def test_shown_while_the_profile_or_the_gallery_is_public(self):
        for field in ("public_sharing", "in_public_gallery"):
            with self.subTest(field=field):
                User.objects.filter(pk=self.owner.pk).update(**{field: True})
                self.assertTrue(self.shows())
                User.objects.filter(pk=self.owner.pk).update(**{field: False})

    def test_nobody_sets_it(self):
        client = APIClient(HTTP_HOST=HERE)
        client.force_authenticate(self.owner)
        client.patch(
            f"/api/user/{self.owner.pk}/", {"shows_sharing": True}, format="json"
        )
        self.assertFalse(self.shows())

    def test_more_people_cost_no_more_queries(self):
        create_test_user()
        before = self.queries_of_the_list()
        for _ in range(3):
            create_test_user()
        self.assertEqual(before, self.queries_of_the_list())

    def queries_of_the_list(self) -> int:
        client = APIClient(HTTP_HOST=HERE)
        client.force_authenticate(self.owner)
        with CaptureQueriesContext(connection) as queries:
            client.get("/api/user/")
        return len(queries)
