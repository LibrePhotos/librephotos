import ctypes
import os
import sys
import tempfile
import threading
from pathlib import Path
from unittest import skipUnless
from unittest.mock import MagicMock, patch

from django.test import SimpleTestCase

from api.tests.stubs import stub_modules
from librephotos import file_manager
from librephotos.macos_app import MainThread

ODD_NAMES = (
    "Urlaub, Ostsee (1).jpg",
    "Grüße aus Köln ß.jpg",
    "100% %TEMP% & ^1^.jpg",
    "Oma's [Geburtstag] {70}!.jpg",
    " leading space; semicolon=1.jpg",
    "-n.jpg",
    "日本 🎉.jpg",
)


class FinderTest(SimpleTestCase):
    def setUp(self):
        self.appkit = MagicMock()
        self.foundation = MagicMock()
        self.foundation.NSURL.fileURLWithPath_isDirectory_ = lambda path, folder: (
            path,
            folder,
        )
        self.select = self.appkit.NSWorkspace.sharedWorkspace.return_value.activateFileViewerSelectingURLs_
        self.enterContext(
            stub_modules({"AppKit": self.appkit, "Foundation": self.foundation})
        )
        self.enterContext(patch.object(file_manager.sys, "platform", "darwin"))

    def test_every_file_is_selected(self):
        paths = [f"/Volumes/FOTOS/2024/{name}" for name in ODD_NAMES]
        file_manager.show_files(paths)
        self.select.assert_called_once_with([(path, False) for path in paths])

    def test_finder_is_asked_on_the_main_thread(self):
        main_thread = MainThread()
        asked_on = []
        self.select.side_effect = lambda urls: asked_on.append(
            threading.current_thread()
        )
        worker = threading.Thread(
            target=file_manager.show_files, args=(["/photos/1.jpg"], main_thread)
        )
        worker.start()
        while not main_thread._pending:
            worker.join(0.01)
        main_thread._take_pending()[0]()
        worker.join(5)
        self.assertEqual(asked_on, [threading.current_thread()])


class NoFileManagerTest(SimpleTestCase):
    def test_another_system_says_so(self):
        with (
            patch.object(file_manager.sys, "platform", "freebsd14"),
            self.assertRaises(OSError),
        ):
            file_manager.show_files(["/photos/1.jpg"])


@skipUnless(sys.platform == "win32", "asks the Windows shell")
class ExplorerTest(SimpleTestCase):
    def setUp(self):
        self.folder = os.path.realpath(
            self.enterContext(tempfile.TemporaryDirectory(ignore_cleanup_errors=True))
        )
        self.opened = []
        self.failures = 0
        self.enterContext(patch.object(file_manager, "_open_folder", self._opened))
        self.enterContext(patch.object(file_manager, "AGAIN_SECONDS", 0))

    def _opened(self, folder, items):
        if self.failures:
            self.failures -= 1
            raise OSError("The window opened, but nothing was selected")
        shell32 = ctypes.WinDLL("shell32")
        shell32.ILCombine.restype = ctypes.c_void_p
        self.opened.append(
            [
                self._path(folder),
                *(
                    self._path(
                        ctypes.c_void_p(
                            shell32.ILCombine(folder, ctypes.c_void_p(item))
                        )
                    )
                    for item in items
                ),
            ]
        )

    def _path(self, item):
        path = ctypes.create_unicode_buffer(1024)
        found = ctypes.WinDLL("shell32").SHGetPathFromIDListEx(item, path, 1024, 0)
        self.assertTrue(found)
        return path.value

    def photo(self, *parts):
        path = os.path.join(self.folder, *parts)
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        Path(path).write_bytes(b"jpeg")
        return path

    def test_the_shell_finds_every_name(self):
        for name in ODD_NAMES:
            with self.subTest(name=ascii(name)):
                path = self.photo("2024, Sommer & 50%", name)
                file_manager.show_files([path])
                self.assertEqual(self.opened.pop(), [os.path.dirname(path), path])

    def test_several_files_of_one_photo(self):
        paths = [self.photo("IMG_1.jpg"), self.photo("IMG_1.cr2")]
        file_manager.show_files(paths)
        self.assertEqual(self.opened, [[self.folder, *paths]])

    def test_a_path_as_the_scan_wrote_it(self):
        path = self.photo("2024", "IMG_1.jpg")
        file_manager.show_files([self.folder.replace(os.sep, "/") + "/2024\\IMG_1.jpg"])
        self.assertEqual(self.opened, [[os.path.dirname(path), path]])

    def test_explorer_is_asked_again_when_it_selected_nothing(self):
        path = self.photo("IMG_1.jpg")
        self.failures = 2
        file_manager.show_files([path])
        self.assertEqual(self.opened, [[self.folder, path]])

    def test_explorer_is_not_asked_forever(self):
        self.failures = 3
        with self.assertRaises(OSError):
            file_manager.show_files([self.photo("IMG_1.jpg")])
        self.assertEqual(self.opened, [])

    def test_a_file_that_is_gone_opens_nothing(self):
        with self.assertRaises(OSError):
            file_manager.show_files([os.path.join(self.folder, "gone.jpg")])
        self.assertEqual(self.opened, [])
