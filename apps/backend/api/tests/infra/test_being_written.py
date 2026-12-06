import os
import sys
import tempfile
from unittest import TestCase, skipUnless

from api.runtime.being_written import being_written


class BeingWrittenTest(TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = os.path.join(folder.name, "a.jpg")

    @skipUnless(sys.platform == "win32", "only Windows can tell")
    def test_a_file_somebody_writes_is_told_from_a_finished_one(self):
        with open(self.path, "wb") as copy:
            copy.write(b"half")
            copy.flush()
            self.assertTrue(being_written(self.path))
        self.assertFalse(being_written(self.path))

    def test_a_file_somebody_only_reads_is_finished(self):
        with open(self.path, "wb") as copy:
            copy.write(b"whole")
        with open(self.path, "rb"):
            self.assertFalse(being_written(self.path))

    def test_a_file_that_is_gone_is_not_being_written(self):
        self.assertFalse(being_written(self.path))
