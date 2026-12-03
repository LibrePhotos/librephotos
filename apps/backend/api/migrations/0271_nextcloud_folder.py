import os
from collections import Counter, defaultdict
from functools import reduce
from operator import or_

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models
from django.db.models import Exists, Min, OuterRef, Q
from django.db.models.functions import Substr

from api.photos.paths import folder_path_q, is_valid_path, nextcloud_media_root

MD5_HEX_LENGTH = 32


def _same_folder(one, other):
    if one == other:
        return True
    if one.casefold() != other.casefold():
        return False
    root = nextcloud_media_root()
    try:
        return os.path.samefile(os.path.join(root, one), os.path.join(root, other))
    except OSError:
        return os.path.normcase(one) == os.path.normcase(other)


class _Folders:
    def __init__(self, apps):
        self.File, self.FileCopy, self.Photo = (
            apps.get_model("api", name) for name in ("File", "FileCopy", "Photo")
        )
        self.indexed = defaultdict(Counter)
        root = nextcloud_media_root()
        below = folder_path_q("path", root)
        for model, file_hash in ((self.File, "pk"), (self.FileCopy, "file_id")):
            rows = model.objects.filter(below).values_list("path", file_hash)
            for path, value in rows.iterator():
                name = os.path.relpath(path, root).split(os.sep)[0]
                self.indexed[name][value[MD5_HEX_LENGTH:]] += 1

    def spellings(self, name):
        return [spelled for spelled in self.indexed if _same_folder(spelled, name)]

    def indexed_by(self, name):
        return sum((self.indexed[s] for s in self.spellings(name)), Counter())

    def _rows(self, model, name):
        root = nextcloud_media_root()
        below = (
            folder_path_q("path", os.path.join(root, spelled))
            for spelled in self.spellings(name)
        )
        return model.objects.filter(reduce(or_, below))

    def _rows_by(self, model, file_hash, name, user_id):
        by = Substr(file_hash, MD5_HEX_LENGTH + 1)
        return self._rows(model, name).annotate(by=by).filter(by=user_id)

    def _photos_of(self, files):
        return self.Photo.objects.filter(Q(main_file__in=files) | Q(files__in=files))

    def holders(self, name):
        files = self._rows(self.File, name).values("pk")
        copied = self._rows(self.FileCopy, name).values("file_id")
        return {
            str(owner_id)
            for rows in (files, copied)
            for owner_id in self._photos_of(rows).values_list("owner_id", flat=True)
        }

    def used_before(self, name, user_id, moment):
        files = self._rows(self.File, name).values("pk")
        copied = self._rows_by(self.FileCopy, "file_id", name, user_id)
        of_the_folder = Q(main_file__in=files) | Q(
            main_file__in=copied.values("file_id")
        )
        return self.Photo.objects.filter(of_the_folder, added_on__lt=moment).exists()

    def only_ever_used_by(self, user_id):
        return all(
            set(by) == {user_id} and self.holders(name) <= {user_id}
            for name, by in self.indexed.items()
        )

    def first_used(self, name, user_id):
        files = self._rows_by(self.File, "hash", name, user_id).values("pk")
        photos = self._photos_of(files).filter(owner_id=user_id)
        return photos.aggregate(first=Min("added_on"))["first"]

    def imported_after(self, name, user_id, moment):
        photos = self.Photo.objects.filter(owner_id=user_id, added_on__gt=moment)
        for model, file_hash, pk in (
            (self.File, "hash", "pk"),
            (self.FileCopy, "file_id", "file_id"),
        ):
            rows = self._rows_by(model, file_hash, name, user_id)
            others = rows.exclude(
                Exists(photos.filter(main_file=OuterRef(pk)))
            ).exclude(Exists(photos.filter(files=OuterRef(pk))))
            if others.exists():
                return False
        return True


class _Accounts:
    def __init__(self, apps):
        User = apps.get_model("api", "User")
        self.users = list(User.objects.exclude(username="deleted").order_by("pk"))
        self.roots = {
            str(user.pk): [user.scan_directory, user.upload_directory]
            for user in self.users
        }
        for folder in apps.get_model("api", "LibraryFolder").objects.all():
            if str(folder.owner_id) in self.roots:
                self.roots[str(folder.owner_id)].append(folder.path)
        self.connected = {
            str(user.pk)
            for user in self.users
            if user.nextcloud_server_address or user.nextcloud_username
        }

    def scans(self, user_id, name):
        path = os.path.join(nextcloud_media_root(), name)
        return any(is_valid_path(path, r) for r in self.roots.get(user_id, []) if r)


def _only_theirs(folders, accounts, user, name):
    user_id = str(user.pk)
    if folders.used_before(name, user_id, user.date_joined):
        return False
    others = set(folders.indexed_by(name)) - {user_id}
    if not others:
        return True
    if others & accounts.connected:
        return False
    if not all(accounts.scans(other, name) for other in others):
        return False
    first = folders.first_used(name, user_id)
    return first is not None and all(
        folders.imported_after(name, other, first) for other in others
    )


def _read_by_library_scans(folders, accounts, user_id, name):
    others = folders.holders(name) - {user_id}
    return all(accounts.scans(other, name) for other in others)


def _used_by_nobody_else(folders, accounts, user):
    others = accounts.connected - {str(user.pk)}
    return not others and folders.only_ever_used_by(str(user.pk))


def _named_after_another(accounts, user, name):
    others = (other.username for other in accounts.users if other.pk != user.pk)
    return any(_same_folder(name, username) for username in others)


def folders_in_use(apps):
    folders, accounts = _Folders(apps), _Accounts(apps)
    chosen = {}
    without = []
    for user in accounts.users:
        if str(user.pk) not in folders.indexed_by(user.username):
            without.append(user)
        elif _only_theirs(folders, accounts, user, user.username):
            chosen[user.pk] = user.username
    for user in without:
        if str(user.pk) not in accounts.connected:
            continue
        user_id = str(user.pk)
        alone = _used_by_nobody_else(folders, accounts, user)
        theirs = {
            name: by[user_id]
            for name, by in folders.indexed.items()
            if user_id in by
            and not any(_same_folder(name, taken) for taken in chosen.values())
            and (
                not accounts.scans(user_id, name)
                or (alone and not _named_after_another(accounts, user, name))
            )
            and _only_theirs(folders, accounts, user, name)
            and _read_by_library_scans(folders, accounts, user_id, name)
        }
        if theirs:
            chosen[user.pk] = max(theirs, key=lambda name: (theirs[name], name))
    return chosen


def keep_the_folders_in_use(apps, schema_editor):
    NextcloudFolder = apps.get_model("api", "NextcloudFolder")
    NextcloudFolder.objects.bulk_create(
        NextcloudFolder(user_id=user_id, name=name)
        for user_id, name in folders_in_use(apps).items()
    )


class Migration(migrations.Migration):
    dependencies = [("api", "0270_thumbnail_unrendered_turn")]

    operations = [
        migrations.CreateModel(
            name="NextcloudFolder",
            fields=[
                (
                    "id",
                    models.AutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("name", models.CharField(max_length=255, unique=True)),
                (
                    "user",
                    models.OneToOneField(
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="nextcloud_folder",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
        ),
        migrations.RunPython(keep_the_folders_in_use, migrations.RunPython.noop),
    ]
