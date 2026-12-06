from django.db.models import Model
from django.test import TestCase
from django.urls import reverse

from api.models import DeletionLog
from api.tests.utils import (
    create_test_album_auto,
    create_test_album_user,
    create_test_person,
    create_test_photo,
    create_test_user,
)

RENAMED_MEANWHILE = "Renamed meanwhile"
TOMBSTONE_ENTITIES = {
    "photo": DeletionLog.ENTITY_PHOTO,
    "person": DeletionLog.ENTITY_PERSON,
    "albumuser": DeletionLog.ENTITY_ALBUM_USER,
    "albumauto": DeletionLog.ENTITY_ALBUM_AUTO,
}


def admin_url(row: Model, page: str) -> str:
    args = [] if page in ("changelist", "add") else [row.pk]
    return reverse(f"admin:api_{row._meta.model_name}_{page}", args=args)


class LibraryRowsAreReadOnlyInTheDjangoAdminTest(TestCase):
    def setUp(self) -> None:
        self.client.force_login(create_test_user(is_admin=True))
        self.owner = create_test_user()
        self.changes_made_meanwhile: list[tuple[Model, str, object]] = [
            (create_test_photo(owner=self.owner), "rating", 5),
            (create_test_person(cluster_owner=self.owner), "name", RENAMED_MEANWHILE),
            (create_test_album_user(owner=self.owner), "title", RENAMED_MEANWHILE),
            (create_test_album_auto(owner=self.owner), "title", RENAMED_MEANWHILE),
        ]

    def test_a_stale_change_form_is_refused_and_keeps_the_newer_row(self) -> None:
        for row, field, newer in self.changes_made_meanwhile:
            with self.subTest(model=row._meta.model_name):
                url = admin_url(row, "change")
                opened = self.client.get(url)
                stale = getattr(row, field)
                type(row)._default_manager.filter(pk=row.pk).update(**{field: newer})

                posted = self.client.post(url, {field: stale})

                self.assertEqual(posted.status_code, 403)
                row.refresh_from_db()
                self.assertEqual(getattr(row, field), newer)
                self.assertNotContains(opened, 'name="_save"')

    def test_rows_cannot_be_added(self) -> None:
        for row, _field, _newer in self.changes_made_meanwhile:
            with self.subTest(model=row._meta.model_name):
                response = self.client.get(admin_url(row, "add"))

                self.assertEqual(response.status_code, 403)

    def test_list_and_detail_pages_open(self) -> None:
        for row, _field, _newer in self.changes_made_meanwhile:
            with self.subTest(model=row._meta.model_name):
                for page in ("changelist", "change"):
                    response = self.client.get(admin_url(row, page))

                    self.assertEqual(response.status_code, 200)

    def test_the_photo_list_still_offers_deduplicate_faces(self) -> None:
        photo = self.changes_made_meanwhile[0][0]

        response = self.client.get(admin_url(photo, "changelist"))

        self.assertContains(response, 'value="deduplicate_faces"')

    def test_rows_can_still_be_deleted_and_synced_clients_are_told(self) -> None:
        for row, _field, _newer in self.changes_made_meanwhile:
            with self.subTest(model=row._meta.model_name):
                deleted_id = str(row.pk)

                response = self.client.post(admin_url(row, "delete"), {"post": "yes"})

                self.assertEqual(response.status_code, 302)
                self.assertFalse(type(row)._default_manager.filter(pk=row.pk).exists())
                self.assertTrue(
                    DeletionLog.objects.owned_by(self.owner)
                    .filter(
                        entity=TOMBSTONE_ENTITIES[row._meta.model_name],
                        entity_id=deleted_id,
                    )
                    .exists()
                )
