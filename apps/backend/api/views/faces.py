import logging
import uuid
from typing import Any

import PIL.Image
from django.db import transaction
from django.db.models import (
    Case,
    CharField,
    Count,
    F,
    IntegerField,
    Q,
    QuerySet,
    Value,
    When,
)
from django.db.models.expressions import OrderBy
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import status
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from api.accounts.user_locks import lock_account
from api.directory_watcher import generate_face_embeddings, scan_faces
from api.drf.exceptions import Conflict
from api.drf.pagination import DefaultPagination
from api.drf.params import parse_body, parse_query
from api.drf.request_user import request_user
from api.faces import photo_faces
from api.faces.classify import cluster_all_faces
from api.faces.drawn_faces import (
    FaceServiceError,
    FoundFace,
    PixelBox,
    find_face_in_box,
)
from api.faces.geometry import relative_size
from api.faces.labels import (
    PersonGoneError,
    RelabelResult,
    delete_faces,
    relabel_faces,
    restore_faces,
    restore_labels,
)
from api.faces.people import is_cluster_label, person_named
from api.faces.photo_faces import (
    DetectedFace,
    overlaps_existing_face,
    save_detected_face,
)
from api.faces.picture import lock_picture, picture_of
from api.faces.recognition import FaceModelMissingError
from api.faces.shared_names import (
    SuggestionView,
    live_suggestions,
    no_shared_name_q,
)
from api.faces.similarity import similarity_ranks
from api.faces.twins import twin_faces
from api.jobs.payload import Queueable
from api.jobs.queue import JobStep
from api.jobs.start import start_job, start_jobs
from api.models import Face, LongRunningJob, Photo, User
from api.models.face import FaceQuerySet, face_photo_shown_q
from api.models.person import (
    Person,
    clean_person_name,
    get_or_create_person,
    normalize_person_name,
)
from api.models.thumbnail import Thumbnail
from api.photos.library_files import in_library
from api.runtime.features import feature_enabled
from api.runtime.ml_models import missing_models_prerequisites
from api.serializers.face import (
    SHARED_NAME,
    AddFaceRequest,
    AddFaceResponse,
    DeleteFacesResponse,
    FaceIdsRequest,
    FaceIncompleteListQuery,
    FaceListQuery,
    FaceListSerializer,
    FacesReviewCountQuery,
    FacesReviewCountResponse,
    IncompletePersonFaceListSerializer,
    PersonFaceListSerializer,
    RestoreFaceLabelsRequest,
    RestoreFacesResponse,
    ScanFacesRequest,
    SetFacePersonLabelRequest,
    SetFacePersonLabelResponse,
)
from api.serializers.job import JobStartedResponseSerializer
from api.views.custom_api_view import ListViewSet
from api.views.photos import _get_photo_filter_kwargs

logger = logging.getLogger(__name__)


