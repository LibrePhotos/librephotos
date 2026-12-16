import os
import tempfile

from constance.test import override_config
from django.test import TestCase

from api.directory_watcher.utils import should_skip, walk_directory, walk_files


@override_config(SKIP_PATTERNS="")
class SystemFoldersSkippedTest(TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.library = folder.name

    def _photo(self, *parts: str) -> str:
        path = os.path.join(self.library, *parts)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as handle:
            handle.write(b"jpeg")
        return path

    def _walked(self) -> list[str]:
        found: list[str] = []
        walk_directory(self.library, found)
        return sorted(found)

    def test_the_folders_of_a_nas_are_left_out(self) -> None:
        kept = self._photo("2024", "beach.jpg")
        self._photo("2024", "@eaDir", "beach.jpg", "SYNOPHOTO_THUMB_XL.jpg")
        self._photo("#recycle", "deleted.jpg")
        self._photo("#snapshot", "GMT-2024", "beach.jpg")
        self._photo("@Recycle", "deleted.jpg")

        self.assertEqual([kept], self._walked())

    def test_the_letter_case_does_not_matter(self) -> None:
        self._photo("$Recycle.Bin", "S-1-5", "deleted.jpg")

        self.assertEqual([], self._walked())

    def test_a_name_that_only_contains_one_is_kept(self) -> None:
        kept = [
            self._photo("#recycled art", "poster.jpg"),
            self._photo("My @eaDir backup", "beach.jpg"),
        ]

        self.assertEqual(sorted(kept), self._walked())

    def test_a_file_named_on_its_own_is_left_out_too(self) -> None:
        deleted = self._photo("#recycle", "deleted.jpg")
        found: list[str] = []

        walk_files([deleted], found)

        self.assertEqual([], found)

    def test_windows_separators_count(self) -> None:
        self.assertTrue(should_skip(r"D:\Photos\@eaDir\beach.jpg", []))

    @override_config(SKIP_PATTERNS="drafts")
    def test_the_site_setting_still_applies(self) -> None:
        self._photo("drafts", "beach.jpg")

        self.assertEqual([], self._walked())
