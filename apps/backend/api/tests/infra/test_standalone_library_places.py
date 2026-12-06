import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from django.conf import settings
from django.test import SimpleTestCase

BACKEND_ROOT = Path(settings.BASE_DIR).parent
PROBE = """
import json
import librephotos.settings.{module} as module
print(json.dumps([module.LIBRARY_ON_ANY_DRIVE, module.DATA_ROOT]))
"""


class LibraryPlacesSettingsTest(SimpleTestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = os.path.realpath(folder.name)

    def settings_of(self, module, **environment):
        environ = {key: os.environ[key] for key in os.environ if key != "PHOTOS"}
        environ.update(
            BASE_DATA=self.home,
            BASE_LOGS=self.home,
            HOME=self.home,
            USERPROFILE=self.home,
            SECRET_KEY="x",
            DB_BACKEND="sqlite",
            PYTHONPATH=str(BACKEND_ROOT),
            **environment,
        )
        result = subprocess.run(
            [sys.executable, "-c", PROBE.format(module=module)],
            capture_output=True,
            text=True,
            check=True,
            cwd=BACKEND_ROOT,
            env=environ,
        )
        return json.loads(result.stdout.strip().splitlines()[-1])

    def test_the_desktop_program_takes_photos_from_every_drive(self):
        self.assertEqual(self.settings_of("standalone"), [True, self.home])

    def test_a_photos_folder_restricts_the_desktop_program(self):
        photos = os.path.join(self.home, "photos")

        self.assertEqual(self.settings_of("standalone", PHOTOS=photos), [False, photos])

    def test_a_container_stays_restricted_to_its_data_root(self):
        any_drive, data_root = self.settings_of("production_noproxy")

        self.assertFalse(any_drive)
        self.assertEqual(data_root, os.path.join(self.home, "data"))
