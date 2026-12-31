"""Merging two people into one (#2206).

The same person can end up under two names: a typo, a nickname, two clusters
labelled separately. A merge moves everything of one person (the source) to
the other (the target) and deletes the source; the target keeps its name and
cover. The target joins every group the source was in.
"""

from dataclasses import dataclass

from django.db import transaction

from api.faces.accepted_names import move_shared_name
from api.faces.labels import PersonGoneError, index_missing_photos, relabel_faces
from api.faces.name_matching import recipients_involving, request_name_matching
from api.faces.people import lock_faces_of
from api.models.cluster import Cluster
from api.models.different_people import different_partners, move_different_people
from api.models.face import Face
from api.models.person import Person, recount_people
from api.models.user import User

MERGE_ATTEMPTS = 3


class MergeRaceError(Exception):
    pass


class _PartnersChangedError(Exception):
    pass


@dataclass(frozen=True)
class MergeResult:
    """What ``merge_people`` moved."""

    moved: int
    photo_count: int
    write_queued: bool


def merge_people(user: User, source: Person, target: Person) -> MergeResult:
    """Move every face of ``source`` to ``target``, then delete ``source``.

    Only ``user``'s own faces and clusters move. A face of the source on
    another user's photo loses its person when the source is deleted
    (``on_delete=SET_NULL``), as it would on a plain delete. The face tag
    write-back is queued: a merge moves all of a person's photos at once.
    """
    if source.pk == target.pk:
        raise ValueError("A person cannot be merged into themselves")
    for _ in range(MERGE_ATTEMPTS):
        try:
            return _merge_once(user, source, target)
        except _PartnersChangedError:
            continue
    raise MergeRaceError


def _merge_once(user: User, source: Person, target: Person) -> MergeResult:
    with transaction.atomic():
        request_name_matching(recipients_involving(user))
        partners = _lock_merged_people(user, source, target)
        lock_faces_of([source.pk])
        result = relabel_faces(
            user,
            Face.objects.owned_by(user).filter(person=source),
            target,
            queue_write=True,
            merging=True,
        )
        Person.objects.filter(pk=source.pk).lock_for_delete()
        lock_faces_of([source.pk])
        late = relabel_faces(
            user,
            Face.objects.owned_by(user).filter(person=source),
            target,
            queue_write=True,
            merging=True,
        )
        _move_suggestions(user, source, target)
        move_rejections(user, source, target)
        move_shared_name(source, target)
        move_different_people(user, target, partners)
        recount_people([target.pk])
        Cluster.objects.owned_by(user).filter(person=source).update(person=target)
        # The merged person's groups too (#1126): both are the user's people,
        # so the groups are the user's.
        target.groups.add(*source.groups.all())
        # The sync tombstone is written by the pre_delete receiver.
        source.delete()
    photos = {photo.pk: photo for photo in [*result.photos, *late.photos]}
    index_missing_photos(list(photos.values()))
    return MergeResult(
        moved=len(result.faces) + len(late.faces),
        photo_count=len(photos),
        write_queued=result.write_queued or late.write_queued,
    )


def _lock_merged_people(user: User, source: Person, target: Person) -> set[int]:
    partners = different_partners(user, source)
    locked = Person.objects.filter(
        pk__in=[source.pk, target.pk, *partners]
    ).lock_for_update()
    if not {source.pk, target.pk} <= locked:
        raise PersonGoneError
    current = different_partners(user, source)
    if not current <= locked:
        raise _PartnersChangedError
    return current


def _move_suggestions(user: User, source: Person, target: Person) -> None:
    faces = Face.objects.owned_by(user)
    by_both = faces.filter(cluster_person=source, classification_person=source)
    by_both.update(cluster_person=target, classification_person=target)
    faces.filter(cluster_person=source).update(cluster_person=target)
    faces.filter(classification_person=source).update(classification_person=target)


def move_rejections(user: User, source: Person, target: Person) -> None:
    """Reject ``target`` for every face of the user's rejected for ``source``.

    "Not Anna" still holds once Anna is merged into Anna B (#2747). The
    source's own rows go with it when it is deleted. A face labelled as the
    target keeps its label and gets no rejection of it.
    """
    rejection = Face.rejected_persons.through
    face_ids = (
        rejection.objects.filter(Face.objects.owner_q(user, through="face__"))
        .filter(person=source)
        .exclude(face__person=target)
        .values_list("face_id", flat=True)
    )
    rejection.objects.bulk_create(
        [rejection(face_id=face_id, person_id=target.pk) for face_id in face_ids],
        ignore_conflicts=True,
    )
