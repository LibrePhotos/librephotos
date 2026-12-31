"""One person per owner, kind and normalized name (#3228).

``Person.name_key`` holds the normalized name (NFC, trimmed, casefolded) that the
unique constraint compares, so PostgreSQL and SQLite agree on it. The people whose
names normalize to the same key merge first. The rules and the reasons are in
``apps/docs/docs/development/contribution/backend/people.md``, "Migration 0297".
"""

import unicodedata
from collections import defaultdict

from django.db import migrations, models
from django.db.models import Count, Exists, OuterRef, Q

MAX_NAME_LENGTH = 128
BATCH_SIZE = 500


def _clean_name(name):
    return unicodedata.normalize("NFC", name).strip()


def _name_key(name):
    return unicodedata.normalize("NFC", _clean_name(name).casefold())


def _move_unique(model, person_field, other_field, keep_id, drop_ids):
    rows = model.objects.order_by("pk")
    taken = set(
        rows.filter(**{person_field: keep_id}).values_list(other_field, flat=True)
    )
    for row in rows.filter(**{f"{person_field}__in": drop_ids}):
        other = getattr(row, other_field)
        if other in taken:
            model.objects.filter(pk=row.pk).delete()
        else:
            model.objects.filter(pk=row.pk).update(**{person_field: keep_id})
            taken.add(other)


def _move_rejections(face_model, keep_id, drop_ids):
    rejection = face_model._meta.get_field("rejected_persons").remote_field.through
    _move_unique(rejection, "person_id", "face_id", keep_id, drop_ids)
    refused = rejection.objects.filter(person_id=keep_id)
    refused.filter(face__person_id=keep_id).delete()
    for field in ("cluster_person_id", "classification_person_id"):
        face_model.objects.filter(
            **{field: keep_id}, pk__in=refused.values("face_id")
        ).update(**{field: None})


def _move_shared_names(apps, keep_id, drop_ids):
    suggestion = apps.get_model("api", "NameSuggestion").objects
    rejection = apps.get_model("api", "NameRejection")
    acceptance = apps.get_model("api", "NameAcceptance").objects
    acceptance.filter(source_person_id__in=drop_ids).update(source_person_id=keep_id)
    acceptance.filter(person_id__in=drop_ids).update(person_id=keep_id)
    _move_unique(rejection, "source_person_id", "face_id", keep_id, drop_ids)
    suggestion.filter(source_person_id__in=drop_ids).update(source_person_id=keep_id)
    refused = rejection.objects.filter(source_person_id=keep_id)
    suggestion.filter(
        source_person_id=keep_id, face_id__in=refused.values("face_id")
    ).delete()


def _move_different_people(different_model, keep_id, drop_ids):
    pairs = different_model.objects.order_by("pk")
    for row in pairs.filter(Q(person_id__in=drop_ids) | Q(other_id__in=drop_ids)):
        low, high = sorted(
            keep_id if pk in drop_ids else pk for pk in (row.person_id, row.other_id)
        )
        known = different_model.objects.filter(person_id=low, other_id=high).exists()
        if known or low == high:
            different_model.objects.filter(pk=row.pk).delete()
        else:
            different_model.objects.filter(pk=row.pk).update(
                person_id=low, other_id=high
            )


def _shows_no_more(keep, person):
    return keep.share_location <= person.share_location and (
        keep.share_other_people <= person.share_other_people
    )


def _merge_share_decisions(apps, keep, others):
    shares = apps.get_model("api", "PersonShare").objects
    decision_model = apps.get_model("api", "PersonSharePhoto")
    faces = apps.get_model("api", "Face").objects.filter(deleted=False)

    def recipients(person):
        return set(
            shares.filter(person_id=person.pk).values_list("recipient_id", flat=True)
        )

    def labelled(person):
        return set(faces.filter(person_id=person.pk).values_list("photo_id", flat=True))

    def approved(person):
        return decision_model.objects.filter(person_id=person.pk, status="approved")

    kept_recipients = recipients(keep)
    arriving, seen = set(), set()
    for person in others:
        photos = labelled(person)
        arriving |= photos
        if kept_recipients <= recipients(person) and _shows_no_more(keep, person):
            seen |= photos & set(approved(person).values_list("photo_id", flat=True))
    unseen = arriving - seen - labelled(keep)
    for person in [keep, *others]:
        for decision in approved(person):
            if decision.photo_id in unseen or (
                person is not keep and decision.photo_id not in seen
            ):
                decision_model.objects.filter(pk=decision.pk).delete()
    _move_unique(
        decision_model, "person_id", "photo_id", keep.pk, [p.pk for p in others]
    )


def _take_missing_values(keep, others):
    fields = []
    if keep.cover_face_id is None and keep.cover_photo_id is None:
        cover = next((p for p in others if p.cover_face_id or p.cover_photo_id), None)
        if cover is not None:
            keep.cover_face_id = cover.cover_face_id
            keep.cover_photo_id = cover.cover_photo_id
            fields += ["cover_face", "cover_photo"]
    if keep.birth_date is None:
        born = next((p for p in others if p.birth_date is not None), None)
        if born is not None:
            keep.birth_date = born.birth_date
            fields.append("birth_date")
    if keep.hidden and not all(p.hidden for p in others):
        keep.hidden = False
        fields.append("hidden")
    return fields


