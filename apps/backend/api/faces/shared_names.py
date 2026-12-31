from dataclasses import dataclass

from django.db.models import Exists, OuterRef, Q

from api.models import NameRejection, NameShare, NameSuggestion, Person, User
from api.models.face import Face, face_photo_shown_q
from api.models.name_share import SharedNameFaceQuerySet
from api.models.person import NO_NAME_KEY, PersonQuerySet

FACES_TO_SHARE_A_NAME = 3


@dataclass(frozen=True)
class SuggestionView:
    analysis_method: str
    min_confidence: float

    def own_name_q(self, through: str = "") -> Q:
        guess = (
            "classification" if self.analysis_method == "classification" else "cluster"
        )
        return Q(
            **{
                f"{through}{guess}_person__kind": Person.KIND_USER,
                f"{through}{guess}_probability__gte": self.min_confidence,
            }
        )


def shared_people(recipient: User) -> PersonQuerySet:
    shares = NameShare.objects.received_by(recipient)
    return (
        Person.objects.filter(shares.covers_person())
        .filter(kind=Person.KIND_USER, hidden=False)
        .with_shown_faces(FACES_TO_SHARE_A_NAME)
    )


def live_suggestions(
    user: User, view: SuggestionView
) -> SharedNameFaceQuerySet[NameSuggestion]:
    mine = NameSuggestion.objects.owned_by(user)
    if not NameShare.objects.received_by(user).exists():
        return mine.none()
    labels = Person.objects.owned_by(user).exclude(kind=Person.KIND_USER)
    label_keys = labels.exclude(name_key=NO_NAME_KEY).values("name_key")
    suggested = (
        shared_people(user)
        .filter(pk__in=mine.values("source_person"))
        .exclude(name_key__in=label_keys)
    )
    covered = set(suggested.values_list("pk", flat=True))
    if not covered:
        return mine.none()
    rejected = NameRejection.objects.filter(
        face=OuterRef("face"), source_person=OuterRef("source_person")
    )
    return (
        mine.filter(
            face_photo_shown_q("face__"),
            ~Exists(rejected),
            source_person__in=covered,
            face__person=None,
            face__deleted=False,
        )
        .exclude(view.own_name_q("face__"))
        .order_by()
    )


def no_shared_name_q(user: User, view: SuggestionView, through: str = "") -> Q:
    live = live_suggestions(user, view)
    if live.query.is_empty():
        return Q()
    return ~Q(**{f"{through}pk__in": live.values("face")})


def suggested_face_ids(
    user: User, source_id: int, view: SuggestionView, among: list[int] | None = None
) -> list[int]:
    live = live_suggestions(user, view).filter(source_person=source_id)
    if among is not None:
        live = live.filter(face__in=Face.objects.owned_by(user).filter(pk__in=among))
    return sorted(live.values_list("face_id", flat=True))
