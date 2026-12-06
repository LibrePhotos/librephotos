import os
import shutil
import tempfile
from unittest.mock import patch

from django.db import IntegrityError, transaction
from django.db.models import QuerySet
from django.test import TestCase, TransactionTestCase
from django.utils import timezone

from api.directory_watcher import file_handlers
from api.directory_watcher.file_handlers import (
    create_new_image,
    group_files_into_photo,
)
from api.directory_watcher.repair_jobs import _promote_image_main_file
from api.models import File, Photo
from api.models.file import hash_for_owner
from api.photos.files import stand_in_for_main_file
from api.tests.utils import (
    ONE_PIXEL_PNG,
    create_test_file,
    create_test_photo,
    create_test_user,
)

MODULE = "api.directory_watcher.file_handlers"


class KilledError(Exception):
    pass


class FileOfOneUser:
    def setUp(self):
        self.user = create_test_user()
        self.file = create_test_file(None, self.user)
        patcher = patch(f"{MODULE}._attach_embedded_motion_video", return_value=None)
        patcher.start()
        self.addCleanup(patcher.stop)

    def holders(self):
        return Photo.objects.owned_by(self.user).filter(main_file=self.file)

    def assert_one_shown_photo(self):
        [photo] = Photo.objects.owned_by(self.user)
        self.assertEqual(self.file.pk, photo.main_file_id)
        self.assertTrue(photo.files.filter(pk=self.file.pk).exists())
        self.assertFalse(Photo.objects.filter(pk=photo.pk).missing().exists())
        return photo


class OnePhotoPerFileTest(FileOfOneUser, TestCase):
    def test_a_second_task_between_the_lookup_and_the_insert_makes_no_second_photo(
        self,
    ):
        real_save = Photo.save
        interleaved = []

        def save(photo, *args, **kwargs):
            if photo._state.adding and not interleaved:
                interleaved.append(True)
                group_files_into_photo(self.user, [self.file], "job-w2")
            return real_save(photo, *args, **kwargs)

        with patch.object(Photo, "save", save):
            group_files_into_photo(self.user, [self.file], "job-w1")

        self.assertEqual(1, self.holders().count())
        self.assert_one_shown_photo()

    def test_a_photo_inserted_meanwhile_is_taken_on_the_retry(self):
        theirs = create_test_photo(owner=self.user, main_file=self.file)
        real_group_photo = file_handlers._group_photo
        calls = []

        def misses_the_first_look_and_the_locked_one(*args, **kwargs):
            calls.append(True)
            return None if len(calls) <= 2 else real_group_photo(*args, **kwargs)

        with patch(
            f"{MODULE}._group_photo",
            side_effect=misses_the_first_look_and_the_locked_one,
        ):
            photo = group_files_into_photo(self.user, [self.file], "job-w1")

        self.assertEqual(4, len(calls))
        self.assertEqual(theirs.pk, photo.pk if photo else None)
        self.assertEqual([theirs.pk], [p.pk for p in self.holders()])

    def test_a_photo_removed_before_its_lock_is_looked_up_again(self):
        doomed = create_test_photo(owner=self.user, main_file=self.file)
        real_lock = file_handlers._lock_photo_row

        def removed_meanwhile(photo):
            Photo.objects.filter(pk=photo.pk).update(
                removed=True, main_file=None, in_trashcan=True
            )
            photo.files.clear()
            real_lock(photo)

        with patch(f"{MODULE}._lock_photo_row", side_effect=removed_meanwhile):
            photo = group_files_into_photo(self.user, [self.file], "job-w1")

        self.assertNotEqual(doomed.pk, photo.pk if photo else None)
        self.assertEqual([photo.pk if photo else None], [p.pk for p in self.holders()])

    def test_a_lookup_that_keeps_moving_gives_up(self):
        mine = create_test_photo(owner=self.user, main_file=self.file)
        answers = iter([None, mine] * file_handlers.GROUP_LOOKUP_ATTEMPTS)

        with (
            patch(f"{MODULE}._group_photo", side_effect=lambda *args: next(answers)),
            self.assertRaises(file_handlers.GroupLookupMovedError),
        ):
            group_files_into_photo(self.user, [self.file], "job-w1")

    def test_a_photo_left_without_a_main_file_gets_it(self):
        orphan = Photo(  # raw-create: the row a killed task left before the fix
            owner=self.user,
            image_hash=hash_for_owner(self.file.hash, self.user.id),
            added_on=timezone.now(),
            geolocation_json={},
        )
        orphan.save()

        photo = group_files_into_photo(self.user, [self.file], "job-redelivered")

        self.assertEqual(orphan.pk, photo.pk if photo else None)
        self.assertEqual(orphan.pk, self.assert_one_shown_photo().pk)

    def test_the_database_refuses_a_second_photo_of_one_main_file(self):
        create_test_photo(owner=self.user, main_file=self.file)

        with self.assertRaises(IntegrityError), transaction.atomic():
            create_test_photo(owner=self.user, main_file=self.file)

    def test_another_user_may_have_a_photo_of_the_same_file(self):
        create_test_photo(owner=self.user, main_file=self.file)

        create_test_photo(owner=create_test_user(), main_file=self.file)

        self.assertEqual(2, Photo.objects.filter(main_file=self.file).count())


