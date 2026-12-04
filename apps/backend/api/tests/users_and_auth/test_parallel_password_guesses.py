import threading
from collections.abc import Callable
from types import SimpleNamespace
from unittest import mock

from django.core.cache import cache
from django.test import SimpleTestCase
from rest_framework.authentication import BasicAuthentication
from rest_framework.exceptions import AuthenticationFailed, Throttled, ValidationError
from rest_framework.request import Request
from rest_framework.test import APIRequestFactory
from rest_framework.throttling import SimpleRateThrottle

import api.serializers.user as user_serializers
from api.accounts import throttling
from api.accounts.authentication import ThrottledBasicAuthentication
from api.models import User

GUESSES = 10
LIMIT = 3


class HeldChecks:
    def __init__(self, guesses: int) -> None:
        self.guesses = guesses
        self.entered = 0
        self.finished = 0
        self.condition = threading.Condition()
        self.release = threading.Event()

    def wrong_password(self, *args: object) -> bool:
        with self.condition:
            self.entered += 1
            self.condition.notify_all()
        self.release.wait(timeout=10)
        return False

    def done(self) -> None:
        with self.condition:
            self.finished += 1
            self.condition.notify_all()

    def run(self, guess: Callable[[], object]) -> list[str]:
        outcomes: list[str] = []
        lock = threading.Lock()

        def one() -> None:
            try:
                guess()
                outcome = "passed"
            except Throttled:
                outcome = "throttled"
            except ValidationError, AuthenticationFailed:
                outcome = "wrong"
            with lock:
                outcomes.append(outcome)
            self.done()

        threads = [threading.Thread(target=one) for _ in range(self.guesses)]
        for thread in threads:
            thread.start()
        with self.condition:
            self.condition.wait_for(
                lambda: self.entered + self.finished >= self.guesses, timeout=10
            )
        self.release.set()
        for thread in threads:
            thread.join(timeout=10)
        return sorted(outcomes)


class ParallelPasswordGuessesTest(SimpleTestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        rates = mock.patch.dict(
            SimpleRateThrottle.THROTTLE_RATES,
            {
                "auth": f"{LIMIT}/minute",
                "current_password": f"{LIMIT}/hour",
                "current_password_account": "100/hour",
            },
        )
        rates.start()
        self.addCleanup(rates.stop)

    def test_parallel_current_passwords_check_at_most_the_budget(self):
        held = HeldChecks(GUESSES)
        user = User(pk=4242, username="parallel", password="stored-hash")
        request = SimpleNamespace(auth=None)

        with mock.patch.object(user_serializers, "check_password", held.wrong_password):
            outcomes = held.run(
                lambda: user_serializers.check_current_password(user, "guess", request)
            )

        self.assertEqual(held.entered, LIMIT)
        self.assertEqual(
            outcomes, ["throttled"] * (GUESSES - LIMIT) + ["wrong"] * LIMIT
        )

    def test_parallel_basic_auth_guesses_check_at_most_the_budget(self):
        held = HeldChecks(GUESSES)

        def wrong_credentials(*args: object) -> tuple[User, None]:
            held.wrong_password()
            raise AuthenticationFailed("Invalid username/password.")

        def guess() -> object:
            request = Request(APIRequestFactory().get("/api/photos/"))
            return ThrottledBasicAuthentication().authenticate_credentials(
                "parallel", "guess", request
            )

        with (
            mock.patch.object(
                BasicAuthentication, "authenticate_credentials", wrong_credentials
            ),
            mock.patch.object(throttling, "sign_in_identity", str),
        ):
            outcomes = held.run(guess)

        self.assertEqual(held.entered, LIMIT)
        self.assertEqual(
            outcomes, ["throttled"] * (GUESSES - LIMIT) + ["wrong"] * LIMIT
        )
