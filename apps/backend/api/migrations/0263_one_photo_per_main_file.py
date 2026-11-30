"""One Photo per main file and owner.

Two scan tasks for exact copies of one file (``IMG_1.jpg`` and ``IMG_1 (1).jpg``
in one folder) share one File row, and both could look for a Photo, find none and
each insert one. The scan now looks and inserts under locks on the photo and the
File row, and this constraint backs it. The photos a race already made merge first, like 0159 did
for repeated Nextcloud scans.

The kept photo is the one not in the trash, then the one with a pending move, then
the one with an edit, then the one with the most metadata edits, then the oldest,
then the lowest id. It keeps its own caption, date, location and other values; from
the others it takes the highest rating (queued for write-back when it changes and
the owner writes metadata to files), public if any was public, every relation
(albums, events, tags, things, covers, shares, likes, stacks, duplicate groups,
metadata edit history), a one-to-one row it does not have (edit, caption, OCR text,
public link, a pending move), and their faces, a face at the box of one of its own
being dropped, the labelled one winning. An edit of a dropped photo is dropped when
the kept one has its own. Two pending moves in one group cannot be merged (both move
the same source to different places): the migration then stops and names the
photos, so the previous version can finish the moves first.
Stored counts are recomputed, a stack or duplicate group left with fewer than two
photos is removed, and each dropped photo gets a tombstone for the sync clients.
"""

from django.db import migrations, models, transaction
from django.db.models import Count, Exists, OuterRef

VISIBLE = {"hidden": False, "in_trashcan": False, "removed": False}
WRITE_BACK_MODES = ("MEDIA_FILE", "SIDECAR_FILE")


def _box(face):
    return (
        face.location_top,
        face.location_bottom,
        face.location_left,
        face.location_right,
    )


def _merge_faces(Face, Person, keep_id, merge_ids, touched_people):
    kept = {_box(face): face for face in Face.objects.filter(photo_id=keep_id)}
    for face in Face.objects.filter(photo_id__in=merge_ids).order_by("pk"):
        touched_people.update(
            pid
            for pid in (
                face.person_id,
                face.classification_person_id,
                face.cluster_person_id,
            )
            if pid
        )
        twin = kept.get(_box(face))
        if twin is not None and (twin.person_id or not face.person_id):
            Person.objects.filter(cover_face_id=face.pk).update(cover_face_id=twin.pk)
            continue
        if twin is not None:
            Person.objects.filter(cover_face_id=twin.pk).update(cover_face_id=face.pk)
            twin.delete()
        Face.objects.filter(pk=face.pk).update(photo_id=keep_id)
        kept[_box(face)] = face


def _unique_sets(model, field_name):
    sets = [tuple(names) for names in model._meta.unique_together]
    sets += [
        tuple(constraint.fields)
        for constraint in model._meta.constraints
        if isinstance(constraint, models.UniqueConstraint)
        and constraint.condition is None
        and constraint.fields
    ]
    return [names for names in sets if field_name in names]


def _move_rows(model, field_name, keep_id, merge_ids):
    attname = model._meta.get_field(field_name).attname
    rows = model.objects.filter(**{f"{attname}__in": merge_ids})
    unique_sets = _unique_sets(model, field_name)
    if not unique_sets:
        rows.update(**{attname: keep_id})
        return
    for row in rows.order_by("pk"):
        taken = False
        for names in unique_sets:
            key = {}
            for name in names:
                column = model._meta.get_field(name).attname
                key[column] = keep_id if name == field_name else getattr(row, column)
            taken = taken or model.objects.filter(**key).exists()
        if taken:
            model.objects.filter(pk=row.pk).delete()
        else:
            model.objects.filter(pk=row.pk).update(**{attname: keep_id})


def _photo_links(Photo):
    links = {}
    for field in Photo._meta.many_to_many:
        through = field.remote_field.through
        links[(through._meta.label, field.m2m_field_name())] = through
    for rel in Photo._meta.related_objects:
        if rel.one_to_one or rel.related_model._meta.model_name == "face":
            continue
        if rel.many_to_many:
            name = rel.field.m2m_reverse_field_name()
            links[(rel.through._meta.label, name)] = rel.through
        else:
            links[(rel.related_model._meta.label, rel.field.name)] = rel.related_model
    return [(model, name) for (_, name), model in sorted(links.items())]


