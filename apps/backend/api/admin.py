from allauth.account import admin as account_admin
from allauth.account.models import EmailAddress, EmailConfirmation
from allauth.socialaccount.admin import (
    SocialAccountAdmin,
    SocialAppAdmin,
    SocialTokenAdmin,
)
from allauth.socialaccount.models import SocialAccount, SocialApp, SocialToken
from constance.admin import Config, ConstanceAdmin
from django.contrib import admin
from django.contrib.admin.forms import AdminAuthenticationForm, AdminPasswordChangeForm
from django.contrib.auth.admin import GroupAdmin
from django.contrib.auth.models import Group
from django.core.exceptions import ValidationError
from django.db.models import Model, QuerySet
from django.forms import ModelForm
from django.http import Http404, HttpRequest
from rest_framework.exceptions import NotFound
from rest_framework.request import Request
from rest_framework_simplejwt.token_blacklist.admin import (
    BlacklistedTokenAdmin,
    OutstandingTokenAdmin,
)
from rest_framework_simplejwt.token_blacklist.models import (
    BlacklistedToken,
    OutstandingToken,
)

from api.accounts.deletion import delete_account, delete_accounts
from api.accounts.permissions import outranks_or_equals
from api.accounts.sessions import save_user_fields, set_new_password
from api.accounts.signup_lock import hold_signups
from api.accounts.throttling import (
    BasicAuthFailureThrottle,
    current_password_throttles,
    release_attempt,
    reserve_attempt,
)
from api.accounts.usernames import (
    is_only_one_called,
    is_taken,
    new_username,
    taken_message,
)
from api.faces.deduplicate import (
    DEDUPLICATE_FACES_CHUNK_SIZE,
    deduplicate_faces_of_photos,
)
from api.jobs.queue import enqueue_task

from .models import (
    AlbumAuto,
    AlbumPlace,
    AlbumThing,
    AlbumUser,
    Cluster,
    Face,
    File,
    LongRunningJob,
    Person,
    Photo,
    Thumbnail,
    User,
)


class ReadOnlyAdmin(admin.ModelAdmin):
    def has_add_permission(self, request: HttpRequest) -> bool:
        return False

    def has_change_permission(
        self, request: HttpRequest, obj: Model | None = None
    ) -> bool:
        return False


@admin.register(Face)
class FaceAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "cluster_person",
        "cluster_probability",
        "classification_person",
        "cluster",
        "photo",
        "person",
    )
    list_filter = ("person", "cluster")


@admin.register(Photo)
class PhotoAdmin(ReadOnlyAdmin):
    actions = ["deduplicate_faces"]
    list_display = [
        "image_hash",
        "owner",
        "main_file",
        "last_modified",
        "added_on",
        "size",
    ]
    list_filter = ["owner"]

    @admin.action(description="Deduplicate faces")
    def deduplicate_faces(
        self, request: HttpRequest, queryset: QuerySet[Photo]
    ) -> None:
        photo_ids = list(queryset.values_list("id", flat=True))
        for start in range(0, len(photo_ids), DEDUPLICATE_FACES_CHUNK_SIZE):
            enqueue_task(
                deduplicate_faces_of_photos,
                photo_ids[start : start + DEDUPLICATE_FACES_CHUNK_SIZE],
            )
        self.message_user(
            request,
            f"Queued face deduplication for {len(photo_ids)} photo(s).",
        )


@admin.register(Thumbnail)
class ThumbnailAdmin(admin.ModelAdmin):
    list_display = ["photo", "aspect_ratio"]
    raw_id_fields = ["photo"]


admin.site.register(Person, ReadOnlyAdmin)
admin.site.register(AlbumAuto, ReadOnlyAdmin)
admin.site.register(AlbumUser, ReadOnlyAdmin)
admin.site.register(AlbumThing)
admin.site.register(AlbumPlace)
admin.site.register(Cluster)


@admin.register(LongRunningJob)
class LongRunningJobAdmin(ReadOnlyAdmin):
    """A read-only job log: workers write job rows, and a change form would save
    the whole row, undoing a cancel (``LongRunningJob.save`` refuses that)."""

    list_display = ["job_id", "job_type", "started_by", "queued_at", "finished"]
    list_filter = ["job_type", "finished", "failed", "cancelled"]


