import json
import logging
from collections.abc import Mapping
from typing import Any

from constance import config as site_config
from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import (
    UNUSABLE_PASSWORD_PREFIX,
    check_password,
    identify_hasher,
)
from django.contrib.auth.validators import UnicodeUsernameValidator
from django.db import transaction
from django.db.models import (
    BooleanField,
    Count,
    ExpressionWrapper,
    Prefetch,
    Q,
    QuerySet,
)
from django.utils import timezone
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, Throttled, ValidationError
from rest_framework.request import Request
from rest_framework_simplejwt.tokens import Token

from api.accounts.admins_zone import admins_time_zone
from api.accounts.directories import (
    DIRECTORY_LABELS,
    ResolvedPaths,
    auto_create_user_directory,
    claim_directories,
    normalize_scan_directory,
)
from api.accounts.first_setup import INSTALLATION_KINDS, SETUP_STEPS, begin_setup
from api.accounts.own_computer import (
    ask_before_first_account,
    may_go_without_password,
    owns_without_password,
    refuse_second_account,
)
from api.accounts.permissions import may_create_account
from api.accounts.sessions import (
    MIN_PASSWORD_LENGTH,
    save_user_fields,
    set_new_password,
)
from api.accounts.signup_lock import hold_signups
from api.accounts.throttling import (
    current_password_throttles,
    release_attempt,
    reserve_attempt,
)
from api.accounts.tokens import SIGNED_IN_CLAIM, sign_in_of
from api.accounts.usernames import (
    accounts_named,
    is_taken,
    new_username,
    taken_error,
    username_for,
)
from api.albums.timeline_filter import validate_default_timeline_filter
from api.drf.exceptions import JobAlreadyRunning
from api.drf.params import JsonBooleanField
from api.jobs.queue import enqueue_job
from api.metadata.date_rule_checks import changed_rule_problem
from api.models import LongRunningJob, Photo, User
from api.models.labels_shown import labelled_q, labels_shown_for
from api.models.photo import visible_photo_q
from api.models.time_zones import ALL_TIME_ZONES, ALL_TIME_ZONES_SET
from api.models.user import (
    get_default_public_sharing_settings,
    public_sharing_settings,
)
from api.runtime.ml_models import missing_models_prerequisites
from api.runtime.own_computer import Reason
from api.search.embedding_jobs import batch_calculate_clip_embedding
from api.serializers.fields import declare_fields, loaded, loaded_count, loaded_list
from api.serializers.simple import PhotoSuperSimpleSerializer
from api.sharing.audience import shows_sharing
from api.sharing.grants import SAMPLE_FIELDS, public_grant, redact
from nextcloud.server_address import UnsafeServerAddress, validate_server_address
from service.exif.tag_validation import is_safe_tag_name

logger = logging.getLogger(__name__)

# (field name, log message template) in the order the fields are applied.
USER_UPDATE_FIELDS = (
    ("avatar", None),
    ("first_name", None),
    ("last_name", None),
    ("transcode_videos", None),
    ("nextcloud_server_address", None),
    ("nextcloud_username", None),
    ("nextcloud_app_password", None),
    ("nextcloud_scan_directory", None),
    ("confidence", "Updated confidence for user {value}"),
    ("semantic_search_topk", "Updated semantic_search_topk for user {value}"),
    ("favorite_min_rating", "Updated favorite_min_rating for user {value}"),
    ("rating_mode", "Updated rating_mode to {value} for user {username}"),
    ("save_metadata_to_disk", "Updated save_metadata_to_disk for user {value}"),
    (
        "save_face_tags_to_disk",
        "Updated save_face_tags_to_disk to {value} for user {username}",
    ),
    ("image_scale", "Updated image_scale for user {value}"),
    ("text_alignment", "Updated text_alignment for user {value}"),
    ("header_size", "Updated header_size for user {value}"),
    ("scrubber_style", "Updated scrubber_style for user {value}"),
    ("photo_order", "Updated photo_order to {value} for user {username}"),
    ("datetime_rules", "Updated datetime_rules for user {value}"),
    ("burst_detection_rules", "Updated burst_detection_rules for user {username}"),
    ("default_timezone", "Updated default_timezone for user {value}"),
    ("public_sharing", None),
    (
        "public_sharing_defaults",
        "Updated public_sharing_defaults to {value} for user {username}",
    ),
    (
        "share_people_names",
        "Updated share_people_names to {value} for user {username}",
    ),
    (
        "in_public_gallery",
        "Updated in_public_gallery to {value} for user {username}",
    ),
    ("min_cluster_size", None),
    ("min_samples", None),
    ("cluster_selection_epsilon", None),
    ("min_face_size", None),
    ("llm_settings", None),
    (
        "slideshow_interval",
        "Updated slideshow_interval to {value} for user {username}",
    ),
    (
        "duplicate_sensitivity",
        "Updated duplicate_sensitivity to {value} for user {username}",
    ),
    (
        "duplicate_clear_existing",
        "Updated duplicate_clear_existing to {value} for user {username}",
    ),
    (
        "default_timeline_filter",
        "Updated default_timeline_filter to {value} for user {username}",
    ),
    ("last_seen_release", None),
    ("show_whats_new", None),
    ("show_memories_in_timeline", None),
    ("photo_labels", "Updated photo_labels to {value} for user {username}"),
    ("default_license", None),
    ("default_creator", None),
    ("default_copyright", None),
)