def _refuse_two_pending_moves(apps, Photo, groups):
    PendingMove = apps.get_model("api", "PendingMove")
    moving = set(PendingMove.objects.values_list("photo_id", flat=True))
    if not moving:
        return
    clashes = []
    for group in groups:
        ids = Photo.objects.filter(
            owner_id=group["owner_id"], main_file_id=group["main_file_id"]
        ).values_list("pk", flat=True)
        pending = sorted(str(pk) for pk in ids if pk in moving)
        if len(pending) > 1:
            clashes.append(", ".join(pending))
    if clashes:
        raise RuntimeError(
            "0263_one_photo_per_main_file merges the photos that share a main"
            " file, but more than one photo of a group has a move a kill cut"
            " short, and their moves cannot be merged: "
            + "; ".join(clashes)
            + ". Start the previous LibrePhotos version once, so its move sweep"
            " finishes those moves, then upgrade again."
        )


def _move_one_to_one_rows(Photo, keep_id, merge_ids):
    for rel in Photo._meta.related_objects:
        if not rel.one_to_one:
            continue
        rows = rel.related_model.objects
        attname = rel.field.attname
        if rows.filter(**{attname: keep_id}).exists():
            continue
        first = rows.filter(**{f"{attname}__in": merge_ids}).order_by("pk").first()
        if first is not None:
            rows.filter(pk=first.pk).update(**{attname: keep_id})


def _related_ids(through, photo_field, other_field, photo_ids):
    return set(
        through.objects.filter(**{photo_field + "_id__in": photo_ids}).values_list(
            other_field + "_id", flat=True
        )
    )


def _refresh_counts(apps, tag_ids, thing_ids, person_ids, stack_ids, duplicate_ids):
    Tag = apps.get_model("api", "Tag")
    AlbumThing = apps.get_model("api", "AlbumThing")
    Person = apps.get_model("api", "Person")
    PhotoStack = apps.get_model("api", "PhotoStack")
    Duplicate = apps.get_model("api", "Duplicate")
    Photo = apps.get_model("api", "Photo")
    Face = apps.get_model("api", "Face")

    for tag in Tag.objects.filter(pk__in=tag_ids):
        tag.photo_count = Photo.objects.filter(tags=tag, **VISIBLE).count()
        tag.save(update_fields=["photo_count", "last_modified"])
    for album in AlbumThing.objects.filter(pk__in=thing_ids):
        album.photo_count = Photo.objects.filter(albumthing=album, **VISIBLE).count()
        album.save(update_fields=["photo_count", "last_modified"])
    for person in Person.objects.filter(pk__in=person_ids):
        if person.cluster_owner_id is None:
            continue
        person.face_count = Face.objects.filter(
            person=person,
            deleted=False,
            photo__hidden=False,
            photo__in_trashcan=False,
            photo__removed=False,
            photo__thumbnail__aspect_ratio__isnull=False,
            photo__owner_id=person.cluster_owner_id,
        ).count()
        person.save(update_fields=["face_count", "last_modified"])
    for model, ids in ((PhotoStack, stack_ids), (Duplicate, duplicate_ids)):
        model.objects.filter(pk__in=ids).annotate(n=Count("photos")).filter(
            n__lt=2
        ).delete()


