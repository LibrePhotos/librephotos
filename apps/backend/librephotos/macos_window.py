from __future__ import annotations

import logging
import threading
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import TYPE_CHECKING, Protocol
from urllib.parse import unquote, urlsplit

from librephotos.app_texts import Text

if TYPE_CHECKING:
    from librephotos.app_window import Opener
    from librephotos.macos_app import MainThread

logger = logging.getLogger(__name__)

APP_TITLE = "LibrePhotos"
AUTOSAVE_NAME = "LibrePhotosWindow"
DELEGATE_CLASS = "LibrePhotosWindowDelegate"
WINDOW_SIZE = (1280.0, 820.0)
MINIMUM_SIZE = (640.0, 480.0)
LOGIN_PATH = "/login"
MEDIA_PATH = "/media/"
INSIDE_SCHEMES = ("about", "blob", "data")
TRANSPORT_SECURITY_REFUSED = -1022
POLICY_CANCEL = 0
POLICY_ALLOW = 1
POLICY_DOWNLOAD = 2
FIRST_BUTTON = 1000
PASSWORDS_MESSAGE = "librephotosPasswords"
PASSWORDS_COMMAND = "_handleInsertFromPasswordsCommand:"
PASSWORDS_DELAY = 0.15
BLOCK_TYPE = b"@?"
BUTTON_OK = Text("window.ok")
BUTTON_CANCEL = Text("button.cancel")
BLOCK_ARGUMENTS: tuple[tuple[bytes, bytes, tuple[bytes, ...]], ...] = (
    (b"NSObject", b"webView:decidePolicyForNavigationAction:decisionHandler:", (b"q",)),
    (
        b"NSObject",
        b"webView:decidePolicyForNavigationResponse:decisionHandler:",
        (b"q",),
    ),
    (
        b"NSObject",
        b"webView:runJavaScriptAlertPanelWithMessage:initiatedByFrame:completionHandler:",
        (),
    ),
    (
        b"NSObject",
        b"webView:runJavaScriptConfirmPanelWithMessage:initiatedByFrame:completionHandler:",
        (b"Z",),
    ),
    (
        b"NSObject",
        b"webView:runJavaScriptTextInputPanelWithPrompt:defaultText:initiatedByFrame:completionHandler:",
        (b"@",),
    ),
    (
        b"NSObject",
        b"webView:runOpenPanelWithParameters:initiatedByFrame:completionHandler:",
        (b"@",),
    ),
    (
        b"NSObject",
        b"download:decideDestinationUsingResponse:suggestedFilename:completionHandler:",
        (b"@",),
    ),
    (b"WKWebView", b"startDownloadUsingRequest:completionHandler:", (b"@",)),
)


class ObjC:
    def __getattr__(self, name: str) -> Callable[..., ObjC]:
        raise AttributeError(name)

    def __bool__(self) -> bool:
        raise NotImplementedError


@dataclass(frozen=True)
class MenuEntry:
    text: Text | None
    action: str = ""
    key: str = ""
    control: bool = False


SEPARATOR = MenuEntry(None)
MAIN_MENU: tuple[tuple[Text | None, tuple[MenuEntry, ...]], ...] = (
    (
        None,
        (
            MenuEntry(Text("window.hide"), "hide:", "h"),
            SEPARATOR,
            MenuEntry(Text("menu.quit"), "terminate:", "q"),
        ),
    ),
    (
        Text("window.edit"),
        (
            MenuEntry(Text("window.undo"), "undo:", "z"),
            MenuEntry(Text("window.redo"), "redo:", "Z"),
            SEPARATOR,
            MenuEntry(Text("window.cut"), "cut:", "x"),
            MenuEntry(Text("window.copy"), "copy:", "c"),
            MenuEntry(Text("window.paste"), "paste:", "v"),
            MenuEntry(Text("window.select_all"), "selectAll:", "a"),
        ),
    ),
    (
        Text("window.view"),
        (
            MenuEntry(Text("window.reload"), "reload:", "r"),
            MenuEntry(Text("window.full_screen"), "toggleFullScreen:", "f", True),
        ),
    ),
    (
        Text("window.window"),
        (
            MenuEntry(Text("window.minimize"), "performMiniaturize:", "m"),
            MenuEntry(Text("window.close"), "performClose:", "w"),
        ),
    ),
)