class KilledTaskTest(FileOfOneUser, TransactionTestCase):
    def test_a_task_killed_after_the_insert_leaves_no_photo_behind(self):
        real_bulk_create = QuerySet.bulk_create

        def killed(queryset, objs, *args, **kwargs):
            if queryset.model is Photo.files.through:
                raise KilledError
            return real_bulk_create(queryset, objs, *args, **kwargs)

        with patch.object(QuerySet, "bulk_create", killed):
            with self.assertRaises(KilledError):
                group_files_into_photo(self.user, [self.file], "job-killed")

        self.assertFalse(Photo.objects.owned_by(self.user).exists())
        group_files_into_photo(self.user, [self.file], "job-redelivered")
        self.assert_one_shown_photo()


class CreateNewImageOnePhotoTest(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.root = tempfile.mkdtemp(prefix="lp-one-photo-")
        self.addCleanup(shutil.rmtree, self.root, True)
        for name in ("is_valid_media", "has_embedded_motion_video"):
            patcher = patch(f"{MODULE}.{name}", return_value=name == "is_valid_media")
            patcher.start()
            self.addCleanup(patcher.stop)

    def write(self, name):
        path = os.path.join(self.root, name)
        with open(path, "wb") as handle:
            handle.write(ONE_PIXEL_PNG)
        return path

    def test_an_exact_copy_gets_the_photo_of_its_file(self):
        first = create_new_image(self.user, self.write("IMG_1.png"))

        second = create_new_image(self.user, self.write("IMG_1 (1).png"))

        self.assertIsNotNone(first)
        self.assertEqual(first.pk if first else None, second.pk if second else None)
        self.assertEqual(1, Photo.objects.owned_by(self.user).count())

    def test_a_photo_inserted_meanwhile_is_taken_on_the_retry(self):
        path = self.write("IMG_2.png")
        real_insert = file_handlers._insert_photo
        theirs = []

        def another_writer_first(user, image_hash, main_file, files, video):
            if not theirs:
                theirs.append(create_test_photo(owner=user, main_file=main_file))
            return real_insert(user, image_hash, main_file, files, video)

        with patch(f"{MODULE}._insert_photo", side_effect=another_writer_first):
            photo = create_new_image(self.user, path)

        self.assertEqual(1, Photo.objects.owned_by(self.user).count())
        self.assertIsNotNone(photo)
        self.assertEqual(
            photo.main_file_id if photo else None,
            Photo.objects.owned_by(self.user).get().main_file_id,
        )


class MainFileOfAnotherPhotoTest(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.other = create_test_photo(owner=self.user)
        self.shared = self.other.main_file

    def test_no_stand_in_takes_the_main_file_of_another_photo(self):
        gone = create_test_file(None, self.user, missing=True)
        photo = create_test_photo(owner=self.user, main_file=gone)
        photo.files.set([gone, self.shared])

        self.assertFalse(stand_in_for_main_file(photo))

        photo.refresh_from_db()
        self.assertEqual(gone.pk, photo.main_file_id)

    def test_the_repair_does_not_promote_the_main_file_of_another_photo(self):
        raw = create_test_file(None, self.user, file_type=File.RAW_FILE)
        photo = create_test_photo(owner=self.user, main_file=raw)
        photo.files.set([raw, self.shared])

        self.assertFalse(_promote_image_main_file(photo))

        photo.refresh_from_db()
        self.assertEqual(raw.pk, photo.main_file_id)
