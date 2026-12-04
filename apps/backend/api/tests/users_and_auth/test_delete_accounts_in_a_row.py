from __future__ import annotations

import os
import tempfile

from django.apps import apps
from django.db import models
from django.test import Client, TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from api.models import (
    AlbumAuto,
    AlbumPlace,
    AlbumThing,
    AlbumUser,
    Cluster,
    Duplicate,
    Face,
    File,
    LongRunningJob,
    Person,
    Photo,
    PhotoStack,
    Tag,
    User,
)
from api.models.cluster import UNKNOWN_CLUSTER_ID, get_unknown_cluster
from api.models.user import get_deleted_user
from api.tests.utils import (
    create_test_album_auto,
    create_test_album_place,
    create_test_album_thing,
    create_test_album_user,
    create_test_cluster,
    create_test_duplicate,
    create_test_face,
    create_test_file,
    create_test_job,
    create_test_metadata_edit,
    create_test_person,
    create_test_photo,
    create_test_stack,
    create_test_tag,
    create_test_user,
)

HANDED_OVER = (
    AlbumAuto,
    AlbumPlace,
    AlbumThing,
    AlbumUser,
    Cluster,
    LongRunningJob,
    Photo,
    Tag,
)


def _goes_to_deleted(field: models.Field) -> bool:
    if not isinstance(field, models.ForeignKey) or field.related_model is not User:
        return False
    on_delete = field.remote_field.on_delete
    return on_delete not in (models.CASCADE, models.SET_NULL)


def _unique_with(model: type[models.Model], name: str) -> bool:
    together = [set(fields) for fields in model._meta.unique_together]
    for constraint in model._meta.constraints:
        if isinstance(constraint, models.UniqueConstraint):
            names = set(constraint.fields)
            for expression in constraint.expressions:
                names |= {
                    part.name
                    for part in expression.flatten()
                    if isinstance(part, models.F)
                }
            together.append(names)
    return any(name in fields for fields in together)


