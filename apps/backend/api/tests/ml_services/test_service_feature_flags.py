"""The feature switches decide which ML services are spawned and watched.

A switch is the FEATURE_* environment flag (a hard off) and then the site
setting (api.runtime.features), which the per-minute watchdog re-reads.

Without this, a deployment that turned face detection or captioning off still
paid for every model: `start_service all` spawned all nine sidecars and the
per-minute watchdog restarted any that were killed to reclaim the memory.
"""

import tempfile
from pathlib import Path
from unittest.mock import patch

from constance.test import override_config
from django.core.management import call_command
from django.db.utils import OperationalError
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from api.runtime import supervisor
from api.runtime.features import forget_site_switches
from api.runtime.supervisor import (
    SERVICE_FEATURE_FLAGS,
    SERVICE_FEATURES,
    SERVICE_SITE_GATES,
    SERVICES,
    check_services,
    disabled_reason,
    is_service_enabled,
    start_service,
)
from api.tests.ml_services.sidecar_starts import fake_sidecar_starts
from api.tests.utils import api_error, create_test_user

# The site settings that have to say yes before the services they gate are
# started at all; the flag tests are about the environment, not about these.
EVERY_MODEL_SELECTED = override_config(
    OCR_MODEL="ppocrv6_small", NATURE_PACK_ENABLED=True
)
NATURE_MODEL_ON_DISK = patch.dict(SERVICE_SITE_GATES, {"nature": lambda: True})


def _no_constance_table(config: object, key: str) -> object:
    raise OperationalError("no such table: constance_config")


# A database that is not up yet: the site settings cannot be read.
UNREADABLE_CONFIG = patch("constance.base.Config.__getattr__", new=_no_constance_table)

# Every enabled sidecar is down: no health answer, no process. Also keeps
# the watchdog from finding (and stopping) a real sidecar on this machine.
SILENT = (supervisor.Probe.SILENT, None)
NO_SIDECAR_PROCESSES = patch(
    "api.runtime.supervisor._service_process_running", new=lambda service: False
)


def spawned_services(popen_mock):
    """The service names behind the scripts a Popen mock was asked to run."""
    names = set()
    for call in popen_mock.call_args_list:
        script = call.args[0][1]
        if script == "image_similarity/main.py":
            names.add("image_similarity")
        else:
            names.add(script.split("/")[1])
    return names


class ServiceFeatureFlagMappingTest(TestCase):
    def test_every_service_has_a_verdict(self):
        """A new service without an entry would silently become always-on."""
        self.assertEqual(set(SERVICES), set(SERVICE_FEATURES))
        self.assertEqual(set(SERVICES), set(SERVICE_FEATURE_FLAGS))

    def test_every_service_is_enabled_out_of_the_box(self):
        """Services gated on a site setting are covered by OcrSiteGateTest."""
        for service in set(SERVICES) - set(SERVICE_SITE_GATES):
            self.assertTrue(is_service_enabled(service), service)

    def test_flags_name_real_settings(self):
        from django.conf import settings

        for service, flag in SERVICE_FEATURE_FLAGS.items():
            if flag is not None:
                self.assertTrue(hasattr(settings, flag), f"{service} -> {flag}")

    @override_settings(FEATURE_FACE_DETECTION=False)
    def test_face_recognition_follows_face_detection(self):
        self.assertFalse(is_service_enabled("face_recognition"))
        self.assertTrue(is_service_enabled("thumbnail"))

    @override_settings(FEATURE_SCENE_CLASSIFICATION=False)
    def test_tags_serve_search_with_tagging_off(self):
        """OpenCLIP's search embeddings run in the tags service: it is core."""
        self.assertIsNone(SERVICE_FEATURE_FLAGS["tags"])
        self.assertTrue(is_service_enabled("tags"))

    def test_there_is_no_separate_embeddings_service(self):
        self.assertNotIn("clip_embeddings", SERVICES)

    @override_settings(FEATURE_IMAGE_CAPTIONING=False)
    def test_image_captioning_follows_the_captioning_flag(self):
        self.assertFalse(is_service_enabled("image_captioning"))

    @override_settings()
    def test_a_missing_setting_leaves_the_service_enabled(self):
        """An unrecognised switch must not take a service away."""
        from django.conf import settings

        del settings.FEATURE_FACE_DETECTION

        self.assertTrue(is_service_enabled("face_recognition"))


