from __future__ import annotations

import unicodedata
from collections.abc import Collection
from functools import partial
from typing import TYPE_CHECKING

from django.core.validators import MinLengthValidator
from django.db import IntegrityError, models, transaction
from django.db.models import Count, F, Q, QuerySet
from django.db.models.functions import Lower, Trim

from api.models.person_group import PersonGroup
from api.models.photo import Photo, visible_photo_q
from api.models.scopes import OwnedQuerySet
from api.models.synced import SyncedModel
from api.models.user import User

if TYPE_CHECKING:
    from typing import Self

    from api.models.face import FaceQuerySet


class PersonQuerySet(OwnedQuerySet["Person"]):
    """A person belongs to the user whose faces it groups."""

    owner_lookup = "cluster_owner"

    def in_group(self, user: User, group_id: int) -> Self:
        """The people in ``user``'s group ``group_id`` (#1126).

        Through the requester's own groups: another user's group id, or one
        that does not exist, matches nobody.
        """
        return self.filter(
            groups__in=PersonGroup.objects.owned_by(user).filter(pk=group_id)
        )

    def with_shown_faces(self, at_least: int) -> Self:
        shown = counted_face_q("faces__") & Q(faces__photo__owner=F("cluster_owner"))
        counted = self.annotate(shown_faces=Count("faces", filter=shown))
        return counted.filter(shown_faces__gte=at_least).order_by("-shown_faces", "pk")

    def lock_for_update(self) -> set[int]:
        return set(
            self.order_by("pk")
            .select_for_update(no_key=True)
            .values_list("pk", flat=True)
        )

    def lock_for_delete(self) -> set[int]:
        return set(self.order_by("pk").select_for_update().values_list("pk", flat=True))


class Person(SyncedModel):
    SYNCED_FIELDS = frozenset({"name", "kind", "face_count", "cover_photo", "hidden"})
    UNKNOWN_PERSON_NAME = "Unknown - Other"
    KIND_USER = "USER"
    KIND_CLUSTER = "CLUSTER"
    # Legacy: older versions kept "Unknown - Other" as a person of this kind.
    # Nothing creates one now; existing rows are read like cluster people and
    # deleted by the next Find Similar Faces. Kept as a choice because those
    # rows and the clients' kind enum still carry it.
    KIND_UNKNOWN = "UNKNOWN"
    KIND_CHOICES = (
        (KIND_USER, "User Labelled"),
        (KIND_CLUSTER, "Cluster ID"),
        (KIND_UNKNOWN, "Unknown Person"),
    )
    name = models.CharField(
        blank=False, max_length=128, validators=[MinLengthValidator(1)], db_index=True
    )
    kind = models.CharField(choices=KIND_CHOICES, max_length=10)
    cover_photo = models.ForeignKey(
        Photo, related_name="person", on_delete=models.SET_NULL, blank=False, null=True
    )
    cover_face = models.ForeignKey(
        "Face",
        related_name="face",
        on_delete=models.SET_NULL,
        blank=False,
        null=True,
    )
    face_count = models.IntegerField(default=0)
    cluster_owner = models.ForeignKey(
        User,
        related_name="owner",
        on_delete=models.SET_NULL,
        default=None,
        null=True,
    )
    # The owner's groups this person is in (#1126); a deleted group keeps them.
    groups = models.ManyToManyField(PersonGroup, related_name="persons", blank=True)
    # Optional, and personal data: only the owner's person endpoints carry it
    # (PersonSerializer), never a photo's people or a shared or public payload.
    # The person page shows ages from it (#2751); face training suggests nobody
    # for a face on a photo taken before it (#2752).
    birth_date = models.DateField(null=True, blank=True)
    # What the users this person is shared with (#668) see of its photos,
    # besides the photos and their dates: where they were taken, and the
    # names of the other people on them. Off until the owner turns them on.
    share_location = models.BooleanField(default=False)
    share_other_people = models.BooleanField(default=False)
    # When the person was first shared (#668): the photos labelled by then
    # were approved at once; every later one waits for review, also after
    # the person was unshared and shared again.
    first_shared_at = models.DateTimeField(null=True, blank=True)
    hidden = models.BooleanField(default=False)
    # Delta-sync ordering key (mobile v2, doc 04). Bumped on every save.
    last_modified = models.DateTimeField(auto_now=True, db_index=True)

    objects = PersonQuerySet.as_manager()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                "cluster_owner",
                "kind",
                Lower(Trim("name")),
                condition=models.Q(cluster_owner__isnull=False),
                name="unique_person_name_per_owner_and_kind",
            )
        ]

    def __str__(self) -> str:
        return (
            self.name
            + " ("
            + self.kind
            + ")"
            + " ("
            + str(self.id)
            + ")"
            + " ("
            + str(self.cluster_owner)
            + ")"
        )

    def _own_faces(self) -> FaceQuerySet:
        return self.faces.filter(photo__owner_id=self.cluster_owner_id)

    def _choose_cover(self) -> None:
        if self.cover_photo_id is not None or self.cluster_owner_id is None:
            return
        shown = self._own_faces().filter(deleted=False)
        free = shown.select_for_update(no_key=True, skip_locked=True, of=("photo",))
        face = free.select_related("photo").first()
        if face is not None:
            self.cover_photo, self.cover_face = face.photo, face
        elif shown.exists():
            transaction.on_commit(partial(_choose_cover_later, self.pk), robust=True)


