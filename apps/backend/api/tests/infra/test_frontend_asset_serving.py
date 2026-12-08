import sys
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch

from django.http import Http404, HttpResponseBase
from django.test import RequestFactory, SimpleTestCase, override_settings

from librephotos import standalone
from librephotos.frontend_assets import serve_frontend_asset


@contextmanager
def windows_install(
    install_type: str, executable: str | None = r"C:\LibrePhotos\librephotos.exe"
) -> Iterator[None]:
    with (
        override_settings(INSTALL_TYPE=install_type),
        patch.object(sys, "platform", "win32"),
        patch.object(standalone, "standalone_executable", return_value=executable),
    ):
        yield


class FrontendAssetServingTest(SimpleTestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.assets = Path(self.temporary.name) / "frontend_build" / "assets"
        self.assets.mkdir(parents=True)
        self.factory = RequestFactory()

    def write_asset(self, name: str, content: bytes) -> None:
        path = self.assets / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)

    def asset_response(self, name: str) -> HttpResponseBase:
        request = self.factory.get(f"/assets/{name}")
        return serve_frontend_asset(request, name, document_root=str(self.assets))

    def test_windows_standalone_serves_shipped_javascript_as_javascript(self) -> None:
        for name in ("index-synthetic.js", "index-synthetic.mjs"):
            self.write_asset(name, b"export const firstPartyBundle = true;\n")
        with (
            windows_install("windows"),
            patch("mimetypes.guess_type", return_value=("text/plain", None)),
        ):
            for name in ("index-synthetic.js", "index-synthetic.mjs"):
                with self.subTest(name=name):
                    response = self.asset_response(name)
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(
                        response.headers["Content-Type"], "text/javascript"
                    )
                    self.assertEqual(
                        b"".join(response.streaming_content),
                        b"export const firstPartyBundle = true;\n",
                    )
                    response.close()

    def test_no_proxy_mode_keeps_the_platform_javascript_type(self) -> None:
        self.write_asset(
            "index-synthetic.js", b"export const firstPartyBundle = true;\n"
        )
        with (
            windows_install("docker"),
            patch("mimetypes.guess_type", return_value=("text/plain", None)),
        ):
            response = self.asset_response("index-synthetic.js")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers["Content-Type"], "text/plain")
            response.close()

    def test_an_uncompiled_windows_install_keeps_the_platform_javascript_type(
        self,
    ) -> None:
        self.write_asset(
            "index-synthetic.js", b"export const firstPartyBundle = true;\n"
        )
        with (
            windows_install("windows", executable=None),
            patch("mimetypes.guess_type", return_value=("text/plain", None)),
        ):
            response = self.asset_response("index-synthetic.js")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers["Content-Type"], "text/plain")
            response.close()

    def test_a_non_windows_install_keeps_the_platform_javascript_type(self) -> None:
        self.write_asset(
            "index-synthetic.js", b"export const firstPartyBundle = true;\n"
        )
        with (
            windows_install("windows"),
            patch.object(sys, "platform", "linux"),
            patch("mimetypes.guess_type", return_value=("text/plain", None)),
        ):
            response = self.asset_response("index-synthetic.js")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers["Content-Type"], "text/plain")
            response.close()

    def test_other_bundle_assets_keep_their_response_type(self) -> None:
        self.write_asset("style-synthetic.css", b"html { color: black; }\n")
        with (
            windows_install("windows"),
            patch("mimetypes.guess_type", return_value=("text/plain", None)),
        ):
            response = self.asset_response("style-synthetic.css")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers["Content-Type"], "text/plain")
            response.close()

    def test_missing_bundle_assets_keep_django_not_found_behavior(self) -> None:
        with windows_install("windows"), self.assertRaises(Http404):
            self.asset_response("missing-synthetic.js")
