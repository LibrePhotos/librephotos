"""librephotos URL Configuration

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/1.11/topics/http/urls/

Examples:
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('api/thing/', views.Thing.as_view(), name='thing')
    3. An id:  path('api/photos/<photo_key:photo_id>/thing/', ...)
Including another URLconf
    1. Import the include() function: from django.urls import include
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))

New routes are path() or a router registration, never re_path(): kebab-case
literal segments, a trailing slash, ids through the converters in
librephotos/converters.py. The legacy re_path() routes accept both slash forms
through /?$; api/tests/infra/test_url_patterns.py enforces the rule.
"""

import os
from typing import Any

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.http import HttpRequest, HttpResponse
from django.urls import include, path, re_path
from django.views.generic import TemplateView
from drf_spectacular.utils import extend_schema
from rest_framework import routers, serializers
from rest_framework.permissions import AllowAny, BasePermission
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework_simplejwt.serializers import (
    TokenObtainPairSerializer,
)
from rest_framework_simplejwt.views import (
    TokenBlacklistView,
    TokenObtainPairView,
    TokenRefreshView,
)

from api.accounts.cookies import clear_auth_cookies, set_auth_cookies
from api.accounts.renewal import (
    RefreshAnswerSerializer,
    RenewingRefreshSerializer,
    SignInEndingSerializer,
)
from api.accounts.throttling import SignInRateThrottle, TokenRefreshRateThrottle
from api.accounts.tokens import (
    remember_me_days,
    remembered_max_age,
    session_token_for,
)
from api.models import User
from api.sharing.gallery import gallery_indexable
from api.views import (
    album_auto,
    album_collections,
    album_comments,
    album_folder,
    album_members,
    albums,
    dataviz,
    date_rules,
    days,
    desktop_app,
    duplicates,
    email_config,
    error_reports,
    faces,
    gallery,
    geocode,
    health,
    jobs,
    legacy_date_albums,
    library_folders,
    library_shares,
    media,
    memories,
    movies,
    name_shares,
    name_suggestions,
    own_computer,
    parallel_workers,
    password_reset,
    person_groups,
    person_sharing,
    photo_books,
    photo_dates,
    photo_drive,
    photo_edits,
    photo_locations,
    photo_metadata,
    photo_moves,
    photo_renames,
    photo_rights,
    photo_trims,
    photos,
    places_map,
    processing_status,
    public_albums,
    public_photos,
    rewind,
    scan_triggers,
    search,
    server_info,
    services,
    serving_diagnostics,
    sharing,
    site_settings,
    sso,
    stacks,
    sync,
    tags,
    timezone,
    updates,
    upgrade_tasks,
    upload,
    user,
    user_places,
    zip_downloads,
)
from librephotos.converters import (
    IMAGE_HASH_REGEX,
    PHOTO_KEY_REGEX,
    UUID_LIKE_REGEX,
)
from nextcloud import views as nextcloud_views

admin.autodiscover()


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    remember_me = serializers.BooleanField(
        required=False,
        default=False,
        write_only=True,
        help_text="Stay signed in: a refresh token for REMEMBER_ME_DAYS instead of"
        " REFRESH_TOKEN_DAYS, and auth cookies that outlive the browser session."
        " Ignored when REMEMBER_ME_DAYS is 0.",
    )
    renewable = serializers.BooleanField(
        required=False,
        default=False,
        write_only=True,
        help_text="For an app that keeps the refresh token: the sign-in may be"
        " renewed with rotate on /api/auth/token/refresh/.",
    )

    def validate(self, attrs: dict[str, Any]) -> dict[str, str]:
        # TokenObtainSerializer.validate checks the credentials and sets self.user
        # (or raises); the pair is built here, not in TokenObtainPairSerializer,
        # so "Remember me" can pick the refresh token class. UPDATE_LAST_LOGIN
        # is off, so its last_login write is left out.
        super(TokenObtainPairSerializer, self).validate(attrs)
        user = self.user
        assert user is not None
        assert isinstance(user, User)
        remember = bool(attrs.get("remember_me")) and remember_me_days() > 0
        refresh = session_token_for(
            user, remember, renewable=bool(attrs.get("renewable"))
        )
        return {"refresh": str(refresh), "access": str(refresh.access_token)}


