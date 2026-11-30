import errno
import os
import shutil
import sys
import tempfile
import uuid
from unittest import skipUnless
from unittest.mock import patch

from constance.test import override_config
from django.db import connection
from django.test import TestCase
from rest_framework.test import APIClient

from api.albums import auto_albums
from api.albums.auto_albums import delete_missing_photos
from api.directory_watcher import missing_guard, mount_watch, removed_paths, scan_jobs
from api.directory_watcher.mount_watch import Mount
from api.directory_watcher.scan_jobs import scan_missing_photos
from api.models import AlbumThing, File, LibraryMount, LongRunningJob, Photo, User
from api.photos.files import on_disk
from api.photos.paths import is_valid_path
from api.tests.scanning.test_rescan_selected_photos import recorded_tasks
from api.tests.utils import (
    create_test_album_thing,
    create_test_file,
    create_test_library_folder,
    create_test_library_mount,
    create_test_photo,
    create_test_user,
)

LOCAL_PHOTOS = 5
NAS_PHOTOS = 30
CHECKED_BEFORE_THE_DROP = 10
SHARE_DEVICE = 2
DISK_DEVICE = 1


class Share:
    def __init__(self, path, table):
        self.path = path
        self.away = path + ".away"
        self.table = table
        self.mount = Mount(path, "0:52", "nfs4", "nas:/photos")
        self.table[path] = self.mount

    def drop(self, bind_over_placeholder=False):
        os.rename(self.path, self.away)
        os.mkdir(self.path)
        with open(os.path.join(self.path, "Thumbs.db"), "w") as handle:
            handle.write("")
        if bind_over_placeholder:
            self.table[self.path] = Mount(self.path, "8:1", "ext4", "/dev/sda1")
        else:
            del self.table[self.path]

    def come_back(self):
        shutil.rmtree(self.path)
        os.rename(self.away, self.path)
        self.table[self.path] = self.mount


class LibraryWithAShare(TestCase):
    def setUp(self):
        self.parent = tempfile.mkdtemp(prefix="scan-missing-share-")
        self.addCleanup(shutil.rmtree, self.parent, ignore_errors=True)
        self.root = os.path.join(self.parent, "data")
        self.local = os.path.join(self.root, "local")
        self.nas = os.path.join(self.root, "nas")
        os.makedirs(self.local)
        os.makedirs(self.nas)
        self.table = {}
        self.share = Share(self.nas, self.table)
        table = patch.object(
            mount_watch,
            "read_mount_table",
            side_effect=lambda: list(self.table.values()),
        )
        table.start()
        self.addCleanup(table.stop)
        self.user = create_test_user(scan_directory=self.root)
        self.local_files = [self.add(self.local, n) for n in range(LOCAL_PHOTOS)]
        self.nas_files = [self.add(self.nas, n) for n in range(NAS_PHOTOS)]
        self.job_id = uuid.uuid4()

    def add(self, folder, n):
        return self.add_file(os.path.join(folder, f"{n:02}.jpg"))

    def add_file(self, path):
        file = create_test_file(path, self.user, on_disk=True)
        photo = create_test_photo(owner=self.user, main_file=file)
        photo.files.add(file)
        return file

    def flagged(self, files=None):
        rows = File.objects.filter(missing=True)
        if files is not None:
            rows = rows.filter(pk__in=[file.pk for file in files])
        return rows.count()

    def job(self):
        return LongRunningJob.objects.get(job_id=self.job_id)

    def check_once(self):
        scan_missing_photos(self.user, uuid.uuid4())
        self.user.refresh_from_db()


