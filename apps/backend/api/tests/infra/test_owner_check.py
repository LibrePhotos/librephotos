import ctypes
import sys
import threading
from typing import get_args
from unittest import skipUnless
from unittest.mock import MagicMock, patch

from django.test import SimpleTestCase

from api.runtime.own_computer import Reason
from api.tests.stubs import stub_modules
from librephotos import app_texts, macos_owner, owner_check, windows_owner
from librephotos.windows_owner import (
    AVAILABLE,
    CANCELED,
    DEVICE_BUSY,
    DISABLED_BY_POLICY,
    ERROR_LOGON_FAILURE,
    ERROR_SUCCESS,
    NOT_CONFIGURED_FOR_USER,
    RETRIES_EXHAUSTED,
    VERIFIED,
)

REASON = "new_password"
MESSAGE = "LibrePhotos: choose a new password."
BLANK_IS_LIMITED = 1327
CANNOT_CHECK = (1330, 1385, 1907, 1909)


class Typed:
    def __init__(self, code, is_blank=False):
        self.code = code
        self.is_blank = is_blank
        self.wiped = False

    def check(self):
        assert not self.wiped
        return self.code

    def wipe(self):
        self.wiped = True


class FakePrompts:
    def __init__(self, availability=AVAILABLE, hello=VERIFIED, typed=()):
        self.availability = availability
        self.hello = hello
        self.typed = list(typed)
        self.messages = []
        self.errors = []

    def hello_availability(self):
        return self.availability

    def ask_hello(self, message):
        self.messages.append(message)
        return self.hello

    def ask_password(self, message, last_error):
        self.messages.append(message)
        self.errors.append(last_error)
        return self.typed[len(self.errors) - 1]


class WindowsTest(SimpleTestCase):
    def test_windows_hello_decides_where_it_is_set_up(self):
        for hello, answer in (
            (VERIFIED, "confirmed"),
            (CANCELED, "cancelled"),
            (RETRIES_EXHAUSTED, "cancelled"),
            (99, "unavailable"),
        ):
            with self.subTest(hello):
                prompts = FakePrompts(hello=hello, typed=[Typed(ERROR_SUCCESS)])
                self.assertEqual(answer, windows_owner.confirm(prompts, MESSAGE))
                self.assertEqual([], prompts.errors)

    def test_the_password_of_windows_is_asked_without_it(self):
        for how in (
            {"availability": NOT_CONFIGURED_FOR_USER},
            {"availability": DISABLED_BY_POLICY},
            {"hello": DEVICE_BUSY},
        ):
            with self.subTest(how):
                typed = Typed(ERROR_SUCCESS)
                prompts = FakePrompts(**how, typed=[typed])
                self.assertEqual("confirmed", windows_owner.confirm(prompts, MESSAGE))
                self.assertTrue(typed.wiped)

    def password(self, *typed):
        prompts = FakePrompts(NOT_CONFIGURED_FOR_USER, typed=typed)
        return windows_owner.confirm(prompts, MESSAGE), prompts

    def test_a_wrong_password_is_asked_again_three_times(self):
        wrong = [Typed(ERROR_LOGON_FAILURE) for _ in range(4)]
        answer, prompts = self.password(*wrong)

        self.assertEqual("cancelled", answer)
        self.assertEqual([ERROR_SUCCESS] + [ERROR_LOGON_FAILURE] * 2, prompts.errors)
        self.assertEqual([True] * 3 + [False], [each.wiped for each in wrong])

    def test_only_a_wrong_password_is_asked_again(self):
        for code in CANNOT_CHECK:
            with self.subTest(code):
                answer, prompts = self.password(Typed(code), Typed(ERROR_SUCCESS))
                self.assertEqual("unavailable", answer)
                self.assertEqual([ERROR_SUCCESS], prompts.errors)

    def test_an_account_without_a_password_confirms_nobody(self):
        for code in (ERROR_SUCCESS, BLANK_IS_LIMITED):
            with self.subTest(code):
                answer, _ = self.password(Typed(code, is_blank=True))
                self.assertEqual("unavailable", answer)


@skipUnless(sys.platform == "win32", "asks Windows itself, without a prompt")
class RealWindowsTest(SimpleTestCase):
    def test_hello_says_whether_it_is_ready(self):
        from librephotos import windows_prompts

        self.assertIn(windows_prompts.Prompts().hello_availability(), range(5))

    def test_a_password_is_unpacked_checked_and_wiped(self):
        from librephotos import windows_prompts

        size = ctypes.c_uint32()
        pack = windows_prompts.credui.CredPackAuthenticationBufferW
        arguments = 1, ".\\librephotos-nobody", "geheim"
        pack(*arguments, None, ctypes.byref(size))
        packed = ctypes.create_string_buffer(size.value)
        self.assertTrue(pack(*arguments, packed, ctypes.byref(size)))

        typed = windows_prompts.TypedPassword(packed, size.value)

        self.assertFalse(typed.is_blank)
        self.assertEqual(ERROR_LOGON_FAILURE, typed.check())
        typed.wipe()
        self.assertEqual({0}, set(bytes(typed._password)))


@skipUnless(sys.platform == "win32", "Windows Hello with stand-ins")
class HelloWindowTest(SimpleTestCase):
    def ask(self, in_front, anywhere=VERIFIED):
        from librephotos import windows_prompts as prompts

        finish = MagicMock(side_effect=[in_front, anywhere])
        with (
            patch.object(prompts, "FIRST_BUILD_WITH_A_WINDOW", 0),
            patch.object(prompts, "_request_in_front_of", return_value=None),
            patch.object(prompts, "_request_anywhere", return_value=None),
            patch.object(prompts, "_finish", finish),
        ):
            return prompts.Prompts().ask_hello(MESSAGE), finish.call_count

    def test_an_error_in_front_of_the_browser_asks_once_more(self):
        self.assertEqual((VERIFIED, 2), self.ask(OSError("not our window")))

    def test_an_answer_or_a_pause_does_not(self):
        self.assertEqual((CANCELED, 1), self.ask(CANCELED))
        self.assertEqual((CANCELED, 1), self.ask(None))


