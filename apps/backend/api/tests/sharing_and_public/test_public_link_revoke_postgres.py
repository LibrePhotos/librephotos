import datetime
import threading
import time
from unittest import mock

from django.db import connection
from django.test import TransactionTestCase
from django.utils import timezone
from rest_framework.test import APIClient

from api.models.album_user_share import AlbumUserShare
from api.models.photo_share import PhotoShare
from api.tests.utils import create_test_album_user, create_test_photo, create_test_user

WAIT_SECONDS = 60


def blocked_sessions():
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT count(*) FROM pg_stat_activity"
            " WHERE datname = current_database()"
            " AND cardinality(pg_blocking_pids(pid)) > 0"
        )
        return cursor.fetchone()[0]


def wait_for_a_blocked_session():
    deadline = time.monotonic() + WAIT_SECONDS
    while time.monotonic() < deadline:
        if blocked_sessions() >= 1:
            return True
        time.sleep(0.05)
    return False


def in_thread(work):
    outcome = {}

    def run():
        try:
            outcome["value"] = work()
        finally:
            connection.close()

    thread = threading.Thread(target=run)
    thread.start()
    return thread, outcome


def paused_saves(model):
    real_save = model.save
    paused = threading.Event()
    release = threading.Event()

    def save(instance, *args, **kwargs):
        if not paused.is_set() and instance.enabled:
            paused.set()
            if not release.wait(WAIT_SECONDS):
                raise TimeoutError("the test never let the save go")
        return real_save(instance, *args, **kwargs)

    return mock.patch.object(model, "save", save), paused, release


class PublicLinkRevokePostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("the parent row lock is a PostgreSQL row lock")
        self.owner = create_test_user()

    def post(self, url, body):
        client = APIClient()
        client.force_authenticate(user=self.owner)
        return client.post(url, body, format="json").status_code

    def race(self, model, save, revoke):
        patch, paused, release = paused_saves(model)
        with patch:
            saver, saved = in_thread(save)
            try:
                self.assertTrue(paused.wait(WAIT_SECONDS))
                revoker, revoked = in_thread(revoke)
                try:
                    waiting = wait_for_a_blocked_session()
                finally:
                    release.set()
                    revoker.join(WAIT_SECONDS)
            finally:
                release.set()
                saver.join(WAIT_SECONDS)
        self.assertTrue(waiting, "the revoke never waited for the other save")
        self.assertEqual(saved.get("value"), 200)
        self.assertEqual(revoked.get("value"), 200)

    def test_a_revoke_during_a_photo_link_save_stays_revoked(self):
        photo = create_test_photo(owner=self.owner)
        body = {"photo_id": str(photo.pk), "action": "enable"}
        self.assertEqual(self.post("/api/photo/share/", body), 200)
        slug = PhotoShare.objects.get(photo=photo).slug
        later = (timezone.now() + datetime.timedelta(days=7)).isoformat()

        self.race(
            PhotoShare,
            lambda: self.post("/api/photo/share/", {**body, "expires_at": later}),
            lambda: self.post("/api/photo/share/", {**body, "action": "disable"}),
        )

        share = PhotoShare.objects.get(photo=photo)
        self.assertFalse(share.enabled)
        self.assertIsNone(share.slug)
        self.assertEqual(APIClient().get(f"/api/public/photo/{slug}/").status_code, 404)

    def test_a_revoke_during_an_album_link_save_stays_revoked(self):
        album = create_test_album_user(owner=self.owner)
        url = "/api/useralbum/makepublic/"
        body = {"album_id": album.pk, "val_public": True}
        self.assertEqual(self.post(url, body), 200)
        slug = AlbumUserShare.objects.get(album=album).slug

        self.race(
            AlbumUserShare,
            lambda: self.post(url, {**body, "share_location": True}),
            lambda: self.post(url, {**body, "val_public": False}),
        )

        share = AlbumUserShare.objects.get(album=album)
        self.assertFalse(share.enabled)
        self.assertIsNone(share.slug)
        self.assertIsNotNone(slug)
        self.assertEqual(
            APIClient().get(f"/api/public/albums/s/{slug}/").status_code, 404
        )
