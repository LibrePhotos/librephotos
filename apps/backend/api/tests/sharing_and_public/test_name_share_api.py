from unittest.mock import patch

from django.test import TestCase
from rest_framework.test import APIClient

from api.models import NameShare
from api.tests.utils import (
    create_test_name_share,
    create_test_person_group,
    create_test_user,
)
from api.views import name_shares

URL = "/api/name-shares/"


class NameShareApiTest(TestCase):
    def setUp(self) -> None:
        self.owner = create_test_user()
        self.recipient = create_test_user()
        self.group = create_test_person_group(self.owner, "Family")

    def client_of(self, user) -> APIClient:
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    def post(self, user, **body):
        return self.client_of(user).post(URL, body, format="json")

    def patch(self, user, share, **body):
        return self.client_of(user).patch(f"{URL}{share.pk}/", body, format="json")

    def test_the_owner_sees_groups_and_the_recipient_does_not(self):
        response = self.post(
            self.owner, recipient_id=self.recipient.pk, group_ids=[self.group.pk]
        )

        self.assertEqual(201, response.status_code, response.content)
        body = response.json()
        self.assertEqual(
            {"id", "owner", "recipient", "everyone", "groups", "created_at"}, set(body)
        )
        self.assertIs(False, body["everyone"])
        self.assertEqual([{"id": self.group.pk, "name": "Family"}], body["groups"])
        received = self.client_of(self.recipient).get(URL).json()["results"]
        self.assertEqual([{**body, "everyone": None, "groups": None}], received)

    def test_what_cannot_be_shared_is_refused(self):
        foreign = create_test_person_group(self.recipient)
        inactive = create_test_user(is_active=False)
        for body in (
            {"recipient_id": self.owner.pk, "everyone": True},
            {"recipient_id": 999999, "everyone": True},
            {"recipient_id": inactive.pk, "everyone": True},
            {"recipient_id": self.recipient.pk},
            {"recipient_id": self.recipient.pk, "group_ids": []},
            {"recipient_id": self.recipient.pk, "group_ids": [foreign.pk]},
            {
                "recipient_id": self.recipient.pk,
                "everyone": True,
                "group_ids": [self.group.pk],
            },
        ):
            with self.subTest(body=body):
                self.assertEqual(400, self.post(self.owner, **body).status_code)
        self.assertFalse(NameShare.objects.exists())

    def test_a_second_share_with_the_same_user_is_a_conflict(self):
        create_test_name_share(self.owner, self.recipient)

        response = self.post(self.owner, recipient_id=self.recipient.pk, everyone=True)

        self.assertEqual(409, response.status_code)
        self.assertEqual("names_already_shared", response.json()["errors"][0]["code"])
        back = self.post(self.recipient, recipient_id=self.owner.pk, everyone=True)
        self.assertEqual(201, back.status_code)

    def test_the_owner_changes_who_is_shared(self):
        share = create_test_name_share(self.owner, self.recipient)

        narrowed = self.patch(self.owner, share, group_ids=[self.group.pk]).json()
        self.assertEqual(
            (False, [{"id": self.group.pk, "name": "Family"}]),
            (narrowed["everyone"], narrowed["groups"]),
        )
        widened = self.patch(self.owner, share, everyone=True).json()
        self.assertEqual((True, []), (widened["everyone"], widened["groups"]))
        for body in ({"group_ids": []}, {"everyone": False}):
            with self.subTest(body=body):
                refused = self.patch(self.owner, share, **body)
                self.assertEqual(400, refused.status_code)
        self.assertEqual(200, self.patch(self.owner, share).status_code)
        share.refresh_from_db()
        self.assertTrue(share.everyone)

    def test_a_share_ended_meanwhile_stays_ended(self):
        share = create_test_name_share(self.owner, self.recipient)
        real = name_shares.parse_body

        def end_first(*args):
            NameShare.objects.filter(pk=share.pk).delete()
            return real(*args)

        with patch.object(name_shares, "parse_body", end_first):
            response = self.patch(self.owner, share, group_ids=[self.group.pk])

        self.assertEqual(404, response.status_code, response.content)
        self.assertFalse(NameShare.objects.exists())

    def test_only_the_owner_changes_and_either_side_ends_a_share(self):
        stranger = create_test_user()
        share = create_test_name_share(self.owner, self.recipient)

        for user in (self.recipient, stranger):
            refused = self.patch(user, share, group_ids=[])
            self.assertEqual(404, refused.status_code)
        client = self.client_of(stranger)
        self.assertEqual(404, client.delete(f"{URL}{share.pk}/").status_code)
        self.assertEqual(404, client.delete(f"{URL}abc/").status_code)
        self.assertEqual([], client.get(URL).json()["results"])
        self.assertEqual(401, APIClient().get(URL).status_code)
        for user in (self.owner, self.recipient):
            NameShare.objects.all().delete()
            share = create_test_name_share(self.owner, self.recipient)
            response = self.client_of(user).delete(f"{URL}{share.pk}/")
            self.assertEqual(204, response.status_code)
            self.assertFalse(NameShare.objects.exists())

    def test_the_accounts_of_a_share_take_it_along(self):
        for gone in ("owner", "recipient"):
            with self.subTest(gone=gone):
                users = {"owner": create_test_user(), "recipient": create_test_user()}
                group = create_test_person_group(users["owner"])
                create_test_name_share(**users, groups=[group])
                users[gone].delete()
                self.assertFalse(NameShare.objects.exists())
