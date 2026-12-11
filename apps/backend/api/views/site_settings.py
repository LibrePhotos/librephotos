"""The admin-editable site settings endpoint (``/api/sitesettings``)."""

from typing import Any

from constance import config as site_config
from django.conf import settings
from drf_spectacular.utils import extend_schema
from rest_framework.permissions import AllowAny, BasePermission, IsAdminUser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.accounts.mail import email_is_configured
from api.accounts.sso_setup import sso_setup
from api.accounts.tokens import remember_me_days
from api.directory_watcher.event_places import too_many_folders_to_watch
from api.directory_watcher.scan_schedule import (
    LAST_RUN_KEY,
    SCHEDULE_KEYS,
    parse_days,
    scan_schedule_status,
    sync_scan_schedule,
)
from api.drf.params import parse_body, parse_query
from api.drf.request_user import request_user
from api.error_reports.send import MAINTAINERS, OWN_SERVER, mode_available
from api.jobs.queue import enqueue_task
from api.models import LongRunningJob, User
from api.nature.embed import embed_nature_photos_for_everyone, remove_nature_pack
from api.photos.retention import expired_trash_counts
from api.runtime.features import (
    FEATURES,
    Feature,
    feature_locked,
    site_config_values,
    site_setting_key,
)
from api.runtime.ml_models import (
    captioning_model_selected,
    do_all_models_exist,
    feature_model_ready,
    latest_model_download,
    nature_model_exists,
    nature_model_size,
    start_model_download,
)
from api.search.semantic import OPENCLIP
from api.serializers.site_settings import (
    RemovedNaturePackSerializer,
    SiteSettingsRequest,
    SiteSettingsSerializer,
    TrashRetentionPreviewQuery,
    TrashRetentionPreviewSerializer,
    feature_key,
)
from api.updates.check import check_for_updates, update_check_count_locked

# The settings GET reads, in one query. The feature switches are read here,
# not through feature_enabled, so the answer to a POST shows what it saved
# even before another process's cache expires.
SETTING_KEYS = (
    "ALLOW_REGISTRATION",
    "ALLOW_UPLOAD",
    "SKIP_PATTERNS",
    "MAP_API_PROVIDER",
    "MAP_API_KEY",
    "MAP_TILE_PROVIDER",
    "GEOCODE_LANGUAGE",
    "CAPTIONING_MODEL",
    "OCR_MODEL",
    "FACE_RECOGNITION_MODEL",
    "NEXTCLOUD_ENABLED",
    "AUTO_CREATE_USER_DIRECTORY",
    "SCAN_MISSING_MAX_FRACTION",
    "TRASH_RETENTION_DAYS",
    "OIDC_ENABLED",
    "OIDC_BUTTON_LABEL",
    "OIDC_ALLOW_SIGNUP",
    "UPDATE_CHECK",
    "UPDATE_CHECK_COUNT",
    "WHATS_NEW_ENABLED",
    "SUPPORT_PROMPTS_ENABLED",
    "REWIND_ENABLED",
    "PUBLIC_GALLERY",
    "PUBLIC_GALLERY_INDEXABLE",
    "ERROR_REPORTING",
    "ERROR_REPORTING_ASKED",
    "LIBRARY_WATCH",
    *SCHEDULE_KEYS,
    LAST_RUN_KEY,
    *(site_setting_key(feature) for feature in FEATURES),
)


def _download_size(feature: Feature) -> int | None:
    return nature_model_size() if feature == "NATURE_PACK" else None


def _features(config: dict[str, Any]) -> dict[str, dict[str, bool | int | None]]:
    """Each feature switch, for the Features card in the site settings.

    Whether the feature runs, whether the environment locked it off, and
    whether the model it runs on is on disk.
    """
    return {
        feature_key(feature): {
            "enabled": not feature_locked(feature)
            and bool(config[site_setting_key(feature)]),
            "locked": feature_locked(feature),
            "model_ready": feature_model_ready(
                feature,
                str(config["FACE_RECOGNITION_MODEL"]),
                str(config["CAPTIONING_MODEL"]),
            ),
            "download_size": _download_size(feature),
        }
        for feature in FEATURES
    }