class MacTest(SimpleTestCase):
    def confirm(self, possible=True, reply=None, code=None):
        context = MagicMock()
        context.canEvaluatePolicy_error_.return_value = (possible, None)
        error = None if code is None else MagicMock(**{"code.return_value": code})

        def evaluate(policy, reason, answer):
            if reply is not None:
                threading.Thread(target=answer, args=(reply, error)).start()

        context.evaluatePolicy_localizedReason_reply_.side_effect = evaluate
        framework = MagicMock(LAPolicyDeviceOwnerAuthentication=2)
        framework.LAContext.alloc.return_value.init.return_value = context
        with (
            stub_modules({"LocalAuthentication": framework}),
            patch.object(macos_owner, "ANSWER_SECONDS", 5 if reply is not None else 0),
        ):
            return macos_owner.confirm(MESSAGE), context

    def test_touch_id_or_the_password_of_the_mac_decides(self):
        answer, context = self.confirm(reply=True)

        self.assertEqual("confirmed", answer)
        asked = context.evaluatePolicy_localizedReason_reply_.call_args.args
        self.assertEqual((2, MESSAGE), asked[:2])

    def test_everything_else_confirms_nobody(self):
        for how, expected in (
            ({"reply": False, "code": macos_owner.USER_CANCEL}, "cancelled"),
            ({"reply": False, "code": macos_owner.AUTHENTICATION_FAILED}, "cancelled"),
            ({"reply": False, "code": -1004}, "unavailable"),
            ({"reply": False}, "unavailable"),
            ({"possible": False, "reply": True}, "unavailable"),
        ):
            with self.subTest(how):
                self.assertEqual(expected, self.confirm(**how)[0])

    def test_nobody_answers(self):
        answer, context = self.confirm()

        self.assertEqual("cancelled", answer)
        context.invalidate.assert_called_once_with()


class OwnerCheckTest(SimpleTestCase):
    def ask(self, platform):
        with patch.object(owner_check.sys, "platform", platform):
            return owner_check.OwnerCheck(lambda: False).confirm(REASON)

    def test_a_failure_confirms_nobody(self):
        with (
            patch.object(macos_owner, "confirm", side_effect=OSError("no bridge")),
            self.assertLogs(owner_check.logger, "ERROR"),
        ):
            self.assertEqual("unavailable", self.ask("darwin"))

    def test_other_systems_have_nobody_to_ask(self):
        self.assertEqual("unavailable", self.ask("linux"))

    def test_the_answer_of_the_mac_counts(self):
        with patch.object(macos_owner, "confirm", return_value="confirmed") as asked:
            self.assertEqual("confirmed", self.ask("darwin"))

        asked.assert_called_once_with("choose a new password")

    def prompts(self, platform, confirm, language):
        shown = []
        for reason in get_args(Reason):
            with (
                patch.object(owner_check.sys, "platform", platform),
                stub_modules({"librephotos.windows_prompts": MagicMock()}),
                patch.object(app_texts._chosen, "language", language),
                patch.object(*confirm, return_value="confirmed") as asked,
            ):
                owner_check.OwnerCheck(lambda: False).confirm(reason)
            shown.append(asked.call_args.args[-1])
        return shown

    def test_windows_says_who_asks_and_why(self):
        confirm = (windows_owner, "confirm")

        english = self.prompts("win32", confirm, "en")
        german = self.prompts("win32", confirm, "de")

        self.assertEqual(
            "LibrePhotos: choose a new password."
            " Cancel this if you did not ask for it.",
            english[0],
        )
        self.assertEqual(
            "LibrePhotos prüft, ob du es bist, um ein neues Passwort festzulegen."
            " Brich ab, wenn das nicht von dir kommt.",
            german[0],
        )
        self.assertEqual(len(get_args(Reason)) * 2, len({*english, *german}))

    def test_the_mac_gets_the_rest_of_its_own_sentence(self):
        confirm = (macos_owner, "confirm")

        english = self.prompts("darwin", confirm, "en")
        german = self.prompts("darwin", confirm, "de")

        self.assertEqual("choose a new password", english[0])
        self.assertEqual("ein neues Passwort festzulegen", german[0])
        self.assertEqual(len(get_args(Reason)) * 2, len({*english, *german}))

    def open_prompt(self):
        answered = threading.Event()
        self.addCleanup(answered.set)

        def ask(reason):
            answered.wait()
            return "confirmed"

        asking = patch.object(owner_check, "_ask", side_effect=ask)
        asking.start()
        self.addCleanup(asking.stop)
        return answered

    def test_an_open_prompt_does_not_keep_the_program_from_ending(self):
        self.open_prompt()
        ends = iter([False, True])

        check = owner_check.OwnerCheck(lambda: next(ends))

        self.assertEqual("cancelled", check.confirm(REASON))

    def test_a_forgotten_prompt_is_given_up_and_blocks_the_next_until_it_ends(self):
        answered = self.open_prompt()
        check = owner_check.OwnerCheck(lambda: False)
        with patch.object(owner_check, "PATIENCE_SECONDS", 0):
            self.assertEqual("cancelled", check.confirm(REASON))

        self.assertEqual("busy", check.confirm(REASON))
        answered.set()
        check._asking.join()
        self.assertEqual("confirmed", check.confirm(REASON))