def merged_public_sharing_defaults(value: object, saved: object) -> dict[str, bool]:
    """``value``, a Public Sharing Defaults update, on top of ``saved``.

    Only the known switches, each a boolean; a switch ``value`` leaves out
    keeps its saved value (or its default). Raises ``ValueError`` otherwise.
    """
    if not isinstance(value, Mapping):
        raise ValueError("must be an object")
    defaults = get_default_public_sharing_settings()
    unknown = sorted(set(value) - set(defaults))
    if unknown:
        raise ValueError(f"has unknown switches: {', '.join(map(str, unknown))}")
    if not all(isinstance(on, bool) for on in value.values()):
        raise ValueError("switches must be true or false")
    current = saved if isinstance(saved, Mapping) else {}
    return {
        key: bool(value.get(key, current.get(key, default)))
        for key, default in defaults.items()
    }


def validate_rule_exif_tag_names(value: object, field_label: str) -> object:
    """Reject a rules payload whose ExifTool tag names are not safe.

    ``datetime_rules`` and ``burst_detection_rules`` are editable by any
    authenticated user, and their tag names are handed to ExifTool by the exif
    sidecar. A tag name that is not a plain tag (one with ``=``, a line break,
    or a leading ``-``) turns a metadata read into a file write/rename or
    injects ExifTool options, so it is refused at save time with a 400.

    The tag names live in each rule's ``condition_exif`` (the part before the
    first ``//``) and, for datetime rules, its ``exif_tag``. ``value`` may be
    the parsed list of rules or the JSON string that encodes it -- the two
    fields are stored differently -- and is returned unchanged; anything that
    is not a list of rule objects is left for the field's own validation.
    """
    rules = value
    if isinstance(rules, str):
        try:
            rules = json.loads(rules)
        except ValueError as error:
            raise ValidationError(f"{field_label} is not valid JSON.") from error
    if not isinstance(rules, list):
        return value

    for rule in rules:
        if not isinstance(rule, dict):
            continue
        tag_names: list[str] = []
        condition_exif = rule.get("condition_exif")
        if isinstance(condition_exif, str) and condition_exif:
            tag_names.append(condition_exif.split("//", maxsplit=1)[0])
        exif_tag = rule.get("exif_tag")
        if isinstance(exif_tag, str) and exif_tag:
            tag_names.append(exif_tag)
        for tag_name in tag_names:
            if not is_safe_tag_name(tag_name):
                raise ValidationError(
                    f"{field_label} contains an invalid ExifTool tag name: "
                    f"{tag_name!r}. A tag name may only contain letters, "
                    f"digits and the characters _ : * ? # -, and must not "
                    f"start with '-' or ':'."
                )
    return value


# The prompts a user has seen: they only move forward (``mark_prompts_seen``).
ONE_WAY_FIELDS = ("support_prompt_seen", "rewind_seen_year")


def mark_prompts_seen(user: User, values: dict[str, Any]) -> None:
    """Record that ``user`` saw the thank-you dialog or a year's Rewind.

    ``support_prompt_seen`` only turns on and ``rewind_seen_year`` only goes
    up, each in one conditional UPDATE: a stale tab or an older client
    saving what it read earlier must not show a seen dialog again.
    """
    if not values:
        return
    users = User.objects.filter(pk=user.pk)
    if values.get("support_prompt_seen"):
        users.filter(support_prompt_seen=False).update(support_prompt_seen=True)
    year = values.get("rewind_seen_year")
    if year is not None:
        users.filter(rewind_seen_year__lt=year).update(rewind_seen_year=year)
    user.refresh_from_db(fields=list(ONE_WAY_FIELDS))


def set_password_if_allowed(instance: User, validated_data: dict[str, Any]) -> bool:
    password = validated_data.pop("password")
    if password == "" or settings.DEMO_SITE:
        return False
    return set_new_password(instance, password)


def assign_email(instance: User, email: str, vouched: bool) -> tuple[str, ...]:
    if email == instance.email:
        return ()
    instance.email_trusted = vouched and bool(email)
    instance.email = email
    return ("email", "email_trusted")


def vouches_for_email(request: Request | None) -> bool:
    return request is not None and bool(request.user.is_staff)


def changes_sign_in(instance: User, validated_data: dict[str, Any]) -> bool:
    new_email = validated_data.get("email", instance.email)
    return validated_data.get("password", "") != "" or new_email != instance.email


def is_own_account(instance: User, request: Request | None) -> bool:
    return request is not None and request.user.pk == instance.pk


RECENT_SIGN_IN_SECONDS = 10 * 60


def require_recent_sign_in(request: Request) -> None:
    auth = request.auth
    signed_in_at = auth.get(SIGNED_IN_CLAIM) if isinstance(auth, Token) else None
    now = int(timezone.now().timestamp())
    if not isinstance(signed_in_at, int) or now - signed_in_at > RECENT_SIGN_IN_SECONDS:
        raise PermissionDenied(
            "Sign in again to change your password or email address: "
            "your account has no password to confirm it with, and your "
            "sign-in is more than 10 minutes old.",
            code="reauthentication_required",
        )