def _captioning_available(config: dict[str, Any]) -> bool:
    """``captioning_available()`` from the values this request read.

    Sent to everyone: the Library page shows its caption job only when
    captions can be generated (#2211).
    """
    feature: Feature = "IMAGE_CAPTIONING"
    return (
        not feature_locked(feature)
        and bool(config[site_setting_key(feature)])
        and captioning_model_selected(config["CAPTIONING_MODEL"])
    )


def _things_available(config: dict[str, Any]) -> bool:
    """Whether Things are on, from the values this request read.

    Sent to everyone: the Library page offers Find things only then (#2765).
    """
    feature: Feature = "SCENE_CLASSIFICATION"
    return not feature_locked(feature) and bool(config[site_setting_key(feature)])


def _auto_scan(config: dict[str, Any]) -> dict[str, object]:
    """The automatic library scan's setting and status line (#235)."""
    return {
        "auto_scan": config["AUTO_SCAN"],
        "auto_scan_time": config["AUTO_SCAN_TIME"],
        "auto_scan_days": sorted(parse_days(str(config["AUTO_SCAN_DAYS"]))),
        "auto_scan_status": scan_schedule_status(config),
    }


def _job_status(job: LongRunningJob) -> str:
    if job.cancelled:
        return "cancelled"
    if job.failed:
        return "failed"
    return "finished" if job.finished else "running"


def _model_download() -> dict[str, object] | None:
    """The newest model download, for the status line under a switch."""
    job = latest_model_download()
    if job is None:
        return None
    return {
        "id": job.id,
        "status": _job_status(job),
        "progress_current": job.progress_current,
        "progress_target": job.progress_target,
    }


