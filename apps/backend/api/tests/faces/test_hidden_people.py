import datetime

from django.test import TestCase
from rest_framework.test import APIClient

from api.models import Person
from api.models.photo_caption import PhotoCaption
from api.search.term_examples import _photo_terms
from api.tests.utils import (
    create_test_face,
    create_test_person,
    create_test_person_share,
    create_test_photo,
    create_test_user,
)

HIDE_URL = "/api/persons/hidden/"


def names(response) -> list[str]:
    return [person["name"] for person in response.json()["results"]]


class HiddenPeopleTestCase(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        self.mia = create_test_person(name="Mia", cluster_owner=self.user)
        self.tom = create_test_person(name="Tom", cluster_owner=self.user)
        self.photo = create_test_photo(owner=self.user)
        create_test_face(photo=self.photo, person=self.mia)
        create_test_face(photo=self.photo, person=self.tom)

    def hide(self, people, hidden=True, client=None):
        body = {"person_ids": [person.pk for person in people], "hidden": hidden}
        return (client or self.client).post(HIDE_URL, body, format="json")

    def listed(self, query=""):
        response = self.client.get(f"/api/persons/?{query}")
        self.assertEqual(response.status_code, 200, response.content)
        return names(response)


class BulkHideTest(HiddenPeopleTestCase):
    def test_hides_and_shows_again(self):
        response = self.hide([self.mia, self.tom])

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json(), {"people": 2})
        self.assertEqual(Person.objects.filter(hidden=True).count(), 2)

        self.hide([self.mia], hidden=False)

        self.mia.refresh_from_db()
        self.tom.refresh_from_db()
        self.assertFalse(self.mia.hidden)
        self.assertTrue(self.tom.hidden)

    def test_hiding_keeps_faces_and_labels(self):
        self.hide([self.mia])

        self.assertEqual(self.photo.faces.filter(person=self.mia).count(), 1)

    def test_hiding_moves_the_sync_cursor(self):
        before = Person.objects.get(pk=self.mia.pk).last_modified

        self.hide([self.mia])

        self.assertGreater(Person.objects.get(pk=self.mia.pk).last_modified, before)

    def test_an_empty_list_is_refused(self):
        response = self.client.post(
            HIDE_URL, {"person_ids": [], "hidden": True}, format="json"
        )

        self.assertEqual(response.status_code, 400)

    def test_a_patch_hides_one_person(self):
        response = self.client.patch(
            f"/api/persons/{self.mia.pk}/", {"hidden": True}, format="json"
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(response.json()["hidden"])
        self.mia.refresh_from_db()
        self.assertTrue(self.mia.hidden)


class NotTheOwnerTest(HiddenPeopleTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.friend = create_test_user()
        self.friend_client = APIClient()
        self.friend_client.force_authenticate(user=self.friend)

    def test_another_users_people_are_ignored(self):
        response = self.hide([self.mia], client=self.friend_client)

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json(), {"people": 0})
        self.mia.refresh_from_db()
        self.assertFalse(self.mia.hidden)

    def test_a_share_recipient_cannot_hide_the_shared_person(self):
        create_test_person_share(self.mia, self.friend)

        self.hide([self.mia], client=self.friend_client)
        patched = self.friend_client.patch(
            f"/api/persons/{self.mia.pk}/", {"hidden": True}, format="json"
        )

        self.assertEqual(patched.status_code, 404)
        self.mia.refresh_from_db()
        self.assertFalse(self.mia.hidden)

    def test_an_unnamed_person_is_not_hidden(self):
        cluster = create_test_person(
            name="Unknown 1", kind=Person.KIND_CLUSTER, cluster_owner=self.user
        )

        response = self.hide([cluster])

        self.assertEqual(response.json(), {"people": 0})
        cluster.refresh_from_db()
        self.assertFalse(cluster.hidden)


class PeopleListTest(HiddenPeopleTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.hide([self.tom])

    def test_hidden_people_leave_the_list_by_default(self):
        self.assertEqual(self.listed(), ["Mia"])

    def test_the_hidden_ones_alone(self):
        self.assertEqual(self.listed("visibility=hidden"), ["Tom"])

    def test_everyone(self):
        self.assertEqual(self.listed("visibility=all"), ["Mia", "Tom"])

    def test_the_list_says_who_is_hidden(self):
        response = self.client.get("/api/persons/?visibility=all")

        hidden = {row["name"]: row["hidden"] for row in response.json()["results"]}
        self.assertEqual(hidden, {"Mia": False, "Tom": True})

    def test_an_unknown_visibility_is_refused(self):
        response = self.client.get("/api/persons/?visibility=gone")

        self.assertEqual(response.status_code, 400)

    def test_a_hidden_person_still_opens(self):
        response = self.client.get(f"/api/persons/{self.tom.pk}/")

        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(response.json()["hidden"])


class MinimumPhotosTest(HiddenPeopleTestCase):
    def setUp(self) -> None:
        super().setUp()
        second = create_test_photo(owner=self.user)
        create_test_face(photo=second, person=self.mia)
        create_test_face(photo=second, person=self.mia)
        hidden_photo = create_test_photo(owner=self.user, hidden=True)
        create_test_face(photo=hidden_photo, person=self.tom)

    def test_counts_photos_not_faces(self):
        self.assertEqual(self.listed("min_photos=2"), ["Mia"])
        self.assertEqual(self.listed("min_photos=3"), [])

    def test_one_photo_keeps_everyone_with_a_face(self):
        self.assertEqual(self.listed("min_photos=1"), ["Mia", "Tom"])

    def test_zero_is_refused(self):
        response = self.client.get("/api/persons/?min_photos=0")

        self.assertEqual(response.status_code, 400)


class SuggestionsAndRewindTest(HiddenPeopleTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.hide([self.tom])

    def test_search_examples_leave_out_hidden_people(self):
        PhotoCaption.objects.create(
            photo=self.photo, captions_json={"user_caption": "x"}
        )
        self.photo.refresh_from_db()

        self.assertEqual(_photo_terms(self.photo)["people"], ["Mia"])

    def test_rewind_leaves_out_hidden_people(self):
        self.photo.exif_timestamp = datetime.datetime(
            2026, 5, 1, 12, tzinfo=datetime.UTC
        )
        self.photo.save()

        response = self.client.get("/api/rewind/?year=2026")

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual([p["name"] for p in response.json()["people"]], ["Mia"])


class SyncFeedTest(HiddenPeopleTestCase):
    def test_the_feed_sends_hidden_people_with_their_flag(self):
        self.hide([self.tom])

        response = self.client.get("/api/sync/persons/")

        self.assertEqual(response.status_code, 200, response.content)
        rows = {row["name"]: row["hidden"] for row in response.json()["items"]}
        self.assertEqual(rows, {"Mia": False, "Tom": True})
