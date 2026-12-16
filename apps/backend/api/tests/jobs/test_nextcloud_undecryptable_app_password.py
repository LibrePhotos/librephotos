import uuid
from unittest import mock

from constance.test import override_config
from cryptography.fernet import Fernet
from django.db import connection
from django.test import TestCase
from rest_framework.test import APIClient

from api.models import LongRunningJob, User
from api.models.encrypted_fields import field_key
from api.tests.utils import create_test_user, patch_nextcloud_dns
from nextcloud.directory_watcher import scan_photos
from nextcloud.server_address import AppPasswordUndecryptable, connect


@override_config(NEXTCLOUD_ENABLED=True)
class UndecryptableAppPasswordTest(TestCase):
    def setUp(self) -> None:
        user = create_test_user(
            nextcloud_server_address="https://cloud.example.com",
            nextcloud_username="alice",
            nextcloud_app_password="app-password",
            nextcloud_scan_directory="/Photos",
        )
        foreign = Fernet(field_key("the-key-it-was-saved-with")).encrypt(b"pw")
        with connection.cursor() as cursor:
            cursor.execute(
                "UPDATE api_user SET nextcloud_app_password = %s WHERE id = %s",
                [foreign, user.pk],
            )
        self.user = User.objects.get(pk=user.pk)
        dns = patch_nextcloud_dns()
        dns.start()
        self.addCleanup(dns.stop)
        client = mock.patch("nextcloud.server_address.GuardedClient")
        self.guarded_client = client.start()
        self.addCleanup(client.stop)

    def test_nextcloud_is_not_contacted(self) -> None:
        with self.assertRaises(AppPasswordUndecryptable) as raised:
            connect(self.user)

        self.assertIn("enter it again", str(raised.exception))
        self.guarded_client.assert_not_called()

    def test_the_folder_browser_says_why(self) -> None:
        api = APIClient()
        api.force_authenticate(user=self.user)

        response = api.get("/api/nextcloud/listdir/", {"fpath": "/"})

        self.assertEqual(400, response.status_code)
        self.assertIn("enter it again", str(response.data))
        self.guarded_client.assert_not_called()

    def test_the_scan_button_says_why(self) -> None:
        api = APIClient()
        api.force_authenticate(user=self.user)

        response = api.post("/api/nextcloud/scanphotos/")

        self.assertEqual(400, response.status_code)
        self.assertIn("enter it again", str(response.data))
        self.assertFalse(LongRunningJob.objects.exists())

    def test_the_scan_fails_with_a_warning_not_an_error_report(self) -> None:
        job_id = uuid.uuid4()

        with self.assertLogs("nextcloud.directory_watcher", "WARNING") as logs:
            self.assertEqual({"status": False}, scan_photos(self.user, job_id))

        self.assertTrue(all(line.startswith("WARNING:") for line in logs.output))
        job = LongRunningJob.objects.get(job_id=job_id)
        self.assertTrue(job.failed)
        self.guarded_client.assert_not_called()
