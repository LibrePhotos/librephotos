import functools
from unittest import mock

from django.db.models.signals import pre_delete
from django.test import TestCase, TransactionTestCase
from rest_framework.test import APIClient

from api import sync_signals
from api.albums import members
from api.models import (
    AlbumRole,
    AlbumUser,
    AlbumUserMember,
    AlbumUserShare,
    DeletionLog,
    LibraryShare,
    Photo,
    PhotoShare,
    User,
)
from api.serializers import album_user
from api.serializers.album_user import AlbumUserEditSerializer, AlbumUserSerializer
from api.tests.utils import (
    create_test_album_user,
    create_test_library_share,
    create_test_photo,
    create_test_user,
)
from api.views import library_shares


def client_of(user, raise_request_exception=True):
    client = APIClient(raise_request_exception=raise_request_exception)
    client.force_authenticate(user=user)
    return client


def right_before(owner, name, work):
    real = getattr(owner, name)
    done = []

    @functools.wraps(real)
    def run(*args, **kwargs):
        if not done:
            done.append(True)
            work()
        return real(*args, **kwargs)

    return mock.patch.object(owner, name, run)


class AlbumSettingsTest(TestCase):
    def setUp(self):
        self.owner = create_test_user()
        self.friend = create_test_user()
        self.album = create_test_album_user(owner=self.owner, title="Before")
        self.row = AlbumUser.objects.filter(pk=self.album.pk)
        self.client = client_of(self.owner, raise_request_exception=False)

    def switch_location_off(self):
        self.row.update(members_share_location=False)

    def rename(self):
        return self.client.patch(
            f"/api/albums/user/{self.album.pk}/", {"title": "New"}, format="json"
        )

    def add_a_photo(self):
        return self.client.patch(
            f"/api/albums/user/edit/{self.album.pk}/",
            {"photos": [str(create_test_photo(owner=self.owner).pk)]},
            format="json",
        )

    def share(self):
        return self.client.post(
            "/api/useralbum/share/",
            {
                "album_id": self.album.pk,
                "target_user_id": self.friend.pk,
                "shared": True,
            },
            format="json",
        )

    def changes(self):
        return (
            (self.rename, AlbumUserSerializer, "update"),
            (self.add_a_photo, AlbumUserEditSerializer, "update"),
            (self.share, members, "set_member_role"),
        )

    def test_a_switch_turned_off_meanwhile_stays_off(self):
        for change, owner, name in self.changes():
            with self.subTest(change.__name__):
                self.row.update(members_share_location=True)
                with right_before(owner, name, self.switch_location_off):
                    response = change()
                self.assertEqual(200, response.status_code)
                self.assertFalse(response.json().get("members_share_location"))
                self.album.refresh_from_db()
                self.assertFalse(self.album.members_share_location)
        self.assertEqual("New", self.album.title)

    def test_every_change_still_moves_the_album_up_and_to_the_phones(self):
        for change, _, _ in self.changes():
            with self.subTest(change.__name__):
                before = self.row.values("created_on", "last_modified").get()
                self.assertEqual(200, change().status_code)
                after = self.row.values("created_on", "last_modified").get()
                self.assertGreater(after["created_on"], before["created_on"])
                self.assertGreater(after["last_modified"], before["last_modified"])

    def test_an_album_deleted_meanwhile_does_not_come_back(self):
        with right_before(AlbumUserSerializer, "update", self.row.delete):
            response = self.rename()

        self.assertEqual(404, response.status_code)
        self.assertFalse(self.row.exists())

    def test_unsharing_someone_who_is_not_a_member_leaves_their_phone_alone(self):
        members.set_member_role(self.album, self.friend, None)

        self.assertFalse(
            DeletionLog.objects.filter(
                owner=self.friend, entity_id=str(self.album.pk)
            ).exists()
        )

    def test_unsharing_a_member_takes_the_album_off_their_phone(self):
        members.set_member_role(self.album, self.friend, AlbumRole.VIEWER)
        members.set_member_role(self.album, self.friend, None)

        self.assertFalse(AlbumUserMember.objects.filter(albumuser=self.album).exists())
        self.assertTrue(
            DeletionLog.objects.filter(
                owner=self.friend, entity_id=str(self.album.pk)
            ).exists()
        )


