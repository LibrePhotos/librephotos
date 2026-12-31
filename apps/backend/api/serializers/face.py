from rest_framework import serializers

from api.drf.params import QueryFlagField, required_string
from api.models import Face, Person
from api.photos.library_files import MAX_REQUESTED
from api.serializers.fields import MAX_ID, declare_fields

SHARED_NAME = "shared_name"


class PersonFaceListSerializer(serializers.ModelSerializer):
    face_url = serializers.SerializerMethodField()
    person_label_probability = serializers.SerializerMethodField()
    photo_image_hash = serializers.SerializerMethodField()

    class Meta:
        model = Face
        fields = [
            "id",
            "image",
            "face_url",
            "photo",
            "photo_image_hash",
            "timestamp",
            "person_label_probability",
            # The second of the video the face was found at; null for a photo's
            # faces and a video's first frame (#2762).
            "video_time",
            "det_score",
            "sharpness",
            "relative_size",
        ]
        read_only_fields = ["photo"]

    def get_person_label_probability(self, obj: Face) -> float:
        # analysis_method is annotated by FaceListView's queryset; not a model field.
        if getattr(obj, "analysis_method") == SHARED_NAME:
            return 0.0
        if getattr(obj, "analysis_method") == "clustering":
            return obj.cluster_probability
        else:
            return obj.classification_probability

    def get_face_url(self, obj: Face) -> str | None:
        return obj.crop_url

    def get_photo_image_hash(self, obj: Face) -> str | None:
        return obj.photo.image_hash if obj.photo else None


# A person's kind: KindEnum in the schema (ENUM_NAME_OVERRIDES), so the name stays
# when another "kind" choice appears.
PERSON_KINDS = Person.KIND_CHOICES


class IncompletePersonFaceListSerializer(serializers.ModelSerializer):
    face_count = serializers.SerializerMethodField()
    similarity_rank = serializers.SerializerMethodField(
        help_text=(
            "The group's place when groups that look alike sit together "
            "(#622): a chain from the group with the most faces to each next "
            "closest one; groups without a cluster come after it. Null above "
            "3000 groups and for Unknown - Other"
        )
    )

    class Meta:
        model = Person
        fields = ["id", "name", "kind", "face_count", "similarity_rank"]

    def get_similarity_rank(self, obj: Person) -> int | None:
        # FaceIncompleteListViewSet.list puts the ranks in the context.
        ranks: dict[int, int] = self.context.get("similarity_ranks", {})
        return ranks.get(obj.pk)

    def get_face_count(self, obj: Person) -> int:
        # viewable_face_count is annotated by FaceIncompleteListViewSet's queryset.
        count: int = getattr(obj, "viewable_face_count")
        if count:
            return count
        else:
            return 0


class FaceListSerializer(serializers.ModelSerializer):
    person_name = serializers.SerializerMethodField()
    face_url = serializers.SerializerMethodField()
    person_label_probability = serializers.SerializerMethodField()

    class Meta:
        model = Face
        fields = (
            "id",
            "image",
            "face_url",
            "photo",
            "timestamp",
            "person",
            "person_label_probability",
            "person_name",
            "video_time",
        )
        read_only_fields = ("photo", "person")

    def get_person_label_probability(self, obj: Face) -> float:
        return obj.cluster_probability

    def get_face_url(self, obj: Face) -> str | None:
        return obj.crop_url

    def get_person_name(self, obj: Face) -> str:
        if obj.person:
            return obj.person.name
        else:
            return "Unknown - Other"


def _shared_names_field() -> QueryFlagField:
    return QueryFlagField(
        true_values={"true"},
        help_text="true takes the names other users share into account: their faces "
        "are listed with suggested_name only, and the review count counts them",
    )


class FaceListQuery(serializers.Serializer[None]):
    person = serializers.IntegerField(
        default=0, help_text="Person id; 0 lists the faces of no one"
    )
    analysis_method = serializers.CharField(
        default="clustering",
        allow_blank=True,
        help_text="clustering or classification; blank lists confirmed faces",
    )
    min_confidence = serializers.FloatField(default=0)
    inferred = QueryFlagField(
        false_values={"false"},
        help_text="false lists the person's confirmed faces only",
    )
    order_by = serializers.CharField(
        default="",
        allow_blank=True,
        help_text="date: oldest photo first; newest: newest photo first, "
        "undated photos last",
    )
    deleted = QueryFlagField(
        true_values={"true"},
        help_text="true lists the person's deleted faces (person 0: deleted faces "
        "of no one); inferred and analysis_method are ignored then",
    )
    suggested_name = serializers.IntegerField(
        required=False,
        min_value=1,
        max_value=MAX_ID,
        help_text="Lists the faces another user's name is suggested for: an id of "
        "/api/faces/name-suggestions/; person, inferred and deleted are ignored then",
    )
    shared_names = _shared_names_field()