def check_current_password(instance: User, current: str, request: Request) -> None:
    if not current:
        raise ValidationError(
            {
                "current_password": "Enter your current password to change your "
                "password or email address."
            },
            code="current_password_required",
        )
    throttles = current_password_throttles(instance.pk, sign_in_of(request.auth))
    refused = reserve_attempt(throttles)
    if refused is not None:
        raise Throttled(wait=refused.wait())
    if not check_password(current, instance.password):
        raise ValidationError(
            {"current_password": "That is not your current password."},
            code="current_password_incorrect",
        )
    release_attempt(throttles)


def require_current_password(
    instance: User, validated_data: dict[str, Any], request: Request | None
) -> str | None:
    current = validated_data.pop("current_password", "")
    if request is None or not is_own_account(instance, request):
        return None
    if not changes_sign_in(instance, validated_data):
        return None
    if instance.has_usable_password():
        check_current_password(instance, current, request)
    else:
        reason: Reason = "first_password" if validated_data.get("password") else "email"
        if not owns_without_password(request, instance, reason):
            require_recent_sign_in(request)
    signed_in = request.user
    return signed_in.password if isinstance(signed_in, User) else instance.password


def assign_fields(
    instance: User, validated_data: dict[str, Any], fields: tuple[str, ...]
) -> None:
    for field in fields:
        if field in validated_data:
            setattr(instance, field, validated_data.pop(field))


# A user card shows this many of the user's public photos.
PUBLIC_PHOTO_SAMPLE_COUNT = 10
PUBLIC_PHOTO_SAMPLES = "public_photo_samples_loaded"


def with_user_relations(queryset: QuerySet[User]) -> QuerySet[User]:
    """Load everything the user serializers read in a constant number of queries.

    ``UserSerializer``, ``PublicUserSerializer`` and ``ManageUserSerializer``
    render a user's photo count, public photo count and a few public photos.
    Each was a query per user, three per row of the user list (#2331). The
    serializers raise on a user that did not come through here.
    """
    # Photo.visible: the count the Library page shows (counting hidden,
    # trashed and missing photos made the admin's user list disagree with
    # it), and ``public`` is never cleared when a photo is hidden, trashed or
    # removed later, while those are not served to visitors.
    visible = visible_photo_q("photo__")
    # By hash: an order that says nothing about when the photos were taken,
    # which a card without the dates switch must not tell.
    samples = (
        Photo.visible.filter(public=True)
        .only(*PhotoSuperSimpleSerializer.Meta.fields, "owner")
        .order_by("image_hash")
    )
    return queryset.annotate(
        photo_count=Count("photo", filter=visible),
        public_photo_count=Count("photo", filter=visible & Q(photo__public=True)),
        labelled_photo_count=Count("photo", filter=labelled_q("photo__")),
        password_usable=ExpressionWrapper(
            ~Q(password__startswith=UNUSABLE_PASSWORD_PREFIX),
            output_field=BooleanField(),
        ),
    ).prefetch_related(
        Prefetch(
            "photo_set",
            queryset=samples[:PUBLIC_PHOTO_SAMPLE_COUNT],
            to_attr=PUBLIC_PHOTO_SAMPLES,
        )
    )


def public_photo_samples(user: User) -> list[dict[str, Any]]:
    """The public photos a user card shows, as ``with_user_relations`` loaded them."""
    # ``.data`` of a many=True serializer is a ReturnList; build it through
    # ListSerializer so the static type matches the runtime value.
    return serializers.ListSerializer(
        child=PhotoSuperSimpleSerializer(),
        instance=loaded_list(user, PUBLIC_PHOTO_SAMPLES, Photo),
    ).data


class AvatarField(serializers.ImageField):
    """The avatar, which only changes through a file upload.

    Clients save settings by sending back the whole profile they read, and
    that profile carries ``avatar`` as the avatar's URL. A plain
    ``ImageField`` rejects that string with "The submitted data was not a
    file", failing the whole save (#2153), so a string here is treated as
    "unchanged" and the field is left out.
    """

    def get_value(self, dictionary: Mapping[str, Any]) -> object:
        value = super().get_value(dictionary)
        if isinstance(value, str):
            return serializers.empty
        return value


