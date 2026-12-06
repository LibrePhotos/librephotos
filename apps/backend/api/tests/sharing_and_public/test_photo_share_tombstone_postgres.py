import threading
import time
from unittest import mock

from django.db import connection
from django.test import TransactionTestCase
from rest_framework.test import APIClient

from api.models import DeletionLog, Photo
from api.tests.utils import create_test_photo, create_test_user
from api.views import photos as photo_views

WAIT_SECONDS = 60
URL = "/api/photosedit/share/"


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


class PhotoShareTombstonePostgresTest(TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("the photo row lock is a PostgreSQL row lock")
        self.owner = create_test_user()
        self.recipient = create_test_user()
        self.photo = create_test_photo(owner=self.owner)

    def post(self, shared):
        client = APIClient()
        client.force_authenticate(self.owner)
        body = {
            "image_hashes": [self.photo.image_hash],
            "val_shared": shared,
            "target_user_id": self.recipient.id,
        }
        return client.post(URL, body, format="json").status_code

    def test_an_unshare_during_a_share_leaves_its_tombstone(self):
        real_share = photo_views._share_photos_with
        shared = threading.Event()
        release = threading.Event()

        def share_and_hold(*args, **kwargs):
            count = real_share(*args, **kwargs)
            shared.set()
            if not release.wait(WAIT_SECONDS):
                raise TimeoutError("the test never let the share commit")
            return count

        with mock.patch.object(photo_views, "_share_photos_with", share_and_hold):
            sharer, share_answer = in_thread(lambda: self.post(True))
            try:
                self.assertTrue(shared.wait(WAIT_SECONDS))
                unsharer, unshare_answer = in_thread(lambda: self.post(False))
                try:
                    waiting = wait_for_a_blocked_session()
                finally:
                    release.set()
                    unsharer.join(WAIT_SECONDS)
            finally:
                release.set()
                sharer.join(WAIT_SECONDS)

        self.assertTrue(waiting, "the unshare never waited for the share")
        self.assertEqual(share_answer.get("value"), 200)
        self.assertEqual(unshare_answer.get("value"), 200)
        self.assertFalse(
            Photo.shared_to.through.objects.filter(
                photo_id=self.photo.pk, user_id=self.recipient.pk
            ).exists()
        )
        self.assertEqual(
            DeletionLog.objects.owned_by(self.recipient)
            .filter(entity=DeletionLog.ENTITY_PHOTO, entity_id=str(self.photo.pk))
            .count(),
            1,
        )