def recount_people(
    person_ids: Collection[int], lost_covers: Collection[int] = ()
) -> None:
    with transaction.atomic():
        locked = Person.objects.filter(pk__in=person_ids).lock_for_update()
        for person in Person.objects.filter(pk__in=locked).order_by("pk"):
            if person.pk in lost_covers:
                person.cover_photo = person.cover_face = None
            if person.cluster_owner_id is not None:
                counted = person._own_faces().filter(counted_face_q())
                person.face_count = counted.count()
            person._choose_cover()
            person.save(
                update_fields=[
                    "face_count",
                    "cover_photo",
                    "cover_face",
                    "last_modified",
                ]
            )


def _choose_cover_later(person_id: int) -> None:
    with transaction.atomic():
        person = Person.objects.filter(pk=person_id).first()
        if person is None:
            return
        photos = person._own_faces().filter(deleted=False).values("photo")
        Photo.objects.select_for_update(no_key=True).filter(pk__in=photos[:1]).first()
        recount_people([person_id])


def counted_face_q(through: str = "") -> Q:
    """The faces ``Person.face_count`` counts, as a ``Q``: not deleted, on a
    photo the lists show (``visible_photo_q``, as the faces views count).

    ``through`` reaches the faces through a relation (``"faces__"``).
    """
    return Q(**{f"{through}deleted": False}) & visible_photo_q(f"{through}photo__")


def person_ids_for_photos(photos: QuerySet[Photo]) -> list[int]:
    """The ids of the people with a face on one of ``photos``."""
    return list(
        Person.objects.filter(faces__photo__in=photos)
        .values_list("pk", flat=True)
        .distinct()
    )


def refresh_person_face_counts(person_ids: Collection[int]) -> int:
    if not person_ids:
        return 0
    counted = counted_face_q("faces__") & Q(
        faces__photo__owner=F("cluster_owner")  # owner-scope: the person's own photos
    )
    with transaction.atomic():
        locked = Person.objects.filter(pk__in=person_ids).lock_for_update()
        people = Person.objects.filter(pk__in=locked).annotate(
            counted=Count("faces", filter=counted)
        )
        changed = []
        for person in people:
            counted_faces = getattr(person, "counted")
            if person.face_count != counted_faces:
                person.face_count = counted_faces
                changed.append(person)
        Person.objects.bulk_update(changed, ["face_count"])
    return len(changed)


def clean_person_name(name: str) -> str:
    """Trim surrounding whitespace and compose Unicode to NFC."""
    return unicodedata.normalize("NFC", name).strip()


def normalize_person_name(name: str) -> str:
    """Key for comparing person names: trimmed, NFC, casefolded."""
    return clean_person_name(name).casefold()


def matching_person_ids(queryset: QuerySet[Person], name: str) -> list[int]:
    """Ids in ``queryset`` whose name matches ``name`` after trim, NFC and casefold.

    Tries the functional ``Lower(Trim("name"))`` index first; when that misses,
    checks the queryset's rows in Python so non-ASCII folding (SQLite's
    ``LOWER`` is ASCII-only), ``ß``/``ss`` and NFD/NFC forms match identically
    on PostgreSQL and SQLite.
    """
    key = normalize_person_name(name)
    matched = list(
        queryset.annotate(_name_key=Lower(Trim("name")))
        .filter(_name_key=key)
        .order_by("pk")
        .values_list("pk", flat=True)
    )
    if matched:
        return matched
    return [
        pk
        for pk, stored in queryset.order_by("pk").values_list("pk", "name")
        if normalize_person_name(stored) == key
    ]


def _find_person(name: str, owner: User | None, kind: str) -> Person | None:
    people = (
        Person.objects.filter(cluster_owner__isnull=True, kind=kind)
        if owner is None
        else Person.objects.owned_by(owner).filter(kind=kind)
    )
    ids = matching_person_ids(people, name)
    if not ids:
        return None
    return people.filter(pk=ids[0]).first()


def get_or_create_person(
    name: str,
    owner: User | None,
    kind: str,
) -> Person:
    cleaned = clean_person_name(name)
    existing = _find_person(cleaned, owner, kind)
    if existing is not None:
        return existing
    try:
        with transaction.atomic():
            return Person.objects.create(name=cleaned, cluster_owner=owner, kind=kind)
    except IntegrityError:
        existing = _find_person(cleaned, owner, kind)
        if existing is not None:
            return existing
        raise
