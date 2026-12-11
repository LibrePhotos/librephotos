import time

from django.test import override_settings
from rest_framework_simplejwt.token_blacklist.models import (
    BlacklistedToken,
    OutstandingToken,
)
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from api.accounts.sessions import save_user_fields
from api.accounts.tokens import (
    REMEMBER_UNTIL_CLAIM,
    SESSION_CLAIM,
    SESSION_UNTIL_CLAIM,
    SIGNED_IN_CLAIM,
)
from api.tests.infra.test_auth_cookies import (
    LOGOUT_URL,
    OBTAIN_URL,
    PASSWORD,
    REFRESH_URL,
    AuthCookieTestCase,
)

DAY = 24 * 60 * 60
SLACK = 120


class RotationTestCase(AuthCookieTestCase):
    def refresh(self, token: str, **body: object):
        return self.client.post(REFRESH_URL, {"refresh": token, **body}, format="json")

    def rotate(self, token: str) -> dict[str, str]:
        response = self.refresh(token, rotate=True)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()


class RotateTest(RotationTestCase):
    def test_a_plain_refresh_answers_no_refresh_token(self):
        tokens = self.sign_in()

        response = self.refresh(tokens["refresh"])

        self.assertEqual(response.status_code, 200, response.content)
        self.assertNotIn("refresh", response.json())
        self.assertEqual(self.refresh(tokens["refresh"]).status_code, 200)

    def test_rotate_answers_a_new_refresh_token_and_blacklists_the_old_one(self):
        tokens = self.sign_in()

        renewed = self.rotate(tokens["refresh"])

        self.assertNotEqual(renewed["refresh"], tokens["refresh"])
        self.assertEqual(self.refresh(tokens["refresh"]).status_code, 401)
        self.assertEqual(self.refresh(renewed["refresh"]).status_code, 200)
        self.assertEqual(int(AccessToken(renewed["access"])["user_id"]), self.user.pk)

    def test_the_new_token_lasts_a_full_refresh_lifetime_from_now(self):
        tokens = self.sign_in()
        first = RefreshToken(tokens["refresh"])

        renewed = RefreshToken(self.rotate(tokens["refresh"])["refresh"])

        left = renewed["exp"] - int(time.time())
        self.assertLessEqual(left, 7 * DAY)
        self.assertGreater(left, 7 * DAY - SLACK)
        self.assertGreaterEqual(renewed["exp"], first["exp"])
        self.assertEqual(renewed[SESSION_UNTIL_CLAIM], renewed["exp"])
        self.assertNotIn(REMEMBER_UNTIL_CLAIM, renewed.payload)

    def test_the_renewed_token_is_the_same_sign_in(self):
        tokens = self.sign_in()
        first = RefreshToken(tokens["refresh"])

        renewed = RefreshToken(self.rotate(tokens["refresh"])["refresh"])

        self.assertEqual(renewed[SESSION_CLAIM], first[SESSION_CLAIM])
        self.assertEqual(renewed[SIGNED_IN_CLAIM], first[SIGNED_IN_CLAIM])
        self.assertNotEqual(renewed["jti"], first["jti"])

    @override_settings(REMEMBER_ME_DAYS=30)
    def test_a_remembered_sign_in_stays_remembered(self):
        response = self.client.post(
            OBTAIN_URL,
            {"username": self.user.username, "password": PASSWORD, "remember_me": True},
            format="json",
        )
        tokens = response.json()

        renewed = RefreshToken(self.rotate(tokens["refresh"])["refresh"])

        left = renewed["exp"] - int(time.time())
        self.assertGreater(left, 30 * DAY - SLACK)
        self.assertEqual(renewed[REMEMBER_UNTIL_CLAIM], renewed["exp"])

    def test_the_new_token_is_known_to_the_blacklist(self):
        tokens = self.sign_in()

        renewed = RefreshToken(self.rotate(tokens["refresh"])["refresh"])

        self.assertTrue(OutstandingToken.objects.filter(jti=renewed["jti"]).exists())


class RaceTest(RotationTestCase):
    def test_of_two_rotations_of_one_token_only_the_first_gets_a_new_one(self):
        tokens = self.sign_in()

        winner = self.rotate(tokens["refresh"])
        loser = self.refresh(tokens["refresh"], rotate=True)

        self.assertEqual(loser.status_code, 401)
        self.assertEqual(self.refresh(winner["refresh"]).status_code, 200)

    def test_a_rotation_that_finds_the_token_blacklisted_already_is_refused(self):
        tokens = self.sign_in()
        token = RefreshToken(tokens["refresh"])
        outstanding = OutstandingToken.objects.get(jti=token["jti"])

        def blacklisted_in_between(original):
            def blacklist(self):
                BlacklistedToken.objects.get_or_create(token=outstanding)
                return original(self)

            return blacklist

        original = RefreshToken.blacklist
        RefreshToken.blacklist = blacklisted_in_between(original)
        try:
            response = self.refresh(tokens["refresh"], rotate=True)
        finally:
            RefreshToken.blacklist = original

        self.assertEqual(response.status_code, 401)
        self.assertEqual(OutstandingToken.objects.filter(user=self.user).count(), 1)

    def test_a_plain_refresh_racing_a_rotation_keeps_the_winner_valid(self):
        tokens = self.sign_in()

        plain = self.refresh(tokens["refresh"])
        renewed = self.rotate(tokens["refresh"])
        late = self.refresh(tokens["refresh"])

        self.assertEqual(plain.status_code, 200)
        self.assertEqual(late.status_code, 401)
        self.assertEqual(self.refresh(renewed["refresh"]).status_code, 200)


class EndingTest(RotationTestCase):
    def test_logout_after_a_rotation_ends_the_renewed_sign_in(self):
        tokens = self.sign_in()
        renewed = self.rotate(tokens["refresh"])

        response = self.client.post(
            LOGOUT_URL, {"refresh": renewed["refresh"]}, format="json"
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.refresh(renewed["refresh"]).status_code, 401)
        self.assertEqual(self.refresh(renewed["refresh"], rotate=True).status_code, 401)

    def test_a_password_change_ends_a_renewed_sign_in(self):
        tokens = self.sign_in()
        renewed = self.rotate(tokens["refresh"])

        self.user.set_password("a-new-password")
        save_user_fields(self.user, ["password"])

        self.assertEqual(self.refresh(renewed["refresh"]).status_code, 401)
        self.assertEqual(self.refresh(renewed["refresh"], rotate=True).status_code, 401)

    def test_a_deactivated_account_cannot_rotate(self):
        tokens = self.sign_in()
        self.user.is_active = False
        self.user.save(update_fields=["is_active"])

        self.assertEqual(self.refresh(tokens["refresh"], rotate=True).status_code, 401)
        self.assertFalse(
            BlacklistedToken.objects.filter(
                token__jti=RefreshToken(tokens["refresh"])["jti"]
            ).exists()
        )

    def test_a_rotate_flag_that_is_not_a_boolean_is_a_400(self):
        tokens = self.sign_in()

        response = self.refresh(tokens["refresh"], rotate="sometimes")

        self.assertEqual(response.status_code, 400)
