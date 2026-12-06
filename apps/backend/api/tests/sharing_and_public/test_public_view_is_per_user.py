"""The public view of the day albums (``?public``) is one user's public profile.

Up to the public gallery (#434), ``/api/albums/date/list/?public=true`` (now
``/api/days/?public=true``)
without a ``username`` listed every user's public photos to anyone, whether
they had a public profile or not: a combined timeline outside the gallery's
switches (off by default, users opt in). Now the public view needs a
``username`` whose public profile (``public_sharing``) is on, else it is a
404; only the user themselves reads their own public days with it off (the
Public Links page). Everyone's public photos together are the gallery's.
"""

import datetime

from django.test import TestCase
from rest_framework.test import APIClient

from api.tests.sharing_and_public.gallery_fixtures import gallery
from api.tests.utils import (
    create_test_album_share,
    create_test_album_user,
    create_test_photo,
    create_test_user,
    every_public_switch_on,
)
from api.timeline.days import UNDATED_DAY_ID, day_id

TAKEN = datetime.datetime(2024, 7, 14, 12, 0, tzinfo=datetime.UTC)
OTHER_DAY = datetime.datetime(2023, 3, 2, 12, 0, tzinfo=datetime.UTC)


class PublicViewIsPerUserTest(TestCase):
    def setUp(self):
        # Dates shared, so each day is its own (not the one undated group).
        self.profile = create_test_user(
            public_sharing=True, public_sharing_defaults=every_public_switch_on()
        )
        self.private = create_test_user(
            public_sharing=False,
            in_public_gallery=False,
            public_sharing_defaults=every_public_switch_on(),
        )
        self.days = {
            user.username: self.public_day(user)
            for user in (self.profile, self.private)
        }
        self.anonymous = APIClient()
        self.stranger = APIClient()
        self.stranger.force_authenticate(create_test_user())

    def public_day(self, owner):
        create_test_photo(owner=owner, public=True, exif_timestamp=TAKEN)
        return day_id(TAKEN.date())

    def list_status(self, client, **params):
        return client.get("/api/days/", {"public": "true", **params})

    def day_status(self, client, day, **params):
        return client.get(f"/api/days/{day}/photos/", {"public": "true", **params})

    def test_no_combined_timeline_without_a_username_whatever_the_gallery(self):
        for stage in ("off", "members", "everyone"):
            for name, client in {
                "anonymous": self.anonymous,
                "signed in": self.stranger,
            }.items():
                with self.subTest(stage=stage, reader=name), gallery(stage):
                    self.assertEqual(self.list_status(client).status_code, 404)
                    for day in (*self.days.values(), UNDATED_DAY_ID):
                        self.assertEqual(self.day_status(client, day).status_code, 404)

    def test_a_user_without_a_public_profile_has_no_public_view(self):
        username = self.private.username
        day = self.days[username]
        for client in (self.anonymous, self.stranger):
            self.assertEqual(
                self.list_status(client, username=username).status_code, 404
            )
            self.assertEqual(
                self.day_status(client, day, username=username).status_code, 404
            )
        # Another user's username does not open this user's photos either:
        # the same date under the profile's username holds the profile's.
        response = self.day_status(self.anonymous, day, username=self.profile.username)
        self.assertEqual(response.status_code, 200)
        owners = {item["owner"]["username"] for item in response.json()["items"]}
        self.assertEqual(owners, {self.profile.username})

    def test_the_user_themselves_still_reads_their_own_public_days(self):
        me = APIClient()
        me.force_authenticate(self.private)
        response = self.list_status(me, username=self.private.username)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(len(response.json()["results"]), 1)

    def test_a_public_profile_is_open_to_everyone(self):
        username = self.profile.username
        response = self.list_status(self.anonymous, username=username)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(
            [day["id"] for day in response.json()["results"]], [self.days[username]]
        )
        self.assertEqual(
            self.day_status(
                self.anonymous, self.days[username], username=username
            ).status_code,
            200,
        )

    def test_a_deactivated_or_unknown_user_has_no_public_view(self):
        self.profile.is_active = False
        self.profile.save()
        for username in (self.profile.username, "nobody-at-all"):
            with self.subTest(username=username):
                self.assertEqual(
                    self.list_status(self.anonymous, username=username).status_code, 404
                )


