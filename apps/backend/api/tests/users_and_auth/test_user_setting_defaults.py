import json

from django.test import TestCase
from rest_framework.test import APIClient

from api.models import User
from api.tests.utils import create_test_user


class UserSettingDefaultsTest(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def defaults(self):
        answer = self.client.get("/api/user-setting-defaults/")
        self.assertEqual(200, answer.status_code, answer.content)
        return answer.json()

    def test_a_new_account_has_every_one_of_them(self):
        own = self.client.get(f"/api/user/{self.user.id}/").json()
        defaults = self.defaults()
        self.assertEqual({key: own[key] for key in defaults}, defaults)

    def test_they_do_not_follow_what_the_user_changed(self):
        User.objects.filter(pk=self.user.pk).update(
            min_samples=8, datetime_rules=json.dumps([])
        )
        defaults = self.defaults()
        self.assertEqual(1, defaults["min_samples"])
        self.assertNotEqual([], json.loads(defaults["datetime_rules"]))

    def test_the_standard_time_zone_is_the_one_a_new_account_gets(self):
        create_test_user(is_admin=True, default_timezone="Asia/Tokyo")

        self.assertEqual("Asia/Tokyo", self.defaults()["default_timezone"])

    def test_signed_in_users_only(self):
        answer = APIClient().get("/api/user-setting-defaults/")
        self.assertEqual(401, answer.status_code)
