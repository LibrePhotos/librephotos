from django.test import TestCase
from rest_framework.test import APIClient

from api.models.album_user_share import AlbumUserShare
from api.models.photo_share import PhotoShare
from api.tests.utils import (
    api_error,
    create_test_album_user,
    create_test_photo,
    create_test_user,
)


class PhotoLinkOnlyIfOpenTest(TestCase):
    def setUp(self):
        self.owner = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.owner)
        self.photo = create_test_photo(owner=self.owner)

    def share(self, **body):
        return self.client.post(
            "/api/photo/share/",
            {"photo_id": str(self.photo.id), **body},
            format="json",
        )

    def test_an_expiry_for_a_link_revoked_elsewhere_keeps_it_revoked(self):
        self.share(action="enable")
        self.share(action="disable")

        response = self.share(
            action="enable", expires_at="2031-01-01T00:00:00Z", only_if_open=True
        )

        self.assertEqual(response.status_code, 409)
        self.assertEqual(api_error(response)["code"], "link_closed")
        share = PhotoShare.objects.get(photo=self.photo)
        self.assertFalse(share.enabled)
        self.assertIsNone(share.slug)

    def test_a_replace_of_a_photo_never_shared_makes_no_link(self):
        response = self.share(action="rotate", only_if_open=True)

        self.assertEqual(response.status_code, 409)
        self.assertFalse(PhotoShare.objects.filter(photo=self.photo).exists())

    def test_an_open_link_is_changed(self):
        slug = self.share(action="enable").json()["share"]["url"]

        expiry = self.share(
            action="enable", expires_at="2031-01-01T00:00:00Z", only_if_open=True
        )
        replaced = self.share(action="rotate", only_if_open=True)

        self.assertEqual(expiry.status_code, 200)
        self.assertEqual(replaced.status_code, 200)
        self.assertNotEqual(replaced.json()["share"]["url"], slug)

    def test_without_the_field_a_revoked_link_opens_again(self):
        self.share(action="enable")
        self.share(action="disable")

        response = self.share(action="enable", expires_at="2031-01-01T00:00:00Z")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(PhotoShare.objects.get(photo=self.photo).enabled)


class AlbumLinkOnlyIfOpenTest(TestCase):
    def setUp(self):
        self.owner = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.owner)
        self.album = create_test_album_user(owner=self.owner)

    def publish(self, **body):
        return self.client.post(
            "/api/useralbum/makepublic/",
            {"album_id": self.album.id, **body},
            format="json",
        )

    def test_a_new_address_for_a_link_revoked_elsewhere_keeps_it_revoked(self):
        self.publish(val_public=True)
        self.publish(val_public=False)

        response = self.publish(val_public=True, slug="summer", only_if_open=True)

        self.assertEqual(response.status_code, 409)
        self.assertEqual(api_error(response)["code"], "link_closed")
        share = AlbumUserShare.objects.get(album=self.album)
        self.assertFalse(share.enabled)
        self.assertIsNone(share.slug)

    def test_an_album_never_published_stays_private(self):
        response = self.publish(
            val_public=True, expires_at="2031-01-01T00:00:00Z", only_if_open=True
        )

        self.assertEqual(response.status_code, 409)
        self.assertFalse(AlbumUserShare.objects.filter(album=self.album).exists())

    def test_a_public_album_takes_the_change(self):
        self.publish(val_public=True)

        response = self.publish(val_public=True, slug="summer", only_if_open=True)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(AlbumUserShare.objects.get(album=self.album).slug, "summer")