def merge_photos_sharing_a_main_file(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute("SET CONSTRAINTS ALL IMMEDIATE")
    Photo = apps.get_model("api", "Photo")
    PhotoEdit = apps.get_model("api", "PhotoEdit")
    PendingMove = apps.get_model("api", "PendingMove")
    Face = apps.get_model("api", "Face")
    Person = apps.get_model("api", "Person")
    DeletionLog = apps.get_model("api", "DeletionLog")

    groups = list(
        Photo.objects.filter(main_file__isnull=False)
        .values("owner_id", "main_file_id")
        .annotate(n=Count("id"))
        .filter(n__gt=1)
        .order_by("owner_id", "main_file_id")
    )
    if not groups:
        return

    m2m = {f.name: f for f in Photo._meta.many_to_many}
    reverse_m2m = {
        f"{rel.related_model._meta.model_name}.{rel.field.name}": rel
        for rel in Photo._meta.related_objects
        if rel.many_to_many
    }
    _refuse_two_pending_moves(apps, Photo, groups)
    links = _photo_links(Photo)
    User = apps.get_model("api", "User")
    owners_mode = dict(
        User.objects.filter(pk__in={group["owner_id"] for group in groups}).values_list(
            "pk", "save_metadata_to_disk"
        )
    )

    def ids_of(rel, photo_ids):
        return _related_ids(
            rel.through,
            rel.field.m2m_reverse_field_name(),
            rel.field.m2m_field_name(),
            photo_ids,
        )

    def own_ids_of(name, photo_ids):
        field = m2m[name]
        return _related_ids(
            field.remote_field.through,
            field.m2m_field_name(),
            field.m2m_reverse_field_name(),
            photo_ids,
        )

    edited = PhotoEdit.objects.filter(photo_id=OuterRef("pk"))
    moving = PendingMove.objects.filter(photo_id=OuterRef("pk"))
    for group in groups:
        photos = list(
            Photo.objects.filter(
                owner_id=group["owner_id"], main_file_id=group["main_file_id"]
            )
            .annotate(
                edits=Count("metadata_edits"),
                has_edit=Exists(edited),
                has_move=Exists(moving),
            )
            .order_by(
                "in_trashcan", "-has_move", "-has_edit", "-edits", "added_on", "pk"
            )
        )
        if len(photos) < 2:
            continue
        keep, rest = photos[0], photos[1:]
        merge_ids = [p.pk for p in rest]
        group_ids = [keep.pk, *merge_ids]

        with transaction.atomic():
            tag_ids = ids_of(reverse_m2m["tag.photos"], group_ids)
            thing_ids = ids_of(reverse_m2m["albumthing.photos"], group_ids)
            stack_ids = own_ids_of("stacks", group_ids)
            duplicate_ids = own_ids_of("duplicates", group_ids)
            viewers = {
                pk: set(own_ids_of("shared_to", [pk])) | {group["owner_id"]}
                for pk in merge_ids
            }
            person_ids = set(
                Face.objects.filter(photo_id__in=group_ids)
                .exclude(person_id=None)
                .values_list("person_id", flat=True)
            )

            _merge_faces(Face, Person, keep.pk, merge_ids, person_ids)
            for model, field_name in links:
                _move_rows(model, field_name, keep.pk, merge_ids)
            _move_one_to_one_rows(Photo, keep.pk, merge_ids)

            rating = max(p.rating for p in photos)
            fields = ["rating", "public", "last_modified"]
            if rating != keep.rating:
                keep.rating_edits += 1
                keep.rating_write_failures = 0
                fields += ["rating_edits", "rating_write_failures"]
                if owners_mode.get(group["owner_id"]) not in WRITE_BACK_MODES:
                    keep.rating_edits_written = keep.rating_edits
                    fields.append("rating_edits_written")
            keep.rating = rating
            keep.public = any(p.public for p in photos)
            keep.save(update_fields=fields)

            Photo.objects.filter(pk__in=merge_ids).delete()
            DeletionLog.objects.bulk_create(
                DeletionLog(entity="photo", entity_id=str(pk), owner_id=owner_id)
                for pk, owners in viewers.items()
                for owner_id in sorted(owners)
            )
            _refresh_counts(
                apps, tag_ids, thing_ids, person_ids, stack_ids, duplicate_ids
            )


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0262_pending_move"),
    ]

    operations = [
        migrations.RunPython(
            merge_photos_sharing_a_main_file, migrations.RunPython.noop
        ),
        migrations.AddConstraint(
            model_name="photo",
            constraint=models.UniqueConstraint(
                condition=models.Q(main_file__isnull=False),
                fields=("owner", "main_file"),
                name="one_photo_per_main_file",
            ),
        ),
    ]