class FaceIncompleteListQuery(serializers.Serializer[None]):
    inferred = QueryFlagField(
        true_values={"true"}, help_text="true counts suggested faces too"
    )
    analysis_method = serializers.CharField(
        default="clustering",
        allow_blank=True,
        help_text="clustering or classification, with inferred",
    )
    min_confidence = serializers.FloatField(default=0)
    deleted = QueryFlagField(
        true_values={"true"},
        help_text="true counts each person's deleted faces instead",
    )
    group = serializers.IntegerField(
        required=False,
        min_value=1,
        help_text="Only the people in this group of yours (#1126); the "
        "Unknown - Other entry still comes last",
    )
    shared_names = _shared_names_field()


class FacesReviewCountQuery(serializers.Serializer[None]):
    """``GET /api/faces/review-count/``: the dashboard's Suggested tab filters.

    The defaults are the dashboard's (FACES_SEARCH_DEFAULTS in the web app), so
    a link that only says "Review faces" lands on the number it showed.
    """

    analysis_method = serializers.ChoiceField(
        choices=["clustering", "classification"], default="clustering"
    )
    min_confidence = serializers.FloatField(default=0.7, min_value=0, max_value=1)
    group = serializers.IntegerField(
        required=False,
        min_value=1,
        help_text="Only the faces suggested for the people in this group of yours",
    )
    shared_names = _shared_names_field()


class FacesReviewCountResponse(serializers.Serializer[None]):
    suggested = serializers.IntegerField(
        help_text="Faces with no person yet that are suggested for one of your "
        "people at least min_confidence sure: what the Suggested tab lists"
    )


class ScanFacesRequest(serializers.Serializer[None]):
    """``POST /api/scanfaces``: where to detect faces again (#524).

    Neither field: every photo of the requester's. One of them narrows the
    run to a folder or to some photos; both at once is a 400.
    """

    photo_ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False,
        min_length=1,
        max_length=MAX_REQUESTED,
        help_text="Only these photos of the requester's",
    )
    path = serializers.CharField(
        required=False,
        trim_whitespace=False,
        help_text="Only the photos with a file in this folder or below it, "
        "inside the requester's scan directory or upload folder",
    )

    def validate(self, attrs: dict[str, object]) -> dict[str, object]:
        if "photo_ids" in attrs and "path" in attrs:
            raise serializers.ValidationError(
                "Give photo_ids or path, not both.", code="photo_ids_or_path"
            )
        return attrs


class FaceIdsRequest(serializers.Serializer[None]):
    face_ids = serializers.ListField(child=serializers.IntegerField())


class DeleteFacesResponse(serializers.Serializer[None]):
    """The answer of POST /api/deletefaces: the faces deleted."""

    status = serializers.BooleanField(help_text="Always true")
    deleted_ids = serializers.ListField(
        child=serializers.IntegerField(), help_text="The ids of the deleted faces"
    )
    deleted = serializers.ListField(
        child=serializers.CharField(),
        help_text="The crop URLs of the deleted faces; a face without a crop "
        "is only in deleted_ids",
    )
    results = serializers.ListField(
        child=serializers.CharField(), help_text="The same as deleted"
    )
    not_deleted = serializers.ListField(
        child=serializers.CharField(),
        help_text="Always []: a face the requester does not own is skipped",
    )


class SetFacePersonLabelRequest(FaceIdsRequest):
    # Trimmed and never blank: get_or_create() would make a nameless person.
    person_name = required_string("person_name must not be empty")


class FaceLabels(serializers.Serializer[None]):
    """A face's people: the one it is labelled with and the two suggested ones."""

    id = serializers.IntegerField(help_text="The face's id")
    person = serializers.IntegerField(
        allow_null=True, help_text="The person the face is labelled with"
    )
    cluster_person = serializers.IntegerField(
        allow_null=True, help_text="The person face clustering suggests"
    )
    classification_person = serializers.IntegerField(
        allow_null=True, help_text="The person the face classifier suggests"
    )


class RejectedPerson(serializers.Serializer[None]):
    """A named person a face was sent away from ("Not Anna", #2747)."""

    id = serializers.IntegerField(help_text="The person's id")
    name = serializers.CharField(help_text="The person's name")


