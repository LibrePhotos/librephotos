import mimetypes
import tempfile
from pathlib import Path
from unittest.mock import patch

from django.test import RequestFactory, SimpleTestCase

from librephotos.urls import _serve_frontend_asset


class FrontendJsMimeTypeTestCase(SimpleTestCase):
    def test_js_and_mjs_assets_served_as_text_javascript_despite_registry_override(
        self,
    ):
        factory = RequestFactory()
        with tempfile.TemporaryDirectory() as tmpdir:
            root = Path(tmpdir)
            (root / "index.js").write_text(
                "export const ok = true;\n", encoding="utf-8"
            )
            (root / "chunk.mjs").write_text("export default 1;\n", encoding="utf-8")
            (root / "styles.css").write_text("body {}\n", encoding="utf-8")

            with patch.object(
                mimetypes,
                "guess_type",
                side_effect=lambda p, *a, **k: (
                    ("text/plain", None)
                    if str(p).endswith((".js", ".mjs"))
                    else ("text/css", None)
                ),
            ):
                js_resp = _serve_frontend_asset(
                    factory.get("/assets/index.js"), "index.js", document_root=tmpdir
                )
                mjs_resp = _serve_frontend_asset(
                    factory.get("/assets/chunk.mjs"), "chunk.mjs", document_root=tmpdir
                )
                css_resp = _serve_frontend_asset(
                    factory.get("/assets/styles.css"),
                    "styles.css",
                    document_root=tmpdir,
                )
                try:
                    self.assertEqual(js_resp["Content-Type"], "text/javascript")
                    self.assertEqual(mjs_resp["Content-Type"], "text/javascript")
                    self.assertEqual(css_resp["Content-Type"], "text/css")
                finally:
                    js_resp.close()
                    mjs_resp.close()
                    css_resp.close()