class PublicViewNameCaseTest(TestCase):
    def setUp(self):
        self.anonymous = APIClient()

    def account(self, username, taken=TAKEN, **fields):
        user = create_test_user(
            username=username,
            public_sharing=True,
            public_sharing_defaults=every_public_switch_on(),
            **fields,
        )
        photo = create_test_photo(owner=user, public=True, exif_timestamp=taken)
        create_test_photo(owner=user, public=False, exif_timestamp=taken)
        return user, photo

    def days(self, username):
        response = self.anonymous.get(
            "/api/days/", {"public": "true", "username": username}
        )
        return response.status_code, response

    def photo_ids(self, username, day=None):
        response = self.anonymous.get(
            f"/api/days/{day or day_id(TAKEN.date())}/photos/",
            {"public": "true", "username": username},
        )
        self.assertEqual(response.status_code, 200, response.content)
        return {item["image_hash"] for item in response.json()["items"]}

    def test_an_account_with_capitals_opens_under_either_case(self):
        _, photo = self.account("Anna")
        for typed in ("Anna", "anna", "ANNA"):
            with self.subTest(typed=typed):
                status, response = self.days(typed)
                self.assertEqual(status, 200, response.content)
                self.assertEqual(len(response.json()["results"]), 1)
                self.assertEqual(self.photo_ids(typed), {photo.image_hash})

    def test_each_exact_name_shows_its_own_photos(self):
        upper, upper_photo = self.account("Anna")
        lower, lower_photo = self.account("anna", taken=OTHER_DAY)
        status, response = self.days("Anna")
        self.assertEqual(status, 200, response.content)
        self.assertEqual(
            [day["id"] for day in response.json()["results"]], [day_id(TAKEN.date())]
        )
        status, response = self.days("anna")
        self.assertEqual(status, 200, response.content)
        self.assertEqual(
            [day["id"] for day in response.json()["results"]],
            [day_id(OTHER_DAY.date())],
        )
        self.assertEqual(self.photo_ids("Anna"), {upper_photo.image_hash})
        self.assertEqual(
            self.photo_ids("anna", day_id(OTHER_DAY.date())), {lower_photo.image_hash}
        )

    def test_a_deactivated_account_is_skipped(self):
        upper, _ = self.account("Anna")
        _, lower_photo = self.account("anna")
        upper.is_active = False
        upper.save()
        self.assertEqual(self.photo_ids("Anna"), {lower_photo.image_hash})

    def test_only_a_deactivated_account_is_not_found(self):
        upper, _ = self.account("Anna")
        upper.is_active = False
        upper.save()
        self.assertEqual(self.days("anna")[0], 404)

    def test_an_album_link_opens_under_either_case(self):
        owner, _ = self.account("Anna")
        album = create_test_album_user(owner)
        share = create_test_album_share(album)
        for typed in ("Anna", "anna"):
            with self.subTest(typed=typed):
                response = self.anonymous.get(
                    f"/api/albums/user/{album.pk}/",
                    {"public": "true", "username": typed, "slug": share.slug},
                )
                self.assertEqual(response.status_code, 200, response.content)

    def test_an_album_link_stays_with_its_own_account(self):
        upper, _ = self.account("Anna")
        lower, _ = self.account("anna")
        album = create_test_album_user(lower)
        share = create_test_album_share(album)
        statuses = {
            typed: self.anonymous.get(
                f"/api/albums/user/{album.pk}/",
                {"public": "true", "username": typed, "slug": share.slug},
            ).status_code
            for typed in ("Anna", "anna")
        }
        self.assertEqual(statuses, {"Anna": 404, "anna": 200})

    def test_an_album_on_a_public_page_opens_under_either_case(self):
        owner, _ = self.account("Anna")
        album = create_test_album_user(owner)
        share = create_test_album_share(album)
        self.assertEqual(
            self.anonymous.get(f"/api/public/albums/s/{share.slug}/").status_code,
            200,
        )
        for typed in ("Anna", "anna"):
            with self.subTest(typed=typed):
                response = self.anonymous.get(
                    f"/api/public/albums/s/{share.slug}/", {"username": typed}
                )
                self.assertEqual(response.status_code, 200, response.content)
                self.assertEqual(
                    response.json()["results"]["owner"]["username"], "Anna"
                )

    def test_an_album_on_a_public_page_stays_with_its_own_account(self):
        upper, _ = self.account("Anna")
        self.account("anna")
        album = create_test_album_user(upper)
        share = create_test_album_share(album)
        statuses = {
            typed: self.anonymous.get(
                f"/api/public/albums/s/{share.slug}/", {"username": typed}
            ).status_code
            for typed in ("Anna", "anna")
        }
        self.assertEqual(statuses, {"Anna": 200, "anna": 404})