class ServiceSiteSettingTest(TestCase):
    """The site setting turns a service's feature off without a restart."""

    def setUp(self):
        forget_site_switches()
        self.addCleanup(forget_site_switches)

    def test_turning_face_detection_off_disables_face_recognition(self):
        self.assertTrue(is_service_enabled("face_recognition"))

        with override_config(FACE_DETECTION_ENABLED=False):
            self.assertFalse(is_service_enabled("face_recognition"))
            self.assertTrue(is_service_enabled("thumbnail"))

        self.assertTrue(is_service_enabled("face_recognition"))

    @override_config(IMAGE_CAPTIONING_ENABLED=False)
    def test_turning_captioning_off_disables_the_captioner(self):
        self.assertFalse(is_service_enabled("image_captioning"))

    @override_config(SCENE_CLASSIFICATION_ENABLED=False)
    def test_tags_serve_search_with_tagging_off(self):
        self.assertTrue(is_service_enabled("tags"))

    @override_config(FACE_DETECTION_ENABLED=False)
    def test_the_reason_names_the_site_setting(self):
        reason = disabled_reason("face_recognition")

        self.assertIn("FACE_DETECTION_ENABLED", reason)
        self.assertIn("site settings", reason)
        self.assertNotIn("FEATURE_FACE_DETECTION", reason)

    @override_settings(FEATURE_FACE_DETECTION=False)
    @override_config(FACE_DETECTION_ENABLED=False)
    def test_the_environment_wins_the_reason_when_both_are_off(self):
        """The site switch cannot turn it back on, so name the one that can."""
        reason = disabled_reason("face_recognition")

        self.assertIn("FEATURE_FACE_DETECTION", reason)
        self.assertIn("environment", reason)

    @override_config(FACE_DETECTION_ENABLED=False)
    @patch("api.runtime.supervisor.subprocess.Popen")
    def test_start_service_refuses_it(self, popen_mock):
        self.assertFalse(start_service("face_recognition"))
        popen_mock.assert_not_called()

    @NO_SIDECAR_PROCESSES
    @patch("api.runtime.supervisor._probe", return_value=SILENT)
    @patch("api.runtime.supervisor.stop_service")
    @patch("api.runtime.supervisor.start_service")
    def test_the_watchdog_follows_the_site_setting(
        self, start_mock, stop_mock, _healthy
    ):
        with override_config(FACE_DETECTION_ENABLED=False):
            check_services()
        self.assertNotIn(
            "face_recognition", {call.args[0] for call in start_mock.call_args_list}
        )

        start_mock.reset_mock()
        check_services()
        self.assertIn(
            "face_recognition", {call.args[0] for call in start_mock.call_args_list}
        )


@fake_sidecar_starts
@patch("api.runtime.supervisor.subprocess.Popen")
class StartServiceTest(TestCase):
    def test_an_enabled_service_is_spawned(self, popen_mock):
        self.assertTrue(start_service("face_recognition"))
        popen_mock.assert_called_once()

    @override_settings(FEATURE_FACE_DETECTION=False)
    def test_a_disabled_service_is_refused(self, popen_mock):
        self.assertFalse(start_service("face_recognition"))
        popen_mock.assert_not_called()

    @override_settings(FEATURE_FACE_DETECTION=False)
    def test_the_other_services_are_unaffected(self, popen_mock):
        self.assertTrue(start_service("thumbnail"))
        popen_mock.assert_called_once()

    @override_settings(FEATURE_IMAGE_CAPTIONING=False)
    def test_the_refusal_is_logged_at_info(self, popen_mock):
        with self.assertLogs("api.runtime.supervisor", level="INFO") as logs:
            start_service("image_captioning")

        self.assertTrue(
            any(
                "image_captioning" in line and "FEATURE_IMAGE_CAPTIONING" in line
                for line in logs.output
            ),
            logs.output,
        )


