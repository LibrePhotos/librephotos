from django.test import TestCase
from rest_framework.test import APIClient

from api.models import AlbumRole, AlbumUser, AlbumUserMember, AlbumUserPhoto, Photo
from api.tests.utils import create_test_album_user, create_test_photo, create_test_user

MERGE_URL = "/api/albums/user/merge/"
BULK_DELETE_URL = "/api/albums/user/bulk-delete/"


def client_for(user) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


class UserAlbumBulkActionsTest(TestCase):
    def setUp(self) -> None:
        self.owner = create_test_user()
        self.other = create_test_user()
        self.member = create_test_user()
        self.client = client_for(self.owner)

    def test_merge_moves_photos_and_members_and_deletes_sources(self) -> None:
        target = create_test_album_user(owner=self.owner, title="Target")
        first = create_test_album_user(owner=self.owner, title="First")
        second = create_test_album_user(owner=self.owner, title="Second")
        shared_photo = create_test_photo(owner=self.owner)
        first_photo = create_test_photo(owner=self.owner)
        second_photo = create_test_photo(owner=self.owner)
        contributed_photo = create_test_photo(owner=self.member)
        target.photos.add(shared_photo)
        first.photos.add(shared_photo, first_photo)
        second.photos.add(second_photo)
        first.shared_to.add(
            self.member, through_defaults={"role": AlbumRole.CONTRIBUTOR}
        )
        second.shared_to.add(self.other, through_defaults={"role": AlbumRole.VIEWER})
        first.photos.add(contributed_photo, through_defaults={"added_by": self.member})

        response = self.client.post(
            MERGE_URL,
            {
                "target_album_id": target.pk,
                "source_album_ids": [first.pk, second.pk],
            },
            format="json",
        )

        self.assertEqual(200, response.status_code, response.content)
        self.assertEqual(
            {"merged": 2, "photos_moved": 3, "members_moved": 2}, response.json()
        )
        self.assertFalse(
            AlbumUser.objects.filter(pk__in=[first.pk, second.pk]).exists()
        )
        self.assertEqual(
            {shared_photo.pk, first_photo.pk, second_photo.pk, contributed_photo.pk},
            set(target.photos.values_list("pk", flat=True)),
        )
        self.assertEqual(
            1,
            AlbumUserPhoto.objects.filter(albumuser=target, photo=shared_photo).count(),
        )
        contributed = AlbumUserPhoto.objects.get(
            albumuser=target, photo=contributed_photo
        )
        self.assertEqual(self.member.pk, contributed.added_by_id)
        roles = dict(
            AlbumUserMember.objects.filter(albumuser=target).values_list(
                "user_id", "role"
            )
        )
        self.assertEqual(
            {self.member.pk: AlbumRole.CONTRIBUTOR, self.other.pk: AlbumRole.VIEWER},
            roles,
        )
        self.assertTrue(
            Photo.objects.filter(pk__in=[first_photo.pk, second_photo.pk]).exists()
        )

    def test_merge_upgrades_an_existing_member_to_contributor(self) -> None:
        target = create_test_album_user(owner=self.owner, title="Target")
        source = create_test_album_user(owner=self.owner, title="Source")
        target.shared_to.add(self.member, through_defaults={"role": AlbumRole.VIEWER})
        source.shared_to.add(
            self.member, through_defaults={"role": AlbumRole.CONTRIBUTOR}
        )

        response = self.client.post(
            MERGE_URL,
            {"target_album_id": target.pk, "source_album_ids": [source.pk]},
            format="json",
        )

        self.assertEqual(200, response.status_code, response.content)
        self.assertEqual(1, response.json()["members_moved"])
        membership = AlbumUserMember.objects.get(albumuser=target, user=self.member)
        self.assertEqual(AlbumRole.CONTRIBUTOR, membership.role)

    def test_merge_refuses_self_duplicates_locked_target_and_foreign_albums(
        self,
    ) -> None:
        target = create_test_album_user(owner=self.owner, title="Target")
        source = create_test_album_user(owner=self.owner, title="Source")
        foreign = create_test_album_user(owner=self.other, title="Foreign")
        cases = [
            ({"target_album_id": target.pk, "source_album_ids": [target.pk]}, 400),
            (
                {
                    "target_album_id": target.pk,
                    "source_album_ids": [source.pk, source.pk],
                },
                400,
            ),
            ({"target_album_id": foreign.pk, "source_album_ids": [source.pk]}, 404),
            ({"target_album_id": target.pk, "source_album_ids": [foreign.pk]}, 404),
        ]
        for body, expected in cases:
            with self.subTest(body=body):
                response = self.client.post(MERGE_URL, body, format="json")
                self.assertEqual(expected, response.status_code, response.content)

        target.locked = True
        target.save(update_fields=["locked"])
        response = self.client.post(
            MERGE_URL,
            {"target_album_id": target.pk, "source_album_ids": [source.pk]},
            format="json",
        )
        self.assertEqual(400, response.status_code, response.content)
        self.assertTrue(AlbumUser.objects.filter(pk=source.pk).exists())

    def test_merge_is_atomic_when_any_source_is_not_owned(self) -> None:
        target = create_test_album_user(owner=self.owner, title="Target")
        source = create_test_album_user(owner=self.owner, title="Source")
        foreign = create_test_album_user(owner=self.other, title="Foreign")
        photo = create_test_photo(owner=self.owner)
        source.photos.add(photo)

        response = self.client.post(
            MERGE_URL,
            {
                "target_album_id": target.pk,
                "source_album_ids": [source.pk, foreign.pk],
            },
            format="json",
        )

        self.assertEqual(404, response.status_code, response.content)
        self.assertTrue(AlbumUser.objects.filter(pk=source.pk).exists())
        self.assertEqual(0, target.photos.count())

    def test_bulk_delete_deletes_only_owned_albums_atomically(self) -> None:
        first = create_test_album_user(owner=self.owner, title="First")
        second = create_test_album_user(owner=self.owner, title="Second")
        photo = create_test_photo(owner=self.owner)
        first.photos.add(photo)

        response = self.client.post(
            BULK_DELETE_URL, {"album_ids": [first.pk, second.pk]}, format="json"
        )

        self.assertEqual(200, response.status_code, response.content)
        self.assertEqual({"deleted": 2}, response.json())
        self.assertFalse(
            AlbumUser.objects.filter(pk__in=[first.pk, second.pk]).exists()
        )
        self.assertTrue(Photo.objects.filter(pk=photo.pk).exists())

    def test_bulk_delete_refuses_foreign_duplicate_and_missing_albums(self) -> None:
        mine = create_test_album_user(owner=self.owner, title="Mine")
        foreign = create_test_album_user(owner=self.other, title="Foreign")
        cases = [
            {"album_ids": [mine.pk, foreign.pk]},
            {"album_ids": [mine.pk, mine.pk]},
            {"album_ids": [mine.pk, 999999]},
            {"album_ids": []},
        ]
        for body in cases:
            with self.subTest(body=body):
                response = self.client.post(BULK_DELETE_URL, body, format="json")
                self.assertIn(response.status_code, {400, 404}, response.content)
                self.assertTrue(AlbumUser.objects.filter(pk=mine.pk).exists())
                self.assertTrue(AlbumUser.objects.filter(pk=foreign.pk).exists())

    def test_recipients_cannot_merge_or_delete_an_album_shared_with_them(self) -> None:
        target = create_test_album_user(owner=self.other, title="Target")
        source = create_test_album_user(owner=self.other, title="Source")
        target.shared_to.add(self.owner)
        source.shared_to.add(self.owner)

        merge = self.client.post(
            MERGE_URL,
            {"target_album_id": target.pk, "source_album_ids": [source.pk]},
            format="json",
        )
        delete = self.client.post(
            BULK_DELETE_URL, {"album_ids": [target.pk, source.pk]}, format="json"
        )

        self.assertEqual(404, merge.status_code, merge.content)
        self.assertEqual(404, delete.status_code, delete.content)
        self.assertTrue(
            AlbumUser.objects.filter(pk__in=[target.pk, source.pk]).exists()
        )

    def test_anonymous_callers_are_refused(self) -> None:
        self.assertEqual(
            401, APIClient().post(MERGE_URL, {}, format="json").status_code
        )
        self.assertEqual(
            401, APIClient().post(BULK_DELETE_URL, {}, format="json").status_code
        )

    def test_merge_leaves_out_a_link_that_does_not_vouch_in_its_album(self) -> None:
        target = create_test_album_user(owner=self.owner, title="Target")
        source = create_test_album_user(owner=self.owner, title="Source")
        target.shared_to.add(
            self.member, through_defaults={"role": AlbumRole.CONTRIBUTOR}
        )
        source.shared_to.add(self.member, through_defaults={"role": AlbumRole.VIEWER})
        left_behind = create_test_photo(owner=self.member)
        source.photos.add(left_behind, through_defaults={"added_by": self.member})

        response = self.client.post(
            MERGE_URL,
            {"target_album_id": target.pk, "source_album_ids": [source.pk]},
            format="json",
        )

        self.assertEqual(200, response.status_code, response.content)
        self.assertEqual(0, response.json()["photos_moved"])
        self.assertFalse(target.photos.filter(pk=left_behind.pk).exists())

    def test_merge_upgrade_takes_out_links_the_viewer_left_in_the_target(
        self,
    ) -> None:
        target = create_test_album_user(owner=self.owner, title="Target")
        source = create_test_album_user(owner=self.owner, title="Source")
        target.shared_to.add(self.member, through_defaults={"role": AlbumRole.VIEWER})
        source.shared_to.add(
            self.member, through_defaults={"role": AlbumRole.CONTRIBUTOR}
        )
        left_behind = create_test_photo(owner=self.member)
        contributed = create_test_photo(owner=self.member)
        target.photos.add(left_behind, through_defaults={"added_by": self.member})
        source.photos.add(contributed, through_defaults={"added_by": self.member})

        response = self.client.post(
            MERGE_URL,
            {"target_album_id": target.pk, "source_album_ids": [source.pk]},
            format="json",
        )

        self.assertEqual(200, response.status_code, response.content)
        self.assertEqual(
            {contributed.pk}, set(target.photos.values_list("pk", flat=True))
        )

    def test_malformed_bodies_are_refused(self) -> None:
        album = create_test_album_user(owner=self.owner, title="Album")
        other = create_test_album_user(owner=self.owner, title="Other")
        cases = [
            (BULK_DELETE_URL, {"album_ids": album.pk}),
            (BULK_DELETE_URL, {"album_ids": [True]}),
            (BULK_DELETE_URL, {"album_ids": ["one"]}),
            (BULK_DELETE_URL, [album.pk]),
            (MERGE_URL, {"target_album_id": "x", "source_album_ids": [album.pk]}),
            (MERGE_URL, {"target_album_id": other.pk, "source_album_ids": album.pk}),
            (MERGE_URL, {"target_album_id": other.pk, "source_album_ids": []}),
        ]
        for url, body in cases:
            with self.subTest(url=url, body=body):
                response = self.client.post(url, body, format="json")
                self.assertEqual(400, response.status_code, response.content)
        self.assertEqual(
            2, AlbumUser.objects.filter(pk__in=[album.pk, other.pk]).count()
        )