class AccountsDeletedInARowTest(TestCase):
    def setUp(self) -> None:
        self.admin_user = create_test_user(is_admin=True)
        self.admin = APIClient()
        self.admin.force_authenticate(user=self.admin_user)
        self.viewer = create_test_user()
        self.when = timezone.now()
        self.shared_file = create_test_file("/data/library/first.jpg")

    def account(self, main_file: File | None = None) -> User:
        owner = create_test_user()
        photo = create_test_photo(owner=owner, main_file=main_file or self.shared_file)
        other = create_test_photo(owner=owner, exif_timestamp=self.when)
        sam = create_test_person(name="Sam", cluster_owner=owner)
        unknown = create_test_person(
            name="Unknown 1", kind=Person.KIND_CLUSTER, cluster_owner=owner
        )
        found = create_test_cluster(owner, person=unknown, cluster_id=1)
        create_test_face(photo=photo, person=sam, cluster=get_unknown_cluster(owner))
        create_test_face(photo=other, cluster_person=unknown, cluster=found)
        for row in (
            create_test_album_auto(owner, timestamp=self.when, title="A day"),
            create_test_album_place(owner=owner, title="Lisbon"),
            create_test_album_thing(owner=owner, title="beach", thing_type="tag"),
            create_test_album_user(owner=owner, title="Holiday"),
            create_test_tag(owner, name="family"),
            create_test_stack(owner),
            create_test_duplicate(owner),
        ):
            row.photos.add(photo, other)
        photo.shared_to.add(self.viewer)
        create_test_metadata_edit(photo, "title")
        for job_type in (
            LongRunningJob.JOB_SCAN_PHOTOS,
            LongRunningJob.JOB_IMPORT_UPLOADS,
        ):
            create_test_job(owner, job_type)
        return owner

    def delete(self, *accounts: User) -> None:
        for account in accounts:
            response = self.admin.delete(f"/api/delete/user/{account.pk}/")
            self.assertEqual(204, response.status_code)
            self.assertFalse(User.objects.filter(pk=account.pk).exists())

    def assert_handed_over(self, accounts: int) -> None:
        deleted = User.objects.get(username="deleted")
        for model, expected in (
            (Photo, 2 * accounts),
            (PhotoStack, accounts),
            (Duplicate, accounts),
            (AlbumUser, accounts),
            (AlbumAuto, 1),
            (AlbumPlace, 1),
            (AlbumThing, 1),
            (Tag, 1),
        ):
            with self.subTest(model=model.__name__):
                self.assertEqual(expected, model.objects.owned_by(deleted).count())
        unknown = Cluster.objects.get(cluster_id=UNKNOWN_CLUSTER_ID)
        self.assertEqual(deleted, unknown.owner)
        named = Face.objects.filter(person__name="Sam")
        self.assertEqual(accounts, named.filter(cluster=unknown).count())
        self.assertFalse(Face.objects.filter(cluster=None).exists())

    def test_three_accounts_are_deleted(self) -> None:
        accounts = [self.account(create_test_file(None)) for _ in range(3)]

        self.delete(*accounts)

        self.assert_handed_over(3)
        self.assertFalse(Photo.objects.filter(main_file=None).exists())

    def test_accounts_with_the_same_files_are_deleted(self) -> None:
        accounts = [self.account() for _ in range(3)]

        self.delete(*accounts)

        self.assert_handed_over(3)
        shown_from_it = Photo.objects.get(main_file=self.shared_file)
        others = Photo.objects.filter(files=self.shared_file, main_file=None)
        self.assertEqual(2, others.exclude(pk=shown_from_it.pk).count())
        self.assertEqual(3, self.viewer.photo_shared_to.count())

    def test_accounts_are_deleted_together_in_the_django_admin(self) -> None:
        accounts = [self.account() for _ in range(3)]
        admin = Client()
        admin.force_login(self.admin_user)

        response = admin.post(
            "/api/django-admin/api/user/",
            {
                "action": "delete_selected",
                "_selected_action": [account.pk for account in accounts],
                "post": "yes",
            },
        )

        self.assertEqual(302, response.status_code)
        self.assertFalse(User.objects.filter(pk__in=[a.pk for a in accounts]).exists())
        self.assert_handed_over(3)

    def test_an_account_deleted_by_an_older_version_is_no_obstacle(self) -> None:
        gone = get_deleted_user()
        User.objects.filter(pk=gone.pk).update(is_active=True)
        left = create_test_photo(owner=gone, main_file=self.shared_file)
        sam = create_test_person(name="Sam", cluster_owner=None)
        named = get_unknown_cluster(gone)
        Cluster.objects.filter(pk=named.pk).update(person=sam)
        create_test_face(photo=left, person=sam, cluster=named)
        create_test_job(gone, LongRunningJob.JOB_IMPORT_UPLOADS)

        self.delete(self.account())

        unknown = Cluster.objects.get(cluster_id=UNKNOWN_CLUSTER_ID)
        self.assertEqual(named.pk, unknown.pk)
        self.assertEqual(2, Face.objects.filter(cluster=unknown).count())
        self.assertEqual(left.pk, Photo.objects.get(main_file=self.shared_file).pk)

    def test_an_account_that_was_never_scanned_for_faces_is_deleted(self) -> None:
        self.delete(self.account(), create_test_user(), self.account())

        self.assert_handed_over(2)

    def test_everything_unique_per_owner_is_known(self) -> None:
        found = {
            model
            for model in apps.get_models()
            for field in model._meta.get_fields()
            if _goes_to_deleted(field) and _unique_with(model, field.name)
        }

        self.assertEqual(set(HANDED_OVER), found)


class SharedFileOfDeletedAccountsTest(TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        override = override_settings(PHOTOS=folder.name, DATA_ROOT=folder.name)
        override.enable()
        self.addCleanup(override.disable)
        self.viewer = create_test_user()
        self.path = os.path.join(folder.name, "first.jpg")
        accounts = [create_test_user(), create_test_user()]
        self.file = create_test_file(self.path, accounts[0], b"the picture")
        self.photos = []
        for account in accounts:
            photo = create_test_photo(owner=account, main_file=self.file)
            Photo.objects.filter(pk=photo.pk).update(image_hash=f"{account.pk}" * 8)
            photo.shared_to.add(self.viewer)
            self.photos.append(photo)
        for account in accounts:
            account.delete()

    def original(self, photo: Photo) -> bytes:
        photo.refresh_from_db()
        client = APIClient()
        client.cookies["jwt"] = str(RefreshToken.for_user(self.viewer).access_token)
        with override_settings(SERVE_FRONTEND=True):
            response = client.get(f"/media/photos/{photo.image_hash}")
        self.assertEqual(200, response.status_code)
        return b"".join(response.streaming_content)

    def test_the_people_it_is_shared_with_still_open_both(self) -> None:
        for photo in self.photos:
            with self.subTest(photo=photo.pk):
                self.assertEqual(b"the picture", self.original(photo))