@EVERY_MODEL_SELECTED
@NATURE_MODEL_ON_DISK
@fake_sidecar_starts
@patch("api.runtime.supervisor.subprocess.Popen")
class StartAllCommandTest(TestCase):
    """`manage.py start_service all` is what the Docker entrypoints run."""

    def test_everything_starts_by_default(self, popen_mock):
        call_command("start_service", "all")

        self.assertEqual(set(SERVICES), spawned_services(popen_mock))

    @override_settings(FEATURE_FACE_DETECTION=False)
    def test_a_disabled_service_is_skipped(self, popen_mock):
        call_command("start_service", "all")

        started = spawned_services(popen_mock)
        self.assertNotIn("face_recognition", started)
        self.assertEqual(set(SERVICES) - {"face_recognition"}, started)

    @override_settings(
        FEATURE_FACE_DETECTION=False,
        FEATURE_IMAGE_CAPTIONING=False,
        FEATURE_SCENE_CLASSIFICATION=False,
        FEATURE_NATURE_PACK=False,
    )
    def test_only_the_core_pipeline_starts_when_every_flag_is_off(self, popen_mock):
        call_command("start_service", "all")

        self.assertEqual(
            {"image_similarity", "thumbnail", "tags", "exif", "ocr"},
            spawned_services(popen_mock),
        )

    def test_the_old_minutely_watchdog_schedule_is_dropped(self, popen_mock):
        from api.jobs.queue import ensure_schedule
        from api.models import TaskSchedule

        ensure_schedule(
            "api.runtime.supervisor.check_services",
            schedule_type=TaskSchedule.MINUTES,
            minutes=1,
        )
        with override_settings(FEATURE_FACE_DETECTION=False):
            call_command("start_service", "all")

        self.assertFalse(TaskSchedule.objects.exists())


@UNREADABLE_CONFIG
@override_config(NATURE_PACK_ENABLED=True)
@NATURE_MODEL_ON_DISK
@NO_SIDECAR_PROCESSES
@patch("api.runtime.supervisor._probe", return_value=SILENT)
@patch("api.runtime.supervisor.stop_service")
@patch("api.runtime.supervisor.start_service")
class CheckServicesTest(TestCase):
    """The per-minute watchdog must not resurrect what a flag switched off."""

    def _restarted(self, start_mock):
        return {call.args[0] for call in start_mock.call_args_list}

    def test_every_unhealthy_service_is_restarted_by_default(
        self, start_mock, stop_mock, _healthy
    ):
        check_services()

        # The OCR model cannot be read (UNREADABLE_CONFIG), and an unreadable
        # configuration takes no service away.
        self.assertEqual(set(SERVICES), self._restarted(start_mock))

    @override_settings(FEATURE_FACE_DETECTION=False)
    def test_a_disabled_service_is_not_restarted(self, start_mock, stop_mock, _healthy):
        check_services()

        restarted = self._restarted(start_mock)
        self.assertNotIn("face_recognition", restarted)
        self.assertNotIn(
            "face_recognition", {c.args[0] for c in stop_mock.call_args_list}
        )

    @override_settings(FEATURE_FACE_DETECTION=False)
    def test_the_enabled_unhealthy_services_are_still_restarted(
        self, start_mock, stop_mock, _healthy
    ):
        check_services()

        self.assertEqual(
            set(SERVICES) - {"face_recognition"}, self._restarted(start_mock)
        )

    @override_settings(FEATURE_FACE_DETECTION=False)
    def test_a_disabled_service_is_not_even_probed(
        self, start_mock, stop_mock, healthy_mock
    ):
        """Skipping before the health check keeps a request off a dead port."""
        check_services()

        self.assertNotIn(
            "face_recognition", {call.args[0] for call in healthy_mock.call_args_list}
        )

    @override_settings(FEATURE_IMAGE_CAPTIONING=False)
    def test_the_watchdog_stays_quiet_about_skipped_services(
        self, start_mock, stop_mock, _healthy
    ):
        """It runs every minute; a skip line per service would flood the log."""
        with self.assertLogs("api.runtime.supervisor", level="INFO") as logs:
            check_services()

        self.assertFalse(
            [
                line
                for line in logs.output
                if "FEATURE_IMAGE_CAPTIONING" in line or "'image_captioning'" in line
            ],
            logs.output,
        )