def origin(url: str) -> tuple[str, str]:
    parts = urlsplit(url)
    return parts.scheme.lower(), parts.netloc.lower()


def needs_load(shown: str | None, wanted: str) -> bool:
    if not shown or origin(shown) != origin(wanted):
        return True
    return urlsplit(shown).path.startswith(LOGIN_PATH)


def stays_inside(url: str, home: str | None) -> bool:
    if urlsplit(url).scheme.lower() in INSIDE_SCHEMES:
        return True
    return home is not None and origin(url) == origin(home)


def new_window_target(url: str, home: str | None) -> str:
    parts = urlsplit(url)
    scheme = parts.scheme.lower()
    if scheme == "about":
        return "none"
    if scheme in INSIDE_SCHEMES:
        return "download"
    if not stays_inside(url, home):
        return "browser"
    return "download" if parts.path.startswith(MEDIA_PATH) else "here"


def download_path(folder: Path, suggested: str) -> Path:
    name = PurePosixPath(unquote(suggested).replace("\\", "/")).name.strip(" .")
    target = folder / (name or "download")
    number = 2
    while target.exists():
        stem, suffix = Path(name or "download").stem, Path(name or "download").suffix
        target = folder / f"{stem} ({number}){suffix}"
        number += 1
    return target


class Screen(Protocol):
    def open(self, url: str) -> None: ...

    def load(self, url: str) -> None: ...

    def shown_url(self) -> str | None: ...

    def front(self) -> None: ...

    def close(self) -> None: ...

    def set_regular(self, regular: bool) -> None: ...


class MacWindow:
    def __init__(
        self,
        main_thread: MainThread,
        fallback: Opener,
        make_screen: Callable[[MacWindow], Screen] | None = None,
    ) -> None:
        self.main_thread = main_thread
        self.fallback = fallback
        self.make_screen = make_screen or cocoa_screen
        self.screen: Screen | None = None
        self.home: str | None = None
        self.is_open = False
        self.ending = False
        self.broken = False

    def show(self, url: str) -> bool:
        self.main_thread.submit(lambda: self.present(url, reuse=True))
        return True

    def load(self, url: str) -> bool:
        self.main_thread.submit(lambda: self.present(url, reuse=False))
        return True

    def close(self) -> None:
        self.main_thread.submit(self.end)
        self.fallback.close()

    def present(self, url: str, reuse: bool) -> None:
        if self.ending:
            return
        if self.broken:
            self.give_up(url)
            return
        try:
            screen = self.screen or self.make_screen(self)
            self.screen = screen
            self.home = url
            if not self.is_open:
                screen.set_regular(True)
                screen.open(url)
                self.is_open = True
            elif not reuse or needs_load(screen.shown_url(), url):
                screen.load(url)
            screen.front()
        except Exception:
            logger.exception("The LibrePhotos window could not open")
            self.broken = True
            self.give_up(url)

    def closed(self) -> None:
        self.is_open = False
        if self.screen is not None:
            self.screen.set_regular(False)

    def end(self) -> None:
        self.ending = True
        if self.is_open and self.screen is not None:
            self.screen.close()

    def refused(self, url: str) -> None:
        self.broken = True
        if self.is_open and self.screen is not None:
            self.screen.close()
        self.give_up(url)

    def give_up(self, url: str) -> None:
        threading.Thread(
            target=self.fallback.load, args=(url,), daemon=True, name="window-fallback"
        ).start()


def block_metadata(selector: bytes, arguments: tuple[bytes, ...]) -> dict[str, object]:
    block = {0: {"type": b"^v"}} | {
        number: {"type": kind} for number, kind in enumerate(arguments, start=1)
    }
    last = selector.count(b":") + 1
    return {
        "arguments": {
            last: {
                "type": BLOCK_TYPE,
                "callable": {"retval": {"type": b"v"}, "arguments": block},
            }
        }
    }