class ScanMissingWithADroppedShareTest(LibraryWithAShare):
    def test_a_share_below_the_root_that_dropped_flags_nothing(self):
        self.check_once()
        self.share.drop()

        scan_missing_photos(self.user, self.job_id)

        job = self.job()
        self.assertEqual(0, self.flagged())
        self.assertFalse(job.failed)
        self.assertEqual("partial_failure", job.result["status"])
        self.assertIn(
            f"{os.path.normpath(self.nas)} looks unmounted; nothing was marked"
            " missing there",
            job.result["errors"],
        )

    def test_files_gone_next_to_a_dropped_share_are_still_flagged(self):
        self.check_once()
        os.remove(self.local_files[0].path)
        self.share.drop()

        scan_missing_photos(self.user, self.job_id)

        self.assertEqual(1, self.flagged())
        self.assertEqual(1, self.flagged(self.local_files[:1]))

    def test_a_share_dropped_mid_check_flags_nothing(self):
        real_check = scan_jobs._MissingTally.check
        checked = []

        def check(tally, photo):
            checked.append(photo.pk)
            if len(checked) == CHECKED_BEFORE_THE_DROP + 1:
                self.share.drop()
            real_check(tally, photo)

        with patch.object(scan_jobs._MissingTally, "check", check):
            scan_missing_photos(self.user, self.job_id)

        self.assertEqual(0, self.flagged())
        self.assertFalse(self.job().failed)

    def test_a_share_back_before_the_mount_check_flags_nothing(self):
        real_check = scan_jobs._MissingTally.check
        real_leave_out = scan_jobs._MissingTally.leave_out_unmounted
        checked = []

        def check(tally, photo):
            checked.append(photo.pk)
            if len(checked) == CHECKED_BEFORE_THE_DROP + 1:
                self.share.drop()
            real_check(tally, photo)

        def come_back_then_leave_out(tally):
            self.share.come_back()
            real_leave_out(tally)

        with (
            patch.object(scan_jobs._MissingTally, "check", check),
            patch.object(
                scan_jobs._MissingTally, "leave_out_unmounted", come_back_then_leave_out
            ),
        ):
            scan_missing_photos(self.user, self.job_id)

        self.assertEqual(0, self.flagged())

    def test_a_share_dropped_while_the_detach_checks_files_is_left_alone(self):
        for file in [*self.local_files[:2], *self.nas_files[:2]]:
            os.remove(file.path)
        real_missing_files = scan_jobs.missing_files
        in_detach = []

        def missing_files(photo, among=None, unreadable=None):
            gone = real_missing_files(photo, among=among, unreadable=unreadable)
            if among is not None and not in_detach:
                in_detach.append(photo.pk)
                self.share.drop()
            return gone

        with patch.object(scan_jobs, "missing_files", missing_files):
            scan_missing_photos(self.user, self.job_id)

        self.assertEqual(2, self.flagged(self.local_files))
        self.assertEqual(0, self.flagged(self.nas_files))

    def test_a_mounted_share_that_reads_empty_flags_nothing(self):
        os.rename(self.nas, self.share.away)
        os.mkdir(self.nas)

        scan_missing_photos(self.user, self.job_id)

        self.assertEqual(0, self.flagged())
        self.assertIn(
            f"{os.path.normpath(self.nas)} looks unmounted; nothing was marked"
            " missing there",
            self.job().result["errors"],
        )

    def test_a_folder_deleted_on_purpose_is_flagged(self):
        for file in self.local_files:
            os.remove(file.path)
        with open(os.path.join(self.local, "notes.txt"), "w") as handle:
            handle.write("")

        scan_missing_photos(self.user, self.job_id)

        job = self.job()
        self.assertEqual(LOCAL_PHOTOS, self.flagged())
        self.assertFalse(job.failed)
        self.assertFalse((job.result or {}).get("errors"))

    @override_config(SCAN_MISSING_MAX_FRACTION=1.0)
    def test_the_limit_off_flags_a_dropped_share_and_forgets_it(self):
        self.check_once()
        self.share.drop()

        scan_missing_photos(self.user, self.job_id)

        self.assertEqual(NAS_PHOTOS, self.flagged())
        self.assertFalse(LibraryMount.objects.owned_by(self.user).exists())

    def test_remove_missing_works_after_the_limit_was_off_once(self):
        self.check_once()
        self.share.drop()
        with override_config(SCAN_MISSING_MAX_FRACTION=1.0):
            self.check_once()

        delete_missing_photos(self.user, self.job_id)

        self.assertEqual(LOCAL_PHOTOS, Photo.objects.owned_by(self.user).count())
        self.assertFalse(self.job().failed)