class UserSerializer(serializers.ModelSerializer):
    password_changed = False
    public_photo_count = serializers.SerializerMethodField()
    public_photo_samples = serializers.SerializerMethodField()
    photo_count = serializers.SerializerMethodField()
    avatar_url = serializers.SerializerMethodField()
    avatar = AvatarField(required=False, allow_null=True, max_length=100)
    # The names the model validates (validate_time_zone), as a choice so the
    # API lists them.
    default_timezone = serializers.ChoiceField(choices=ALL_TIME_ZONES, required=False)
    has_password = serializers.SerializerMethodField()
    shows_photo_labels = serializers.SerializerMethodField(
        help_text="Whether the colour label and pick controls show: photo_labels on,"
        " or auto with at least one labelled or flagged photo."
    )
    shows_sharing = serializers.SerializerMethodField(
        help_text="False while sharing your photos leads nowhere: LibrePhotos only"
        " opens on this computer, yours is the only account, and nothing of yours"
        " is public."
    )
    current_password = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True,
        help_text="Your current password: needed to change your own password or email.",
    )

    class Meta:
        model = User
        extra_kwargs = {
            "password": {"write_only": True},
            "first_name": {"required": False},
            "last_name": {"required": False},
            "scan_directory": {"required": False},
            # Shown so the admin and settings dialogs can send it back
            # unchanged; it is only written through /manage/user/, which runs
            # the DATA_ROOT and overlap checks.
            "upload_directory": {"read_only": True},
            "confidence": {"required": False},
            # Read-only since #2196: nothing reads these any more, and the
            # fields stay in the output so released mobile builds keep parsing.
            # The model columns are dropped in a later release.
            "confidence_person": {"read_only": True},
            "confidence_unknown_face": {"read_only": True},
            "semantic_search_topk": {"required": False},
            "nextcloud_server_address": {"required": False},
            "nextcloud_username": {"required": False},
            "nextcloud_scan_directory": {"required": False},
            "nextcloud_app_password": {"write_only": True},
            "favorite_min_rating": {"required": False},
            "rating_mode": {"required": False},
            "save_metadata_to_disk": {"required": False},
            "save_face_tags_to_disk": {"required": False},
            "text_alignment": {"required": False},
            "header_size": {"required": False},
            "scrubber_style": {"required": False},
            "photo_order": {"required": False},
            # Read-only since #2219: no scan reads them any more, and the
            # fields stay in the output so released clients keep parsing.
            # The model columns are dropped in a later release.
            "skip_raw_files": {"read_only": True},
            "stack_raw_jpeg": {"read_only": True},
            "slideshow_interval": {"required": False},
            "duplicate_sensitivity": {"required": False},
            "duplicate_clear_existing": {"required": False},
            "default_timeline_filter": {"required": False},
            "share_people_names": {"required": False},
            # The rights for the user's photos (#425), Settings > Metadata.
            "default_license": {"required": False},
            "default_creator": {"required": False},
            "default_copyright": {"required": False},
            "in_public_gallery": {"required": False},
            # The "What's new" card (#2305). A release tag, at most 32
            # characters (the model's max_length is the check).
            "last_seen_release": {"required": False},
            "show_whats_new": {"required": False},
            "show_memories_in_timeline": {"required": False},
            "photo_labels": {"required": False},
            # The thank-you dialog after the first processed library, and the
            # last year whose Rewind the user saw; neither goes back
            # (mark_prompts_seen).
            "support_prompt_seen": {"required": False},
            "rewind_seen_year": {"required": False, "min_value": 0, "max_value": 9999},
        }
        fields = (
            "id",
            "username",
            "email",
            "scan_directory",
            "upload_directory",
            "confidence",
            "confidence_person",
            "transcode_videos",
            "semantic_search_topk",
            "first_name",
            "public_photo_samples",
            "last_name",
            "public_photo_count",
            "date_joined",
            "password",
            "current_password",
            "has_password",
            "shows_sharing",
            "avatar",
            "is_superuser",
            "photo_count",
            "nextcloud_server_address",
            "nextcloud_username",
            "nextcloud_app_password",
            "nextcloud_scan_directory",
            "avatar_url",
            "favorite_min_rating",
            "rating_mode",
            "image_scale",
            "text_alignment",
            "header_size",
            "scrubber_style",
            "photo_order",
            "save_metadata_to_disk",
            "save_face_tags_to_disk",
            "datetime_rules",
            "burst_detection_rules",
            "llm_settings",
            "default_timezone",
            "public_sharing",
            "public_sharing_defaults",
            # Whether the users this user shares with see the people they
            # named (#2722); public links follow public_sharing_defaults.
            "share_people_names",
            "default_license",
            "default_creator",
            "default_copyright",
            # Whether the user's public photos are in the public gallery (#434).
            "in_public_gallery",
            "min_cluster_size",
            "confidence_unknown_face",
            "min_samples",
            "cluster_selection_epsilon",
            "min_face_size",
            "skip_raw_files",
            "stack_raw_jpeg",
            "slideshow_interval",
            "duplicate_sensitivity",
            "duplicate_clear_existing",
            "default_timeline_filter",
            "last_seen_release",
            "show_whats_new",
            "show_memories_in_timeline",
            "photo_labels",
            "shows_photo_labels",
            "support_prompt_seen",
            "rewind_seen_year",
        )

    def validate_nextcloud_app_password(self, value: str) -> str:
        return value

    def validate_nextcloud_server_address(self, value: str) -> str:
        value = (value or "").strip()
        # The settings page sends the whole profile back on every save, so an
        # address that was stored before is not re-checked here: it is checked
        # again each time it is used, and a stale one must not block saving
        # unrelated fields.
        if not value or (
            self.instance is not None
            and value == self.instance.nextcloud_server_address
        ):
            return value
        try:
            validate_server_address(value)
        except UnsafeServerAddress as e:
            raise ValidationError(str(e)) from e
        return value

    def validate_datetime_rules(self, value: object) -> object:
        value = validate_rule_exif_tag_names(value, "datetime_rules")
        # A rule saved before is not checked again (#2272): the settings page
        # sends the whole list back, and an older rule must not block a save.
        saved = self.instance.datetime_rules if self.instance is not None else None
        problem = changed_rule_problem(value, saved)
        if problem:
            raise ValidationError(problem, code="invalid_date_rule")
        return value

    def validate_burst_detection_rules(self, value: object) -> object:
        return validate_rule_exif_tag_names(value, "burst_detection_rules")

    def validate_public_sharing_defaults(self, value: object) -> dict[str, bool]:
        saved = (
            self.instance.public_sharing_defaults if self.instance is not None else None
        )
        try:
            return merged_public_sharing_defaults(value, saved)
        except ValueError as error:
            raise ValidationError(f"public_sharing_defaults {error}.") from error

    def validate_in_public_gallery(self, value: bool) -> bool:
        """Only the user themselves takes part in the public gallery (#434).

        An admin editing another user, or creating one, cannot opt them in or
        out: the same value is accepted (the user editor sends the whole
        user back), a change is a 403.
        """
        request = self.context.get("request")
        requester = getattr(request, "user", None)
        current = (
            self.instance.in_public_gallery if self.instance is not None else False
        )
        is_self = (
            self.instance is not None
            and isinstance(requester, User)
            and requester.pk == self.instance.pk
        )
        if not is_self and value != current:
            raise PermissionDenied(
                "Only the user themselves can show their photos in the public gallery.",
                code="public_gallery_self_only",
            )
        return value

    def validate_default_timeline_filter(self, value: object) -> dict[str, object]:
        try:
            return validate_default_timeline_filter(value)
        except ValueError as error:
            raise ValidationError(f"default_timeline_filter {error}.") from error

    def validate_username(self, value: str) -> str:
        return new_username(value)

    def create(self, validated_data: dict[str, Any]) -> User:
        validated_data.pop("current_password", None)
        spell = ResolvedPaths()
        if "scan_directory" in validated_data.keys():
            if (
                not self.context["request"].user.is_superuser
                or validated_data["scan_directory"] == "initial"
            ):
                validated_data.pop("scan_directory")
            else:
                abs_scan_directory = normalize_scan_directory(
                    validated_data["scan_directory"], spell=spell
                )
                if abs_scan_directory is None:
                    validated_data.pop("scan_directory")
                else:
                    validated_data["scan_directory"] = abs_scan_directory
        validated_data["email_trusted"] = bool(validated_data.get("email"))
        validated_data.setdefault("default_timezone", admins_time_zone())
        is_superuser = validated_data.pop("is_superuser", False)
        as_superuser = (
            is_superuser
            and self.context["request"].user.is_authenticated
            and self.context["request"].user.is_superuser
        )
        with transaction.atomic():
            hold_signups()
            refuse_second_account()
            refuse_taken(validated_data["username"])
            if "scan_directory" in validated_data:
                claim_directories(
                    User(scan_directory=validated_data["scan_directory"]),
                    ["scan_directory"],
                    spell,
                )
            if as_superuser:
                user = User.objects.create_superuser(**validated_data)
            else:
                user = User.objects.create_user(**validated_data)
        logger.info("Created user %s", user.id)
        # Only an admin gets here (anonymous sign-up uses SignupUserSerializer),
        # so an existing folder of that name is theirs to hand out.
        auto_create_user_directory(user, claim_existing=True)
        return user

    def update(self, instance: User, validated_data: dict[str, Any]) -> User:
        request = self.context.get("request")
        signed_in_hash = require_current_password(instance, validated_data, request)
        changed: list[str] = []
        if "password" in validated_data and set_password_if_allowed(
            instance, validated_data
        ):
            changed.append("password")
        seen = {
            field: validated_data.pop(field)
            for field in ONE_WAY_FIELDS
            if field in validated_data
        }
        if "email" in validated_data:
            changed += assign_email(
                instance, validated_data.pop("email"), vouches_for_email(request)
            )
        for field, log_message in USER_UPDATE_FIELDS:
            if field not in validated_data:
                continue
            value = validated_data.pop(field)
            if field == "semantic_search_topk":
                self.queue_semantic_search_jobs(instance, value)
            setattr(instance, field, value)
            changed.append(field)
            if log_message:
                logger.info(log_message.format(value=value, username=instance.username))
        save_user_fields(instance, changed, expected_password=signed_in_hash)
        self.password_changed = "password" in changed
        mark_prompts_seen(instance, seen)
        return instance

    def queue_semantic_search_jobs(
        self, instance: User, new_semantic_search_topk: int
    ) -> None:
        """Turning semantic search on (Off, 0, to a number of results) starts
        Calculate Clip Embeddings for the user, so search has embeddings to
        answer from; documented under that job in the docs' job system page.
        A change between two numbers starts nothing."""
        if instance.semantic_search_topk != 0 or new_semantic_search_topk <= 0:
            return
        user = User.objects.get(id=instance.id)
        try:
            enqueue_job(
                user,
                LongRunningJob.JOB_CALCULATE_CLIP_EMBEDDINGS,
                batch_calculate_clip_embedding,
                user,
                prerequisites=missing_models_prerequisites(user),
            )
        except JobAlreadyRunning:
            # The embedding job already queued or running covers the photos.
            logger.info("job: embeddings already queued for user %s", user.id)

    def get_photo_count(self, obj: User) -> int:
        return loaded_count(obj, "photo_count")

    def get_has_password(self, obj: User) -> bool:
        return bool(loaded(obj, "password_usable"))

    def get_shows_photo_labels(self, obj: User) -> bool:
        return labels_shown_for(
            obj.photo_labels, loaded_count(obj, "labelled_photo_count") > 0
        )

    def get_shows_sharing(self, obj: User) -> bool:
        return shows_sharing(self.context.get("request"), obj)

    def get_public_photo_count(self, obj: User) -> int:
        return loaded_count(obj, "public_photo_count")

    @extend_schema_field(PhotoSuperSimpleSerializer(many=True))
    def get_public_photo_samples(self, obj: User) -> list[dict[str, Any]]:
        return public_photo_samples(obj)

    def get_avatar_url(self, obj: User) -> str | None:
        try:
            return obj.avatar.url
        except Exception:
            return None


class UserSettingDefaultsSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = (
            "confidence",
            "semantic_search_topk",
            "favorite_min_rating",
            "rating_mode",
            "save_metadata_to_disk",
            "default_timezone",
            "default_license",
            "default_creator",
            "default_copyright",
            "datetime_rules",
            "burst_detection_rules",
            "duplicate_sensitivity",
            "duplicate_clear_existing",
            "transcode_videos",
            "min_face_size",
            "min_cluster_size",
            "min_samples",
            "cluster_selection_epsilon",
            "save_face_tags_to_disk",
            "llm_settings",
            "public_sharing_defaults",
        )
        read_only_fields = fields


class PublicUserSerializer(serializers.ModelSerializer):
    public_photo_count = serializers.SerializerMethodField()
    public_photo_samples = serializers.SerializerMethodField()
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        # Public-safe fields only -- never expose private profile data here
        # (email, scan_directory, Nextcloud creds, is_superuser, ...). See #1861.
        # public_sharing is included because it is not private (it is the basis
        # of the public-user discovery page) and the frontend needs it to list
        # users who opted into public sharing.
        fields = (
            "id",
            "avatar_url",
            "username",
            "first_name",
            "last_name",
            "public_photo_count",
            "public_photo_samples",
            "public_sharing",
        )

    def get_public_photo_count(self, obj: User) -> int:
        return loaded_count(obj, "public_photo_count")

    @extend_schema_field(PhotoSuperSimpleSerializer(many=True))
    def get_public_photo_samples(self, obj: User) -> list[dict[str, Any]]:
        # Seen by everyone: what the user's public sharing switches allow.
        grant = public_grant(public_sharing_settings(obj))
        samples = public_photo_samples(obj)
        for sample in samples:
            redact(sample, SAMPLE_FIELDS, grant)
        return samples

    def get_avatar_url(self, obj: User) -> str | None:
        try:
            return obj.avatar.url
        except ValueError:
            return None


