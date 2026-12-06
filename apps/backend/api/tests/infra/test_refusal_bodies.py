import uuid
from typing import Any

from django.test import TestCase, override_settings
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from api.tests.utils import create_test_user


@override_settings(DEBUG=False)
class RefusalBodiesTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.client = APIClient()
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {AccessToken.for_user(self.user)}"
        )

    def assert_own_refusal(self, response: Any, status: int) -> None:
        self.assertEqual(response.status_code, status)
        self.assertEqual(response["Content-Type"], "application/json")
        errors = response.json()["errors"]
        self.assertTrue(errors)
        for entry in errors:
            self.assertIsInstance(entry["message"], str)
            self.assertIsInstance(entry["field"], str)

    def test_a_refused_edit_answers_the_error_envelope(self) -> None:
        missing = "f" * 32 + str(self.user.pk)
        cases = [
            (self.client.patch, "/api/albums/user/edit/999999/", {"photos": []}, 404),
            (self.client.patch, "/api/albums/user/999999/", {"title": "x"}, 404),
            (self.client.delete, "/api/albums/user/999999/", {}, 404),
            (self.client.patch, "/api/persons/999999/", {"newPersonName": "x"}, 404),
            (self.client.patch, f"/api/photos/edit/{missing}/", {}, 404),
            (self.client.post, "/api/tags/999999/add/", {"photos": []}, 404),
            (self.client.post, "/api/photosedit/favorite/", {}, 400),
            (self.client.post, "/api/photosedit/rating/", {"rating": "many"}, 400),
            (self.client.post, "/api/photosedit/savecaption/", {}, 400),
            (self.client.get, "/api/email-config/", {}, 403),
            (self.client.put, "/api/photosedit/favorite/", {}, 405),
        ]
        for method, path, body, status in cases:
            with self.subTest(path=path):
                data = None if method == self.client.get else body
                response = method(path, data, format="json")
                self.assert_own_refusal(response, status)

    def test_a_request_without_a_session_answers_the_error_envelope(self) -> None:
        self.assert_own_refusal(APIClient().get("/api/imagetag/"), 401)

    def test_an_unknown_route_answers_html(self) -> None:
        response = self.client.post("/api/photosedit/not-yet/", {}, format="json")
        self.assertEqual(response.status_code, 404)
        self.assertIn("text/html", response["Content-Type"])

    def test_the_upload_views_answer_a_detail(self) -> None:
        refused = APIClient().post("/api/upload/", {})
        self.assertEqual(refused.status_code, 403)
        self.assertEqual(refused["Content-Type"], "application/json")
        self.assertIsInstance(refused.json()["detail"], str)

    def test_an_unknown_upload_answers_html(self) -> None:
        response = self.client.post(
            "/api/upload/complete/",
            {"upload_id": uuid.uuid4().hex, "md5": "0" * 32, "filename": "a.jpg"},
        )
        self.assertEqual(response.status_code, 404)
        self.assertIn("text/html", response["Content-Type"])

    def test_a_refused_token_refresh_answers_the_error_envelope(self) -> None:
        refresh = RefreshToken.for_user(self.user)
        refresh.blacklist()
        cases = [
            ({"refresh": "not-a-token"}, 401),
            ({"refresh": str(refresh)}, 401),
            ({}, 400),
        ]
        for body, status in cases:
            with self.subTest(body=body):
                response = APIClient().post(
                    "/api/auth/token/refresh/", body, format="json"
                )
                self.assert_own_refusal(response, status)