@fake_sidecar_starts
@patch("api.runtime.supervisor.subprocess.Popen")
class OcrSiteGateTest(TestCase):
    """OCR's switch is a site setting, not an environment flag.

    It ships with no model selected and the jobs already finish cleanly in that
    state, so until an admin picks one the sidecar is a process nothing will
    ever call. Reading the setting rather than an environment variable is what
    lets the per-minute watchdog pick the choice up without a restart.
    """

    def test_no_model_selected_keeps_the_sidecar_down(self, popen_mock):
        self.assertFalse(is_service_enabled("ocr"))

    @override_config(OCR_MODEL="ppocrv6_small")
    def test_selecting_a_model_enables_it(self, popen_mock):
        self.assertTrue(is_service_enabled("ocr"))

    @override_config(OCR_MODEL="none")
    def test_the_lowercase_spelling_of_none_also_counts_as_unselected(self, popen_mock):
        """The dropdown sends "none"; the default is "None"."""
        self.assertFalse(is_service_enabled("ocr"))

    def test_start_all_skips_it_while_no_model_is_selected(self, popen_mock):
        call_command("start_service", "all")

        self.assertNotIn("ocr", spawned_services(popen_mock))

    @override_config(OCR_MODEL="ppocrv6_small")
    def test_start_all_spawns_it_once_a_model_is_selected(self, popen_mock):
        call_command("start_service", "all")

        self.assertIn("ocr", spawned_services(popen_mock))

    @override_config(OCR_MODEL="ppocrv6_small")
    @NO_SIDECAR_PROCESSES
    @patch("api.runtime.supervisor._probe", return_value=SILENT)
    @patch("api.runtime.supervisor.stop_service")
    def test_the_watchdog_brings_it_up_after_the_admin_selects_a_model(
        self, stop_mock, healthy_mock, popen_mock
    ):
        """No restart required: check_services re-reads the setting every minute."""
        check_services()

        self.assertIn("ocr", spawned_services(popen_mock))

    def test_an_unreadable_configuration_leaves_the_service_enabled(self, popen_mock):
        """Fail open, like an unrecognised flag: a database that is not up yet
        must not be able to take a service away."""
        with patch(
            "constance.base.Config.__getattr__",
            side_effect=OperationalError("no such table: constance_config"),
        ):
            self.assertTrue(is_service_enabled("ocr"))

    def test_a_bug_reading_the_configuration_is_not_swallowed(self, popen_mock):
        """Only a database error fails open; anything else is a bug to see."""
        with (
            patch("constance.base.Config.__getattr__", side_effect=RuntimeError("bug")),
            self.assertRaises(RuntimeError),
        ):
            is_service_enabled("ocr")

    def test_the_refusal_names_the_site_setting_rather_than_a_flag(self, popen_mock):
        with self.assertLogs("api.runtime.supervisor", level="INFO") as logs:
            start_service("ocr")

        self.assertTrue(
            any("site settings" in line for line in logs.output), logs.output
        )
        self.assertFalse([line for line in logs.output if "None is disabled" in line])


@fake_sidecar_starts
@patch("api.runtime.supervisor.subprocess.Popen")
class CaptioningSiteGateTest(TestCase):
    """With "None" as captioning model the captioner is not downloaded (#2218),
    so its sidecar is not started either; the watchdog starts it once a model
    is picked."""

    def setUp(self):
        forget_site_switches()
        self.addCleanup(forget_site_switches)

    @override_config(CAPTIONING_MODEL="none")
    def test_no_captioning_model_keeps_the_sidecar_down(self, popen_mock):
        self.assertFalse(is_service_enabled("image_captioning"))

    @override_config(CAPTIONING_MODEL="None")
    def test_the_capitalised_none_also_keeps_it_down(self, popen_mock):
        self.assertFalse(is_service_enabled("image_captioning"))

    @override_config(CAPTIONING_MODEL="lfm2_vl_450m")
    def test_a_picked_model_enables_it(self, popen_mock):
        self.assertTrue(is_service_enabled("image_captioning"))

    @override_config(CAPTIONING_MODEL="none")
    def test_start_all_skips_it_while_no_model_is_picked(self, popen_mock):
        call_command("start_service", "all")

        self.assertNotIn("image_captioning", spawned_services(popen_mock))

    @override_config(CAPTIONING_MODEL="none")
    def test_the_reason_names_the_model_setting(self, popen_mock):
        reason = disabled_reason("image_captioning")

        self.assertIn("no model is selected", reason)
        self.assertNotIn("IMAGE_CAPTIONING", reason)

    @override_settings(FEATURE_IMAGE_CAPTIONING=False)
    @override_config(CAPTIONING_MODEL="none")
    def test_the_environment_flag_still_wins_the_reason(self, popen_mock):
        self.assertIn("FEATURE_IMAGE_CAPTIONING", disabled_reason("image_captioning"))

    def test_an_unreadable_configuration_leaves_the_service_enabled(self, popen_mock):
        with UNREADABLE_CONFIG:
            self.assertTrue(is_service_enabled("image_captioning"))


