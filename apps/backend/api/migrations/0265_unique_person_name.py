"""One person per owner, kind and name.

``get_or_create_person`` (a face label, a drawn face, the face regions a scan
reads, the clustering's "Unknown NNN") looks a person up by name, kind and owner
and creates one when there is none. Nothing backed that lookup, so two callers at
once could both miss and both create, and every later lookup of the name then
failed with MultipleObjectsReturned. A rename could also give a person the name of
another. The constraint backs both, per user: two users may each have an "Anna".

The people a race already made merge first, as Merge into does. The kept
person is the one shared with someone, then the one with the most faces labelled
as it, then the lowest id. It keeps its own name, cover, birth date, shares,
share decisions and sharing switches, and takes a cover or a birth date from the
others only when it has none. From the others it takes their faces (labelled,
and the cluster and classifier suggestions), their clusters and groups, and the
"not this person" of their faces; a face labelled as the kept person drops its
"not this person" of it. Their shares and share decisions go with them, as in
Merge into: sharing the kept person with more users would show those users
photos, places and people its owner never shared with them. The kept person's
face count is recomputed, and each merged person gets a tombstone for the sync
clients. A person without an owner is left as it is.
"""

from django.db import migrations, models
from django.db.models import Count, Exists, OuterRef

def _move_rejections(Face, keep_id, drop_ids):
    rejection = Face._meta.get_field("rejected_persons").remote_field.through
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


def _move_groups(Person, keep_id, drop_ids):
    field = Person._meta.get_field("groups")
    through = field.remote_field.through
    own = field.m2m_field_name() + "_id"
    group = field.m2m_reverse_field_name() + "_id"
    taken = set(
        through.objects.filter(**{own: keep_id}).values_list(group, flat=True)
    )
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
        cover = next(
            (p for p in others if p.cover_face_id or p.cover_photo_id), None
        )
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


def _face_count(Face, person):
    return Face.objects.filter(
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
    Person = apps.get_model("api", "Person")
    Face = apps.get_model("api", "Face")
    Cluster = apps.get_model("api", "Cluster")
    PersonShare = apps.get_model("api", "PersonShare")
    DeletionLog = apps.get_model("api", "DeletionLog")

    groups = list(
        Person.objects.filter(cluster_owner__isnull=False)
        .values("cluster_owner_id", "kind", "name")
        .annotate(n=Count("id"))
        .filter(n__gt=1)
        .order_by("cluster_owner_id", "kind", "name")
    )
    for group in groups:
        people = list(
            Person.objects.filter(
                cluster_owner_id=group["cluster_owner_id"],
                kind=group["kind"],
                name=group["name"],
            )
            .annotate(
                shared=Exists(PersonShare.objects.filter(person_id=OuterRef("pk"))),
                labelled=Count("faces"),
            )
            .order_by("-shared", "-labelled", "pk")
        )
        keep, others = people[0], people[1:]
        drop_ids = [p.pk for p in others]

        Face.objects.filter(person_id__in=drop_ids).update(person_id=keep.pk)
        Face.objects.filter(cluster_person_id__in=drop_ids).update(
            cluster_person_id=keep.pk
        )
        Face.objects.filter(classification_person_id__in=drop_ids).update(
            classification_person_id=keep.pk
        )
        Cluster.objects.filter(person_id__in=drop_ids).update(person_id=keep.pk)
        _move_rejections(Face, keep.pk, drop_ids)
        _move_groups(Person, keep.pk, drop_ids)

        fields = _take_missing_values(keep, others)
        Person.objects.filter(pk__in=drop_ids).delete()
        keep.face_count = _face_count(Face, keep)
        keep.save(update_fields=[*fields, "face_count", "last_modified"])
        DeletionLog.objects.bulk_create(
            DeletionLog(
                entity="person", entity_id=str(pk), owner_id=keep.cluster_owner_id
            )
            for pk in drop_ids
        )


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0263_one_photo_per_main_file"),
    ]

    operations = [
        migrations.RunPython(merge_duplicate_people, migrations.RunPython.noop),
        migrations.AddConstraint(
            model_name="person",
            constraint=models.UniqueConstraint(
                condition=models.Q(cluster_owner__isnull=False),
                fields=("cluster_owner", "kind", "name"),
                name="unique_person_name_per_owner_and_kind",
            ),
        ),
    ]
