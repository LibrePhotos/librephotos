from django.test import TestCase
from rest_framework.test import APIClient

from api.tests.utils import create_test_user


class MemoriesTimelineSettingTest(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def test_defaults_to_true_and_can_be_toggled(self):
        response = self.client.get(f"/api/user/{self.user.id}/")
        self.assertEqual(200, response.status_code)
        self.assertIs(True, response.json()["show_memories_in_timeline"])

        patch_off = self.client.patch(
            f"/api/user/{self.user.id}/",
            {"show_memories_in_timeline": False},
            format="json",
        )
        self.assertEqual(200, patch_off.status_code)
        self.assertIs(False, patch_off.json()["show_memories_in_timeline"])
        self.user.refresh_from_db()
        self.assertIs(False, self.user.show_memories_in_timeline)

        patch_on = self.client.patch(
            f"/api/user/{self.user.id}/",
            {"show_memories_in_timeline": True},
            format="json",
        )
        self.assertEqual(200, patch_on.status_code)
        self.assertIs(True, patch_on.json()["show_memories_in_timeline"])
