from django.conf import settings
from django.http import HttpRequest, HttpResponse
from django.test import SimpleTestCase

from api.models import library_share
from api.sharing.middleware import OneReadOfLibrarySharesMiddleware

MIDDLEWARE_PATH = "api.sharing.middleware.OneReadOfLibrarySharesMiddleware"
AUTHENTICATION_PATH = "django.contrib.auth.middleware.AuthenticationMiddleware"


class OneReadOfLibrarySharesMiddlewareTest(SimpleTestCase):
    def test_every_request_reads_the_shares_once(self) -> None:
        self.assertIn(MIDDLEWARE_PATH, settings.MIDDLEWARE)

    def test_it_runs_after_authentication(self) -> None:
        self.assertLess(
            settings.MIDDLEWARE.index(AUTHENTICATION_PATH),
            settings.MIDDLEWARE.index(MIDDLEWARE_PATH),
        )

    def test_a_request_gets_its_own_read_that_ends_with_it(self) -> None:
        seen: list[object] = []

        def view(_request: HttpRequest) -> HttpResponse:
            seen.append(library_share._RECEIVED_IN_REQUEST.get())
            return HttpResponse()

        middleware = OneReadOfLibrarySharesMiddleware(view)
        middleware(HttpRequest())
        middleware(HttpRequest())

        self.assertEqual([{}, {}], seen)
        self.assertIsNot(seen[0], seen[1])
        self.assertIsNone(library_share._RECEIVED_IN_REQUEST.get())
