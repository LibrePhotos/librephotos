from unittest.mock import MagicMock, patch

import requests
from constance import config as site_config
from django.test import TestCase, override_settings

from api.runtime.site_settings_backend import replace_setting
from api.tests.updates.test_update_check import RELEASES, session_answering
from api.updates import check
from api.updates.check import (
    COUNT_URL,
    INSTANCE_ID,
    RELEASES_URL,
    check_for_updates,
    instance_id,
)


def answering_after_stats_fails(
    error: Exception | None = None, status: int = 502
) -> MagicMock:
    session = session_answering()
    github_answer = session.get.return_value
    failed = session_answering(status=status).get.return_value

    def get(url: str, **kwargs: object) -> MagicMock:
        if url != COUNT_URL:
            return github_answer
        if error is not None:
            raise error
        return failed

    session.get.side_effect = get
    return session


@override_settings(
    IMAGE_TAG="1.3.0",
    INSTALL_TYPE="docker",
    UPDATE_CHECK_ALLOWED=True,
    UPDATE_CHECK_COUNT_ALLOWED=True,
)
class CountedCheckTest(TestCase):
    def setUp(self):
        site_config.UPDATE_CHECK_COUNT = True

    def test_asks_stats_with_the_id_version_and_install_type(self):
        session = session_answering()
        status = check_for_updates(session)
        session.get.assert_called_once()
        self.assertEqual(session.get.call_args.args, (COUNT_URL,))
        params = session.get.call_args.kwargs["params"]
        self.assertEqual(set(params), {"instance", "version", "install"})
        self.assertRegex(params["instance"], INSTANCE_ID)
        self.assertEqual(params["version"], "1.3.0")
        self.assertEqual(params["install"], "docker")
        self.assertEqual(status["latest"], "1.5.0")

    def test_sends_nothing_else(self):
        session = session_answering()
        check_for_updates(session)
        kwargs = session.get.call_args.kwargs
        self.assertEqual(set(kwargs["headers"]), {"Accept"})
        self.assertNotIn("cookies", kwargs)
        self.assertNotIn("auth", kwargs)

    def test_sends_the_same_id_every_day(self):
        first, second = session_answering(), session_answering()
        check_for_updates(first)
        check_for_updates(second)
        self.assertEqual(
            first.get.call_args.kwargs["params"]["instance"],
            second.get.call_args.kwargs["params"]["instance"],
        )
        self.assertEqual(
            site_config.UPDATE_CHECK_ID,
            first.get.call_args.kwargs["params"]["instance"],
        )

    @override_settings(INSTALL_TYPE="windows")
    def test_names_the_windows_app(self):
        session = session_answering()
        check_for_updates(session)
        self.assertEqual(session.get.call_args.kwargs["params"]["install"], "windows")

    def test_asks_github_without_the_id_when_stats_answers_an_error(self):
        session = answering_after_stats_fails()
        status = check_for_updates(session)
        self.assertEqual(
            [call.args for call in session.get.call_args_list],
            [(COUNT_URL,), (RELEASES_URL,)],
        )
        self.assertEqual(
            session.get.call_args.kwargs["params"],
            {"per_page": check.RELEASES_PER_PAGE},
        )
        self.assertEqual(status["latest"], "1.5.0")
        self.assertIsNone(status["error"])

    def test_asks_github_when_stats_cannot_be_reached(self):
        session = answering_after_stats_fails(requests.ConnectionError())
        self.assertEqual(check_for_updates(session)["latest"], "1.5.0")

    def test_keeps_githubs_error_when_both_fail(self):
        session = session_answering(error=requests.Timeout())
        status = check_for_updates(session)
        self.assertEqual(session.get.call_count, 2)
        self.assertEqual(status["error"], "timeout")

    @override_settings(UPDATE_CHECK_COUNT_ALLOWED=False)
    def test_update_check_count_false_asks_github_directly(self):
        session = session_answering(RELEASES)
        check_for_updates(session)
        session.get.assert_called_once()
        self.assertEqual(session.get.call_args.args, (RELEASES_URL,))
        self.assertEqual(site_config.UPDATE_CHECK_ID, "")


@override_settings(
    IMAGE_TAG="1.3.0",
    INSTALL_TYPE="docker",
    UPDATE_CHECK_ALLOWED=True,
    UPDATE_CHECK_COUNT_ALLOWED=True,
)
class UncountedCheckTest(TestCase):
    def assert_asks_github_only(self):
        session = session_answering(RELEASES)
        status = check_for_updates(session)
        session.get.assert_called_once()
        self.assertEqual(session.get.call_args.args, (RELEASES_URL,))
        self.assertEqual(
            session.get.call_args.kwargs["params"],
            {"per_page": check.RELEASES_PER_PAGE},
        )
        self.assertEqual(site_config.UPDATE_CHECK_ID, "")
        self.assertEqual(status["latest"], "1.5.0")

    def test_a_server_nobody_answered_for_is_not_counted(self):
        self.assertFalse(site_config.UPDATE_CHECK_COUNT)
        self.assert_asks_github_only()

    def test_an_admin_who_said_no_is_not_counted(self):
        site_config.UPDATE_CHECK_COUNT = False
        site_config.UPDATE_CHECK_COUNT_ASKED = True
        self.assert_asks_github_only()

    @override_settings(UPDATE_CHECK_COUNT_ALLOWED=False)
    def test_update_check_count_false_wins_over_a_yes(self):
        site_config.UPDATE_CHECK_COUNT = True
        self.assert_asks_github_only()


class InstanceIdTest(TestCase):
    def test_makes_one_id_and_keeps_it(self):
        made = instance_id()
        self.assertRegex(made, INSTANCE_ID)
        self.assertEqual(instance_id(), made)

    def test_replaces_a_value_that_is_not_an_id(self):
        site_config.UPDATE_CHECK_ID = "not an id"
        made = instance_id()
        self.assertRegex(made, INSTANCE_ID)
        self.assertEqual(site_config.UPDATE_CHECK_ID, made)

    def test_a_check_that_finds_an_id_made_meanwhile_sends_that_one(self):
        site_config.UPDATE_CHECK_ID = ""
        other = "0123456789abcdef0123456789abcdef"

        def made_meanwhile(key: str, expected: object, value: object) -> bool:
            replace_setting(key, expected, other)
            return replace_setting(key, expected, value)

        with patch.object(check, "replace_setting", side_effect=made_meanwhile):
            self.assertEqual(instance_id(), other)
        self.assertEqual(site_config.UPDATE_CHECK_ID, other)

    def test_replace_setting_changes_only_the_value_it_expects(self):
        site_config.UPDATE_CHECK_ID = "a"
        self.assertFalse(replace_setting("UPDATE_CHECK_ID", "b", "c"))
        self.assertEqual(site_config.UPDATE_CHECK_ID, "a")
        self.assertTrue(replace_setting("UPDATE_CHECK_ID", "a", "c"))
        self.assertEqual(site_config.UPDATE_CHECK_ID, "c")