admin.site.register(File)


PRIVILEGE_FIELDS = ("is_superuser", "is_staff", "groups", "user_permissions")


class UserForm(ModelForm):
    def clean_username(self) -> str:
        typed = str(self.cleaned_data["username"])
        if typed == self.instance.username:
            return typed
        hold_signups()
        if is_taken(typed, besides=self.instance):
            raise ValidationError(taken_message(), code="unique")
        return new_username(typed)


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    form = UserForm
    readonly_fields = ("password", "email_trusted")

    def has_add_permission(self, request: HttpRequest) -> bool:
        return False

    def has_change_permission(
        self, request: HttpRequest, obj: User | None = None
    ) -> bool:
        actor = request.user
        if not isinstance(actor, User) or not super().has_change_permission(
            request, obj
        ):
            return False
        return obj is None or outranks_or_equals(actor, obj)

    def has_view_permission(
        self, request: HttpRequest, obj: User | None = None
    ) -> bool:
        actor = request.user
        if not isinstance(actor, User) or not super().has_view_permission(request, obj):
            return False
        return obj is None or outranks_or_equals(actor, obj)

    def has_delete_permission(
        self, request: HttpRequest, obj: User | None = None
    ) -> bool:
        actor = request.user
        if not isinstance(actor, User) or not super().has_delete_permission(
            request, obj
        ):
            return False
        return obj is None or outranks_or_equals(actor, obj)

    def get_readonly_fields(
        self, request: HttpRequest, obj: User | None = None
    ) -> tuple[str, ...]:
        if request.user.is_superuser:
            return tuple(self.readonly_fields)
        return (*self.readonly_fields, *PRIVILEGE_FIELDS)

    def save_model(
        self, request: HttpRequest, obj: User, form: ModelForm, change: bool
    ) -> None:
        columns = {field.name for field in User._meta.concrete_fields}
        changed = [name for name in form.changed_data if name in columns]
        if "email" in changed:
            obj.email_trusted = bool(obj.email)
            changed.append("email_trusted")
        try:
            save_user_fields(obj, changed)
        except NotFound as error:
            raise Http404(str(error.detail)) from error

    def delete_model(self, request: HttpRequest, obj: User) -> None:
        delete_account(obj)

    def delete_queryset(self, request: HttpRequest, queryset: QuerySet[User]) -> None:
        delete_accounts(queryset)


if admin.site.is_registered(Group):
    admin.site.unregister(Group)


@admin.register(Group)
class SuperuserGroupAdmin(GroupAdmin):
    def has_add_permission(self, request: HttpRequest) -> bool:
        return bool(request.user.is_superuser)

    def has_change_permission(
        self, request: HttpRequest, obj: Group | None = None
    ) -> bool:
        return bool(request.user.is_superuser)

    def has_delete_permission(
        self, request: HttpRequest, obj: Group | None = None
    ) -> bool:
        return bool(request.user.is_superuser)


class SuperuserOnlyAdmin(admin.ModelAdmin):
    def has_module_permission(self, request: HttpRequest) -> bool:
        return bool(request.user.is_superuser) and super().has_module_permission(
            request
        )

    def has_view_permission(
        self, request: HttpRequest, obj: Model | None = None
    ) -> bool:
        return bool(request.user.is_superuser) and super().has_view_permission(
            request, obj
        )

    def has_add_permission(self, request: HttpRequest) -> bool:
        return bool(request.user.is_superuser) and super().has_add_permission(request)

    def has_change_permission(
        self, request: HttpRequest, obj: Model | None = None
    ) -> bool:
        return bool(request.user.is_superuser) and super().has_change_permission(
            request, obj
        )

    def has_delete_permission(
        self, request: HttpRequest, obj: Model | None = None
    ) -> bool:
        return bool(request.user.is_superuser) and super().has_delete_permission(
            request, obj
        )


class SuperuserOnlySocialAppAdmin(SuperuserOnlyAdmin, SocialAppAdmin):
    pass


class SuperuserOnlySocialAccountAdmin(SuperuserOnlyAdmin, SocialAccountAdmin):
    pass