def _write_nature_model(media_root: str) -> None:
    folder = Path(media_root) / "data_models" / "bioclip2_nature"
    folder.mkdir(parents=True)
    for name in ("visual_int8.onnx", "preprocess.json", "LICENSE"):
        (folder / name).write_bytes(b"")


@fake_sidecar_starts
@patch("api.runtime.supervisor.subprocess.Popen")
class NatureSiteGateTest(TestCase):
    def setUp(self):
        forget_site_switches()
        self.addCleanup(forget_site_switches)
        self.media_root = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(override_settings(MEDIA_ROOT=self.media_root))

    def test_it_is_off_out_of_the_box(self, popen_mock):
        _write_nature_model(self.media_root)

        self.assertFalse(is_service_enabled("nature"))
        self.assertIn("NATURE_PACK_ENABLED", disabled_reason("nature"))

    @override_config(NATURE_PACK_ENABLED=True)
    def test_turned_on_without_the_model_it_stays_down(self, popen_mock):
        self.assertFalse(is_service_enabled("nature"))
        self.assertIn("not downloaded", disabled_reason("nature"))

    @override_config(NATURE_PACK_ENABLED=True)
    def test_turned_on_with_the_model_on_disk_it_runs(self, popen_mock):
        _write_nature_model(self.media_root)

        self.assertTrue(is_service_enabled("nature"))

    @override_config(NATURE_PACK_ENABLED=True)
    def test_a_half_downloaded_model_does_not_count(self, popen_mock):
        _write_nature_model(self.media_root)
        (
            Path(self.media_root)
            / "data_models"
            / "bioclip2_nature"
            / "preprocess.json"
        ).unlink()

        self.assertFalse(is_service_enabled("nature"))

    @override_settings(FEATURE_NATURE_PACK=False)
    @override_config(NATURE_PACK_ENABLED=True)
    def test_the_environment_flag_wins(self, popen_mock):
        _write_nature_model(self.media_root)

        self.assertFalse(is_service_enabled("nature"))
        self.assertIn("FEATURE_NATURE_PACK", disabled_reason("nature"))

    @override_config(NATURE_PACK_ENABLED=True)
    def test_start_all_skips_it_until_the_model_lands(self, popen_mock):
        call_command("start_service", "all")
        self.assertNotIn("nature", spawned_services(popen_mock))

        _write_nature_model(self.media_root)
        popen_mock.reset_mock()
        call_command("start_service", "all")
        self.assertIn("nature", spawned_services(popen_mock))

    @override_config(NATURE_PACK_ENABLED=True)
    @NO_SIDECAR_PROCESSES
    @patch("api.runtime.supervisor._probe", return_value=SILENT)
    @patch("api.runtime.supervisor.stop_service")
    def test_the_watchdog_brings_it_up_once_the_model_lands(
        self, stop_mock, healthy_mock, popen_mock
    ):
        check_services()
        self.assertNotIn("nature", spawned_services(popen_mock))

        _write_nature_model(self.media_root)
        check_services()
        self.assertIn("nature", spawned_services(popen_mock))

    @override_config(NATURE_PACK_ENABLED=True)
    def test_a_database_error_in_the_gate_fails_open(self, popen_mock):
        with patch(
            "api.runtime.ml_models.nature_model_exists",
            side_effect=OperationalError("database is locked"),
        ):
            self.assertTrue(is_service_enabled("nature"))

    @override_config(NATURE_PACK_ENABLED=True)
    def test_a_bug_in_the_gate_is_not_swallowed(self, popen_mock):
        with (
            patch(
                "api.runtime.ml_models.nature_model_exists",
                side_effect=RuntimeError("bug"),
            ),
            self.assertRaises(RuntimeError),
        ):
            is_service_enabled("nature")


