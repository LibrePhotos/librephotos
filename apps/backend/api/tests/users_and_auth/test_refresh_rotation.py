import datetime
import time
from unittest.mock import patch

from django.test import override_settings
from django.utils import timezone
from rest_framework_simplejwt.token_blacklist.models import (
    BlacklistedToken,
    OutstandingToken,
)
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from api.accounts.renewal import ROTATION_GRACE, SignedRefreshToken
from api.accounts.sessions import save_user_fields
from api.accounts.tokens import (
    PASSWORD_CLAIM,
    REMEMBER_UNTIL_CLAIM,
    RENEWABLE_CLAIM,
    SESSION_CLAIM,
    SESSION_UNTIL_CLAIM,
    SIGNED_IN_CLAIM,
)
from api.models import SignInFamily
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
    def sign_in_renewable(self, **body: object) -> dict[str, str]:
        response = self.client.post(
            OBTAIN_URL,
            {
                "username": self.user.username,
                "password": PASSWORD,
                "renewable": True,
                **body,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def refresh(self, token: str, **body: object):
        return self.client.post(REFRESH_URL, {"refresh": token, **body}, format="json")

    def rotate(self, token: str) -> dict[str, str]:
        response = self.refresh(token, rotate=True)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertIn("refresh", response.json())
        return response.json()

    def log_out(self, token: str):
        return self.client.post(LOGOUT_URL, {"refresh": token}, format="json")

    def age_last_rotation(self, token: str, seconds: float) -> None:
        sign_in = SignedRefreshToken(token)[SESSION_CLAIM]
        SignInFamily.objects.filter(sign_in_id=sign_in).update(
            rotated_at=timezone.now() - datetime.timedelta(seconds=seconds)
        )


class RenewableTest(RotationTestCase):
    def test_a_sign_in_is_renewable_only_when_it_asks(self):
        plain = RefreshToken(self.sign_in()["refresh"])
        renewable = RefreshToken(self.sign_in_renewable()["refresh"])

        self.assertNotIn(RENEWABLE_CLAIM, plain.payload)
        self.assertIs(renewable[RENEWABLE_CLAIM], True)

    def test_rotate_on_a_sign_in_that_is_not_renewable_is_a_plain_refresh(self):
        tokens = self.sign_in()

        response = self.refresh(tokens["refresh"], rotate=True)

        self.assertEqual(response.status_code, 200, response.content)
        self.assertNotIn("refresh", response.json())
        self.assertEqual(self.refresh(tokens["refresh"]).status_code, 200)
        self.assertFalse(SignInFamily.objects.exists())


class RotateTest(RotationTestCase):
    def test_a_plain_refresh_answers_no_refresh_token(self):
        tokens = self.sign_in_renewable()

        response = self.refresh(tokens["refresh"])

        self.assertEqual(response.status_code, 200, response.content)
        self.assertNotIn("refresh", response.json())
        self.assertEqual(self.refresh(tokens["refresh"]).status_code, 200)

    def test_rotate_answers_a_new_refresh_token_and_blacklists_the_old_one(self):
        tokens = self.sign_in_renewable()

        renewed = self.rotate(tokens["refresh"])

        self.assertNotEqual(renewed["refresh"], tokens["refresh"])
        self.assertEqual(self.refresh(tokens["refresh"]).status_code, 401)
        self.assertEqual(self.refresh(renewed["refresh"]).status_code, 200)
        self.assertEqual(int(AccessToken(renewed["access"])["user_id"]), self.user.pk)

    def test_the_new_token_lasts_a_full_refresh_lifetime_from_now(self):
        tokens = self.sign_in_renewable()
        first = RefreshToken(tokens["refresh"])

        renewed = RefreshToken(self.rotate(tokens["refresh"])["refresh"])

        left = renewed["exp"] - int(time.time())
        self.assertLessEqual(left, 7 * DAY)
        self.assertGreater(left, 7 * DAY - SLACK)
        self.assertGreaterEqual(renewed["exp"], first["exp"])
        self.assertEqual(renewed[SESSION_UNTIL_CLAIM], renewed["exp"])
        self.assertNotIn(REMEMBER_UNTIL_CLAIM, renewed.payload)

    def test_the_renewed_token_is_the_same_renewable_sign_in(self):
        tokens = self.sign_in_renewable()
        first = RefreshToken(tokens["refresh"])

        renewed = RefreshToken(self.rotate(tokens["refresh"])["refresh"])

        self.assertEqual(renewed[SESSION_CLAIM], first[SESSION_CLAIM])
        self.assertEqual(renewed[SIGNED_IN_CLAIM], first[SIGNED_IN_CLAIM])
        self.assertIs(renewed[RENEWABLE_CLAIM], True)
        self.assertNotEqual(renewed["jti"], first["jti"])

    def test_a_token_without_sign_in_claims_keeps_its_age(self):
        old = RefreshToken.for_user(self.user)
        old[RENEWABLE_CLAIM] = True
        old[PASSWORD_CLAIM] = self.user.get_session_auth_hash()
        issued = int(time.time()) - 3 * DAY
        old["iat"] = issued
        self.assertNotIn(SIGNED_IN_CLAIM, old.payload)
        self.assertNotIn(SESSION_CLAIM, old.payload)

        renewed = RefreshToken(self.rotate(str(old))["refresh"])

        self.assertEqual(renewed[SIGNED_IN_CLAIM], issued)
        self.assertEqual(renewed[SESSION_CLAIM], str(old["jti"]))

    @override_settings(REMEMBER_ME_DAYS=30)
    def test_a_remembered_sign_in_stays_remembered(self):
        tokens = self.sign_in_renewable(remember_me=True)

        renewed = RefreshToken(self.rotate(tokens["refresh"])["refresh"])

        left = renewed["exp"] - int(time.time())
        self.assertGreater(left, 30 * DAY - SLACK)
        self.assertEqual(renewed[REMEMBER_UNTIL_CLAIM], renewed["exp"])

    def test_the_new_token_is_known_to_the_blacklist(self):
        tokens = self.sign_in_renewable()

        renewed = RefreshToken(self.rotate(tokens["refresh"])["refresh"])

        self.assertTrue(OutstandingToken.objects.filter(jti=renewed["jti"]).exists())


class LostAnswerTest(RotationTestCase):
    def rotated_at(self, token: str) -> datetime.datetime:
        family = SignInFamily.objects.get(
            sign_in_id=SignedRefreshToken(token)[SESSION_CLAIM]
        )
        assert family.rotated_at is not None
        return family.rotated_at

    def test_a_retry_within_the_window_gets_the_same_successor(self):
        tokens = self.sign_in_renewable()
        unseen = self.rotate(tokens["refresh"])

        retried = self.rotate(tokens["refresh"])
        again = self.rotate(tokens["refresh"])

        self.assertEqual(retried["refresh"], unseen["refresh"])
        self.assertEqual(again["refresh"], unseen["refresh"])
        self.assertNotEqual(retried["access"], unseen["access"])
        self.assertEqual(self.refresh(unseen["refresh"]).status_code, 200)
        self.rotate(unseen["refresh"])

    def test_the_replayed_successor_keeps_every_claim_of_the_sign_in(self):
        tokens = self.sign_in_renewable()
        first = RefreshToken(self.rotate(tokens["refresh"])["refresh"])

        replayed = RefreshToken(self.rotate(tokens["refresh"])["refresh"])

        self.assertEqual(replayed.payload, first.payload)
        self.assertIs(replayed[RENEWABLE_CLAIM], True)
        self.assertEqual(
            replayed[SESSION_CLAIM],
            SignedRefreshToken(tokens["refresh"])[SESSION_CLAIM],
        )
        self.assertEqual(
            replayed[PASSWORD_CLAIM],
            SignedRefreshToken(tokens["refresh"])[PASSWORD_CLAIM],
        )
        self.assertEqual(
            AccessToken(self.rotate(tokens["refresh"])["access"])[SESSION_CLAIM],
            replayed[SESSION_CLAIM],
        )

    def test_retries_do_not_move_the_window_on(self):
        tokens = self.sign_in_renewable()
        renewed = self.rotate(tokens["refresh"])
        rotated_at = self.rotated_at(tokens["refresh"])

        with patch(
            "django.utils.timezone.now",
            return_value=rotated_at + datetime.timedelta(seconds=40),
        ):
            retried = self.rotate(tokens["refresh"])
        self.assertEqual(retried["refresh"], renewed["refresh"])
        self.assertEqual(self.rotated_at(tokens["refresh"]), rotated_at)
        with patch(
            "django.utils.timezone.now",
            return_value=rotated_at + datetime.timedelta(seconds=80),
        ):
            late = self.refresh(tokens["refresh"], rotate=True)

        self.assertEqual(late.status_code, 401)
        self.assertEqual(self.refresh(renewed["refresh"]).status_code, 401)

    def test_a_retry_after_the_grace_window_ends_the_sign_in(self):
        tokens = self.sign_in_renewable()
        renewed = self.rotate(tokens["refresh"])
        self.age_last_rotation(tokens["refresh"], ROTATION_GRACE.total_seconds() + 1)

        self.assertEqual(self.refresh(tokens["refresh"], rotate=True).status_code, 401)
        self.assertEqual(self.refresh(renewed["refresh"]).status_code, 401)
        self.assertEqual(self.refresh(renewed["refresh"], rotate=True).status_code, 401)

    def test_no_retry_brings_back_a_successor_that_was_blacklisted(self):
        tokens = self.sign_in_renewable()
        renewed = RefreshToken(self.rotate(tokens["refresh"])["refresh"])
        BlacklistedToken.objects.create(
            token=OutstandingToken.objects.get(jti=renewed["jti"])
        )

        self.assertEqual(self.refresh(tokens["refresh"], rotate=True).status_code, 401)

    def test_a_rotation_that_finds_the_token_blacklisted_already_is_refused(self):
        tokens = self.sign_in_renewable()
        token = RefreshToken(tokens["refresh"])
        outstanding = OutstandingToken.objects.get(jti=token["jti"])

        original = BlacklistedToken.objects.get_or_create

        def blacklisted_in_between(**kwargs):
            original(token=outstanding)
            return original(**kwargs)

        with patch.object(
            BlacklistedToken.objects, "get_or_create", blacklisted_in_between
        ):
            response = self.refresh(tokens["refresh"], rotate=True)

        self.assertEqual(response.status_code, 401)
        self.assertEqual(OutstandingToken.objects.filter(user=self.user).count(), 1)


class ReuseTest(RotationTestCase):
    def test_an_older_token_ends_the_whole_sign_in(self):
        tokens = self.sign_in_renewable()
        second = self.rotate(tokens["refresh"])
        third = self.rotate(second["refresh"])

        reused = self.refresh(tokens["refresh"], rotate=True)

        self.assertEqual(reused.status_code, 401)
        self.assertEqual(self.refresh(third["refresh"]).status_code, 401)
        self.assertEqual(self.refresh(third["refresh"], rotate=True).status_code, 401)

    def test_a_plain_refresh_with_a_rotated_away_token_ends_the_sign_in(self):
        tokens = self.sign_in_renewable()
        second = self.rotate(tokens["refresh"])
        third = self.rotate(second["refresh"])

        self.assertEqual(self.refresh(tokens["refresh"]).status_code, 401)
        self.assertEqual(self.refresh(third["refresh"]).status_code, 401)

    def test_a_plain_refresh_racing_a_rotation_keeps_the_winner_valid(self):
        tokens = self.sign_in_renewable()

        plain = self.refresh(tokens["refresh"])
        renewed = self.rotate(tokens["refresh"])
        late = self.refresh(tokens["refresh"])

        self.assertEqual(plain.status_code, 200)
        self.assertEqual(late.status_code, 401)
        self.assertEqual(self.refresh(renewed["refresh"]).status_code, 200)

    def test_another_sign_in_of_the_user_is_not_touched(self):
        tokens = self.sign_in_renewable()
        other = self.sign_in_renewable()
        second = self.rotate(tokens["refresh"])
        self.rotate(second["refresh"])

        self.refresh(tokens["refresh"], rotate=True)

        self.assertEqual(self.refresh(other["refresh"]).status_code, 200)


class EndingTest(RotationTestCase):
    def test_logout_after_a_rotation_ends_the_renewed_sign_in(self):
        tokens = self.sign_in_renewable()
        renewed = self.rotate(tokens["refresh"])

        response = self.log_out(renewed["refresh"])

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.refresh(renewed["refresh"]).status_code, 401)
        self.assertEqual(self.refresh(renewed["refresh"], rotate=True).status_code, 401)
        self.assertEqual(self.refresh(tokens["refresh"], rotate=True).status_code, 401)

    def test_logout_with_the_token_a_rotation_replaced_ends_its_successor(self):
        tokens = self.sign_in_renewable()
        unseen = self.rotate(tokens["refresh"])

        self.log_out(tokens["refresh"])

        self.assertEqual(self.refresh(unseen["refresh"]).status_code, 401)
        self.assertEqual(self.refresh(tokens["refresh"], rotate=True).status_code, 401)

    def test_a_rotation_that_arrives_after_the_logout_is_refused(self):
        tokens = self.sign_in_renewable()

        self.assertEqual(self.log_out(tokens["refresh"]).status_code, 200)

        self.assertEqual(self.refresh(tokens["refresh"], rotate=True).status_code, 401)

    def test_logout_of_a_sign_in_that_is_not_renewable_works_as_before(self):
        tokens = self.sign_in()

        self.assertEqual(self.log_out(tokens["refresh"]).status_code, 200)
        self.assertEqual(self.log_out(tokens["refresh"]).status_code, 401)
        self.assertEqual(self.refresh(tokens["refresh"]).status_code, 401)

    def test_a_password_change_ends_a_renewed_sign_in(self):
        tokens = self.sign_in_renewable()
        renewed = self.rotate(tokens["refresh"])

        self.user.set_password("a-new-password")
        save_user_fields(self.user, ["password"])

        self.assertEqual(self.refresh(renewed["refresh"]).status_code, 401)
        self.assertEqual(self.refresh(renewed["refresh"], rotate=True).status_code, 401)
        self.assertEqual(self.refresh(tokens["refresh"], rotate=True).status_code, 401)

    def test_a_deactivated_account_cannot_rotate(self):
        tokens = self.sign_in_renewable()
        self.user.is_active = False
        self.user.save(update_fields=["is_active"])

        self.assertEqual(self.refresh(tokens["refresh"], rotate=True).status_code, 401)
        self.assertFalse(
            BlacklistedToken.objects.filter(
                token__jti=RefreshToken(tokens["refresh"])["jti"]
            ).exists()
        )

    def test_a_rotate_flag_that_is_not_a_boolean_is_a_400(self):
        tokens = self.sign_in_renewable()

        response = self.refresh(tokens["refresh"], rotate="sometimes")

        self.assertEqual(response.status_code, 400)

    def test_an_expired_sign_in_family_is_forgotten(self):
        tokens = self.sign_in_renewable()
        self.rotate(tokens["refresh"])
        SignInFamily.objects.update(
            expires_at=timezone.now() - datetime.timedelta(seconds=1)
        )

        self.rotate(self.sign_in_renewable()["refresh"])

        self.assertEqual(SignInFamily.objects.count(), 1)