class SuperuserOnlySocialTokenAdmin(SuperuserOnlyAdmin, SocialTokenAdmin):
    pass


class SuperuserOnlyEmailAddressAdmin(
    SuperuserOnlyAdmin, account_admin.EmailAddressAdmin
):
    pass


class SuperuserOnlyEmailConfirmationAdmin(
    SuperuserOnlyAdmin, account_admin.EmailConfirmationAdmin
):
    pass


class SuperuserOnlyOutstandingTokenAdmin(SuperuserOnlyAdmin):
    list_display = OutstandingTokenAdmin.list_display
    search_fields = OutstandingTokenAdmin.search_fields
    ordering = OutstandingTokenAdmin.ordering
    actions = None

    def get_queryset(self, request: HttpRequest) -> QuerySet[OutstandingToken]:
        return super().get_queryset(request).select_related("user")

    def get_readonly_fields(
        self, request: HttpRequest, obj: Model | None = None
    ) -> list[str]:
        return [field.name for field in OutstandingToken._meta.fields]

    def has_add_permission(self, request: HttpRequest) -> bool:
        return False

    def has_change_permission(
        self, request: HttpRequest, obj: Model | None = None
    ) -> bool:
        return request.method in ("GET", "HEAD") and super().has_change_permission(
            request, obj
        )

    def has_delete_permission(
        self, request: HttpRequest, obj: Model | None = None
    ) -> bool:
        return False


class SuperuserOnlyBlacklistedTokenAdmin(SuperuserOnlyAdmin, BlacklistedTokenAdmin):
    pass


class SuperuserOnlyConstanceAdmin(SuperuserOnlyAdmin, ConstanceAdmin):
    pass


SUPERUSER_ONLY_ADMINS: tuple[tuple[type[Model], type[admin.ModelAdmin]], ...] = (
    (SocialApp, SuperuserOnlySocialAppAdmin),
    (SocialAccount, SuperuserOnlySocialAccountAdmin),
    (SocialToken, SuperuserOnlySocialTokenAdmin),
    (EmailAddress, SuperuserOnlyEmailAddressAdmin),
    (EmailConfirmation, SuperuserOnlyEmailConfirmationAdmin),
    (OutstandingToken, SuperuserOnlyOutstandingTokenAdmin),
    (BlacklistedToken, SuperuserOnlyBlacklistedTokenAdmin),
    (Config, SuperuserOnlyConstanceAdmin),
)

for model, model_admin in SUPERUSER_ONLY_ADMINS:
    if admin.site.is_registered(model):
        admin.site.unregister([model])
        admin.site.register([model], model_admin)


class ThrottledAdminAuthenticationForm(AdminAuthenticationForm):
    def clean(self) -> dict[str, object]:
        if self.request is None:
            return super().clean()
        username = str(self.cleaned_data.get("username") or "")
        throttle = BasicAuthFailureThrottle(Request(self.request), username)
        if not throttle.reserve():
            raise ValidationError(
                "Too many failed sign-ins. Try again in a few minutes.",
                code="throttled",
            )
        cleaned = super().clean()
        checked = username and self.cleaned_data.get("password")
        if not checked or is_only_one_called(username, self.get_user()):
            throttle.release()
        return cleaned


admin.site.login_form = ThrottledAdminAuthenticationForm

DJANGO_ADMIN_SIGN_IN = "django-admin"


class ThrottledAdminPasswordChangeForm(AdminPasswordChangeForm):
    def clean_old_password(self) -> str:
        throttles = current_password_throttles(self.user.pk, DJANGO_ADMIN_SIGN_IN)
        if reserve_attempt(throttles) is not None:
            raise ValidationError(
                "Too many wrong current passwords. Try again later.",
                code="throttled",
            )
        old_password = super().clean_old_password()
        release_attempt(throttles)
        return old_password

    def save(self, commit: bool = True) -> User:
        user = self.user
        assert isinstance(user, User)
        if set_new_password(user, self.cleaned_data["new_password1"]) and commit:
            save_user_fields(user, ["password"])
        return user


admin.site.password_change_form = ThrottledAdminPasswordChangeForm