def refuse_taken(username: str, besides: User | None = None) -> None:
    if is_taken(username, besides):
        raise ValidationError({"username": [taken_error()]})


def is_abandoned_signup(user: User) -> bool:
    """Is this account the leftover of a first-time setup that failed halfway?

    Sign-up used to insert the row before hashing its password, so a failing
    hasher left an account that nobody can log in to (what it stores is not a
    hash) but that keeps its username taken. Only while the instance has no
    admin yet, where whoever signs up becomes the admin anyway, so taking the
    row over gives nobody anything they could not already get.
    """
    if user.is_superuser or user.last_login is not None:
        return False
    if User.objects.filter(is_superuser=True).exists():
        return False
    try:
        identify_hasher(user.password)
    except ValueError:
        return True
    return False


def is_free_for_signup(username: str) -> bool:
    return all(map(is_abandoned_signup, accounts_named(username)))


class SignupUserSerializer(serializers.ModelSerializer):
    _asks_each_time = False

    open_key = serializers.CharField(
        write_only=True,
        required=False,
        max_length=200,
        help_text="From the address of the window the Windows, Mac or Linux program opened",
    )
    ask_each_time = JsonBooleanField(
        write_only=True,
        required=False,
        help_text="Without a password: Windows or the Mac asks who it is now, and"
        " each time LibrePhotos is opened. 409 not_confirmed, cannot_ask or"
        " already_asking make no account",
    )
    default_timezone = serializers.CharField(
        write_only=True,
        required=False,
        max_length=64,
        help_text="The browser's time zone, such as Europe/Berlin. Left out or"
        " unknown to the server: the administrator's",
    )

    class Meta:
        model = User
        extra_kwargs = {
            "username": {
                "required": False,
                "validators": [UnicodeUsernameValidator()],
                "help_text": "Left out: made from first_name and last_name and sent"
                " back, so Heinz Müller gets heinz",
            },
            "password": {
                "write_only": True,
                "required": False,
                "min_length": MIN_PASSWORD_LENGTH,
                "help_text": "Left out: an account without a password, only for the"
                " first account of the Windows, Mac or Linux program and with open_key",
            },
            "email": {"required": False},
            "first_name": {"required": True},
            "last_name": {"required": False},
            "is_superuser": {"write_only": True},
        }
        fields = (
            "username",
            "password",
            "email",
            "first_name",
            "last_name",
            "is_superuser",
            "open_key",
            "ask_each_time",
            "default_timezone",
        )

    def validate_username(self, value: str) -> str:
        username = new_username(value)
        if not is_free_for_signup(username):
            raise ValidationError(taken_error())
        return username

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if attrs.get("default_timezone") not in ALL_TIME_ZONES_SET:
            attrs["default_timezone"] = admins_time_zone()
        if "username" not in attrs and not attrs["first_name"]:
            raise ValidationError({"first_name": "Enter a name."}, code="blank")
        key = attrs.pop("open_key", "")
        asks = attrs.pop("ask_each_time", False)
        if "password" in attrs:
            return attrs
        request = self.context.get("request")
        if request is None or not may_go_without_password(request, key):
            raise ValidationError(
                {"password": "Choose a password."}, code="password_needed"
            )
        if asks:
            ask_before_first_account(request, key)
        self._asks_each_time = asks
        return attrs

    def create(self, validated_data: dict[str, Any]) -> User:
        # One INSERT, with the password already hashed. The row used to be
        # saved first and hashed afterwards, so a failure in between (a missing
        # hasher library did it) left an account behind that held the password
        # in plain text, was not an admin, and blocked its username for good:
        # first-time setup then answered every attempt with "already exists".
        with transaction.atomic():
            hold_signups()
            if "username" not in validated_data:
                first, last = (
                    validated_data.get(field, "")
                    for field in ("first_name", "last_name")
                )
                validated_data["username"] = username_for(
                    f"{first} {last}", is_free_for_signup
                )
            user = self._account_to_write(validated_data["username"])
            # The first account is the admin. Asked under the lock: two first
            # sign-ups at once both saw no admin and both became one.
            should_be_superuser = not User.objects.filter(is_superuser=True).exists()
            password = validated_data.pop("password", None)
            if password is None and not should_be_superuser:
                raise ValidationError(
                    {"password": "Choose a password."}, code="password_needed"
                )
            refuse_second_account()
            for field, value in validated_data.items():
                setattr(user, field, value)
            user.set_password(password)
            user.is_staff = should_be_superuser
            user.is_superuser = should_be_superuser
            user.email_trusted = bool(user.email) and (
                should_be_superuser or vouches_for_email(self.context.get("request"))
            )
            user.save()
            if should_be_superuser:
                begin_setup()
                site_config.ASK_EACH_TIME = self._asks_each_time
        auto_create_user_directory(user)
        return user

    def _account_to_write(self, username: str) -> User:
        """The row this sign-up writes, checked again under the lock.

        The permission and ``validate_username`` ran before it: since then,
        another sign-up may have made the first admin (which ends first-time
        setup, and with sign-ups closed this caller may not make an account)
        or taken the name. A taken name is only completed for an abandoned
        sign-up, instead of blocking setup for good.
        """
        request = self.context.get("request")
        if request is not None and not may_create_account(request.user):
            raise PermissionDenied(
                "This server has been set up already.", code="setup_done"
            )
        existing = accounts_named(username)
        if not is_free_for_signup(username):
            raise ValidationError({"username": [taken_error()]})
        return existing[0] if existing else User()


