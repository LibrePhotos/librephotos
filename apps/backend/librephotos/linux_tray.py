from __future__ import annotations

import os
import threading
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from librephotos import linux_desktop

if TYPE_CHECKING:
    import pystray
    from jeepney import Message
    from jeepney.io.threading import DBusConnection
    from PIL import Image

ITEM = "org.kde.StatusNotifierItem"
WATCHER = "org.kde.StatusNotifierWatcher"
WATCHER_PATH = "/StatusNotifierWatcher"
MENU = "com.canonical.dbusmenu"
PROPERTIES = "org.freedesktop.DBus.Properties"
ITEM_PATH = "/StatusNotifierItem"
MENU_PATH = "/MenuBar"
ICON_SIZES = (22, 32, 48)
ROOT = 0
CLICKED = "clicked"

Variant = tuple[str, Any]
Node = tuple[int, dict[str, Variant], list[Variant]]


@dataclass(frozen=True)
class Answer:
    signature: str | None = None
    body: tuple[Any, ...] = ()


def pixmap(image: Image.Image, size: int) -> tuple[int, int, bytes]:
    rgba = image.convert("RGBA").resize((size, size))
    red, green, blue, alpha = rgba.split()
    channels = (band.tobytes() for band in (alpha, red, green, blue))
    pixels = bytearray(size * size * 4)
    for offset, channel in enumerate(channels):
        pixels[offset::4] = channel
    return size, size, bytes(pixels)


@dataclass(frozen=True)
class Entry:
    number: int
    item: pystray.MenuItem
    children: tuple[Entry, ...] = ()

    def walk(self) -> Iterator[Entry]:
        yield self
        for child in self.children:
            yield from child.walk()


def numbered(menu: pystray.Menu) -> tuple[Entry, ...]:
    count = ROOT

    def number(items: Sequence[pystray.MenuItem]) -> tuple[Entry, ...]:
        nonlocal count
        entries = []
        for item in items:
            count += 1
            own = count
            inner = item.submenu
            entries.append(Entry(own, item, number(inner.items) if inner else ()))
        return tuple(entries)

    return number(menu.items)


def entry_properties(entry: Entry) -> dict[str, Variant]:
    from pystray import Menu

    item = entry.item
    if item is Menu.SEPARATOR:
        return {"type": ("s", "separator"), "visible": ("b", True)}
    found: dict[str, Variant] = {
        "label": ("s", str(item.text).replace("_", "__")),
        "enabled": ("b", bool(item.enabled)),
        "visible": ("b", bool(item.visible)),
    }
    if item.checked is not None:
        found["toggle-type"] = ("s", "checkmark")
        found["toggle-state"] = ("i", int(bool(item.checked)))
    if entry.children:
        found["children-display"] = ("s", "submenu")
    return found


def node(number: int, entries: Sequence[Entry], own: dict[str, Variant]) -> Node:
    children = [
        ("(ia{sv}av)", node(entry.number, entry.children, entry_properties(entry)))
        for entry in entries
    ]
    return number, own, children


class MenuModel:
    def __init__(self, menu: pystray.Menu) -> None:
        self.entries = numbered(menu)
        self.by_number = {
            entry.number: entry for top in self.entries for entry in top.walk()
        }
        self.revision = 1

    def properties(self, number: int) -> dict[str, Variant]:
        entry = self.by_number.get(number)
        if entry is None:
            return {"children-display": ("s", "submenu")}
        return entry_properties(entry)

    def layout(self, number: int) -> Node:
        entry = self.by_number.get(number)
        children = self.entries if entry is None else entry.children
        return node(number if entry else ROOT, children, self.properties(number))

    def group(self, numbers: Sequence[int]) -> list[tuple[int, dict[str, Variant]]]:
        wanted = numbers or [ROOT, *self.by_number]
        return [
            (number, self.properties(number))
            for number in wanted
            if number == ROOT or number in self.by_number
        ]

    def answer(self, member: str, body: tuple[Any, ...]) -> Answer | None:
        if member == "GetLayout":
            return Answer("u(ia{sv}av)", (self.revision, self.layout(body[0])))
        if member == "GetGroupProperties":
            return Answer("a(ia{sv})", (self.group(body[0]),))
        if member != "GetProperty":
            return None
        found = self.properties(body[0]).get(body[1])
        return None if found is None else Answer("v", (found,))


