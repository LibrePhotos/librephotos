import base64
import json
import os

import numpy as np
from django.test import SimpleTestCase

from api.tests.editing import render_goldens

LEVELS = 1


class RenderGoldensTest(SimpleTestCase):
    def setUp(self):
        if os.environ.get("UPDATE_RENDER_GOLDENS"):
            render_goldens.GOLDEN_PATH.write_text(
                render_goldens.golden_text(), encoding="utf-8", newline="\n"
            )
        self.committed = json.loads(
            render_goldens.GOLDEN_PATH.read_text(encoding="utf-8")
        )

    def test_the_committed_renders_are_current(self):
        fresh = render_goldens.generate()
        self.assertEqual(self.committed["format"], fresh["format"])
        self.assertEqual(self.committed["scenes"], fresh["scenes"])
        self.assertEqual(len(self.committed["cases"]), len(fresh["cases"]))
        for committed, case in zip(
            self.committed["cases"], fresh["cases"], strict=True
        ):
            with self.subTest(case=case["name"]):
                old, new = dict(committed), dict(case)
                before = np.frombuffer(base64.b64decode(old.pop("pixels")), np.uint8)
                after = np.frombuffer(base64.b64decode(new.pop("pixels")), np.uint8)
                self.assertEqual(old, new)
                np.testing.assert_allclose(
                    before.astype(int), after.astype(int), atol=LEVELS, rtol=0
                )

    def test_the_file_is_small(self):
        self.assertLess(render_goldens.GOLDEN_PATH.stat().st_size, 60_000)
