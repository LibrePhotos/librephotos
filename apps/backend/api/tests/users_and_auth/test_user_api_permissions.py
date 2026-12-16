import logging
from unittest.mock import patch

from constance.test import override_config
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from api.models import User
from api.tests.utils import create_test_user, create_user_details

logger = logging.getLogger(__name__)


def delete_all_users():
    User.objects.all().delete()
    # That's a weird one. When deleting all users, the user with username "deleted" is not deleted.
    User.objects.filter(username="deleted").delete()


class UserTest(TestCase):
    public_user_properties = [
        "id",
        "avatar_url",
        "username",
        "first_name",
        "last_name",
        "public_photo_count",
        "public_photo_samples",
        "public_sharing",
    ]

    private_user_properties = [
        "id",
        "username",
        "email",
        "scan_directory",
        "upload_directory",
        "confidence",
        "confidence_person",
        "transcode_videos",
        "semantic_search_topk",
        "first_name",
        "public_photo_samples",
        "last_name",
        "public_photo_count",
        "date_joined",
        "avatar",
        "is_superuser",
        "has_password",
        "shows_sharing",
        "photo_count",
        "nextcloud_server_address",
        "nextcloud_username",
        "nextcloud_scan_directory",
        "avatar_url",
        "favorite_min_rating",
        "rating_mode",
        "image_scale",
        "save_metadata_to_disk",
        "datetime_rules",
        "default_timezone",
        "public_sharing",
        "min_cluster_size",
        "confidence_unknown_face",
        "min_samples",
        "min_face_size",
        "burst_detection_rules",
        "skip_raw_files",
        "stack_raw_jpeg",
        "slideshow_interval",
        "duplicate_sensitivity",
        "duplicate_clear_existing",
        "default_timeline_filter",
        "cluster_selection_epsilon",
        "llm_settings",
        "text_alignment",
        "header_size",
        "scrubber_style",
        "photo_order",
        "save_face_tags_to_disk",
        "public_sharing_defaults",
        "share_people_names",
        "default_license",
        "default_creator",
        "default_copyright",
        "in_public_gallery",
        "last_seen_release",
        "show_whats_new",
        "show_memories_in_timeline",
        "photo_labels",
        "shows_photo_labels",
        "support_prompt_seen",
        "rewind_seen_year",
    ]

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(user=None)
        self.admin = create_test_user(is_admin=True)
        self.user1 = create_test_user(public_sharing=True)
        self.user2 = create_test_user()

    def test_public_user_list_count(self):
        response = self.client.get("/api/user/")
        data = response.json()
        self.assertEqual(
            len(User.objects.filter(public_sharing=True)), len(data["results"])
        )

    def test_public_user_list_properties(self):
        response = self.client.get("/api/user/")
        data = response.json()
        for user in data["results"]:
            self.assertEqual(len(self.public_user_properties), len(user.keys()))
            for key in self.public_user_properties:
                self.assertTrue(key in user, f"user does not have key: {key}")

    def test_authenticated_user_list_count(self):
        self.client.force_authenticate(user=self.user1)
        response = self.client.get("/api/user/")
        data = response.json()
        self.assertEqual(len(User.objects.all()), len(data["results"]))

    def test_authenticated_user_list_properties(self):
        # Security (#1861): a regular authenticated user must NOT be able to
        # enumerate other users' private profile fields (email, scan_directory,
        # Nextcloud creds, is_superuser, ...). The list exposes only the
        # public-safe properties for everyone except admins.
        self.client.force_authenticate(user=self.user1)
        response = self.client.get("/api/user/")
        data = response.json()
        logger.debug(data)

        for user in data["results"]:
            self.assertEqual(len(self.public_user_properties), len(user.keys()))
            for key in self.public_user_properties:
                self.assertTrue(key in user, f"user does not have key: {key}")

    def test_admin_user_list_properties(self):
        # Admins retain the full view of every user.
        self.client.force_authenticate(user=self.admin)
        response = self.client.get("/api/user/")
        data = response.json()

        for user in data["results"]:
            for key in self.private_user_properties:
                self.assertTrue(key in user, f"user does not have key: {key}")
            for key in user:
                self.assertTrue(
                    key in self.private_user_properties,
                    f"user has superfluous key: {key}",
                )
            self.assertEqual(len(self.private_user_properties), len(user.keys()))

    def test_user_update_self(self):
        self.client.force_authenticate(user=self.user1)
        response = self.client.patch(
            f"/api/user/{self.user1.id}/", data={"first_name": "Updated"}
        )
        self.assertEqual(200, response.status_code)

    def test_rating_mode_defaults_to_favorite(self):
        self.client.force_authenticate(user=self.user1)
        response = self.client.get(f"/api/user/{self.user1.id}/")
        self.assertEqual("favorite", response.json()["rating_mode"])

    def test_rating_mode_round_trips(self):
        self.client.force_authenticate(user=self.user1)
        response = self.client.patch(
            f"/api/user/{self.user1.id}/", data={"rating_mode": "stars"}
        )
        self.assertEqual(200, response.status_code)
        self.assertEqual("stars", response.json()["rating_mode"])
        self.user1.refresh_from_db()
        self.assertEqual("stars", self.user1.rating_mode)

    def test_rating_mode_rejects_unknown_value(self):
        self.client.force_authenticate(user=self.user1)
        response = self.client.patch(
            f"/api/user/{self.user1.id}/", data={"rating_mode": "thumbs"}
        )
        self.assertEqual(400, response.status_code)
        self.user1.refresh_from_db()
        self.assertEqual("favorite", self.user1.rating_mode)

    def test_public_update_user(self):
        response = self.client.patch(
            f"/api/user/{self.user1.id}/", data={"first_name": "Updated"}
        )
        self.assertEqual(401, response.status_code)

    def test_public_delete_user(self):
        response = self.client.delete(f"/api/user/{self.user1.id}/")
        self.assertEqual(401, response.status_code)

    @override_config(ALLOW_REGISTRATION=False)
    def test_super_user_create_with_command(self):
        with patch.dict("os.environ", {"ADMIN_PASSWORD": "demo1234"}):
            delete_all_users()
            call_command("createadmin", "demo", "demo@test.com")
            self.assertEqual(1, len(User.objects.all()))
            user = User.objects.get(username="demo")
            self.assertTrue(user.is_superuser)

    @override_config(ALLOW_REGISTRATION=False)
    def test_public_user_create_successful_on_first_setup(self):
        delete_all_users()
        self.client.force_authenticate(user=None)
        data = create_user_details()
        response = self.client.post("/api/user/", data=data)
        self.assertEqual(201, response.status_code)
        self.assertEqual(1, len(User.objects.all()))
        user = User.objects.get(username=data["username"])
        self.assertTrue(user.is_superuser)

    @override_config(ALLOW_REGISTRATION=True)
    def test_public_user_create_successful_when_registration_enabled(self):
        data = create_user_details()
        response = self.client.post("/api/user/", data=data)
        self.assertEqual(201, response.status_code)
        user = User.objects.get(username=data["username"])
        self.assertEqual(data["username"], user.username)
        self.assertEqual(data["email"], user.email)
        self.assertEqual(data["first_name"], user.first_name)
        self.assertEqual(data["last_name"], user.last_name)

    @override_config(ALLOW_REGISTRATION=True)
    def test_after_registration_user_can_authenticate(self):
        user = create_user_details()
        signup_response = self.client.post("/api/user/", data=user)
        self.assertEqual(201, signup_response.status_code)
        login_payload = {
            "username": user["username"],
            "password": user["password"],
        }
        response = self.client.post("/api/auth/token/obtain/", data=login_payload)
        self.assertEqual(200, response.status_code)
        data = response.json()
        self.assertTrue("access" in data.keys())
        self.assertTrue("refresh" in data.keys())

    @override_config(ALLOW_REGISTRATION=False)
    def test_public_user_create_fails_when_registration_disabled(self):
        response = self.client.post("/api/user/", data=create_user_details())
        # because IsAdminOrFirstTimeSetupOrRegistrationAllowed is **global** permission
        # on UserViewSet, we are returning 401 and not 403
        self.assertEqual(401, response.status_code)

    @override_config(ALLOW_REGISTRATION=True)
    def test_not_first_setup_create_admin_should_create_regular_user(self):
        data = create_user_details(is_admin=True)
        response = self.client.post("/api/user/", data=data)
        self.assertEqual(201, response.status_code)
        user = User.objects.get(username=data["username"])
        self.assertEqual(False, user.is_superuser)

    @override_config(ALLOW_REGISTRATION=True)
    def test_authenticated_user_cannot_create_superuser(self):
        """Authenticated non-admin users must not be able to create superuser accounts."""
        self.client.force_authenticate(user=self.user1)
        data = create_user_details(is_admin=True)
        response = self.client.post("/api/user/", data=data)
        self.assertEqual(201, response.status_code)
        user = User.objects.get(username=data["username"])
        self.assertFalse(user.is_superuser)
        self.assertFalse(user.is_staff)

    def test_user_update_another_user(self):
        self.client.force_authenticate(user=self.user1)
        response = self.client.patch(
            f"/api/user/{self.user2.id}/", data={"first_name": "Updated"}
        )
        self.assertEqual(403, response.status_code)

    def test_user_delete_another_user(self):
        self.client.force_authenticate(user=self.user1)
        response = self.client.delete(f"/api/user/{self.user2.id}/")
        self.assertEqual(403, response.status_code)

    def test_admin_create_user(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.post("/api/user/", data=create_user_details())
        self.assertEqual(201, response.status_code)

    def test_admin_partial_update_user(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.patch(
            f"/api/user/{self.user1.id}/", data={"first_name": "Updated"}
        )
        self.assertEqual(200, response.status_code)

    def test_admin_cannot_delete_user_through_user_endpoint(self):
        # /api/delete/user/ is the one delete path; it keeps the superuser guards.
        self.client.force_authenticate(user=self.admin)
        response = self.client.delete(f"/api/user/{self.user1.id}/")
        self.assertEqual(405, response.status_code)
        self.assertTrue(User.objects.filter(id=self.user1.id).exists())

    @override_config(ALLOW_REGISTRATION=False)
    def test_first_time_setup_creates_user_when_registration_is_disabled(self):
        delete_all_users()
        response = self.client.post("/api/user/", data=create_user_details())
        self.assertEqual(201, response.status_code)

    def test_first_time_setup(self):
        delete_all_users()
        response = self.client.get("/api/firsttimesetup/")
        data = response.json()
        self.assertEqual(True, data["isFirstTimeSetup"])

    @override_config(ALLOW_REGISTRATION=True)
    def test_not_first_time_setup(self):
        data = create_user_details()
        signup_response = self.client.post("/api/user/", data=data)
        self.assertEqual(201, signup_response.status_code)
        user = User.objects.get(username=data["username"])
        self.client.force_authenticate(user=user)
        response = self.client.get("/api/firsttimesetup/")
        data = response.json()
        self.assertEqual(False, data["isFirstTimeSetup"])

    def test_regular_user_not_allowed_to_set_scan_directory(self):
        self.client.force_authenticate(user=self.user1)
        response = self.client.patch(
            f"/api/user/{self.user1.id}/", {"scan_directory": "/data"}
        )
        data = response.json()
        self.assertNotEqual("/data", data["scan_directory"])
