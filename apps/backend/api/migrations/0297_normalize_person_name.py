"""One person per owner, kind and normalized name (#3228).

``0265_unique_person_name`` backed ``get_or_create_person`` and renames with an
exact unique constraint on ``(cluster_owner, kind, name)``. That still allowed
``"Anna"``, ``"anna"``, ``"Anna "`` and NFD/NFC variants to exist side by side
for the same user and kind.

This migration:
1. drops the exact constraint,
2. merges existing case/whitespace/NFC duplicates the same way 0265 merged
   exact duplicates (shared person first, then most labelled faces, then lowest
   id; faces, clusters, groups and rejections move; missing cover/birth date are
   copied; shares stay on the kept person; face_count is recomputed; merged
   people get DeletionLog tombstones; ownerless rows stay untouched),
3. adds a functional unique constraint on
   ``(cluster_owner, kind, Lower(Trim("name")))`` where ``cluster_owner`` is not
   null.
"""

import unicodedata
from collections import defaultdict

import django.db.models.functions.text
from django.db import migrations, models
from django.db.models import Count, Exists, OuterRef


def _clean_name(name):
    return unicodedata.normalize("NFC", name).strip()


def _normalize_name(name):
    return _clean_name(name).casefold()


def _move_rejections(face_model, keep_id, drop_ids):
    rejection = face_model._meta.get_field("rejected_persons").remote_field.through
    taken = set(
        rejection.objects.filter(person_id=keep_id).values_list("face_id", flat=True)
    )
    for row in rejection.objects.filter(person_id__in=drop_ids).order_by("pk"):
        if row.face_id in taken:
            rejection.objects.filter(pk=row.pk).delete()
        else:
            rejection.objects.filter(pk=row.pk).update(person_id=keep_id)
            taken.add(row.face_id)
    rejection.objects.filter(person_id=keep_id, face__person_id=keep_id).delete()


def _move_groups(person_model, keep_id, drop_ids):
    field = person_model._meta.get_field("groups")
    through = field.remote_field.through
    own = field.m2m_field_name() + "_id"
    group = field.m2m_reverse_field_name() + "_id"
    taken = set(through.objects.filter(**{own: keep_id}).values_list(group, flat=True))
    for row in through.objects.filter(**{f"{own}__in": drop_ids}).order_by("pk"):
        group_id = getattr(row, group)
        if group_id in taken:
            through.objects.filter(pk=row.pk).delete()
        else:
            through.objects.filter(pk=row.pk).update(**{own: keep_id})
            taken.add(group_id)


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


def merge_duplicate_people(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SET CONSTRAINTS ALL IMMEDIATE")
    person_model = apps.get_model("api", "Person")
    face_model = apps.get_model("api", "Face")
    cluster_model = apps.get_model("api", "Cluster")
    person_share_model = apps.get_model("api", "PersonShare")
    deletion_log_model = apps.get_model("api", "DeletionLog")

    buckets = defaultdict(list)
    for pk, owner_id, kind, name in (
        person_model.objects.filter(cluster_owner__isnull=False)
        .order_by("pk")
        .values_list("pk", "cluster_owner_id", "kind", "name")
    ):
        buckets[(owner_id, kind, _normalize_name(name))].append(pk)

    duplicate_groups = sorted(
        (key, pks) for key, pks in buckets.items() if len(pks) > 1
    )
    for _key, pks in duplicate_groups:
        people = list(
            person_model.objects.filter(pk__in=pks)
            .annotate(
                shared=Exists(
                    person_share_model.objects.filter(person_id=OuterRef("pk"))
                ),
                labelled=Count("faces"),
            )
            .order_by("-shared", "-labelled", "pk")
        )
        keep, others = people[0], people[1:]
        drop_ids = [p.pk for p in others]

        face_model.objects.filter(person_id__in=drop_ids).update(person_id=keep.pk)
        face_model.objects.filter(cluster_person_id__in=drop_ids).update(
            cluster_person_id=keep.pk
        )
        face_model.objects.filter(classification_person_id__in=drop_ids).update(
            classification_person_id=keep.pk
        )
        cluster_model.objects.filter(person_id__in=drop_ids).update(person_id=keep.pk)
        _move_rejections(face_model, keep.pk, drop_ids)
        _move_groups(person_model, keep.pk, drop_ids)

        fields = _take_missing_values(keep, others)
        cleaned = _clean_name(keep.name)
        if keep.name != cleaned:
            keep.name = cleaned
            fields.append("name")
        person_model.objects.filter(pk__in=drop_ids).delete()
        keep.face_count = _face_count(face_model, keep)
        keep.save(update_fields=[*fields, "face_count", "last_modified"])
        deletion_log_model.objects.bulk_create(
            deletion_log_model(
                entity="person", entity_id=str(pk), owner_id=keep.cluster_owner_id
            )
            for pk in drop_ids
        )


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0296_tag_parent"),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name="person",
            name="unique_person_name_per_owner_and_kind",
        ),
        migrations.RunPython(merge_duplicate_people, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name="person",
            constraint=models.UniqueConstraint(
                models.F("cluster_owner"),
                models.F("kind"),
                django.db.models.functions.text.Lower(
                    django.db.models.functions.text.Trim("name")
                ),
                condition=models.Q(cluster_owner__isnull=False),
                name="unique_person_name_per_owner_and_kind",
            ),
        ),
    ]
