import tempfile
from pathlib import Path
from unittest.mock import patch

from django.http import Http404, HttpResponseBase
from django.test import RequestFactory, SimpleTestCase

from librephotos.frontend_assets import serve_frontend_asset

BUNDLE = b"export const firstPartyBundle = true;\n"


class FrontendAssetServingTest(SimpleTestCase):
    def setUp(self) -> None:
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.factory = RequestFactory()
        registry = patch("mimetypes.guess_type", return_value=("text/plain", None))
        registry.start()
        self.addCleanup(registry.stop)

    def serve(self, name: str) -> HttpResponseBase:
        response = serve_frontend_asset(
            self.factory.get(f"/{name}"), name, document_root=str(self.root)
        )
        self.addCleanup(response.close)
        return response

    def test_javascript_ignores_a_text_plain_registry_mapping(self) -> None:
        for name in ("index-synthetic.js", "chunk-synthetic.mjs", "closed-page.js"):
            (self.root / name).write_bytes(BUNDLE)
            with self.subTest(name=name):
                response = self.serve(name)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.headers["Content-Type"], "text/javascript")
                self.assertEqual(b"".join(response.streaming_content), BUNDLE)

    def test_other_bundle_files_keep_the_guessed_type(self) -> None:
        (self.root / "style-synthetic.css").write_bytes(b"html { color: black; }\n")
        response = self.serve("style-synthetic.css")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["Content-Type"], "text/plain")

    def test_a_missing_file_is_still_not_found(self) -> None:
        with self.assertRaises(Http404):
            self.serve("missing-synthetic.js")