class SetFacePersonLabelResponse(serializers.Serializer[None]):
    """The answer of POST /api/labelfaces: the relabelled faces."""

    status = serializers.BooleanField()
    results = FaceListSerializer(many=True)
    updated = FaceListSerializer(many=True)
    not_updated = FaceListSerializer(many=True)
    previous = FaceLabels(
        many=True,
        help_text=(
            "Each relabelled face's people before this request; POST them to "
            "/api/restore-face-labels/ to undo it"
        ),
    )
    twin_ids = serializers.ListField(
        child=serializers.IntegerField(),
        help_text=(
            "The faces labelled along with the ones sent: the same face in the "
            "other frames of a burst or bracket stack or a duplicate group "
            "(#2754). They are in results and previous too; empty when "
            "the faces went back to unknown"
        ),
    )
    rejected_people = RejectedPerson(
        many=True,
        help_text=(
            "The named people the faces were sent away from: training never "
            "suggests them for these faces again (#2747). Empty unless the "
            "faces went back to unknown"
        ),
    )
    write_error = serializers.CharField(
        allow_null=True,
        help_text=(
            "Why the edit, saved in LibrePhotos, was not written to the file or "
            "its sidecar; null when it was written or writing is off (#2294)"
        ),
    )


class RestoreFaceLabelsRequest(serializers.Serializer[None]):
    """POST /api/restore-face-labels/: the ``previous`` of a labelling to undo."""

    faces = FaceLabels(many=True)
    labelled_as = serializers.IntegerField(
        required=False,
        allow_null=True,
        help_text=(
            "The person the labelling gave the faces, null for no one. A face with "
            "another person by now was labelled again and is left alone. Without it "
            "every face is put back"
        ),
    )


class RestoreFacesResponse(serializers.Serializer[None]):
    """The answer of POST /api/restore-faces/ and /api/restore-face-labels/."""

    restored_ids = serializers.ListField(
        child=serializers.IntegerField(),
        help_text=(
            "The faces restored; a face the requester does not own, or labelled "
            "again since, is skipped"
        ),
    )
    write_error = serializers.CharField(
        allow_null=True,
        help_text=(
            "Why the edit, saved in LibrePhotos, was not written to the file or "
            "its sidecar; null when it was written or writing is off (#2294)"
        ),
    )


class AddFaceRequest(serializers.Serializer[None]):
    person_name = required_string("person_name must not be empty")
    photo = required_string(
        "photo is required", help_text="The photo's id or image_hash"
    )
    box = serializers.JSONField(
        required=False,
        help_text="top, right, bottom and left as fractions of the displayed image",
    )
    fit = serializers.BooleanField(
        required=False,
        default=False,
        help_text=(
            "Look for the face inside the box and save the face found there, "
            "with its own box and encoding (#1117). No face in the box is a 400 "
            "with code no_face_in_box; send the box again without fit to keep "
            "it as drawn. With the face service off or failing, the box is kept"
        ),
    )
    thumbnail_revision = serializers.IntegerField(
        required=False,
        min_value=0,
        help_text=(
            "The photo's thumbnail_revision when the box was drawn. A photo turned, "
            "edited or replaced since is a 409 with code picture_changed; left out, "
            "the box is taken as drawn on the picture as it is now"
        ),
    )


class FaceBoxPixels(serializers.Serializer[None]):
    """A face box in big-thumbnail pixels."""

    top = serializers.IntegerField()
    right = serializers.IntegerField()
    bottom = serializers.IntegerField()
    left = serializers.IntegerField()


class AddedFace(serializers.Serializer[None]):
    face_id = serializers.IntegerField()
    face_url = serializers.CharField()
    person = serializers.IntegerField()
    person_name = serializers.CharField()
    location = FaceBoxPixels()


class AddFaceResponse(serializers.Serializer[None]):
    """The answer of POST /api/addface (201): the face drawn by hand."""

    status = serializers.BooleanField()
    write_error = serializers.CharField(
        allow_null=True,
        help_text=(
            "Why the edit, saved in LibrePhotos, was not written to the file or "
            "its sidecar; null when it was written or writing is off (#2294)"
        ),
    )
    fitted = serializers.BooleanField(
        help_text=(
            "The face was found in the drawn box: its location is the found "
            "face's box (#1117). False when the box is saved as drawn"
        )
    )
    face = AddedFace()


class ClusterFacePosition(serializers.Serializer[None]):
    """A face's encoding projected onto three axes (PCA)."""

    x = serializers.FloatField()
    y = serializers.FloatField()
    size = serializers.FloatField()


class ClusterFacePoint(serializers.Serializer[None]):
    """One face on the face cluster chart (``api.faces.classify.build_scatter_point``)."""

    person_id = serializers.IntegerField(help_text="-1 for a face without a person")
    person_name = serializers.CharField(help_text='"unknown" without a person')
    person_label_is_inferred = serializers.BooleanField(
        help_text="True when the face has no person"
    )
    color = serializers.CharField(help_text="The person's colour, #rrggbb")
    face_url = serializers.CharField()
    value = ClusterFacePosition()


class ClusterFacesResponse(serializers.Serializer[None]):
    """The answer of /api/clusterfaces: every face with an encoding, on the chart."""

    status = serializers.BooleanField()


declare_fields(ClusterFacesResponse, data=ClusterFacePoint(many=True))