def register_block_arguments(objc: ObjC) -> None:
    for owner, selector, arguments in BLOCK_ARGUMENTS:
        objc.registerMetaDataForSelector(
            owner, selector, block_metadata(selector, arguments)
        )


def cocoa_screen(controller: MacWindow) -> Screen:
    return CocoaScreen(controller)


class CocoaScreen:
    def __init__(self, controller: MacWindow) -> None:
        import AppKit
        import Foundation
        import objc
        import WebKit

        self.appkit = AppKit
        self.foundation = Foundation
        self.webkit = WebKit
        self.controller = controller
        self.downloads: dict[ObjC, Path] = {}
        self.passwords_due = False
        register_block_arguments(objc)
        self.install_main_menu()
        self.delegate: ObjC = self.make_delegate().alloc().init()
        self.window: ObjC = self.make_window()
        self.web_view: ObjC = self.make_web_view()
        self.window.setContentView_(self.web_view)

    def make_window(self) -> ObjC:
        appkit = self.appkit
        style = (
            appkit.NSWindowStyleMaskTitled
            | appkit.NSWindowStyleMaskClosable
            | appkit.NSWindowStyleMaskMiniaturizable
            | appkit.NSWindowStyleMaskResizable
        )
        window = appkit.NSWindow.alloc().initWithContentRect_styleMask_backing_defer_(
            self.foundation.NSMakeRect(0.0, 0.0, *WINDOW_SIZE),
            style,
            appkit.NSBackingStoreBuffered,
            False,
        )
        window.setReleasedWhenClosed_(False)
        window.setTitle_(APP_TITLE)
        window.setMinSize_(self.foundation.NSMakeSize(*MINIMUM_SIZE))
        window.setCollectionBehavior_(
            appkit.NSWindowCollectionBehaviorFullScreenPrimary
        )
        window.center()
        window.setFrameAutosaveName_(AUTOSAVE_NAME)
        window.setDelegate_(self.delegate)
        return window

    def make_web_view(self) -> ObjC:
        webkit = self.webkit
        configuration = webkit.WKWebViewConfiguration.alloc().init()
        configuration.setWebsiteDataStore_(webkit.WKWebsiteDataStore.defaultDataStore())
        preferences = configuration.preferences()
        if preferences.respondsToSelector_("setElementFullscreenEnabled:"):
            preferences.setElementFullscreenEnabled_(True)
        application = self.appkit.NSApplication.sharedApplication()
        if application.respondsToSelector_(PASSWORDS_COMMAND):
            configuration.userContentController().addScriptMessageHandler_name_(
                self.delegate, PASSWORDS_MESSAGE
            )
        web_view = webkit.WKWebView.alloc().initWithFrame_configuration_(
            self.foundation.NSMakeRect(0.0, 0.0, *WINDOW_SIZE), configuration
        )
        web_view.setAutoresizingMask_(
            self.appkit.NSViewWidthSizable | self.appkit.NSViewHeightSizable
        )
        web_view.setNavigationDelegate_(self.delegate)
        web_view.setUIDelegate_(self.delegate)
        web_view.addObserver_forKeyPath_options_context_(
            self.delegate, "title", 0, None
        )
        return web_view

    def install_main_menu(self) -> None:
        appkit = self.appkit
        bar = appkit.NSMenu.alloc().init()
        for title, entries in MAIN_MENU:
            menu = appkit.NSMenu.alloc().initWithTitle_(
                title.shown if title else APP_TITLE
            )
            for entry in entries:
                menu.addItem_(self.menu_item(entry))
            holder = appkit.NSMenuItem.alloc().init()
            holder.setSubmenu_(menu)
            bar.addItem_(holder)
            if title == MAIN_MENU[-1][0]:
                appkit.NSApplication.sharedApplication().setWindowsMenu_(menu)
        appkit.NSApplication.sharedApplication().setMainMenu_(bar)

    def menu_item(self, entry: MenuEntry) -> ObjC:
        appkit = self.appkit
        if entry.text is None:
            return appkit.NSMenuItem.separatorItem()
        item = appkit.NSMenuItem.alloc().initWithTitle_action_keyEquivalent_(
            entry.text.shown, entry.action, entry.key
        )
        if entry.control:
            item.setKeyEquivalentModifierMask_(
                appkit.NSEventModifierFlagCommand | appkit.NSEventModifierFlagControl
            )
        return item

    def open(self, url: str) -> None:
        self.load(url)

    def load(self, url: str) -> None:
        address = self.foundation.NSURL.URLWithString_(url)
        self.web_view.loadRequest_(
            self.foundation.NSURLRequest.requestWithURL_(address)
        )

    def shown_url(self) -> str | None:
        address: ObjC | None = self.web_view.URL()
        return str(address.absoluteString()) if address is not None else None

    def front(self) -> None:
        if self.window.isMiniaturized():
            self.window.deminiaturize_(None)
        self.window.makeKeyAndOrderFront_(None)
        self.appkit.NSApplication.sharedApplication().activateIgnoringOtherApps_(True)

    def close(self) -> None:
        self.window.close()

    def set_regular(self, regular: bool) -> None:
        appkit = self.appkit
        policy = (
            appkit.NSApplicationActivationPolicyRegular
            if regular
            else appkit.NSApplicationActivationPolicyAccessory
        )
        appkit.NSApplication.sharedApplication().setActivationPolicy_(policy)

    def window_closed(self) -> None:
        self.web_view.loadHTMLString_baseURL_("", None)
        self.window.setTitle_(APP_TITLE)
        self.controller.closed()

    def show_title(self) -> None:
        title = self.web_view.title()
        self.window.setTitle_(str(title) if title else APP_TITLE)

    def open_outside(self, address: ObjC) -> None:
        self.appkit.NSWorkspace.sharedWorkspace().openURL_(address)

    def download(self, request: ObjC) -> None:
        self.web_view.startDownloadUsingRequest_completionHandler_(
            request, lambda download: download.setDelegate_(self.delegate)
        )

    def new_window(self, request: ObjC) -> None:
        address: ObjC | None = request.URL()
        if address is None:
            return
        target = new_window_target(str(address.absoluteString()), self.controller.home)
        if target == "browser":
            self.open_outside(address)
        elif target == "download":
            self.download(request)
        elif target == "here":
            self.web_view.loadRequest_(request)

    def passwords_wanted(self, message: ObjC) -> None:
        if self.passwords_due or not message.frameInfo().isMainFrame():
            return
        from PyObjCTools import AppHelper

        self.passwords_due = True
        AppHelper.callLater(PASSWORDS_DELAY, self.quietly, self.open_passwords)

    def open_passwords(self) -> None:
        self.passwords_due = False
        application = self.appkit.NSApplication.sharedApplication()
        shown = self.shown_url()
        if (
            shown
            and stays_inside(shown, self.controller.home)
            and application.isActive()
            and self.window.isKeyWindow()
            and self.window.firstResponder() == self.web_view
        ):
            application.sendAction_to_from_(PASSWORDS_COMMAND, application, None)

    def decide_action(self, action: ObjC, handler: Callable[[int], None]) -> None:
        request = action.request()
        address: ObjC | None = request.URL()
        text = str(address.absoluteString()) if address is not None else ""
        if action.shouldPerformDownload():
            handler(POLICY_DOWNLOAD)
            return
        frame = action.targetFrame()
        if frame is None:
            handler(POLICY_CANCEL)
            self.new_window(request)
            return
        if frame.isMainFrame() and not stays_inside(text, self.controller.home):
            handler(POLICY_CANCEL)
            if address is not None:
                self.open_outside(address)
            return
        handler(POLICY_ALLOW)

    def decide_response(self, answer: ObjC, handler: Callable[[int], None]) -> None:
        response = answer.response()
        disposition = (
            response.valueForHTTPHeaderField_("Content-Disposition")
            if response.respondsToSelector_("valueForHTTPHeaderField:")
            else None
        )
        attachment = disposition is not None and str(disposition).lower().startswith(
            "attachment"
        )
        handler(
            POLICY_DOWNLOAD
            if attachment or not answer.canShowMIMEType()
            else POLICY_ALLOW
        )

    def ask(self, message: str, buttons: tuple[Text, ...], field: ObjC | None) -> bool:
        alert = self.appkit.NSAlert.alloc().init()
        alert.setMessageText_(APP_TITLE)
        alert.setInformativeText_(message)
        for button in buttons:
            alert.addButtonWithTitle_(button.shown)
        if field is not None:
            alert.setAccessoryView_(field)
        return bool(alert.runModal() == FIRST_BUTTON)

    def prompt(self, message: str, default: str | None) -> str | None:
        field = self.appkit.NSTextField.alloc().initWithFrame_(
            self.foundation.NSMakeRect(0.0, 0.0, 260.0, 24.0)
        )
        field.setStringValue_(default or "")
        if self.ask(message, (BUTTON_OK, BUTTON_CANCEL), field):
            return str(field.stringValue())
        return None

    def choose_files(self, parameters: ObjC) -> ObjC | None:
        panel = self.appkit.NSOpenPanel.openPanel()
        panel.setCanChooseFiles_(True)
        panel.setCanChooseDirectories_(bool(parameters.allowsDirectories()))
        panel.setAllowsMultipleSelection_(bool(parameters.allowsMultipleSelection()))
        if panel.runModal() == self.appkit.NSModalResponseOK:
            return panel.URLs()
        return None

    def answer_alert(self, message: str, handler: Callable[[], None]) -> None:
        self.ask(message, (BUTTON_OK,), None)
        handler()

    def answer_confirm(self, message: str, handler: Callable[[bool], None]) -> None:
        handler(self.ask(message, (BUTTON_OK, BUTTON_CANCEL), None))

    def answer_prompt(
        self,
        message: str,
        default: str | None,
        handler: Callable[[str | None], None],
    ) -> None:
        handler(self.prompt(message, default))

    def answer_files(
        self, parameters: ObjC, handler: Callable[[ObjC | None], None]
    ) -> None:
        handler(self.choose_files(parameters))

    def answer_destination(
        self, download: ObjC, suggested: str, handler: Callable[[ObjC], None]
    ) -> None:
        handler(self.download_target(download, suggested))

    def download_target(self, download: ObjC, suggested: str) -> ObjC:
        target = download_path(Path.home() / "Downloads", suggested)
        self.downloads[download] = target
        return self.foundation.NSURL.fileURLWithPath_(str(target))

    def download_done(self, download: ObjC) -> None:
        target = self.downloads.pop(download, None)
        if target is None:
            return
        from librephotos import file_manager

        file_manager.show_files([str(target)])

    def download_failed(self, download: ObjC) -> None:
        self.downloads.pop(download, None)
        logger.warning("A download from the LibrePhotos window failed")

    def safely(self, task: Callable[..., object], *arguments: object) -> None:
        try:
            task(*arguments)
        except Exception:
            logger.exception("The LibrePhotos window failed")
            if self.controller.home and not self.controller.broken:
                self.controller.refused(self.controller.home)

    def quietly(self, task: Callable[..., object], *arguments: object) -> None:
        try:
            task(*arguments)
        except Exception:
            logger.exception("The Passwords list could not open")

    def load_failed(self, error: ObjC) -> None:
        if error.code() == TRANSPORT_SECURITY_REFUSED and self.controller.home:
            self.controller.refused(self.controller.home)

    def make_delegate(self) -> ObjC:
        screen = self

        def window_will_close(delegate: object, notification: object) -> None:
            screen.safely(screen.window_closed)

        def observe(
            delegate: object,
            path: object,
            item: object,
            change: object,
            context: object,
        ) -> None:
            screen.safely(screen.show_title)

        def decide_action(
            delegate: object,
            web_view: object,
            action: ObjC,
            handler: Callable[[int], None],
        ) -> None:
            screen.safely(screen.decide_action, action, handler)

        def decide_response(
            delegate: object,
            web_view: object,
            answer: ObjC,
            handler: Callable[[int], None],
        ) -> None:
            screen.safely(screen.decide_response, answer, handler)

        def became_download(
            delegate: object, web_view: object, cause: object, download: ObjC
        ) -> None:
            screen.safely(download.setDelegate_, screen.delegate)

        def create_web_view(
            delegate: object,
            web_view: object,
            configuration: object,
            action: ObjC,
            features: object,
        ) -> None:
            screen.safely(screen.new_window, action.request())

        def alert(
            delegate: object,
            web_view: object,
            message: object,
            frame: object,
            handler: Callable[[], None],
        ) -> None:
            screen.safely(screen.answer_alert, str(message), handler)

        def confirm(
            delegate: object,
            web_view: object,
            message: object,
            frame: object,
            handler: Callable[[bool], None],
        ) -> None:
            screen.safely(screen.answer_confirm, str(message), handler)

        def prompt(
            delegate: object,
            web_view: object,
            message: object,
            default: object,
            frame: object,
            handler: Callable[[str | None], None],
        ) -> None:
            screen.safely(
                screen.answer_prompt,
                str(message),
                None if default is None else str(default),
                handler,
            )

        def open_panel(
            delegate: object,
            web_view: object,
            parameters: ObjC,
            frame: object,
            handler: Callable[[ObjC | None], None],
        ) -> None:
            screen.safely(screen.answer_files, parameters, handler)

        def failed(
            delegate: object, web_view: object, navigation: object, error: ObjC
        ) -> None:
            screen.safely(screen.load_failed, error)

        def destination(
            delegate: object,
            download: ObjC,
            response: object,
            suggested: object,
            handler: Callable[[ObjC], None],
        ) -> None:
            screen.safely(screen.answer_destination, download, str(suggested), handler)

        def download_finished(delegate: object, download: ObjC) -> None:
            screen.safely(screen.download_done, download)

        def download_failed(
            delegate: object, download: ObjC, error: object, resume: object
        ) -> None:
            screen.safely(screen.download_failed, download)

        def message_received(
            delegate: object, controller: object, message: ObjC
        ) -> None:
            screen.quietly(screen.passwords_wanted, message)

        methods = {
            "windowWillClose_": window_will_close,
            "userContentController_didReceiveScriptMessage_": message_received,
            "observeValueForKeyPath_ofObject_change_context_": observe,
            "webView_decidePolicyForNavigationAction_decisionHandler_": decide_action,
            "webView_decidePolicyForNavigationResponse_decisionHandler_": decide_response,
            "webView_navigationAction_didBecomeDownload_": became_download,
            "webView_navigationResponse_didBecomeDownload_": became_download,
            "webView_createWebViewWithConfiguration_forNavigationAction_windowFeatures_": create_web_view,
            "webView_runJavaScriptAlertPanelWithMessage_initiatedByFrame_completionHandler_": alert,
            "webView_runJavaScriptConfirmPanelWithMessage_initiatedByFrame_completionHandler_": confirm,
            "webView_runJavaScriptTextInputPanelWithPrompt_defaultText_initiatedByFrame_completionHandler_": prompt,
            "webView_runOpenPanelWithParameters_initiatedByFrame_completionHandler_": open_panel,
            "webView_didFailProvisionalNavigation_withError_": failed,
            "download_decideDestinationUsingResponse_suggestedFilename_completionHandler_": destination,
            "downloadDidFinish_": download_finished,
            "download_didFailWithError_resumeData_": download_failed,
        }
        base = self.foundation.NSObject
        return type(base)(DELEGATE_CLASS, (base,), methods)