class Icon:
    def __init__(
        self, name: str, icon: Image.Image, title: str, menu: pystray.Menu
    ) -> None:
        self.name = name
        self.menu = menu
        self.model = MenuModel(menu)
        self._pixmaps = [pixmap(icon, size) for size in ICON_SIZES]
        self._title = title
        self._visible = False
        self._stopped = threading.Event()
        self._connection: DBusConnection | None = None

    @property
    def title(self) -> str:
        return self._title

    @title.setter
    def title(self, title: str) -> None:
        self._title = title
        self._signal(ITEM_PATH, ITEM, "NewTitle")
        self._signal(ITEM_PATH, ITEM, "NewToolTip")

    @property
    def visible(self) -> bool:
        return self._visible

    @visible.setter
    def visible(self, visible: bool) -> None:
        self._visible = visible
        self._signal(ITEM_PATH, ITEM, "NewStatus", "s", (self._status(),))

    def update_menu(self) -> None:
        self.model.revision += 1
        self._signal(
            MENU_PATH, MENU, "LayoutUpdated", "ui", (self.model.revision, ROOT)
        )

    def notify(self, message: str, title: str | None = None) -> None:
        linux_desktop.notify(title or self.name, message)

    def stop(self) -> None:
        self._stopped.set()
        connection = self._connection
        if connection is not None:
            connection.interrupt()

    def run(self, setup: Callable[[Icon], None]) -> None:
        from jeepney.io.threading import ReceiveStopped, open_dbus_connection

        address = linux_desktop.bus_address()
        if address is None:
            raise OSError("There is no desktop session")
        connection = open_dbus_connection(bus=address)
        self._connection = connection
        try:
            self._introduce(connection)
            setup(self)
            while not self._stopped.is_set():
                self._handle(connection, connection.receive())
        except ReceiveStopped, ConnectionError:
            return
        finally:
            self._connection = None
            connection.close()

    def _introduce(self, connection: DBusConnection) -> None:
        from jeepney import MatchRule, message_bus

        appears = MatchRule(
            type="signal",
            sender="org.freedesktop.DBus",
            interface="org.freedesktop.DBus",
            member="NameOwnerChanged",
        )
        appears.add_arg_condition(0, WATCHER)
        connection.send(message_bus.RequestName(self._bus_name()))
        connection.send(message_bus.AddMatch(appears))
        self._register(connection)

    def _bus_name(self) -> str:
        return f"{ITEM}-{os.getpid()}-1"

    def _register(self, connection: DBusConnection) -> None:
        from jeepney import DBusAddress, new_method_call

        watcher = DBusAddress(WATCHER_PATH, bus_name=WATCHER, interface=WATCHER)
        connection.send(
            new_method_call(
                watcher, "RegisterStatusNotifierItem", "s", (self._bus_name(),)
            )
        )

    def _signal(
        self,
        path: str,
        interface: str,
        name: str,
        signature: str | None = None,
        body: tuple[Any, ...] = (),
    ) -> None:
        connection = self._connection
        if connection is None:
            return
        from jeepney import DBusAddress, new_signal

        source = DBusAddress(path, interface=interface)
        try:
            connection.send(new_signal(source, name, signature, body))
        except OSError:
            return

    def _handle(self, connection: DBusConnection, message: Message) -> None:
        from jeepney import HeaderFields, MessageType, new_error, new_method_return

        header = message.header
        member = header.fields.get(HeaderFields.member, "")
        if header.message_type is MessageType.signal and member == "NameOwnerChanged":
            if message.body[0] == WATCHER and message.body[2]:
                self._register(connection)
            return
        if header.message_type is not MessageType.method_call:
            return
        answer = self.answer(
            header.fields.get(HeaderFields.interface, ""), member, message.body
        )
        if answer is None:
            unknown = "org.freedesktop.DBus.Error.UnknownMethod"
            connection.send(new_error(message, unknown, "s", (f"No {member}",)))
        else:
            connection.send(new_method_return(message, answer.signature, answer.body))

    def answer(
        self, interface: str, member: str, body: tuple[Any, ...]
    ) -> Answer | None:
        if interface == PROPERTIES:
            return self._answer_properties(member, body)
        if interface == ITEM:
            return self._answer_item(member)
        if interface == MENU:
            return self._answer_menu(member, body)
        return None

    def _status(self) -> str:
        return "Active" if self._visible else "Passive"

    def properties(self, interface: str) -> dict[str, Variant]:
        if interface == MENU:
            return {
                "Version": ("u", 3),
                "Status": ("s", "normal"),
                "TextDirection": ("s", "ltr"),
                "IconThemePath": ("as", []),
            }
        if interface != ITEM:
            return {}
        return {
            "Category": ("s", "ApplicationStatus"),
            "Id": ("s", self.name),
            "Title": ("s", self._title),
            "Status": ("s", self._status()),
            "WindowId": ("i", 0),
            "IconName": ("s", ""),
            "IconPixmap": ("a(iiay)", self._pixmaps),
            "OverlayIconName": ("s", ""),
            "OverlayIconPixmap": ("a(iiay)", []),
            "AttentionIconName": ("s", ""),
            "AttentionIconPixmap": ("a(iiay)", []),
            "AttentionMovieName": ("s", ""),
            "ToolTip": ("(sa(iiay)ss)", ("", [], self._title, "")),
            "ItemIsMenu": ("b", False),
            "Menu": ("o", MENU_PATH),
        }

    def _answer_properties(self, member: str, body: tuple[Any, ...]) -> Answer | None:
        found = self.properties(body[0])
        if member == "GetAll":
            return Answer("a{sv}", (found,))
        if member == "Get" and body[1] in found:
            return Answer("v", (found[body[1]],))
        return None

    def _answer_item(self, member: str) -> Answer | None:
        if member == "Activate":
            self._in_background(self.menu)
        elif member not in ("SecondaryActivate", "ContextMenu", "Scroll"):
            return None
        return Answer()

    def _answer_menu(self, member: str, body: tuple[Any, ...]) -> Answer | None:
        match member:
            case "Event":
                self._event(body[0], body[1])
                return Answer()
            case "EventGroup":
                for number, event, _, _ in body[0]:
                    self._event(number, event)
                return Answer("ai", ([],))
            case "AboutToShow":
                return Answer("b", (False,))
            case "AboutToShowGroup":
                return Answer("aiai", ([], []))
        return self.model.answer(member, body)

    def _event(self, number: int, event: str) -> None:
        entry = self.model.by_number.get(number)
        if event == CLICKED and entry is not None and entry.item.enabled:
            self._in_background(entry.item)

    def _in_background(self, action: Callable[[Icon], object]) -> None:
        threading.Thread(
            target=action, args=(self,), daemon=True, name="tray-action"
        ).start()