class ShareIdentityTest(LibraryWithAShare):
    def test_a_share_bind_mounted_over_a_placeholder_flags_nothing(self):
        self.check_once()
        self.share.drop(bind_over_placeholder=True)

        scan_missing_photos(self.user, self.job_id)

        self.assertEqual(0, self.flagged())
        self.assertIn(
            f"{os.path.normpath(self.nas)} is mounted from 8:1 ext4 /dev/sda1 now",
            self.job().result["errors"][0],
        )
        row = LibraryMount.objects.owned_by(self.user).get()
        self.assertEqual(("0:52", "nfs4"), (row.device, row.fstype))

    def test_an_nfs_remount_with_its_files_there_is_learned_again(self):
        self.check_once()
        os.remove(self.nas_files[0].path)
        self.table[self.nas] = Mount(self.nas, "0:61", "nfs4", "nas:/photos")

        scan_missing_photos(self.user, self.job_id)

        self.assertEqual(1, self.flagged(self.nas_files))
        row = LibraryMount.objects.owned_by(self.user).get()
        self.assertEqual("0:61", row.device)

    def held_on_a_placeholder(self, stray=None, table_mount=None):
        self.check_once()
        self.share.drop(bind_over_placeholder=True)
        if table_mount is not None:
            self.table[self.nas] = table_mount
        if stray is not None:
            os.makedirs(os.path.dirname(stray), exist_ok=True)
            self.add_file(stray)

        scan_missing_photos(self.user, self.job_id)

        self.assertEqual(0, self.flagged(self.nas_files))
        row = LibraryMount.objects.owned_by(self.user).get()
        self.assertEqual(("0:52", "nfs4"), (row.device, row.fstype))
        notice = next(
            line
            for line in self.job().result["errors"]
            if line.startswith(os.path.normpath(self.nas))
        )
        self.assertIn("nothing was marked missing there", notice)
        return notice

    def test_a_placeholder_holding_a_new_photo_is_not_learned(self):
        notice = self.held_on_a_placeholder(
            stray=os.path.join(self.nas, "IMG_0001.jpg")
        )

        self.assertIn("is mounted from 8:1 ext4 /dev/sda1 now", notice)
        self.assertIn("not from 0:52 nfs4 nas:/photos", notice)
        self.assertIn("a scan with it mounted recognises it", notice)
        self.assertIn("missing photos limit at 100%", notice)

    def test_a_remounted_share_with_a_bigger_share_inside_is_learned_again(self):
        archive = os.path.join(self.nas, "archive")
        os.makedirs(archive)
        archive_files = [self.add(archive, n) for n in range(40)]
        archive_mount = Mount(archive, "0:53", "nfs4", "nas:/archive")
        self.table[archive] = archive_mount
        self.check_once()
        os.remove(self.nas_files[0].path)
        self.table[self.nas] = Mount(self.nas, "0:61", "nfs4", "nas:/photos")
        real_device = mount_watch.device_of

        def device_of(path):
            device = real_device(path)
            return SHARE_DEVICE if is_valid_path(path, archive) else device

        with patch.object(mount_watch, "device_of", side_effect=device_of):
            scan_missing_photos(self.user, self.job_id)

        self.assertEqual(1, self.flagged(self.nas_files))
        self.assertEqual(0, self.flagged(archive_files))
        devices = dict(
            LibraryMount.objects.owned_by(self.user).values_list("path", "device")
        )
        self.assertEqual("0:61", devices[os.path.normpath(self.nas)])

    def test_stray_copies_of_exactly_half_the_known_files_are_not_learned(self):
        self.check_once()
        self.share.drop(bind_over_placeholder=True)
        for n in range(NAS_PHOTOS // 2):
            shutil.copy(os.path.join(self.share.away, f"{n:02}.jpg"), self.nas)

        scan_missing_photos(self.user, self.job_id)

        self.assertEqual(0, self.flagged(self.nas_files))
        self.assertEqual("0:52", LibraryMount.objects.owned_by(self.user).get().device)

    def test_a_mount_without_known_photos_takes_its_new_identity(self):
        empty = os.path.join(self.root, "empty")
        os.makedirs(empty)
        with open(os.path.join(empty, "readme.txt"), "w") as handle:
            handle.write("")
        self.table[empty] = Mount(empty, "0:70", "nfs4", "nas:/empty")
        self.check_once()
        self.table[empty] = Mount(empty, "8:1", "ext4", "/dev/sda1")

        scan_missing_photos(self.user, self.job_id)

        devices = dict(
            LibraryMount.objects.owned_by(self.user).values_list("path", "device")
        )
        self.assertEqual("8:1", devices[os.path.normpath(empty)])
        self.assertFalse((self.job().result or {}).get("errors"))

    def test_a_placeholder_holding_a_synology_thumbnail_is_not_learned(self):
        self.held_on_a_placeholder(
            stray=os.path.join(self.nas, "@eaDir", "00.jpg", "SYNOPHOTO_THUMB_XL.jpg")
        )

    def test_a_placeholder_holding_one_known_file_name_is_not_learned(self):
        self.check_once()
        self.share.drop(bind_over_placeholder=True)
        shutil.copy(os.path.join(self.share.away, "00.jpg"), self.nas)

        scan_missing_photos(self.user, self.job_id)

        self.assertEqual(0, self.flagged(self.nas_files))
        row = LibraryMount.objects.owned_by(self.user).get()
        self.assertEqual("0:52", row.device)

    def test_the_same_source_on_a_new_device_over_a_placeholder_is_held(self):
        self.held_on_a_placeholder(
            stray=os.path.join(self.nas, "IMG_0001.jpg"),
            table_mount=Mount(self.nas, "0:77", "nfs4", "nas:/photos"),
        )

    def test_another_source_on_the_same_device_is_not_the_same_share(self):
        self.check_once()
        self.share.drop()
        self.table[self.nas] = Mount(self.nas, "0:52", "nfs4", "other:/export")

        scan_missing_photos(self.user, self.job_id)

        self.assertEqual(0, self.flagged(self.nas_files))

    def test_a_disk_back_under_a_new_device_is_learned_from_its_files(self):
        self.table[self.nas] = Mount(self.nas, "8:17", "ext4", "/dev/sdb1")
        self.check_once()
        os.remove(self.nas_files[0].path)
        self.table[self.nas] = Mount(self.nas, "8:33", "ext4", "/dev/sdc1")

        scan_missing_photos(self.user, self.job_id)

        self.assertEqual(1, self.flagged(self.nas_files))
        row = LibraryMount.objects.owned_by(self.user).get()
        self.assertEqual("8:33", row.device)

    def test_the_first_scan_with_a_big_share_down_is_refused_by_the_limit(self):
        self.share.drop(bind_over_placeholder=True)

        with patch.object(missing_guard, "MISSING_PHOTOS_FLOOR", 10):
            scan_missing_photos(self.user, self.job_id)

        self.assertEqual(0, self.flagged())
        self.assertTrue(self.job().failed)

    def test_a_full_save_of_the_user_keeps_the_remembered_mounts(self):
        stale = User.objects.get(pk=self.user.pk)
        self.check_once()

        stale.save()

        self.assertTrue(LibraryMount.objects.owned_by(self.user).exists())


class UnreadableFilesTest(LibraryWithAShare):
    def stat_failing_on_the_share(self):
        real_stat = os.stat
        share = os.path.normcase(self.nas)

        def stat(path, *args, **kwargs):
            if isinstance(path, str) and os.path.normcase(path).startswith(share):
                raise OSError(errno.EIO, "Input/output error", path)
            return real_stat(path, *args, **kwargs)

        return patch("os.stat", stat)

    def test_a_file_that_cannot_be_read_is_never_flagged(self):
        os.remove(self.nas_files[0].path)

        with self.stat_failing_on_the_share():
            scan_missing_photos(self.user, self.job_id)

        self.assertEqual(0, self.flagged())
        self.assertIn(
            f"{os.path.normpath(self.nas)}: files that could not be read were not"
            " marked missing",
            self.job().result["errors"],
        )

    def test_a_flagged_photo_that_cannot_be_read_is_not_removed(self):
        photo = Photo.objects.owned_by(self.user).get(main_file=self.nas_files[0])
        photo.files.clear()
        File.objects.filter(pk=self.nas_files[0].pk).update(missing=True)

        with self.stat_failing_on_the_share():
            delete_missing_photos(self.user, self.job_id)

        self.assertTrue(Photo.objects.filter(pk=photo.pk).exists())

    def test_a_removed_path_that_cannot_be_read_is_refused(self):
        client = APIClient()
        client.force_authenticate(user=User.objects.get(pk=self.user.pk))

        with (
            self.stat_failing_on_the_share(),
            recorded_tasks(),
            self.captureOnCommitCallbacks(execute=True),
        ):
            response = client.post(
                "/api/scan-files/",
                {"removed_paths": [self.nas_files[0].path]},
                format="json",
            )

        self.assertEqual(409, response.status_code, response.content)
        self.assertEqual(0, self.flagged())


class UnreachableShareOnWindowsTest(TestCase):
    @skipUnless(sys.platform == "win32", "winerror is set on Windows only")
    def test_an_unreachable_network_path_is_unknown_not_gone(self):
        for winerror in (53, 67):
            error = OSError(
                0, "The network path was not found", r"\\nas\x.jpg", winerror
            )

            with patch("os.stat", side_effect=error):
                self.assertIsNone(on_disk(r"\\nas\photos\x.jpg"))


class WithoutAMountTableTest(LibraryWithAShare):
    def test_a_remembered_mount_two_levels_down_that_is_gone_is_held(self):
        deep = os.path.join(self.nas, "2024")
        os.makedirs(deep)
        file = self.add(deep, 99)
        create_test_library_mount(self.user, deep, device="77")
        os.remove(file.path)

        with patch.object(mount_watch, "read_mount_table", return_value=None):
            scan_missing_photos(self.user, self.job_id)

        self.assertEqual(0, self.flagged())


class ScanMissingWithoutAMountTableTest(LibraryWithAShare):
    def setUp(self):
        super().setUp()
        marker = os.path.join(self.nas, ".share")
        with open(marker, "w") as handle:
            handle.write("")
        real_device = mount_watch.device_of

        def device_of(path):
            if real_device(path) is None:
                return None
            inside = is_valid_path(path, self.nas)
            return SHARE_DEVICE if inside and os.path.exists(marker) else DISK_DEVICE

        devices = patch.object(mount_watch, "device_of", side_effect=device_of)
        devices.start()
        self.addCleanup(devices.stop)

    def test_a_share_dropped_mid_check_is_seen_by_its_device(self):
        real_check = scan_jobs._MissingTally.check
        checked = []

        def check(tally, photo):
            checked.append(photo.pk)
            if len(checked) == CHECKED_BEFORE_THE_DROP + 1:
                self.share.drop()
            real_check(tally, photo)

        with (
            patch.object(mount_watch, "read_mount_table", return_value=None),
            patch.object(scan_jobs._MissingTally, "check", check),
        ):
            scan_missing_photos(self.user, self.job_id)

        self.assertEqual(0, self.flagged(self.nas_files))
        self.assertIn(
            f"{os.path.normpath(self.nas)} looks unmounted; nothing was marked"
            " missing there",
            self.job().result["errors"],
        )

    def test_a_file_deleted_next_to_its_siblings_is_flagged(self):
        os.remove(self.nas_files[0].path)

        with patch.object(mount_watch, "read_mount_table", return_value=None):
            scan_missing_photos(self.user, self.job_id)

        self.assertEqual(1, self.flagged(self.nas_files))


class UnavailableLibraryFolderTest(TestCase):
    def test_it_is_reported(self):
        parent = tempfile.mkdtemp(prefix="scan-missing-folder-")
        self.addCleanup(shutil.rmtree, parent, ignore_errors=True)
        root = os.path.join(parent, "data")
        usb = os.path.join(parent, "usb")
        os.makedirs(root)
        os.makedirs(usb)
        user = create_test_user(scan_directory=root)
        create_test_library_folder(user, usb)
        file = create_test_file(os.path.join(root, "a.jpg"), user, on_disk=True)
        create_test_photo(owner=user, main_file=file).files.add(file)
        gone = create_test_file(os.path.join(usb, "b.jpg"), user)
        create_test_photo(owner=user, main_file=gone).files.add(gone)
        job_id = uuid.uuid4()

        with patch.object(mount_watch, "read_mount_table", return_value=[]):
            scan_missing_photos(user, job_id)

        job = LongRunningJob.objects.get(job_id=job_id)
        self.assertEqual(0, File.objects.filter(missing=True).count())
        self.assertIn(
            f"{usb} looks unmounted; nothing was marked missing there",
            job.result["errors"],
        )


class DeliberateDeletionTest(TestCase):
    def test_every_photo_deleted_with_a_file_left_over_is_flagged(self):
        root = tempfile.mkdtemp(prefix="scan-missing-deleted-")
        self.addCleanup(shutil.rmtree, root, ignore_errors=True)
        user = create_test_user(scan_directory=root)
        for n in range(LOCAL_PHOTOS):
            file = create_test_file(os.path.join(root, f"{n}.jpg"), user, on_disk=True)
            create_test_photo(owner=user, main_file=file).files.add(file)
            os.remove(file.path)
        with open(os.path.join(root, "notes.txt"), "w") as handle:
            handle.write("")
        job_id = uuid.uuid4()

        with patch.object(mount_watch, "read_mount_table", return_value=[]):
            scan_missing_photos(user, job_id)

        job = LongRunningJob.objects.get(job_id=job_id)
        self.assertEqual(LOCAL_PHOTOS, File.objects.filter(missing=True).count())
        self.assertFalse(job.failed)


class RemoveMissingWithADroppedShareTest(LibraryWithAShare):
    def setUp(self):
        super().setUp()
        self.check_once()
        self.flagged_photos = []
        for file in [*self.local_files[:2], *self.nas_files[:3]]:
            photo = Photo.objects.owned_by(self.user).get(main_file=file)
            photo.files.clear()
            File.objects.filter(pk=file.pk).update(missing=True)
            self.flagged_photos.append(photo.pk)

    def remaining(self):
        return Photo.objects.owned_by(self.user).filter(pk__in=self.flagged_photos)

    def test_nothing_under_a_dropped_share_is_removed(self):
        for file in self.local_files[:2]:
            os.remove(file.path)
        self.share.drop()

        delete_missing_photos(self.user, self.job_id)

        job = self.job()
        kept = self.remaining()
        self.assertEqual(3, kept.count())
        self.assertTrue(all(photo.main_file_id for photo in kept))
        self.assertFalse(job.failed)
        self.assertIn(
            f"{os.path.normpath(self.nas)} looks unmounted; nothing was removed there",
            job.result["errors"],
        )

    def test_a_photo_whose_file_is_back_is_kept(self):
        delete_missing_photos(self.user, self.job_id)

        self.assertEqual(5, self.remaining().count())

    def test_photos_whose_files_are_gone_are_removed(self):
        for file in [*self.local_files[:2], *self.nas_files[:3]]:
            os.remove(file.path)

        delete_missing_photos(self.user, self.job_id)

        self.assertEqual(0, self.remaining().count())
        self.assertFalse((self.job().result or {}).get("errors"))

    def test_a_share_dropped_while_the_batch_is_checked_keeps_its_photos(self):
        for file in [*self.local_files[:2], *self.nas_files[:3]]:
            os.remove(file.path)
        real_back = auto_albums._back_on_disk
        dropped = []

        def back_on_disk(photo):
            if not dropped:
                dropped.append(True)
                self.share.drop()
            return real_back(photo)

        with patch.object(auto_albums, "_back_on_disk", back_on_disk):
            delete_missing_photos(self.user, self.job_id)

        self.assertEqual(3, self.remaining().count())

    def test_no_disk_is_read_inside_the_delete_transaction(self):
        for file in [*self.local_files[:2], *self.nas_files[:3]]:
            os.remove(file.path)
        outer = len(connection.atomic_blocks)
        depths = []
        real_exists = os.path.exists
        real_scandir = os.scandir
        real_stat = os.stat
        library = os.path.normcase(self.parent)

        def record(path):
            if isinstance(path, str) and os.path.normcase(path).startswith(library):
                depths.append(len(connection.atomic_blocks))

        def exists(path):
            record(path)
            return real_exists(path)

        def scandir(path="."):
            record(path)
            return real_scandir(path)

        def stat(path, *args, **kwargs):
            record(path)
            return real_stat(path, *args, **kwargs)

        with (
            patch("os.path.exists", exists),
            patch("os.scandir", scandir),
            patch("os.stat", stat),
        ):
            delete_missing_photos(self.user, self.job_id)

        self.assertEqual(0, self.remaining().count())
        self.assertTrue(depths)
        self.assertEqual(outer, max(depths))

    def test_counts_are_refreshed_when_a_later_batch_fails(self):
        album = create_test_album_thing(self.user)
        album.photos.add(*self.flagged_photos)
        AlbumThing.objects.filter(pk=album.pk).update(photo_count=5)
        real_lock = auto_albums._lock_still_missing
        calls = []

        def lock_then_fail(user, pks):
            calls.append(pks)
            if len(calls) == 2:
                raise OSError("the database went away")
            return real_lock(user, pks)

        with (
            patch.object(auto_albums, "_DELETE_MISSING_BATCH_SIZE", 2),
            patch.object(auto_albums, "_lock_still_missing", lock_then_fail),
            patch.object(auto_albums, "_gone_from_disk", lambda user, pks, w: pks),
        ):
            delete_missing_photos(self.user, self.job_id)

        album.refresh_from_db()
        self.assertTrue(self.job().failed)
        self.assertEqual(3, self.remaining().count())
        self.assertEqual(3, album.photo_count)


class RemovedPathsWithADroppedShareTest(LibraryWithAShare):
    url = "/api/scan-files/"

    def setUp(self):
        super().setUp()
        self.check_once()
        self.client = APIClient()
        self.client.force_authenticate(user=User.objects.get(pk=self.user.pk))

    def post(self, body):
        with recorded_tasks(), self.captureOnCommitCallbacks(execute=True):
            return self.client.post(self.url, body, format="json")

    def test_removed_paths_under_a_dropped_share_are_refused(self):
        self.share.drop()

        response = self.post({"removed_paths": [self.nas_files[0].path]})

        self.assertEqual(409, response.status_code, response.content)
        self.assertEqual("library_unavailable", response.json()["errors"][0]["code"])
        self.assertEqual(0, self.flagged())

    def test_a_share_dropping_while_the_files_are_checked_is_refused(self):
        real_gone = removed_paths._gone_files

        def gone_then_drop(user, named, unreadable):
            gone = real_gone(user, named, unreadable)
            self.share.drop()
            return gone

        os.remove(self.nas_files[0].path)
        with patch.object(removed_paths, "_gone_files", gone_then_drop):
            response = self.post({"removed_paths": [self.nas_files[0].path]})

        self.assertEqual(409, response.status_code, response.content)
        self.assertEqual(0, self.flagged())

    def test_a_file_removed_next_to_a_dropped_share_is_detached(self):
        os.remove(self.local_files[0].path)
        self.share.drop()

        response = self.post({"removed_paths": [self.local_files[0].path]})

        self.assertEqual(200, response.status_code, response.content)
        self.assertEqual(1, response.json()["removed_count"])
        self.assertEqual(1, self.flagged(self.local_files))