class DeleteUserSerializer(serializers.ModelSerializer):
    # DeleteUserViewSet only deletes and never renders a user, but the schema
    # generator still describes this serializer: keep it to the id rather than
    # "__all__", which named the password hash and every other column.
    class Meta:
        model = get_user_model()
        fields = ("id",)
        read_only_fields = ("id",)


MANAGED_USER_FIELDS = (
    "password",
    "scan_directory",
    "upload_directory",
    "username",
    "email",
    "email_trusted",
    "first_name",
    "last_name",
)


class ManageUserSerializer(serializers.ModelSerializer):
    password_changed = False
    photo_count = serializers.SerializerMethodField()

    class Meta:
        model = get_user_model()
        fields = (
            "username",
            "scan_directory",
            "upload_directory",
            "skip_raw_files",
            "stack_raw_jpeg",
            "confidence",
            "semantic_search_topk",
            "last_login",
            "date_joined",
            "photo_count",
            "id",
            "favorite_min_rating",
            "image_scale",
            "save_metadata_to_disk",
            "email",
            "first_name",
            "last_name",
            "password",
        )
        extra_kwargs = {
            "password": {"write_only": True},
            "scan_directory": {"required": False},
            "upload_directory": {"required": False},
            # Read-only since #2219, as in UserSerializer.
            "skip_raw_files": {"read_only": True},
            "stack_raw_jpeg": {"read_only": True},
        }

    def get_photo_count(self, obj: User) -> int:
        return loaded_count(obj, "photo_count")

    def validate_username(self, value: str) -> str:
        if self.instance is not None and value == self.instance.username:
            return value
        return new_username(value)

    def update(self, instance: User, validated_data: dict[str, Any]) -> User:
        if is_own_account(instance, self.context.get("request")) and changes_sign_in(
            instance, validated_data
        ):
            raise ValidationError(
                "Change your own password and email address in your profile.",
                code="use_profile",
            )
        before = {field: getattr(instance, field) for field in MANAGED_USER_FIELDS}
        if "password" in validated_data:
            set_password_if_allowed(instance, validated_data)

        spell = ResolvedPaths()
        if "scan_directory" in validated_data:
            self.apply_scan_directory(
                instance, validated_data.pop("scan_directory"), spell
            )

        if "upload_directory" in validated_data:
            self.apply_upload_directory(
                instance, validated_data.pop("upload_directory"), spell
            )

        if "email" in validated_data:
            assign_email(instance, validated_data.pop("email"), vouched=True)

        assign_fields(instance, validated_data, ("username", "first_name", "last_name"))

        changed = [f for f in MANAGED_USER_FIELDS if getattr(instance, f) != before[f]]
        directories = [field for field in changed if field in DIRECTORY_LABELS]
        with transaction.atomic():
            if "username" in changed:
                hold_signups()
                refuse_taken(instance.username, besides=instance)
            if directories:
                claim_directories(instance, directories, spell)
            save_user_fields(instance, changed)
        self.password_changed = "password" in changed
        return instance

    def apply_scan_directory(
        self, instance: User, new_scan_directory: str, spell: ResolvedPaths
    ) -> None:
        if new_scan_directory == instance.scan_directory:
            return
        if not new_scan_directory:
            instance.scan_directory = ""
            logger.info("Removed the scan directory of user %s", instance.username)
            return
        abs_new_scan_directory = normalize_scan_directory(
            new_scan_directory, user=instance, spell=spell
        )
        assert abs_new_scan_directory is not None

        instance.scan_directory = abs_new_scan_directory
        logger.info("Updated scan directory for user %s", instance.scan_directory)

    def apply_upload_directory(
        self, instance: User, new_upload_directory: str, spell: ResolvedPaths
    ) -> None:
        if not new_upload_directory:
            instance.upload_directory = ""
            return
        # The admin page sends the whole user back on every save, so an
        # unchanged folder is not re-checked: one that has since gone missing
        # must not block saving unrelated fields.
        if new_upload_directory == instance.upload_directory:
            return
        try:
            abs_upload_directory = normalize_scan_directory(
                new_upload_directory,
                user=instance,
                label="Upload directory",
                field="upload_directory",
                spell=spell,
            )
        except ValidationError as e:
            raise ValidationError({"upload_directory": e.detail}) from e
        # The value is non-empty here, so normalize_scan_directory returns a path.
        assert abs_upload_directory is not None
        instance.upload_directory = abs_upload_directory
        logger.info(
            "Updated upload directory for user %s to %s",
            instance.username,
            abs_upload_directory,
        )