class ServiceAdminApiTest(TestCase):
    """The admin Services page has to tell "switched off" from "crashed".

    Reporting a flag-disabled service as merely unhealthy sends an admin looking
    for a fault that is not there, and offers a Start button whose 500 tells them
    nothing about why.
    """

    def setUp(self):
        self.admin = create_test_user(
            is_admin=True, username="admin", email="admin@test.com"
        )
        self.client = APIClient()
        self.client.force_authenticate(user=self.admin)

    @patch("api.views.services.is_healthy", return_value=True)
    def test_an_enabled_service_reports_its_health(self, _healthy):
        response = self.client.get("/api/services/face_recognition/")

        self.assertEqual(200, response.status_code)
        self.assertEqual(
            {
                "service_name": "face_recognition",
                "healthy": True,
                "enabled": True,
                "feature_flag": "FEATURE_FACE_DETECTION",
                "port_conflict": None,
            },
            response.json(),
        )

    @override_config(NATURE_PACK_ENABLED=False)
    @patch("api.views.services.is_healthy")
    def test_the_nature_pack_is_listed_and_named_by_its_flag(self, healthy_mock):
        forget_site_switches()
        listed = self.client.get("/api/services/").json()["services"]
        response = self.client.get("/api/services/nature/")

        self.assertEqual(SERVICES["nature"], listed["nature"])
        self.assertFalse(response.json()["enabled"])
        self.assertEqual("FEATURE_NATURE_PACK", response.json()["feature_flag"])
        healthy_mock.assert_not_called()

    def test_a_core_service_names_no_flag(self):
        with patch("api.views.services.is_healthy", return_value=True):
            response = self.client.get("/api/services/thumbnail/")

        self.assertIsNone(response.json()["feature_flag"])
        self.assertTrue(response.json()["enabled"])

    @override_settings(FEATURE_FACE_DETECTION=False)
    @patch("api.views.services.is_healthy", return_value=False)
    def test_a_disabled_service_is_reported_as_disabled(self, healthy_mock):
        response = self.client.get("/api/services/face_recognition/")

        self.assertEqual(200, response.status_code)
        self.assertFalse(response.json()["enabled"])
        self.assertEqual("FEATURE_FACE_DETECTION", response.json()["feature_flag"])
        healthy_mock.assert_not_called()

    @override_settings(FEATURE_IMAGE_CAPTIONING=False)
    @patch("api.views.services.start_service")
    def test_starting_a_disabled_service_is_a_conflict_naming_the_flag(
        self, start_mock
    ):
        response = self.client.post("/api/services/image_captioning/start/")

        self.assertEqual(409, response.status_code)
        self.assertEqual("service_disabled", api_error(response)["code"])
        self.assertIn("FEATURE_IMAGE_CAPTIONING", api_error(response)["message"])
        start_mock.assert_not_called()

    @override_config(IMAGE_CAPTIONING_ENABLED=False)
    @patch("api.views.services.start_service")
    def test_starting_a_service_turned_off_in_the_site_settings_names_it(
        self, start_mock
    ):
        forget_site_switches()
        response = self.client.post("/api/services/image_captioning/start/")

        self.assertEqual(409, response.status_code)
        self.assertEqual("service_disabled", api_error(response)["code"])
        self.assertIn("IMAGE_CAPTIONING_ENABLED", api_error(response)["message"])
        self.assertIn("site settings", api_error(response)["message"])
        start_mock.assert_not_called()

    @patch("api.views.services.start_service", return_value=True)
    def test_starting_an_enabled_service_still_succeeds(self, _start):
        response = self.client.post("/api/services/tags/start/")

        self.assertEqual(200, response.status_code)

    @patch("api.views.services.start_service", return_value=False)
    def test_an_enabled_service_that_fails_to_start_is_still_a_server_error(
        self, _start
    ):
        """409 is for the switch; a genuine failure must not be dressed up as one."""
        response = self.client.post("/api/services/tags/start/")

        self.assertEqual(500, response.status_code)

    @override_settings(FEATURE_FACE_DETECTION=False)
    def test_an_unknown_service_is_still_a_404(self):
        response = self.client.post("/api/services/not_a_service/start/")

        self.assertEqual(404, response.status_code)