def _face_count(face_model, person):
    return face_model.objects.filter(
        person_id=person.pk,
        deleted=False,
        photo__hidden=False,
        photo__in_trashcan=False,
        photo__removed=False,
        photo__thumbnail__aspect_ratio__isnull=False,
        photo__owner_id=person.cluster_owner_id,
    ).count()


def _merge(apps, keep, others):
    if not others:
        return
    person_model = apps.get_model("api", "Person")
    face_model = apps.get_model("api", "Face")
    groups = person_model._meta.get_field("groups").remote_field.through
    deletion_log = apps.get_model("api", "DeletionLog")
    drop_ids = [p.pk for p in others]

    _merge_share_decisions(apps, keep, others)
    for field in ("person_id", "cluster_person_id", "classification_person_id"):
        face_model.objects.filter(**{f"{field}__in": drop_ids}).update(
            **{field: keep.pk}
        )
    apps.get_model("api", "Cluster").objects.filter(person_id__in=drop_ids).update(
        person_id=keep.pk
    )
    _move_rejections(face_model, keep.pk, drop_ids)
    _move_unique(groups, "person_id", "persongroup_id", keep.pk, drop_ids)
    _move_shared_names(apps, keep.pk, drop_ids)
    _move_different_people(
        apps.get_model("api", "DifferentPeople"), keep.pk, drop_ids
    )

    fields = _take_missing_values(keep, others)
    cleaned = _clean_name(keep.name)
    if keep.name != cleaned and len(cleaned) <= MAX_NAME_LENGTH:
        keep.name = cleaned
        fields.append("name")
    person_model.objects.filter(pk__in=drop_ids).delete()
    keep.face_count = _face_count(face_model, keep)
    keep.save(update_fields=[*fields, "face_count", "last_modified"])
    deletion_log.objects.bulk_create(
        deletion_log(
            entity="person", entity_id=str(pk), owner_id=keep.cluster_owner_id
        )
        for pk in drop_ids
    )


def _marked_different(different_model, person_ids):
    pairs = different_model.objects.filter(
        person_id__in=person_ids, other_id__in=person_ids
    )
    return {frozenset(pair) for pair in pairs.values_list("person_id", "other_id")}


def _split_by_marks(people, marked):
    merges = []
    for person in people:
        for merge in merges:
            if not any(frozenset((person.pk, p.pk)) in marked for p in merge):
                merge.append(person)
                break
        else:
            merges.append([person])
    return merges


def _free_name(name, taken_keys):
    number = 2
    while True:
        suffix = f" ({number})"
        free = _clean_name(name)[: MAX_NAME_LENGTH - len(suffix)] + suffix
        if _name_key(free) not in taken_keys:
            return free
        number += 1


def merge_duplicate_people(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SET CONSTRAINTS ALL IMMEDIATE")
    person_model = apps.get_model("api", "Person")
    different_model = apps.get_model("api", "DifferentPeople")
    shares = apps.get_model("api", "PersonShare").objects

    people_of = defaultdict(lambda: defaultdict(list))
    for pk, owner_id, kind, name in (
        person_model.objects.filter(cluster_owner__isnull=False)
        .order_by("pk")
        .values_list("pk", "cluster_owner_id", "kind", "name")
    ):
        people_of[owner_id, kind][_name_key(name)].append(pk)

    for by_key in people_of.values():
        taken_keys = set(by_key)
        for key, person_ids in by_key.items():
            if not key or len(person_ids) < 2:
                continue
            people = (
                person_model.objects.filter(pk__in=person_ids)
                .annotate(
                    shared=Exists(shares.filter(person_id=OuterRef("pk"))),
                    labelled=Count("faces"),
                )
                .order_by("-shared", "-labelled", "pk")
            )
            marked = _marked_different(different_model, person_ids)
            merges = _split_by_marks(people, marked)
            for keep, *others in merges:
                _merge(apps, keep, others)
            for keep, *_others in merges[1:]:
                keep.name = _free_name(keep.name, taken_keys)
                taken_keys.add(_name_key(keep.name))
                keep.save(update_fields=["name", "last_modified"])


def fill_name_keys(apps, schema_editor):
    people = apps.get_model("api", "Person").objects
    last_pk = 0
    while batch := list(
        people.filter(pk__gt=last_pk).order_by("pk").only("pk", "name")[:BATCH_SIZE]
    ):
        for person in batch:
            person.name_key = _name_key(person.name)
        people.bulk_update(batch, ["name_key"])
        last_pk = batch[-1].pk


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0296_tag_parent"),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name="person",
            name="unique_person_name_per_owner_and_kind",
        ),
        migrations.AddField(
            model_name="person",
            name="name_key",
            field=models.CharField(
                db_default="", default="", editable=False, max_length=384
            ),
        ),
        migrations.RunPython(merge_duplicate_people, migrations.RunPython.noop),
        migrations.RunPython(fill_name_keys, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name="person",
            constraint=models.UniqueConstraint(
                condition=models.Q(
                    ("cluster_owner__isnull", False),
                    models.Q(("name_key", ""), _negated=True),
                ),
                fields=("cluster_owner", "kind", "name_key"),
                name="unique_person_name_per_owner_and_kind",
            ),
        ),
    ]