class AlbumGoneTest(TransactionTestCase):
    def setUp(self):
        self.owner = create_test_user()
        self.friend = create_test_user()
        self.photo = create_test_photo(owner=self.owner)
        self.client = client_of(self.owner, raise_request_exception=False)

    def assert_gone(self, module, name, method, path, body):
        album = create_test_album_user(owner=self.owner, title=name)
        row = AlbumUser.objects.filter(pk=album.pk)
        with right_before(module, name, row.delete):
            response = getattr(self.client, method)(
                path.format(album.pk), body(album), format="json"
            )
        self.assertEqual(404, response.status_code, response.content)
        self.assertFalse(row.exists())

    def test_photos_added_to_an_album_deleted_meanwhile(self):
        photos = {"photos": [str(self.photo.pk)]}
        self.assert_gone(
            album_user,
            "link_photos",
            "patch",
            "/api/albums/user/edit/{}/",
            lambda album: photos,
        )
        self.assert_gone(
            album_user,
            "link_photos",
            "post",
            "/api/albums/user/edit/",
            lambda album: {"title": album.title, **photos},
        )
        self.assert_gone(
            members,
            "_add_photos",
            "post",
            "/api/albums/user/{}/photos/add/",
            lambda album: photos,
        )

        self.assert_gone(
            members,
            "take_out",
            "post",
            "/api/albums/user/{}/photos/remove/",
            self.with_the_photo,
        )

    def with_the_photo(self, album):
        album.photos.add(self.photo)
        return {"photos": [str(self.photo.pk)]}

    def test_a_switch_of_a_member_who_is_taken_out_meanwhile(self):
        album = create_test_album_user(owner=self.owner)
        album.shared_to.add(self.friend)
        members_of = AlbumUserMember.objects.filter(albumuser=album)
        with right_before(members, "update_switches", members_of.delete):
            response = client_of(self.friend, raise_request_exception=False).patch(
                f"/api/albums/user/{album.pk}/membership/",
                {"share_location": True},
                format="json",
            )
        self.assertEqual(404, response.status_code)

    def test_an_album_shared_while_it_is_deleted(self):
        self.assert_gone(
            members,
            "_set_role",
            "post",
            "/api/useralbum/share/",
            lambda album: {
                "album_id": album.pk,
                "target_user_id": self.friend.pk,
                "shared": True,
            },
        )

    def test_an_album_shared_with_an_account_deleted_meanwhile(self):
        album = create_test_album_user(owner=self.owner)
        friend = User.objects.filter(pk=self.friend.pk)
        with right_before(members, "_set_role", friend.delete):
            response = self.client.post(
                "/api/useralbum/share/",
                {
                    "album_id": album.pk,
                    "target_user_id": self.friend.pk,
                    "shared": True,
                },
                format="json",
            )
        self.assertEqual(409, response.status_code)


class LibraryShareTest(TestCase):
    def setUp(self):
        self.owner = create_test_user()
        self.recipient = create_test_user()
        self.client = client_of(self.owner, raise_request_exception=False)

    def test_a_switch_of_a_share_that_ended_meanwhile_is_a_404(self):
        share = create_test_library_share(owner=self.owner, recipient=self.recipient)
        rows = LibraryShare.objects.filter(pk=share.pk)
        with right_before(library_shares, "_changes_for", rows.delete):
            response = self.turn_location_off(share)

        self.assertEqual(404, response.status_code)
        self.assertFalse(rows.exists())

    def test_a_switch_is_not_saved_without_resending_the_photos(self):
        share = create_test_library_share(
            owner=self.owner, recipient=self.recipient, share_location=True
        )
        with mock.patch.object(
            sync_signals, "_resend_redacted_photos", side_effect=RuntimeError("killed")
        ):
            self.assertEqual(500, self.turn_location_off(share).status_code)
        share.refresh_from_db()
        self.assertTrue(share.share_location)

        self.assertEqual(200, self.turn_location_off(share).status_code)
        share.refresh_from_db()
        self.assertFalse(share.share_location)

    def turn_location_off(self, share):
        return self.client.patch(
            f"/api/library-shares/{share.pk}/",
            {"share_location": False},
            format="json",
        )


class DeletedOwnerLinksTest(TestCase):
    def test_a_link_turned_on_while_the_account_is_deleted_goes_off_too(self):
        owner = create_test_user()
        photo = create_test_photo(owner=owner)
        album = create_test_album_user(owner=owner, title="Trip")

        def turn_on(sender, instance, **kwargs):
            PhotoShare(photo=photo, enabled=True).save()
            AlbumUserShare(album=album, enabled=True, slug="trip").save()
            Photo.objects.filter(pk=photo.pk).update(public=True)

        pre_delete.connect(turn_on, sender=User, weak=False, dispatch_uid="turn_on")
        self.addCleanup(pre_delete.disconnect, sender=User, dispatch_uid="turn_on")
        owner.delete()

        photo.refresh_from_db()
        self.assertEqual("deleted", photo.owner.username)
        self.assertFalse(photo.public)
        for link in (PhotoShare.objects.get(), AlbumUserShare.objects.get()):
            self.assertFalse(link.enabled)
            self.assertIsNone(link.slug)