class SiteSettingsView(APIView):
    def get_permissions(self) -> list[BasePermission]:
        if self.request.method == "GET":
            self.permission_classes = (AllowAny,)
        else:
            self.permission_classes = (IsAdminUser,)

        # What APIView.get_permissions does, typed as a list of instances.
        return [permission() for permission in self.permission_classes]

    @extend_schema(responses=SiteSettingsSerializer)
    def get(self, request: Request, format: str | None = None) -> Response:
        config = site_config_values(SETTING_KEYS)
        demo = bool(settings.DEMO_SITE)
        out: dict[str, object] = {}
        out["allow_registration"] = config["ALLOW_REGISTRATION"] and not demo
        out["allow_upload"] = config["ALLOW_UPLOAD"] and not demo
        out["demo_site"] = demo
        out["demo_username"] = settings.DEMO_USERNAME
        out["demo_password"] = settings.DEMO_PASSWORD
        out["skip_patterns"] = config["SKIP_PATTERNS"]
        out["heavyweight_process"] = 0
        out["map_api_provider"] = config["MAP_API_PROVIDER"]
        # This GET is anonymous (the login page reads it), but the key is the
        # admin's credential for a paid geocoding provider that only the
        # backend and the admin's own settings form use. Blank rather than
        # absent so clients that require the field keep parsing.
        out["map_api_key"] = config["MAP_API_KEY"] if request.user.is_staff else ""
        out["map_tile_provider"] = config["MAP_TILE_PROVIDER"]
        out["geocode_language"] = config["GEOCODE_LANGUAGE"]
        out["captioning_model"] = config["CAPTIONING_MODEL"]
        out["captioning_available"] = _captioning_available(config)
        out["things_available"] = _things_available(config)
        # There is no LLM any more; older mobile clients still expect the key.
        out["llm_model"] = "None"
        # One tagging model, not a setting: the web client reads it to find
        # the tags in captions_json.
        out["tagging_model"] = OPENCLIP
        out["ocr_model"] = config["OCR_MODEL"]
        out["face_recognition_model"] = config["FACE_RECOGNITION_MODEL"]
        out["nextcloud_enabled"] = config["NEXTCLOUD_ENABLED"]
        out["auto_create_user_directory"] = config["AUTO_CREATE_USER_DIRECTORY"]
        out["scan_missing_max_fraction"] = config["SCAN_MISSING_MAX_FRACTION"]
        # Not staff-only: every user's trash page says when its photos go.
        out["trash_retention_days"] = config["TRASH_RETENTION_DAYS"]
        out["email_configured"] = email_is_configured()
        out["remember_me_days"] = remember_me_days()
        # Not secret: /api/auth/sso/config/ tells the login page as much.
        out["oidc_enabled"] = config["OIDC_ENABLED"]
        out["oidc_button_label"] = config["OIDC_BUTTON_LABEL"]
        out["oidc_allow_signup"] = config["OIDC_ALLOW_SIGNUP"]
        # Sent to everyone: every user's app decides whether to show the
        # What's new card after an update (#2305).
        out["whats_new_enabled"] = config["WHATS_NEW_ENABLED"]
        # Sent to everyone: every user's app decides whether to open Rewind,
        # and whether its last slide asks for support.
        out["support_prompts_enabled"] = config["SUPPORT_PROMPTS_ENABLED"]
        out["rewind_enabled"] = config["REWIND_ENABLED"]
        # Sent to everyone: the web app opens the public gallery (#434) at /
        # for a visitor without an account when it is open to everyone.
        out["public_gallery"] = config["PUBLIC_GALLERY"]
        out["public_gallery_indexable"] = config["PUBLIC_GALLERY_INDEXABLE"]
        if request.user.is_staff:
            # The Features card's state: admin-only, like the settings it shows.
            out["features"] = _features(config)
            out["model_download"] = _model_download()
            out["library_watch"] = config["LIBRARY_WATCH"]
            out["library_watch_limited"] = too_many_folders_to_watch()
            out.update(_auto_scan(config))
            out["update_check"] = config["UPDATE_CHECK"]
            out["update_check_count"] = config["UPDATE_CHECK_COUNT"]
            out["update_check_count_locked"] = update_check_count_locked()
            # Error reporting (#2938): where new reports go, and which
            # servers this instance knows. The DSNs themselves stay here.
            out["error_reporting"] = config["ERROR_REPORTING"]
            out["error_reporting_own_server"] = mode_available(OWN_SERVER)
            out["error_reporting_maintainers"] = mode_available(MAINTAINERS)
            out["error_reporting_asked"] = config["ERROR_REPORTING_ASKED"]
            out.update(sso_setup(request._request))
        return Response(out)

    @extend_schema(request=SiteSettingsRequest, responses=SiteSettingsSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        data = parse_body(request, SiteSettingsRequest)
        # Each request field is the lower-case name of its constance key.
        for key, value in data.items():
            setattr(site_config, key.upper(), value)
        if "error_reporting" in data:
            # Choosing, in the first-time setup, the one-time question or the
            # Admin page, answers the question for every admin (#2938).
            site_config.ERROR_REPORTING_ASKED = True
        if any(key.upper() in SCHEDULE_KEYS for key in data):
            sync_scan_schedule()
        if data.get("update_check") is True:
            # Check at once, so the line under the switch has an answer today.
            enqueue_task(check_for_updates)
        admin = User.objects.get(id=request_user(request).id)
        if data.get("nature_pack_enabled") is True and nature_model_exists():
            embed_nature_photos_for_everyone()
        if not do_all_models_exist():
            # Not a new job per save: the settings form saves on every
            # toggle and blur, often while the first download is still
            # running, and parallel downloads write the same partial file.
            start_model_download(admin)

        return self.get(request, format=format)


class TrashRetentionPreviewView(APIView):
    """What a trash retention of N days would delete at the next cleanup (#2203).

    The Site settings card asks before it turns the retention on or shortens
    it, with this count. It counts every user's trash, which is what the
    retention deletes, so only an admin may ask.
    """

    permission_classes = (IsAdminUser,)

    @extend_schema(
        parameters=[TrashRetentionPreviewQuery],
        responses=TrashRetentionPreviewSerializer,
    )
    def get(self, request: Request, format: str | None = None) -> Response:
        days = parse_query(request, TrashRetentionPreviewQuery)["days"]
        photo_count, user_count = expired_trash_counts(days)
        return Response(
            {"days": days, "photo_count": photo_count, "user_count": user_count}
        )


class RemoveNaturePackView(APIView):
    permission_classes = (IsAdminUser,)

    @extend_schema(request=None, responses=RemovedNaturePackSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        return Response({"removed": remove_nature_pack()})