class PasswordResetRequest(serializers.Serializer[None]):
    email = serializers.CharField(default="", allow_blank=True, allow_null=True)


class PasswordResetResponseSerializer(serializers.Serializer[None]):
    """Both password-reset steps; a failure is an error, not this."""

    status = serializers.BooleanField(help_text="Always true")
    message = serializers.CharField()


class PasswordResetDoneSerializer(PasswordResetResponseSerializer):
    username = serializers.CharField(help_text="The name to sign in with")


def _reset_field(help_text: str) -> serializers.CharField:
    return serializers.CharField(
        default="",
        allow_blank=True,
        allow_null=True,
        trim_whitespace=False,
        help_text=help_text,
    )


class PasswordResetConfirmRequest(serializers.Serializer[None]):
    """The emailed link's ``uid`` and ``token`` plus the new password.

    A missing, blank or null parameter is one error with the code
    ``missing_parameters``, not a per-field one: the web client branches on it.
    """

    uid = _reset_field("The user id from the emailed link")
    token = _reset_field("The token from the emailed link")
    new_password = _reset_field("The new password, as typed")

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if not (attrs["uid"] and attrs["token"] and attrs["new_password"]):
            raise serializers.ValidationError(
                "Missing parameters", code="missing_parameters"
            )
        return attrs


class FirstTimeSetupSerializer(serializers.Serializer[None]):
    """``GET /api/firsttimesetup/``: whether the instance still has no admin
    (the login page then offers to create one)."""

    installation = serializers.ChoiceField(
        choices=list(INSTALLATION_KINDS),
        help_text="What runs here: the installed Windows program, the unzipped one, "
        "the Mac app, or a server (Docker and source)",
    )


# A camelCase key from before the snake_case rule, kept for the clients (see
# LEGACY_CAMEL_CASE_DICT_KEYS in api/tests/infra/test_api_naming.py).
declare_fields(
    FirstTimeSetupSerializer,
    isFirstTimeSetup=serializers.BooleanField(
        help_text="True while no superuser exists"
    ),
)


class SetupStepSerializer(serializers.Serializer[None]):
    next_step = serializers.ChoiceField(
        choices=list(SETUP_STEPS),
        allow_null=True,
        help_text="The question of the first-time setup that the first admin still "
        "has to answer; null once it is finished, for every other admin, and on an installation "
        "set up without it",
    )


class ScanDirectoryImpactQuery(serializers.Serializer[None]):
    """``GET /api/manage/user/<id>/scan-directory-impact/``: a library not saved yet."""

    scan_directory = serializers.CharField(
        trim_whitespace=False, help_text="The scan directory the admin is choosing"
    )
    upload_directory = serializers.CharField(
        required=False,
        allow_blank=True,
        trim_whitespace=False,
        help_text="The upload folder with it; the stored one when left out, "
        "the default ('uploads' in the scan directory) when blank",
    )


class ScanDirectoryImpactSerializer(serializers.Serializer[None]):
    """How many of a user's photos a new scan directory leaves outside it (#2036)."""

    outside_count = serializers.IntegerField(
        help_text="Photos whose files lie outside the library the user would "
        "have: they stay the user's unless moved to the trash"
    )
