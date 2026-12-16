import threading
import types
from contextlib import contextmanager
from unittest.mock import MagicMock, patch

from django.test import SimpleTestCase
from PIL import Image

from api.tests.stubs import stub_modules
from librephotos import linux_tray
from librephotos.linux_tray import CLICKED, ITEM, MENU, PROPERTIES, Icon


class FakeMenu:
    def __init__(self, *items):
        self.items = items
        self.opened = threading.Event()

    def __call__(self, icon):
        self.opened.set()


class FakeItem:
    def __init__(self, text, submenu=None, enabled=True, visible=True, checked=None):
        self.text = text
        self.submenu = submenu
        self.enabled = enabled
        self.visible = visible
        self.checked = checked
        self.clicked = threading.Event()

    def __call__(self, icon):
        self.clicked.set()


class SeparatorItem:
    submenu = None


@contextmanager
def fake_pystray(separator):
    module = types.ModuleType("pystray")
    module.Menu = types.SimpleNamespace(SEPARATOR=separator)
    with stub_modules({"pystray": module}):
        yield


class IconTest(SimpleTestCase):
    def setUp(self):
        self.open = FakeItem("Open my photos")
        self.status = FakeItem("LibrePhotos is running", enabled=False)
        self.login = FakeItem("Start_at login", checked=True)
        self.separator = SeparatorItem()
        self.more = FakeItem("More", submenu=FakeMenu(self.login))
        self.menu = FakeMenu(self.open, self.separator, self.status, self.more)
        self.enterContext(fake_pystray(self.separator))
        image = Image.new("RGBA", (4, 4), (10, 20, 30, 255))
        self.icon = Icon("librephotos", image, "LibrePhotos", self.menu)

    def ask(self, interface, member, *body):
        answer = self.icon.answer(interface, member, body)
        self.assertIsNotNone(answer, member)
        return answer.body

    def test_the_picture_is_in_the_order_a_panel_reads(self):
        width, height, pixels = linux_tray.pixmap(
            Image.new("RGBA", (4, 4), (10, 20, 30, 255)), 22
        )
        self.assertEqual((width, height, len(pixels)), (22, 22, 22 * 22 * 4))
        self.assertEqual(pixels[:4], bytes((255, 10, 20, 30)))

    def test_the_panel_reads_what_the_icon_is(self):
        [found] = self.ask(PROPERTIES, "GetAll", ITEM)
        self.assertEqual(found["Title"], ("s", "LibrePhotos"))
        self.assertEqual(found["Status"], ("s", "Passive"))
        self.assertEqual(found["Menu"], ("o", linux_tray.MENU_PATH))
        self.icon.visible = True
        self.icon.title = "LibrePhotos is running"
        self.assertEqual(
            self.ask(PROPERTIES, "Get", ITEM, "Status"), (("s", "Active"),)
        )
        self.assertEqual(
            self.ask(PROPERTIES, "Get", ITEM, "Title"),
            (("s", "LibrePhotos is running"),),
        )

    def test_the_whole_menu(self):
        revision, (number, root, children) = self.ask(MENU, "GetLayout", 0, -1, [])
        self.assertEqual((revision, number), (1, 0))
        self.assertEqual(root, {"children-display": ("s", "submenu")})
        shown = [properties for _, (_, properties, _) in children]
        self.assertEqual(shown[0]["label"], ("s", "Open my photos"))
        self.assertEqual(shown[1]["type"], ("s", "separator"))
        self.assertEqual(shown[2]["enabled"], ("b", False))
        self.assertEqual(shown[3]["children-display"], ("s", "submenu"))
        [(_, (_, login, _))] = children[3][1][2]
        self.assertEqual(login["label"], ("s", "Start__at login"))
        self.assertEqual(login["toggle-state"], ("i", 1))

    def test_a_part_of_the_menu(self):
        _, (number, properties, children) = self.ask(MENU, "GetLayout", 4, -1, [])
        self.assertEqual((number, properties["label"]), (4, ("s", "More")))
        self.assertEqual(len(children), 1)
        [group] = self.ask(MENU, "GetGroupProperties", [1, 5, 99], [])
        self.assertEqual([found[0] for found in group], [1, 5])
        self.assertEqual(
            self.ask(MENU, "GetProperty", 1, "label"), (("s", "Open my photos"),)
        )
        self.assertIsNone(self.icon.answer(MENU, "GetProperty", (1, "nothing")))

    def test_a_click_runs_the_item(self):
        self.ask(MENU, "Event", 1, CLICKED, ("i", 0), 0)
        self.assertTrue(self.open.clicked.wait(5))
        self.ask(MENU, "EventGroup", [(5, CLICKED, ("i", 0), 0)])
        self.assertTrue(self.login.clicked.wait(5))
        self.ask(ITEM, "Activate", 0, 0)
        self.assertTrue(self.menu.opened.wait(5))

    def test_what_is_greyed_out_or_gone_does_nothing(self):
        with patch.object(linux_tray.threading, "Thread") as thread:
            self.ask(MENU, "Event", 3, CLICKED, ("i", 0), 0)
            self.ask(MENU, "Event", 99, CLICKED, ("i", 0), 0)
            self.ask(MENU, "Event", 1, "hovered", ("i", 0), 0)
        thread.assert_not_called()

    def test_questions_nobody_answers(self):
        for interface, member, body in (
            (MENU, "Nonsense", ()),
            (ITEM, "Nonsense", ()),
            ("org.example", "Get", ()),
            (PROPERTIES, "Get", (ITEM, "Nonsense")),
            (PROPERTIES, "Get", ("org.example", "Title")),
        ):
            with self.subTest(interface=interface, member=member):
                self.assertIsNone(self.icon.answer(interface, member, body))

    def test_a_changed_menu_has_a_new_number(self):
        self.icon.update_menu()
        self.login.checked = False
        revision, _ = self.ask(MENU, "GetLayout", 0, -1, [])
        self.assertEqual(revision, 2)
        self.assertEqual(self.ask(MENU, "GetProperty", 5, "toggle-state"), (("i", 0),))

    def test_without_a_desktop_session_it_says_so(self):
        module = types.ModuleType("jeepney.io.threading")
        module.ReceiveStopped = type("ReceiveStopped", (Exception,), {})
        module.open_dbus_connection = MagicMock()
        with (
            stub_modules({"jeepney.io.threading": module}),
            patch.object(linux_tray.linux_desktop, "bus_address", return_value=None),
            self.assertRaises(OSError),
        ):
            self.icon.run(MagicMock())
