from django.test import TestCase
from rest_framework.test import APIClient

from api.models import Photo
from api.models.photo import trash_photos
from api.tests.utils import create_test_album_user, create_test_photo, create_test_user


def client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


class AlbumCardCoverTest(TestCase):
    def setUp(self):
        self.owner = create_test_user()
        self.member = create_test_user()
        self.first = create_test_photo(owner=self.owner)
        self.cover = create_test_photo(owner=self.owner)
        self.shown, self.picked = sorted([self.first, self.cover], key=lambda p: p.pk)
        self.album = create_test_album_user(owner=self.owner)
        self.album.photos.add(self.shown, self.picked)
        self.album.shared_to.add(self.member)
        self.assertEqual(self.pick(self.picked).status_code, 200)

    def pick(self, photo, **body):
        return client_for(self.owner).patch(
            f"/api/albums/user/edit/{self.album.id}/",
            {"cover_photo": str(photo.pk), **body},
            format="json",
        )

    def card_cover(self, user, url):
        response = client_for(user).get(url)
        self.assertEqual(response.status_code, 200, response.content)
        data = response.json()
        rows = data["results"] if isinstance(data, dict) else data
        [card] = [row for row in rows if row["id"] == self.album.id]
        return card["cover_photo"]

    def covers(self):
        return {
            "member": self.card_cover(self.member, "/api/albums/user/shared/tome/"),
            "owner": self.card_cover(self.owner, "/api/albums/user/list/"),
        }

    def test_the_picked_cover_shows_while_the_album_shows_it(self):
        for who, cover in self.covers().items():
            with self.subTest(who=who):
                self.assertEqual(cover["image_hash"], self.picked.image_hash)

    def test_a_hidden_trashed_or_removed_cover_falls_back(self):
        for change in ("hidden", "trashed", "taken out"):
            with self.subTest(change=change):
                picked = create_test_photo(owner=self.owner)
                self.album.photos.add(picked)
                self.assertEqual(self.pick(picked).status_code, 200)
                if change == "hidden":
                    Photo.objects.filter(pk=picked.pk).update(hidden=True)
                elif change == "trashed":
                    trash_photos(Photo.objects.filter(pk=picked.pk))
                else:
                    self.album.photos.remove(picked)
                for who, cover in self.covers().items():
                    self.assertNotEqual(cover["image_hash"], picked.image_hash, who)
                    self.assertFalse(cover["hidden"], who)

    def test_a_cover_the_album_does_not_show_is_refused(self):
        outside = create_test_photo(owner=self.owner)
        hidden = create_test_photo(owner=self.owner, hidden=True)
        self.album.photos.add(hidden)
        for photo in (outside, hidden):
            with self.subTest(photo=photo.pk):
                response = self.pick(photo)
                self.assertEqual(response.status_code, 400, response.content)
        response = self.pick(self.shown, removedPhotos=[self.shown.image_hash])
        self.assertEqual(response.status_code, 400, response.content)
        self.album.refresh_from_db()
        self.assertEqual(self.album.cover_photo_id, self.picked.pk)
        self.assertTrue(self.album.photos.filter(pk=self.shown.pk).exists())

    def test_a_photo_added_with_the_cover_may_be_the_cover(self):
        added = create_test_photo(owner=self.owner)
        response = self.pick(added, photos=[str(added.pk)])
        self.assertEqual(response.status_code, 200, response.content)
        self.album.refresh_from_db()
        self.assertEqual(self.album.cover_photo_id, added.pk)