class ScanFacesView(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(
        deprecated=True,
        description="Use POST method",
        responses=JobStartedResponseSerializer,
    )
    def get(self, request: Request, format: str | None = None) -> Response:
        return self._scan_faces(request)

    @extend_schema(request=ScanFacesRequest, responses=JobStartedResponseSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        return self._scan_faces(request, parse_body(request, ScanFacesRequest))

    def _scan_faces(
        self, request: Request, scope: dict[str, Any] | None = None
    ) -> Response:
        """Detect faces again in every photo, or in a folder or some photos (#524).

        Faces already found stay, and so do deleted ones: a face detected
        over one is not added again.
        """
        if not feature_enabled("FACE_DETECTION"):
            raise PermissionDenied("Face detection is disabled")

        user = request_user(request)
        narrowed = _face_scan_scope(user, scope or {})
        return start_job(
            user,
            LongRunningJob.JOB_SCAN_FACES,
            scan_faces,
            user,
            full_scan=True,
            description="the face scan",
            prerequisites=missing_models_prerequisites(user),
            **narrowed,
        )


def _face_scan_scope(user: User, scope: dict[str, Any]) -> dict[str, Queueable]:
    """``scan_faces``' ``path`` or ``photo_ids`` from a checked request body.

    A folder outside the user's library is a 400; photos none of which is
    theirs a 404, so nothing is queued for them.
    """
    path = scope.get("path")
    if path is not None:
        if not in_library(user, path):
            raise ValidationError(
                {"path": "This folder is not in your library."},
                code="path_outside_library",
            )
        return {"path": path}
    photo_ids = scope.get("photo_ids")
    if photo_ids is not None:
        owned = Photo.objects.owned_by(user).filter(pk__in=photo_ids)
        if not owned.exists():
            raise NotFound("None of these photos is yours.")
        return {"photo_ids": [str(pk) for pk in owned.values_list("pk", flat=True)]}
    return {}


class TrainFaceView(APIView):
    permission_classes = (IsAuthenticated,)

    @staticmethod
    def _train_faces(request: Request) -> Response:
        if not feature_enabled("FACE_CLUSTER"):
            raise PermissionDenied("Face clustering is disabled")
        user = request_user(request)
        # Embeddings first, then clustering, which queues the training. The
        # answer's job_id is the clustering job's; job_ids has both. A failure
        # to queue answers 500 (start_jobs); it used to be a 200 with
        # "status": false, which clients showed as "training started".
        return start_jobs(
            user,
            [
                JobStep(
                    LongRunningJob.JOB_GENERATE_FACE_EMBEDDINGS,
                    generate_face_embeddings,
                    (user,),
                ),
                JobStep(
                    LongRunningJob.JOB_CLUSTER_ALL_FACES, cluster_all_faces, (user,)
                ),
            ],
            "the face training",
            prerequisites=missing_models_prerequisites(user),
        )

    @extend_schema(request=None, responses=JobStartedResponseSerializer)
    def post(self, request: Request, format: str | None = None) -> Response:
        return self._train_faces(request)


class FaceListView(ListViewSet):
    permission_classes = (IsAuthenticated,)
    serializer_class = PersonFaceListSerializer
    pagination_class = DefaultPagination

    def get_queryset(self) -> QuerySet[Face]:
        # drf-spectacular asks with an anonymous request; photo__owner rejects it.
        if getattr(self, "swagger_fake_view", False):
            return Face.objects.none()
        params = parse_query(self.request, FaceListQuery)
        if params.get("suggested_name") is not None:
            return _faces_with_suggested_name(request_user(self.request), params)
        personid: int | None = params["person"] or None
        analysis_method: str | None = params["analysis_method"]
        min_confidence = params["min_confidence"]
        # The Deleted tab lists each person's deleted faces (#127), whatever
        # was suggested for them.
        deleted: bool = params["deleted"]

        if deleted or (not params["inferred"] and personid):
            analysis_method = None
        if analysis_method == "classification":
            conditional_filter = Q(person=None)
            if not personid:
                conditional_filter = conditional_filter & Q(
                    classification_probability__lte=min_confidence
                )
            else:
                conditional_filter = (
                    conditional_filter
                    & Q(classification_person=personid)
                    & Q(classification_probability__gte=min_confidence)
                )
            order_by = ["-classification_probability", "id"]
        if analysis_method == "clustering":
            if not personid:
                conditional_filter = Q(person=None) & (
                    Q(cluster_person=None) | Q(cluster_probability__lte=min_confidence)
                )
            else:
                conditional_filter = (
                    Q(cluster_person=personid)
                    & Q(person=None)
                    & Q(cluster_probability__gte=min_confidence)
                )
            order_by = ["-cluster_probability", "id"]
        if not analysis_method:
            conditional_filter = Q(person=personid)
            order_by = ["-id"]
        sort: list[str | OrderBy] = list(order_by)
        if params["order_by"].lower() == "date":
            sort = ["photo__exif_timestamp", *order_by]
        if params["order_by"].lower() == "newest":
            sort = [F("photo__exif_timestamp").desc(nulls_last=True), *order_by]
        user = request_user(self.request)
        conditional_filter &= _no_shared_name_q(user, params)
        return (
            Face.objects.owned_by(user)
            .on_shown_photos()
            .filter(Q(deleted=deleted), conditional_filter)
            .annotate(analysis_method=Value(analysis_method, output_field=CharField()))
            .prefetch_related("photo")
            .order_by(*sort)
        )

    @extend_schema(parameters=[FaceListQuery])
    def list(self, *args: Any, **kwargs: Any) -> Response:
        return super().list(*args, **kwargs)


def _faces_with_suggested_name(user: User, params: dict[str, Any]) -> QuerySet[Face]:
    view = SuggestionView(params["analysis_method"], params["min_confidence"])
    live = live_suggestions(user, view).filter(source_person=params["suggested_name"])
    if not live.exists():
        raise NotFound("No such suggested name")
    dates: dict[str, OrderBy] = {
        "date": F("photo__exif_timestamp").asc(),
        "newest": F("photo__exif_timestamp").desc(nulls_last=True),
    }
    by_date = dates.get(params["order_by"].lower())
    newest_face = F("pk").desc()
    return (
        Face.objects.owned_by(user)
        .filter(pk__in=live.values("face"))
        .annotate(analysis_method=Value(SHARED_NAME, output_field=CharField()))
        .prefetch_related("photo")
        .order_by(*([by_date] if by_date else []), newest_face)
    )


class FaceIncompleteListViewSet(ListViewSet):
    permission_classes = (IsAuthenticated,)
    serializer_class = IncompletePersonFaceListSerializer
    pagination_class = None

    def get_queryset(self) -> QuerySet[Person]:
        # drf-spectacular asks with an anonymous request; request_user rejects it.
        if getattr(self, "swagger_fake_view", False):
            return Person.objects.none()
        user = request_user(self.request)
        params = parse_query(self.request, FaceIncompleteListQuery)

        queryset = Person.objects.owned_by(user)
        if params.get("group") is not None:
            queryset = queryset.in_group(user, params["group"])
        if not params["inferred"] and not params["deleted"]:
            queryset = queryset.filter(kind=Person.KIND_USER)
        return (
            queryset.annotate(viewable_face_count=_viewable_face_count(user, params))
            .filter(viewable_face_count__gt=0)
            .order_by("name")
        )

    @extend_schema(parameters=[FaceIncompleteListQuery])
    def list(self, *args: Any, **kwargs: Any) -> Response:
        user = request_user(self.request)
        params = parse_query(self.request, FaceIncompleteListQuery)
        people = list(self.get_queryset())
        # Where each group goes when groups that look alike sit together (#622).
        ranks = similarity_ranks(
            user,
            [(person.pk, getattr(person, "viewable_face_count")) for person in people],
        )
        serializer = self.get_serializer(
            people,
            many=True,
            context={**self.get_serializer_context(), "similarity_ranks": ranks},
        )
        real_persons = serializer.data

        unknown_faces_count = (
            Face.objects.owned_by(user)
            .on_shown_photos()
            .filter(_unknown_faces_filter(params), _no_shared_name_q(user, params))
            .count()
        )
        if unknown_faces_count > 0:
            unknown_person = {
                "id": 0,
                "name": "Unknown - Other",
                "face_count": unknown_faces_count,
                "kind": Person.UNKNOWN_PERSON_NAME,
                "similarity_rank": None,
            }
            real_persons.append(unknown_person)

        return Response(real_persons, status=status.HTTP_200_OK)


class FacesReviewCountView(APIView):
    """How many suggested faces wait for review: the count the People page and
    a pinned Faces row show. One COUNT, without the incomplete list's
    similarity ordering, so it is cheap to ask on every People visit."""

    permission_classes = (IsAuthenticated,)

    @extend_schema(
        parameters=[FacesReviewCountQuery], responses=FacesReviewCountResponse
    )
    def get(self, request: Request, format: str | None = None) -> Response:
        user = request_user(request)
        params = parse_query(request, FacesReviewCountQuery)
        people = Person.objects.owned_by(user)
        if params.get("group") is not None:
            people = people.in_group(user, params["group"])
        view = SuggestionView(params["analysis_method"], params["min_confidence"])
        suggested = (
            Face.objects.owned_by(user)
            .on_shown_photos()
            .filter(suggested_faces_q(params, people))
        )
        if not params["shared_names"]:
            return Response({"suggested": suggested.count()})
        suggested = suggested.filter(no_shared_name_q(user, view))
        shared = 0
        if params.get("group") is None:
            shared = live_suggestions(user, view).count()
        return Response({"suggested": suggested.count() + shared})


def _no_shared_name_q(user: User, params: dict[str, Any], through: str = "") -> Q:
    if not params["shared_names"] or params["deleted"] or not params["inferred"]:
        return Q()
    view = SuggestionView(params["analysis_method"], params["min_confidence"])
    return no_shared_name_q(user, view, through)


def suggested_faces_q(params: dict[str, Any], people: QuerySet[Person]) -> Q:
    """The faces the Suggested tab lists for ``people``: the same fields as
    _viewable_face_condition's, from the face's side, so the review count and
    the tab cannot disagree."""
    suggested_for, fields = _suggested_face_fields(params)
    return Q(**fields, **{f"{suggested_for}__in": people})


def _suggested_face_fields(params: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    """Which person a face is suggested for under ``analysis_method``, and
    the fields of a face the Suggested tab lists: not deleted, no person yet,
    at least ``min_confidence`` sure."""
    if params["analysis_method"] == "classification":
        return "classification_person", {
            "deleted": False,
            "person": None,
            "classification_probability__gte": params["min_confidence"],
        }
    return "cluster_person", {
        "deleted": False,
        "person": None,
        "cluster_probability__gte": params["min_confidence"],
    }


def _viewable_face_count(user: User, params: dict[str, Any]) -> Count:
    """Per person, the faces the dashboard's tab lists for them.

    Every count is scoped like FaceListView scopes its rows: to the
    requester's own photos (`photo__owner`), and to the photos the photo
    lists show (`on_shown_photos`). Without the owner scope, a person shared
    with another user is counted across both libraries while the list returns
    only this user's faces, so the dashboard grid draws slots that can never
    be filled and the last page 404s with "Invalid page" (#2031). A face on a
    trashed photo would do the same (#2753).
    `cluster_owner` scopes the person, not its faces, so it does not cover this.
    """
    through, condition = _viewable_face_condition(params)
    condition &= Face.objects.owner_q(user, through=through)
    condition &= face_photo_shown_q(through)
    condition &= _no_shared_name_q(user, params, through)
    return Count(Case(When(condition, then=1), output_field=IntegerField()))


def _viewable_face_condition(params: dict[str, Any]) -> tuple[str, Q]:
    """The relation from a person to the faces the dashboard's tab lists for
    them, and which of those faces it lists."""
    if params["deleted"]:
        # Deleted faces keep their person (#127), suggested or not.
        return "faces__", Q(faces__deleted=True)
    if not params["inferred"]:
        return "faces__", Q(faces__deleted=False)
    suggested_for, fields = _suggested_face_fields(params)
    # From the person's side: cluster_person's reverse is cluster_faces.
    through = f"{suggested_for.removesuffix('_person')}_faces__"
    return through, Q(**{through + field: value for field, value in fields.items()})


def _unknown_faces_filter(params: dict[str, Any]) -> Q:
    """The faces of "Unknown - Other" on the dashboard's tab."""
    min_confidence = params["min_confidence"]
    if params["deleted"]:
        return Q(person=None, deleted=True)
    if not params["inferred"]:
        return Q(person=None, deleted=False)
    if params["analysis_method"] == "classification":
        return Q(
            deleted=False,
            person=None,
            classification_probability__lte=min_confidence,
        )
    return (Q(cluster_person=None) | Q(cluster_probability__lte=min_confidence)) & Q(
        deleted=False, person=None
    )


class SetFacePersonLabel(APIView):
    permission_classes = (IsAuthenticated,)

    @extend_schema(
        request=SetFacePersonLabelRequest, responses=SetFacePersonLabelResponse
    )
    def post(self, request: Request, format: str | None = None) -> Response:
        user = request_user(request)
        data = parse_body(request, SetFacePersonLabelRequest)
        person: Person | None = None
        # Person.name carries a MinLengthValidator, but get_or_create() does not run
        # field validators, so a blank name would quietly create a nameless person
        # and an album to go with it. Surrounding whitespace is trimmed for the same
        # reason: " Bob " would otherwise become a second person next to "Bob".
        # The serializer refuses a blank name and trims the rest.
        person_name = clean_person_name(data["person_name"])
        if normalize_person_name(person_name) != normalize_person_name(
            Person.UNKNOWN_PERSON_NAME
        ):
            # A cluster's label is not a person's name. Clustering backs every
            # unnamed cluster with a Person of kind CLUSTER called "Unknown NNN",
            # and that label reaches the client in the same field a real name
            # arrives in. get_or_create_person() looks a row up by
            # (name, cluster_owner, kind), so asking for KIND_USER would not find
            # the cluster: it would mint a *second* person with that name, of the
            # kind that gets a person album and trains the classifier, and move
            # the face onto it. The face dashboard has always hidden confirm for
            # these kinds; the photo's own face list had not.
            if is_cluster_label(user, person_name):
                raise ValidationError(
                    {
                        "person_name": (
                            f'"{person_name}" is the label of a face cluster, not a '
                            "person. Name the face instead of confirming the cluster."
                        )
                    }
                )
            person = person_named(person_name, user, Person.KIND_USER)

        # Only the requester's own faces are relabelled (relabel_faces scopes
        # them again): a foreign face id must not come back serialized in
        # ``not_updated`` (it carried the photo id and the face crop path of
        # someone else's photo).
        twin_ids = _twin_ids(user, data["face_ids"], person)
        result = _relabel_as(
            user,
            Face.objects.owned_by(user).filter(pk__in=[*data["face_ids"], *twin_ids]),
            person,
        )[1]
        updated = [FaceListSerializer(face).data for face in result.faces]
        not_updated: list[dict[str, object]] = []
        return Response(
            {
                "status": True,
                "results": updated,
                "updated": updated,
                "not_updated": not_updated,
                # The labels are saved; their face tags did not reach these
                # files (#2294).
                "write_error": result.write_error,
                # What an undo sends back to /api/restore-face-labels/ (#127).
                "previous": result.previous,
                # The same face in the other frames, labelled too (#2754).
                "twin_ids": twin_ids,
                # Who is no longer suggested for these faces (#2747).
                "rejected_people": [
                    {"id": rejected.pk, "name": rejected.name}
                    for rejected in result.rejected
                ],
            }
        )


def _relabel_as(
    user: User, faces: FaceQuerySet, person: Person | None
) -> tuple[Person | None, RelabelResult]:
    try:
        return person, relabel_faces(user, faces, person)
    except PersonGoneError:
        assert person is not None
        again = person_named(person.name, user, person.kind)
        return again, relabel_faces(user, faces, again)


def _twin_ids(user: User, face_ids: list[int], person: Person | None) -> list[int]:
    """The twins of the faces labelled as ``person`` (#2754); none for "unknown".

    The same face in the other frames of a burst, a bracket or a duplicate
    group: labelling one frame labels them all.
    """
    if person is None:
        return []
    faces = (
        Face.objects.owned_by(user)
        .filter(pk__in=face_ids)
        .select_related("photo__metadata")
    )
    return [face.pk for face in twin_faces(user, faces, person)]


class AddFaceView(APIView):
    """Create a face from a box the user drew on a photo.

    Until now every Face row came from the detector or from an XMP region already
    written into the file, so a face the detector missed could not be recorded at
    all -- someone turned away from the camera, a child, a face behind a hat. This
    is the manual way in.

    The box arrives normalized to the displayed image (each side a fraction of the
    width or height) because fractions are what the browser can measure. Face rows
    store pixels in big-thumbnail space, and the big thumbnail is the image the
    lightbox displays, so converting is a multiplication by the thumbnail's own
    size -- no separate coordinate mapping is involved.

    A manually added face is a user label: it gets ``person`` set with
    ``KIND_USER`` and no cluster, so classification trains on it like any other
    face the user named, but it never seeds a cluster of its own.

    With ``fit`` the box only says where to look (#1117): the face service
    looks at that part of the photo alone, and the face it finds there is
    saved with its own box and encoding, so a rough box is enough.
    """

    permission_classes = (IsAuthenticated,)

    # A box smaller than this in big-thumbnail pixels is a stray drag, not a face.
    MIN_SIDE_PIXELS = 12

    @extend_schema(
        request=AddFaceRequest,
        responses={
            201: AddFaceResponse,
            409: OpenApiResponse(
                description="picture_changed: the photo was turned, edited or replaced"
                " since the box was drawn; conflict: there is a face there already"
            ),
        },
    )
    def post(self, request: Request, format: str | None = None) -> Response:
        user = request_user(request)
        data = parse_body(request, AddFaceRequest)
        person_name = data["person_name"]
        if person_name == Person.UNKNOWN_PERSON_NAME:
            raise self._error(
                "a face drawn by hand has to name someone; "
                f"'{Person.UNKNOWN_PERSON_NAME}' is what the algorithms use"
            )

        photo = (
            Photo.objects.owned_by(user)
            .filter(**_get_photo_filter_kwargs(data["photo"]))
            .select_related(
                "owner", "thumbnail", "main_file", "metadata", "caption_instance"
            )
            .prefetch_related("files", "faces__person")
            .first()
        )
        if photo is None:
            raise NotFound("photo not found")

        picture = picture_of(photo) if hasattr(photo, "thumbnail") else None
        displayed = data.get("thumbnail_revision")
        if displayed is not None and (picture is None or picture.revision != displayed):
            raise _picture_changed()
        thumbnail_path = self._thumbnail_path(photo)
        if thumbnail_path is None:
            raise self._error(
                "this photo has no big thumbnail yet, so there is nothing to "
                "measure the box against"
            )

        try:
            big_thumbnail = PIL.Image.open(thumbnail_path)
        except OSError:
            logger.exception("Cannot open thumbnail for photo %s", photo.image_hash)
            raise self._error("this photo's thumbnail cannot be read")

        with big_thumbnail:
            box, error = self._box_in_pixels(
                data.get("box"),
                big_thumbnail.width,
                big_thumbnail.height,
            )
            if error:
                raise self._error(error)
            # _box_in_pixels returns a box whenever it reports no error.
            assert box is not None
            found = _face_in_drawn_box(big_thumbnail, box, data["fit"])
            if found is not None:
                box = found.box
            top, right, bottom, left = box

            detected = DetectedFace(
                big_thumbnail.crop((left, top, right, bottom)),
                box,
                found.encoding if found is not None else None,
                det_score=found.det_score if found is not None else None,
                relative_size=relative_size(
                    box, big_thumbnail.width, big_thumbnail.height
                ),
            )
        with transaction.atomic():
            lock_account(user)
            if picture is None or not lock_picture(picture):
                raise _picture_changed()
            # A face from a later video frame is in another picture (#2761).
            existing = Face.objects.filter(
                photo=photo, deleted=False, video_time__isnull=True
            ).values_list(
                "location_top", "location_right", "location_bottom", "location_left"
            )
            if overlaps_existing_face(existing, top, right, bottom, left):
                raise Conflict(
                    "there is already a face here; label that one "
                    "instead of adding a second face over it"
                )
            person = get_or_create_person(
                name=person_name, owner=user, kind=Person.KIND_USER
            )
            face = save_detected_face(
                photo,
                detected,
                f"{photo.image_hash}_manual_{uuid.uuid4().hex[:8]}.jpg",
                None,
                None,
            )

        if not face.encoding:
            _encode_drawn_face(face)

        # A labelling like any other (relabel_faces): the person's count and
        # cover, the photo's search captions, the face tags written back, and
        # the follow-ups' clustering held back (#2738).
        labelled, result = _relabel_as(user, Face.objects.filter(pk=face.pk), person)
        if labelled is None or not result.faces:
            raise _picture_changed()

        return Response(
            {
                "status": True,
                "write_error": result.write_error,
                "fitted": found is not None,
                "face": {
                    "face_id": face.id,
                    "face_url": face.image.url,
                    "person": labelled.id,
                    "person_name": labelled.name,
                    "location": {
                        "top": top,
                        "right": right,
                        "bottom": bottom,
                        "left": left,
                    },
                },
            },
            status=status.HTTP_201_CREATED,
        )

    @staticmethod
    def _error(message: str) -> ValidationError:
        return ValidationError(message)

    @staticmethod
    def _thumbnail_path(photo: Photo) -> str | None:
        thumbnail: Thumbnail | None = getattr(photo, "thumbnail", None)
        if thumbnail is None or not thumbnail.thumbnail_big:
            return None
        try:
            path: str = thumbnail.thumbnail_big.path
        except ValueError, NotImplementedError:
            return None
        return path

    @classmethod
    def _box_in_pixels(
        cls, box: object, width: int, height: int
    ) -> tuple[tuple[int, int, int, int] | None, str | None]:
        """Turn a normalized box into big-thumbnail pixels.

        Returns ``((top, right, bottom, left), None)`` or ``(None, message)``.
        """
        if not isinstance(box, dict):
            return None, "box is required, with top, right, bottom and left"

        sides: dict[str, float] = {}
        for side in ("top", "right", "bottom", "left"):
            try:
                sides[side] = float(box[side])
            except KeyError, TypeError, ValueError:
                return None, f"box.{side} must be a number between 0 and 1"
            if not 0 <= sides[side] <= 1:
                return None, f"box.{side} must be between 0 and 1"

        if sides["right"] <= sides["left"] or sides["bottom"] <= sides["top"]:
            return None, "box must have a positive width and height"

        top = int(round(sides["top"] * height))
        bottom = int(round(sides["bottom"] * height))
        left = int(round(sides["left"] * width))
        right = int(round(sides["right"] * width))

        # Rounding can collapse a thin box, and clamping keeps the crop inside the
        # thumbnail even when the browser reports a box a fraction past the edge.
        top = max(0, min(top, height - 1))
        left = max(0, min(left, width - 1))
        bottom = max(top + 1, min(bottom, height))
        right = max(left + 1, min(right, width))

        if right - left < cls.MIN_SIDE_PIXELS or bottom - top < cls.MIN_SIDE_PIXELS:
            return None, (
                f"the box is too small; each side has to be at least "
                f"{cls.MIN_SIDE_PIXELS} pixels of the photo's big thumbnail"
            )

        return (top, right, bottom, left), None


def _picture_changed() -> Conflict:
    return Conflict(
        "the picture changed while the face was being added; "
        "look at it again and draw the box once more",
        code="picture_changed",
    )


def _face_in_drawn_box(
    thumbnail: PIL.Image.Image, box: PixelBox, fit: bool
) -> FoundFace | None:
    """The face found in a box drawn by hand, when the client asked for it (#1117).

    None keeps the box as drawn: the client did not ask, face detection is
    off, or the face service could not look (it is down or failing), as
    before. Looking and finding nothing is a 400 ``no_face_in_box``: the
    client offers to keep the box as drawn or to draw again.
    """
    if not fit or not feature_enabled("FACE_DETECTION"):
        return None
    try:
        found = find_face_in_box(thumbnail, box)
    except FaceServiceError as error:
        logger.warning("Kept a drawn face box as drawn: %s", error)
        return None
    if found is None:
        raise ValidationError(
            {"box": "No face was found in this box."}, code="no_face_in_box"
        )
    return found


def _encode_drawn_face(face: Face) -> None:
    """Ask the face service for the encoding of a face drawn by hand.

    Without an encoding the face is still a valid label -- it just cannot be
    compared to anything yet. "Train faces" encodes faces that have none, so
    a face service that is down or disabled delays recognition rather than
    losing the user's work. A box the face model sees no face in is marked
    as such (``Face.unmatched_by``) and not asked about again (#2888).
    """
    try:
        photo_faces.generate_face_encoding(face)
    except photo_faces.NoFaceInRegionError:
        logger.info("Manually added face %s: the face model sees no face", face.id)
    except FaceModelMissingError as error:
        logger.warning("Manually added face %s not encoded: %s", face.id, error)
    except Exception:
        logger.exception(
            "Could not encode manually added face %s; "
            "it will be encoded by the next face training run",
            face.id,
        )


class DeleteFaces(APIView):
    """Delete faces; only the requester's own faces are touched (#127, #1531).

    ``delete_faces`` updates the people and the search captions, and queues
    the write that takes the faces' regions out of the files.
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(request=FaceIdsRequest, responses=DeleteFacesResponse)
    def post(self, request: Request, format: str | None = None) -> Response:
        user = request_user(request)
        data = parse_body(request, FaceIdsRequest)
        result = delete_faces(user, data["face_ids"])

        # A face without a crop (legacy rows) is deleted too; it just has no URL
        # to list, so deleted_ids is the complete answer.
        deleted = [face.crop_url for face in result.faces if face.crop_url]
        not_deleted: list[str] = []
        return Response(
            {
                "status": True,
                "results": deleted,
                "not_deleted": not_deleted,
                "deleted": deleted,
                "deleted_ids": [face.pk for face in result.faces],
            }
        )


def _restored(result: RelabelResult) -> Response:
    return Response(
        {
            "restored_ids": [face.pk for face in result.faces],
            "write_error": result.write_error,
        }
    )


class RestoreFaces(APIView):
    """Bring deleted faces back to the person each one had (#127).

    The Deleted tab's Restore and the Undo of a delete. Only the requester's
    own deleted faces are touched; any other id is skipped.
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(request=FaceIdsRequest, responses=RestoreFacesResponse)
    def post(self, request: Request, format: str | None = None) -> Response:
        user = request_user(request)
        data = parse_body(request, FaceIdsRequest)
        return _restored(restore_faces(user, data["face_ids"]))


class RestoreFaceLabels(APIView):
    """Undo a labelling: the faces get back the people in its ``previous`` (#127).

    Only the requester's own faces and people are used: a person id that is
    not theirs is restored as no one.
    """

    permission_classes = (IsAuthenticated,)

    @extend_schema(request=RestoreFaceLabelsRequest, responses=RestoreFacesResponse)
    def post(self, request: Request, format: str | None = None) -> Response:
        user = request_user(request)
        data = parse_body(request, RestoreFaceLabelsRequest)
        still_labelled = {data["labelled_as"]} if "labelled_as" in data else None
        return _restored(
            restore_labels(user, data["faces"], still_labelled=still_labelled)
        )