class CustomTokenObtainPairView(TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer
    throttle_classes = (SignInRateThrottle,)

    def get_permissions(self) -> list[BasePermission]:
        # Anyone: the username and password in the body are the credentials.
        return [AllowAny()]

    def post(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        response = super().post(request, *args, **kwargs)
        access = response.data["access"]
        set_auth_cookies(
            response, request, access=access, max_age=remembered_max_age(access)
        )
        return response


class CustomTokenRefreshView(TokenRefreshView):
    serializer_class = RenewingRefreshSerializer
    throttle_classes = (TokenRefreshRateThrottle,)

    def get_permissions(self) -> list[BasePermission]:
        # Anyone: the refresh token in the body is the credential.
        return [AllowAny()]

    @extend_schema(request=RenewingRefreshSerializer, responses=RefreshAnswerSerializer)
    def post(self, request: Request, *args: Any, **kwargs: Any) -> Response:
        response = super().post(request, *args, **kwargs)
        # The access token carries the sign-in's remember_until claim, so a
        # remembered session keeps its persistent jwt cookie on every refresh.
        access = response.data["access"]
        set_auth_cookies(
            response,
            request,
            access=access,
            refresh=response.data.get("refresh"),
            max_age=remembered_max_age(access),
        )
        return response


class LogoutView(TokenBlacklistView):
    """Blacklist the refresh token in the body and clear the auth cookies.

    The cookies are cleared whatever the blacklist answers: a refresh token
    that is already blacklisted (a second click on Log out), expired or missing
    still means the user asked to sign out, and the web cannot delete the
    HttpOnly ``jwt`` cookie itself. The access token in it is not revoked;
    simplejwt cannot blacklist access tokens, so a copy of it stays valid until
    it expires (``ACCESS_TOKEN_LIFETIME``).
    """

    serializer_class = SignInEndingSerializer

    def get_permissions(self) -> list[BasePermission]:
        # Anyone: the refresh token in the body is the credential.
        return [AllowAny()]

    def finalize_response(
        self, request: Request, response: Response, *args: Any, **kwargs: Any
    ) -> Response:
        # Runs for the error responses of handle_exception too.
        response = super().finalize_response(request, response, *args, **kwargs)
        clear_auth_cookies(response, request)
        return response


# The addresses that open the public gallery (#434): the server's own and
# /public.
GALLERY_PAGES = frozenset({"/", "/public", "/public/"})


class FrontendView(TemplateView):
    """
    Serves the frontend index.html for all non-API routes (no-proxy compatibility)
    """

    def get(self, request: HttpRequest, *args: Any, **kwargs: Any) -> HttpResponse:
        try:
            # The frontend_build is at /code/frontend_build, but BASE_DIR is /code/librephotos
            # So we need to go up one level from BASE_DIR
            frontend_path = os.path.join(
                os.path.dirname(settings.BASE_DIR), "frontend_build", "index.html"
            )
            with open(frontend_path) as f:
                response = HttpResponse(f.read(), content_type="text/html")
        except FileNotFoundError:
            return HttpResponse(
                "Frontend build not found. Please build the frontend first.", status=500
            )
        # The public gallery's pages (#434): kept out of search engines unless
        # the admin lets them in, as the gallery's API answers are.
        if request.path in GALLERY_PAGES and not gallery_indexable():
            response["X-Robots-Tag"] = "noindex, nofollow"
        return response


router = routers.DefaultRouter()
# In SERVE_FRONTEND mode, disable DRF's API root at '/'
# so the frontend catch-all can serve the SPA instead of the browsable API.
router.include_root_view = not getattr(settings, "SERVE_FRONTEND", False)

router.register(r"api/user", user.UserViewSet, basename="user")
router.register(r"api/manage/user", user.ManageUserViewSet, basename="manage_user")
router.register(r"api/delete/user", user.DeleteUserViewSet, basename="delete_user")

router.register(
    r"api/albums/auto/list", album_auto.AlbumAutoListViewSet, basename="album_auto_list"
)
router.register(
    r"api/albums/thing/list", albums.AlbumThingListViewSet, basename="album_thing_list"
)
router.register(
    r"api/albums/place/list", albums.AlbumPlaceListViewSet, basename="album_place_list"
)
router.register(
    r"api/albums/user/list", albums.AlbumUserListViewSet, basename="album_user_list"
)

router.register(
    r"api/albums/user/edit", albums.AlbumUserEditViewSet, basename="edit_album_user"
)

router.register(
    r"api/albums/user/shared/tome",
    sharing.SharedToMeAlbumUserListViewSet,
    basename="share_to_me_album_user",
)
router.register(
    r"api/albums/user/shared/fromme",
    sharing.SharedFromMeAlbumUserListViewSet,
    basename="share_from_me_album_user",
)

router.register(r"api/albums/auto", album_auto.AlbumAutoViewSet, basename="album_auto")
router.register(
    r"api/folders", album_folder.FolderNavigationViewSet, basename="folder_navigation"
)
router.register(r"api/days", days.DayViewSet, basename="days")
# The date albums #2920 removed, for released clients (UhuruPhotos): the day
# list and a day's pages, served from /api/days/'s queries.
router.register(
    r"api/albums/date/list",
    legacy_date_albums.LegacyDateAlbumListViewSet,
    basename="album_date_list",
)
router.register(
    r"api/albums/date", legacy_date_albums.LegacyDateAlbumViewSet, basename="album_date"
)
router.register(r"api/albums/thing", albums.AlbumThingViewSet, basename="album_thing")
router.register(r"api/albums/place", albums.AlbumPlaceViewSet, basename="album_place")
router.register(r"api/albums/user", albums.AlbumUserViewSet, basename="album_user")
router.register(
    r"api/albums/collections",
    album_collections.AlbumCollectionViewSet,
    basename="album_collections",
)

router.register(r"api/persons", albums.PersonViewSet, basename="persons")
router.register(
    r"api/person-groups", person_groups.PersonGroupViewSet, basename="person_groups"
)
router.register(
    r"api/user-places", user_places.UserPlaceViewSet, basename="user_places"
)

router.register(r"api/tags", tags.TagViewSet, basename="tags")

router.register(
    r"api/photos/shared/tome",
    sharing.SharedToMePhotoSuperSimpleListViewSet,
    basename="shared_to_me_photo",
)
# Sharing > Shared with you: places, things and people (#2721, #2722).
router.register(
    r"api/photos/shared/tome/places",
    sharing.SharedToMePlaceListViewSet,
    basename="shared_to_me_places",
)
router.register(
    r"api/photos/shared/tome/places/photos",
    sharing.SharedToMePlacePhotoListViewSet,
    basename="shared_to_me_place_photos",
)
router.register(
    r"api/photos/shared/tome/things",
    sharing.SharedToMeThingListViewSet,
    basename="shared_to_me_things",
)
router.register(
    r"api/photos/shared/tome/things/photos",
    sharing.SharedToMeThingPhotoListViewSet,
    basename="shared_to_me_thing_photos",
)
router.register(
    r"api/photos/shared/tome/people",
    sharing.SharedToMePersonListViewSet,
    basename="shared_to_me_people",
)
router.register(
    r"api/photos/shared/tome/people/photos",
    sharing.SharedToMePersonPhotoListViewSet,
    basename="shared_to_me_person_photos",
)
# The public gallery (#434): every taking-part user's public photos.
router.register(r"api/gallery/days", gallery.GalleryDayViewSet, basename="gallery_days")
router.register(
    r"api/gallery/photos", gallery.GalleryPhotoViewSet, basename="gallery_photos"
)
router.register(
    r"api/gallery/places", gallery.GalleryPlaceViewSet, basename="gallery_places"
)
router.register(
    r"api/gallery/people", gallery.GalleryPersonViewSet, basename="gallery_people"
)
router.register(
    r"api/gallery/photographers",
    gallery.GalleryPhotographerViewSet,
    basename="gallery_photographers",
)
# A whole library shared read-only (#2731).
router.register(
    r"api/library-shares",
    library_shares.LibraryShareViewSet,
    basename="library_shares",
)
router.register(
    r"api/name-shares", name_shares.NameShareViewSet, basename="name_shares"
)
router.register(
    r"api/photos/shared/fromme",
    sharing.SharedFromMePhotoSuperSimpleListViewSet,
    basename="shared_from_me_photo",
)

router.register(
    r"api/photos/notimestamp",
    photos.NoTimestampPhotoViewSet,
    basename="photos_no_timestamp",
)
router.register(
    r"api/photos/nolocation",
    photos.NoLocationPhotoViewSet,
    basename="photos_no_location",
)

router.register(r"api/photos/edit", photos.PhotoEditViewSet, basename="photo_edit")

router.register(
    r"api/photos/recentlyadded",
    photos.RecentlyAddedPhotoListViewSet,
    basename="recently_added_photo",
)
router.register(
    r"api/photos/searchlist", search.SearchListViewSet, basename="photo_search"
)

router.register(r"api/photos", photos.PhotoViewSet, basename="photos")

router.register(
    r"api/faces/incomplete",
    faces.FaceIncompleteListViewSet,
    basename="incomplete_faces",
)

router.register(r"api/faces", faces.FaceListView, basename="faces")

router.register(r"api/exists", upload.UploadPhotoExists, basename="photo_exists")
router.register(r"api/jobs", jobs.LongRunningJobViewSet, basename="jobs")
router.register(r"api/services", services.ServiceViewSet, basename="service")

urlpatterns = [
    # First: thumbnails are most of all requests, and Django tries patterns in
    # order; behind the ~200 router patterns each one paid ~0.5 ms to resolve.
    # Every router prefix starts with api/, so nothing else can match here.
    # Exempt from the naming rule: it is not under api/, and its tail is a file path.
    re_path(
        r"^media/(?P<path>.*)/(?P<fname>.*)",
        media.UnifiedMediaAccessView.as_view(),
        name="media",
    ),
    # Ahead of the router: its api/photos/<pk>/ route would take "no-album",
    # "public", "date-summary", "map-points", "in-bounds", "reapply-date-rules",
    # "rescan", "move", "rename", the two location routes and the rights
    # routes below them, and
    # its api/albums/place/<pk>/ route "in-bounds".
    path(
        "api/photos/no-album/",
        photos.NoAlbumPhotoViewSet.as_view({"get": "list"}),
        name="photos_no_album",
    ),
    path(
        "api/photos/public/",
        photos.PublicPhotoListViewSet.as_view({"get": "list"}),
        name="photos_public",
    ),
    path(
        "api/photos/date-summary/",
        photo_dates.DateSummaryView.as_view(),
        name="photos_date_summary",
    ),
    path(
        "api/photos/located-nearby-in-time/",
        photo_locations.LocatedNearbyInTimeView.as_view(),
        name="photos_located_nearby_in_time",
    ),
    path(
        "api/photos/map-points/",
        places_map.PhotoMapPointsView.as_view(),
        name="photos_map_points",
    ),
    path(
        "api/photos/in-bounds/",
        places_map.PhotosInBoundsViewSet.as_view({"get": "list"}),
        name="photos_in_bounds",
    ),
    path(
        "api/albums/place/in-bounds/",
        places_map.PlaceAlbumsInBoundsView.as_view(),
        name="place_albums_in_bounds",
    ),
    path(
        "api/photos/location-summary/",
        photo_locations.LocationSummaryView.as_view(),
        name="photos_location_summary",
    ),
    path(
        "api/photos/rights-summary/",
        photo_rights.RightsSummaryView.as_view(),
        name="photos_rights_summary",
    ),
    path(
        "api/photos/rights/",
        photo_rights.SetPhotosRightsView.as_view(),
        name="photos_rights",
    ),
    path(
        "api/photos/rights/apply-default/",
        photo_rights.ApplyRightsDefaultView.as_view(),
        name="photos_rights_apply_default",
    ),
    path(
        "api/photos/move/",
        photo_moves.MovePhotosView.as_view(),
        name="photos_move",
    ),
    path(
        "api/photos/move/preview/",
        photo_moves.MovePhotosPreviewView.as_view(),
        name="photos_move_preview",
    ),
    path(
        "api/photos/move/folders/",
        photo_moves.MoveFoldersView.as_view(),
        name="photos_move_folders",
    ),
    path(
        "api/photos/rename/",
        photo_renames.RenamePhotosView.as_view(),
        name="photos_rename",
    ),
    path(
        "api/photos/rename/preview/",
        photo_renames.RenamePhotosPreviewView.as_view(),
        name="photos_rename_preview",
    ),
    path(
        "api/photos/reapply-date-rules/",
        scan_triggers.ReapplyDateRulesView.as_view(),
        name="photos_reapply_date_rules",
    ),
    path(
        "api/photos/rescan/",
        scan_triggers.RescanPhotosView.as_view(),
        name="photos_rescan",
    ),
    # Before the router: its faces prefix would otherwise be tried first.
    path("api/faces/review-count/", faces.FacesReviewCountView.as_view()),
    path("api/faces/name-suggestions/", name_suggestions.NameSuggestionsView.as_view()),
    path(
        "api/faces/name-suggestions/<int:source_id>/accept/",
        name_suggestions.AcceptNameView.as_view(),
    ),
    path(
        "api/faces/name-suggestions/<int:source_id>/reject/",
        name_suggestions.RejectNameView.as_view(),
    ),
    path(
        "api/faces/name-suggestions/<int:source_id>/restore/",
        name_suggestions.RestoreNameView.as_view(),
    ),
    re_path(r"^", include(router.urls)),
    # Health probes - unauthenticated, and under /api/ because the proxy only
    # forwards ^/(api|media)/ to the backend. Must stay ahead of the
    # SERVE_FRONTEND catch-all at the bottom of this file.
    re_path(r"^api/healthz/postgresql/?$", health.HealthzPostgresqlView.as_view()),
    re_path(r"^api/healthz/queue/?$", health.HealthzQueueView.as_view()),
    re_path(r"^api/healthz/ready/?$", health.HealthzReadyView.as_view()),
    re_path(r"^api/healthz/?$", health.HealthzView.as_view()),
    re_path(r"^api/django-admin/", admin.site.urls),
    re_path(r"^api/sitesettings/?$", site_settings.SiteSettingsView.as_view()),
    path(
        "api/sitesettings/trash-retention-preview/",
        site_settings.TrashRetentionPreviewView.as_view(),
    ),
    path(
        "api/sitesettings/nature-pack/remove/",
        site_settings.RemoveNaturePackView.as_view(),
    ),
    path("api/gallery/", gallery.GalleryView.as_view()),
    path("api/gallery/preview/", gallery.GalleryPreviewView.as_view()),
    re_path(r"^api/email-config/test/?$", email_config.EmailTestView.as_view()),
    re_path(r"^api/email-config/?$", email_config.EmailConfigView.as_view()),
    re_path(r"^api/firsttimesetup/?$", user.IsFirstTimeSetupView.as_view()),
    path("api/firsttimesetup/step/", user.SetupStepView.as_view()),
    path("api/own-computer/", own_computer.OwnComputerView.as_view()),
    path("api/own-computer/open/", own_computer.OpenWindowView.as_view()),
    path("api/own-computer/enter/", own_computer.EnterView.as_view()),
    path("api/own-computer/asking/", own_computer.AskingView.as_view()),
    path("api/own-computer/devices/", own_computer.OtherDevicesView.as_view()),
    re_path(r"^api/dirtree/?$", user.RootPathTreeView.as_view()),
    path("api/dirtree/folders/", user.CreateFolderView.as_view()),
    re_path(r"^api/labelfaces/?$", faces.SetFacePersonLabel.as_view()),
    re_path(r"^api/addface/?$", faces.AddFaceView.as_view()),
    re_path(r"^api/deletefaces/?$", faces.DeleteFaces.as_view()),
    path("api/restore-faces/", faces.RestoreFaces.as_view()),
    path("api/restore-face-labels/", faces.RestoreFaceLabels.as_view()),
    re_path(r"^api/savemetadata/?$", photos.SaveMetadataView.as_view()),
    re_path(r"^api/photosedit/delete/?$", photos.DeletePhotos.as_view()),
    path("api/photosedit/empty-trash/", scan_triggers.EmptyTrashView.as_view()),
    re_path(r"^api/photosedit/setdeleted/?$", photos.SetPhotosDeleted.as_view()),
    re_path(r"^api/photosedit/favorite/?$", photos.SetPhotosFavorite.as_view()),
    re_path(r"^api/photosedit/rating/?$", photos.SetPhotosRating.as_view()),
    path("api/photosedit/restore-ratings/", photos.RestorePhotoRatings.as_view()),
    path("api/photosedit/color-label/", photos.SetPhotosColorLabel.as_view()),
    path("api/photosedit/pick/", photos.SetPhotosPick.as_view()),
    re_path(r"^api/photosedit/hide/?$", photos.SetPhotosHidden.as_view()),
    path("api/photosedit/archive/", photos.SetPhotosArchived.as_view()),
    re_path(r"^api/photosedit/makepublic/?$", photos.SetPhotosPublic.as_view()),
    re_path(r"^api/photosedit/category/?$", photos.SetPhotosCategory.as_view()),
    re_path(r"^api/photosedit/share/?$", photos.SetPhotosShared.as_view()),
    re_path(
        r"^api/photosedit/generateim2txt/?$", photos.GeneratePhotoCaption.as_view()
    ),
    re_path(r"^api/photosedit/savecaption/?$", photos.SavePhotoCaption.as_view()),
    re_path(r"^api/photosedit/rotate/?$", photos.RotatePhotoView.as_view()),
    path("api/photosedit/datetime/", photo_dates.SetPhotosDateTimeView.as_view()),
    path("api/photosedit/location/", photo_locations.SetPhotosLocationView.as_view()),
    re_path(r"^api/useralbum/share/?$", sharing.SetUserAlbumShared.as_view()),
    path("api/useralbum/leave/", sharing.LeaveSharedAlbum.as_view()),
    path(
        "api/albums/user/<int:album_id>/photos/add/",
        album_members.AlbumPhotosAddView.as_view(),
    ),
    path(
        "api/albums/user/<int:album_id>/photos/remove/",
        album_members.AlbumPhotosRemoveView.as_view(),
    ),
    path(
        "api/albums/user/<int:album_id>/membership/",
        album_members.AlbumMembershipView.as_view(),
    ),
    path(
        "api/albums/user/<int:album_id>/photos/<uuid:photo_id>/comments/",
        album_comments.AlbumPhotoCommentsView.as_view(),
    ),
    path(
        "api/albums/user/<int:album_id>/photos/<uuid:photo_id>/comments/<int:comment_id>/",
        album_comments.AlbumPhotoCommentView.as_view(),
    ),
    path(
        "api/albums/user/<int:album_id>/photos/<uuid:photo_id>/likes/",
        album_comments.AlbumPhotoLikesView.as_view(),
    ),
    path(
        "api/persons/<int:person_id>/sharing/",
        person_sharing.PersonSharingView.as_view(),
    ),
    path(
        "api/persons/<int:person_id>/sharing/pending/",
        person_sharing.PersonSharingPendingView.as_view(),
    ),
    path(
        "api/persons/<int:person_id>/sharing/review/",
        person_sharing.PersonSharingReviewView.as_view(),
    ),
    re_path(r"^api/trainfaces/?$", faces.TrainFaceView.as_view()),
    re_path(r"^api/clusterfaces/?$", dataviz.ClusterFaceView.as_view()),
    re_path(r"^api/socialgraph/?$", dataviz.SocialGraphView.as_view()),
    re_path(r"^api/scanphotos/?$", scan_triggers.ScanPhotosView.as_view()),
    path(
        "api/manage/user/<int:user_id>/scan/",
        scan_triggers.ScanUserPhotosView.as_view(),
        name="manage_user_scan",
    ),
    path(
        "api/manage/user/<int:user_id>/scan-directory-impact/",
        user.ScanDirectoryImpactView.as_view(),
        name="manage_user_scan_directory_impact",
    ),
    path("api/library-folders/", library_folders.OwnLibraryFoldersView.as_view()),
    path(
        "api/library-folders/excluded/",
        library_folders.OwnExcludedFoldersView.as_view(),
    ),
    path(
        "api/library-folders/subfolders/",
        library_folders.OwnLibrarySubfoldersView.as_view(),
    ),
    path(
        "api/library-folders/trash-outside/",
        library_folders.TrashOwnPhotosOutsideLibraryView.as_view(),
    ),
    path(
        "api/manage/user/<int:user_id>/library-folders/",
        library_folders.ManageLibraryFoldersView.as_view(),
        name="manage_user_library_folders",
    ),
    path(
        "api/manage/user/<int:user_id>/library-folders/<int:folder_id>/",
        library_folders.ManageLibraryFolderView.as_view(),
        name="manage_user_library_folder",
    ),
    path(
        "api/manage/user/<int:user_id>/trash-photos-outside-library/",
        scan_triggers.TrashPhotosOutsideLibraryView.as_view(),
        name="manage_user_trash_photos_outside_library",
    ),
    # Two URLs, one view, on purpose: #2220 keeps this alias because it is documented.
    re_path(r"^api/scanuploadedphotos/?$", scan_triggers.FullScanPhotosView.as_view()),
    re_path(r"^api/fullscanphotos/?$", scan_triggers.FullScanPhotosView.as_view()),
    re_path(r"^api/scanfaces/?$", faces.ScanFacesView.as_view()),
    path("api/scan-files/", scan_triggers.ScanFilesView.as_view()),
    re_path(
        r"^api/deletemissingphotos/?$", scan_triggers.DeleteMissingPhotosView.as_view()
    ),
    re_path(r"^api/classifymedia/?$", scan_triggers.ClassifyMediaView.as_view()),
    re_path(r"^api/generateocr/?$", scan_triggers.GenerateOcrView.as_view()),
    path("api/generate-captions/", scan_triggers.GenerateCaptionsView.as_view()),
    path("api/find-things/", scan_triggers.FindThingsView.as_view()),
    path(
        "api/strip-thumbnail-metadata/",
        scan_triggers.StripThumbnailMetadataView.as_view(),
    ),
    path("api/error-reports/", error_reports.ErrorReportListView.as_view()),
    path("api/error-reports/send/", error_reports.ErrorReportSendAllView.as_view()),
    path(
        "api/error-reports/browser/",
        error_reports.BrowserErrorReportView.as_view(),
    ),
    path(
        "api/error-reports/<int:report_id>/",
        error_reports.ErrorReportDetailView.as_view(),
    ),
    path(
        "api/error-reports/<int:report_id>/send/",
        error_reports.ErrorReportSendView.as_view(),
    ),
    path(
        "api/error-reports/<int:report_id>/download/",
        error_reports.ErrorReportDownloadView.as_view(),
    ),
    path("api/upgrade-tasks/", upgrade_tasks.UpgradeTaskListView.as_view()),
    path(
        "api/upgrade-tasks/<slug:key>/start/",
        upgrade_tasks.UpgradeTaskStartView.as_view(),
    ),
    path(
        "api/upgrade-tasks/<slug:key>/dismiss/",
        upgrade_tasks.UpgradeTaskDismissView.as_view(),
    ),
    path("api/look-up-places/", scan_triggers.LookUpPlacesView.as_view()),
    path(
        "api/library/processing-status/",
        processing_status.ProcessingStatusView.as_view(),
    ),
    path(
        "api/library/preparation/",
        processing_status.LibraryPreparationView.as_view(),
    ),
    path(
        "api/library/processing-status/run/",
        processing_status.RunProcessingStageView.as_view(),
    ),
    path(
        "api/library/processing-status/retry-unmatched-faces/",
        processing_status.RetryUnmatchedFacesView.as_view(),
    ),
    path("api/deduplicate-faces/", scan_triggers.DeduplicateFacesView.as_view()),
    path("api/check-file-contents/", scan_triggers.CheckFileContentsView.as_view()),
    path("api/parallel-workers/", parallel_workers.ParallelWorkersView.as_view()),
    path("api/desktop-app/", desktop_app.DesktopAppView.as_view()),
    path("api/desktop-app/quit/", desktop_app.QuitDesktopAppView.as_view()),
    path(
        "api/desktop-app/start-with-computer/",
        desktop_app.StartWithComputerView.as_view(),
    ),
    path("api/updates/", updates.UpdateStatusView.as_view()),
    path("api/updates/skip/", updates.SkipReleaseView.as_view()),
    path("api/updates/snooze/", updates.SnoozeUpdateNoticeView.as_view()),
    path("api/updates/install/", updates.InstallUpdateView.as_view()),
    path("api/updates/restart/", updates.RestartToUpdateView.as_view()),
    path("api/updates/move/", updates.MoveToInstalledView.as_view()),
    re_path(r"^api/autoalbumgen/?$", album_auto.AutoAlbumGenerateView.as_view()),
    re_path(
        r"^api/autoalbumtitlegen/?$", album_auto.RegenerateAutoAlbumTitles.as_view()
    ),
    # Photo Stacks - Organizational grouping (bursts, brackets, manual)
    # NOTE: RAW+JPEG pairs and Live Photos now use Photo.files (file variants model)
    re_path(r"^api/stacks/detect/?$", stacks.DetectStacksView.as_view()),
    re_path(r"^api/stacks/stats/?$", stacks.PhotoStackStatsView.as_view()),
    re_path(r"^api/stacks/manual/?$", stacks.CreateManualStackView.as_view()),
    re_path(r"^api/stacks/merge/?$", stacks.MergeStacksView.as_view()),
    re_path(
        rf"^api/stacks/(?P<stack_id>{UUID_LIKE_REGEX})/add/?$",
        stacks.AddToStackView.as_view(),
    ),
    re_path(
        rf"^api/stacks/(?P<stack_id>{UUID_LIKE_REGEX})/remove/?$",
        stacks.RemoveFromStackView.as_view(),
    ),
    re_path(
        rf"^api/stacks/(?P<stack_id>{UUID_LIKE_REGEX})/delete/?$",
        stacks.PhotoStackDeleteView.as_view(),
    ),
    re_path(
        rf"^api/stacks/(?P<stack_id>{UUID_LIKE_REGEX})/primary/?$",
        stacks.PhotoStackSetPrimaryView.as_view(),
    ),
    re_path(
        rf"^api/stacks/(?P<stack_id>{UUID_LIKE_REGEX})/?$",
        stacks.PhotoStackDetailView.as_view(),
    ),
    re_path(r"^api/stacks/?$", stacks.PhotoStackListView.as_view()),
    # Duplicates - Storage cleanup (exact copies, visual duplicates)
    re_path(r"^api/duplicates/detect/?$", duplicates.DetectDuplicatesView.as_view()),
    re_path(r"^api/duplicates/stats/?$", duplicates.DuplicateStatsView.as_view()),
    re_path(
        rf"^api/duplicates/(?P<duplicate_id>{UUID_LIKE_REGEX})/resolve/?$",
        duplicates.DuplicateResolveView.as_view(),
    ),
    re_path(
        rf"^api/duplicates/(?P<duplicate_id>{UUID_LIKE_REGEX})/dismiss/?$",
        duplicates.DuplicateDismissView.as_view(),
    ),
    re_path(
        rf"^api/duplicates/(?P<duplicate_id>{UUID_LIKE_REGEX})/revert/?$",
        duplicates.DuplicateRevertView.as_view(),
    ),
    re_path(
        rf"^api/duplicates/(?P<duplicate_id>{UUID_LIKE_REGEX})/delete/?$",
        duplicates.DuplicateDeleteView.as_view(),
    ),
    re_path(
        rf"^api/duplicates/(?P<duplicate_id>{UUID_LIKE_REGEX})/?$",
        duplicates.DuplicateDetailView.as_view(),
    ),
    re_path(r"^api/duplicates/?$", duplicates.DuplicateListView.as_view()),
    # Photo Metadata - Structured metadata with edit history
    path(
        "api/photos/<uuid:photo_id>/metadata/raw/",
        photo_metadata.RawMetadataView.as_view(),
    ),
    # A photo's non-destructive edit (apps/docs/docs/development/photo-editing.md)
    path("api/photos/<uuid:photo_id>/edit/", photo_edits.PhotoEditView.as_view()),
    path("api/photos/<uuid:photo_id>/trim/", photo_trims.PhotoTrimView.as_view()),
    path("api/movies/", movies.MoviesView.as_view()),
    path("api/movies/media/", movies.MovieMediaView.as_view()),
    path("api/movies/<uuid:movie_id>/", movies.MovieView.as_view()),
    path("api/movies/<uuid:movie_id>/duplicate/", movies.MovieDuplicateView.as_view()),
    path("api/movies/<uuid:movie_id>/music/", movies.MovieMusicView.as_view()),
    path("api/movies/<uuid:movie_id>/export/", movies.MovieExportView.as_view()),
    path("api/photo-books/", photo_books.PhotoBooksView.as_view()),
    path("api/photo-books/photos/", photo_books.PhotoBookPhotosView.as_view()),
    path(
        "api/photo-books/pictures/<uuid:photo_id>/",
        photo_books.PhotoBookPictureView.as_view(),
    ),
    path("api/photo-books/<uuid:book_id>/", photo_books.PhotoBookView.as_view()),
    path(
        "api/photo-books/<uuid:book_id>/duplicate/",
        photo_books.PhotoBookDuplicateView.as_view(),
    ),
    path(
        "api/photos/<uuid:photo_id>/show-in-folder/",
        desktop_app.ShowInFolderView.as_view(),
    ),
    path(
        "api/photos/<uuid:photo_id>/edit/source/",
        photo_edits.PhotoEditSourceView.as_view(),
    ),
    re_path(
        rf"^api/photos/(?P<photo_id>{PHOTO_KEY_REGEX})/metadata/history/?$",
        photo_metadata.PhotoMetadataViewSet.as_view({"get": "history"}),
    ),
    re_path(
        rf"^api/photos/(?P<photo_id>{PHOTO_KEY_REGEX})/metadata/revert-all/?$",
        photo_metadata.PhotoMetadataViewSet.as_view({"post": "revert_all"}),
    ),
    re_path(
        rf"^api/photos/(?P<photo_id>{PHOTO_KEY_REGEX})/metadata/revert/(?P<edit_id>{UUID_LIKE_REGEX})/?$",
        photo_metadata.PhotoMetadataViewSet.as_view({"post": "revert"}),
    ),
    re_path(
        rf"^api/photos/(?P<photo_id>{PHOTO_KEY_REGEX})/metadata/?$",
        photo_metadata.PhotoMetadataViewSet.as_view(
            {"get": "retrieve", "patch": "partial_update"}
        ),
    ),
    re_path(r"^api/photos/metadata/bulk/?$", photo_metadata.BulkMetadataView.as_view()),
    # File Variants - Download specific file variants (RAW, JPEG, video, etc.)
    re_path(
        rf"^api/photos/(?P<image_hash>{IMAGE_HASH_REGEX})/file/(?P<file_hash>{IMAGE_HASH_REGEX})/?$",
        photos.FileVariantDownloadView.as_view(),
        name="file_variant_download",
    ),
    # Set main file for a photo (switch between variants)
    re_path(
        rf"^api/photos/(?P<image_hash>{IMAGE_HASH_REGEX})/main-file/?$",
        photos.SetMainFileView.as_view(),
        name="set_main_file",
    ),
    re_path(r"^api/memories/?$", memories.MemoriesView.as_view()),
    path("api/rewind/", rewind.RewindView.as_view()),
    re_path(r"^api/searchtermexamples/?$", search.SearchTermExamples.as_view()),
    path("api/search/metadata-values/", search.MetadataValuesView.as_view()),
    re_path(r"^api/locationsunburst/?$", dataviz.LocationSunburst.as_view()),
    re_path(r"^api/locationtimeline/?$", dataviz.LocationTimeline.as_view()),
    re_path(r"^api/defaultrules/?$", user.DefaultRulesView.as_view()),
    re_path(r"^api/predefinedrules/?$", user.PredefinedRulesView.as_view()),
    re_path(r"^api/defaultburstrules/?$", user.DefaultBurstRulesView.as_view()),
    re_path(r"^api/predefinedburstrules/?$", user.PredefinedBurstRulesView.as_view()),
    path("api/user-setting-defaults/", user.UserSettingDefaultsView.as_view()),
    path("api/datetime-rules/options/", date_rules.DateRuleOptionsView.as_view()),
    path("api/datetime-rules/check/", date_rules.DateRuleCheckView.as_view()),
    path("api/datetime-rules/test/", date_rules.DateRulesTestView.as_view()),
    re_path(r"^api/stats/?$", dataviz.StatsView.as_view()),
    path("api/camera-stats/", dataviz.CameraStatsView.as_view()),
    re_path(r"^api/storagestats/?$", server_info.StorageStatsView.as_view()),
    path("api/photo-drive/", photo_drive.PhotoDriveView.as_view()),
    re_path(r"^api/imagetag/?$", server_info.ImageTagView.as_view()),
    re_path(r"^api/serverstats/?$", dataviz.ServerStatsView.as_view()),
    re_path(r"^api/serverlogs/view/?$", dataviz.ServerLogsViewerView.as_view()),
    re_path(r"^api/serverlogs/?$", dataviz.ServerLogsView.as_view()),
    re_path(r"^api/locclust/?$", dataviz.LocationClustersView.as_view()),
    re_path(r"^api/photomonthcounts/?$", dataviz.PhotoMonthCountsView.as_view()),
    path("api/photo-day-counts/", dataviz.PhotoDayCountsView.as_view()),
    re_path(r"^api/wordcloud/?$", dataviz.SearchTermWordCloudView.as_view()),
    re_path(r"^api/auth/token/obtain/?$", CustomTokenObtainPairView.as_view()),
    re_path(r"^api/auth/token/refresh/?$", CustomTokenRefreshView.as_view()),
    re_path(r"^api/auth/token/blacklist/?$", LogoutView.as_view()),
    # OIDC / SSO. allauth drives the redirect/callback under /api/accounts/...;
    # sso_finish is the JWT bridge it lands on; sso/config feeds the login screen.
    re_path(r"^api/auth/sso/finish/?$", sso.sso_finish),
    re_path(r"^api/auth/sso/config/?$", sso.SSOConfigView.as_view()),
    path("api/auth/sso/mobile/token/", sso.MobileSSOTokenView.as_view()),
    path(
        "api/auth/sso/mobile/start/<str:provider_id>/",
        sso.MobileSSOStartView.as_view(),
    ),
    # These two shadow allauth's own oidc login/callback views (same paths) so the
    # flow runs against LibrePhotosOIDCAdapter, which knows the public callback
    # URL. Deliberately listed before the allauth include: URL resolution takes
    # the first pattern that matches the path, while reverse() still finds
    # allauth's identically-shaped named patterns below, so both agree.
    re_path(
        r"^api/accounts/oidc/(?P<provider_id>[^/]+)/login/?$",
        sso.oidc_login,
    ),
    re_path(
        r"^api/accounts/oidc/(?P<provider_id>[^/]+)/login/callback/?$",
        sso.oidc_callback,
    ),
    re_path(r"^api/accounts/", include("allauth.urls")),
    re_path(
        r"^api/auth/password/reset/?$",
        password_reset.PasswordResetView.as_view(),
    ),
    re_path(
        r"^api/auth/password/reset/confirm/?$",
        password_reset.PasswordResetConfirmView.as_view(),
    ),
    re_path(
        r"^api/media/diagnostics/(?P<fname>[^/]+)/?$",
        serving_diagnostics.MediaPermissionDiagnosticsView.as_view(),
        name="media-diagnostics",
    ),
    re_path(
        r"^api/delete/zip/(?P<fname>[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/?$",
        zip_downloads.DeleteZipView.as_view(),
        name="delete-zip",
    ),
    re_path(r"^api/rqavailable/?$", jobs.QueueAvailabilityView.as_view()),
    re_path(r"^api/nextcloud/listdir/?$", nextcloud_views.ListDir.as_view()),
    re_path(r"^api/nextcloud/scanphotos/?$", nextcloud_views.ScanPhotosView.as_view()),
    re_path(r"^api/photos/download/?$", zip_downloads.ZipListPhotosView_V2.as_view()),
    # Public album by slug
    re_path(
        r"^api/public/albums/s/(?P<slug>[^/]+)/?$",
        public_albums.PublicAlbumBySlug.as_view(),
    ),
    # Public photo detail in album
    re_path(
        r"^api/public/albums/s/(?P<slug>[^/]+)/photos/(?P<photo_id>[^/]+)/?$",
        public_albums.PublicPhotoDetailBySlug.as_view(),
    ),
    # Toggle album public flag
    re_path(
        r"^api/useralbum/makepublic/?$", public_albums.SetUserAlbumPublic.as_view()
    ),
    # Public photo by share slug, and its slug-scoped media
    re_path(
        r"^api/public/photo/(?P<slug>[^/]+)/?$",
        public_photos.PublicPhotoBySlug.as_view(),
    ),
    re_path(
        r"^api/public/photo/(?P<slug>[^/]+)/media/(?P<kind>[^/]+)/?$",
        public_photos.PublicPhotoMediaBySlug.as_view(),
    ),
    # Create, rotate or revoke a photo share
    re_path(r"^api/photo/share/list/?$", public_photos.PhotoShareList.as_view()),
    re_path(r"^api/photo/share/?$", public_photos.SetPhotoShare.as_view()),
    re_path(r"^api/timezones/?$", timezone.TimeZoneView.as_view()),
    re_path(r"^api/geocode/search/?$", geocode.GeocodeSearchView.as_view()),
    path("api/geocode/reverse/", geocode.GeocodeReverseView.as_view()),
    # Chunked upload. The mobile sync uploader calls these two paths exactly.
    re_path(r"^api/upload/complete/?$", upload.UploadPhotosChunkedComplete.as_view()),
    path("api/upload/seal/", upload.SealUploadImportsView.as_view()),
    path("api/upload/status/", upload.UploadStatusView.as_view()),
    re_path(r"^api/upload/?$", upload.UploadPhotosChunked.as_view()),
    # Mobile-v2 delta-sync feeds (doc 04)
    re_path(r"^api/sync/photos/?$", sync.SyncPhotosView.as_view()),
    re_path(r"^api/sync/persons/?$", sync.SyncPersonsView.as_view()),
    re_path(r"^api/sync/albums/user/?$", sync.SyncUserAlbumsView.as_view()),
    re_path(r"^api/sync/albums/auto/?$", sync.SyncAutoAlbumsView.as_view()),
    re_path(r"^api/sync/albums/thing/?$", sync.SyncThingAlbumsView.as_view()),
    re_path(r"^api/sync/albums/place/?$", sync.SyncPlaceAlbumsView.as_view()),
    re_path(r"^api/sync/albums/tag/?$", sync.SyncTagAlbumsView.as_view()),
    re_path(r"^api/sync/sharing/?$", sync.SyncSharingView.as_view()),
    re_path(r"^api/sync/counts/?$", sync.SyncCountsView.as_view()),
]
urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)

if settings.DEBUG:
    from drf_spectacular.views import (
        SpectacularAPIView,
        SpectacularRedocView,
        SpectacularSwaggerView,
    )

    # silk is only installed in development.py. Under the test settings DEBUG is
    # on but silk is not, and importing silk.urls then fails the system checks.
    if "silk" in settings.INSTALLED_APPS:
        urlpatterns += [re_path(r"^api/silk/", include("silk.urls", namespace="silk"))]
    urlpatterns += [
        re_path(r"^api/schema", SpectacularAPIView.as_view(), name="schema"),
        re_path(r"^api/swagger", SpectacularSwaggerView.as_view(), name="swagger-ui"),
        re_path(r"^api/redoc", SpectacularRedocView.as_view(), name="redoc"),
        re_path(r"^api/help$", server_info.ApiHelpView.as_view()),
    ]

# Configure media and frontend serving for no-proxy (SERVE_FRONTEND) mode
if getattr(settings, "SERVE_FRONTEND", False):
    # Serve frontend assets and manifest directly
    from django.views.static import serve as static_serve

    from librephotos.frontend_assets import serve_frontend_asset

    frontend_build_path = os.path.join(
        os.path.dirname(settings.BASE_DIR), "frontend_build"
    )
    urlpatterns += [
        re_path(
            r"^assets/(?P<path>.*)$",
            serve_frontend_asset,
            {"document_root": os.path.join(frontend_build_path, "assets")},
        ),
        re_path(
            r"^(?P<path>manifest\.json)$",
            static_serve,
            {"document_root": frontend_build_path},
        ),
        path(
            "closed-page.js",
            serve_frontend_asset,
            {"path": "closed-page.js", "document_root": frontend_build_path},
        ),
        re_path(
            r"^(?P<path>favicon\.ico)$",
            static_serve,
            {"document_root": frontend_build_path},
        ),
        re_path(
            r"^(?P<path>icons/icon-\d+x\d+\.png)$",
            static_serve,
            {"document_root": frontend_build_path},
        ),
        re_path(
            r"^(?P<path>logo-white\.png)$",
            static_serve,
            {"document_root": frontend_build_path},
        ),
        re_path(
            r"^(?P<path>logo\.png)$",
            static_serve,
            {"document_root": frontend_build_path},
        ),
        re_path(
            r"^(?P<path>unknown_user\.jpg)$",
            static_serve,
            {"document_root": frontend_build_path},
        ),
        re_path(
            r"^(?P<path>.*\.(?:png|jpg|jpeg|gif|ico|svg))$",
            static_serve,
            {"document_root": frontend_build_path},
        ),
    ]

    # Catch-all pattern for frontend routes (must be last)
    urlpatterns += [
        re_path(
            r"^(?!api/)(?!media/)(?!static/)(?!assets/)(?!manifest\.json).*$",
            FrontendView.as_view(),
            name="frontend",
        ),
    ]
