import os
from unittest import mock

from PIL import Image, PngImagePlugin

from api.directory_watcher import file_handlers
from api.directory_watcher.file_handlers import create_file_record
from api.models import File, Photo, Thumbnail
from api.models.file import hash_for_owner
from api.photos.files import detach_missing_files
from api.photos.media_files import calculate_hash
from api.tests.scanning.test_replaced_file_rescan import (
    ReplacedFileTestCase,
    _write_image,
)
from api.tests.utils import (
    create_test_face,
    create_test_file,
    create_test_photo,
    create_test_user,
)
from api.thumbnails import render


class ReplacedPictureThumbnailsTest(ReplacedFileTestCase):
    def setUp(self):
        super().setUp()
        _write_image(self.path, 1)
        self.photo = self._index()
        self.old_hash = self.photo.image_hash

    def replace_picture(self, seed=2):
        _write_image(self.path, seed)
        with self.captureOnCommitCallbacks(execute=True):
            return file_handlers.rekey_replaced_file(
                self.user, self.path, calculate_hash(self.user, self.path)
            )

    def big_thumbnail_name(self):
        return Thumbnail.objects.get(pk=self.photo.pk).thumbnail_big.name

    def test_the_row_names_the_new_thumbnails(self):
        self.replace_picture()

        photo = Photo.objects.get(pk=self.photo.pk)
        self.assertNotEqual(self.old_hash, photo.image_hash)
        self.assertEqual(
            f"thumbnails_big/{photo.image_hash}.webp",
            self.big_thumbnail_name().replace(os.sep, "/"),
        )
        self.assertTrue(os.path.exists(self._thumbnail_path(photo.image_hash)))
        self.assertFalse(os.path.exists(self._thumbnail_path(self.old_hash)))

    def test_a_rebuild_that_loaded_the_old_picture_names_the_new_hash(self):
        loaded = Thumbnail.objects.select_related("photo__main_file").get(
            pk=self.photo.pk
        )
        self.assertEqual(self.old_hash, loaded.photo.image_hash)
        self.replace_picture()

        render.regenerate_thumbnails(loaded)

        photo = Photo.objects.get(pk=self.photo.pk)
        self.assertEqual(
            f"thumbnails_big/{photo.image_hash}.webp",
            self.big_thumbnail_name().replace(os.sep, "/"),
        )
        self.assertTrue(os.path.exists(self._thumbnail_path(photo.image_hash)))
        self.assertFalse(os.path.exists(self._thumbnail_path(self.old_hash)))

    def test_a_scan_that_loaded_the_old_picture_keeps_the_new_names(self):
        loaded = Thumbnail.objects.select_related("photo__main_file").get(
            pk=self.photo.pk
        )
        self.assertEqual(self.old_hash, loaded.photo.image_hash)
        self.replace_picture()

        render.generate_thumbnail(loaded)

        photo = Photo.objects.get(pk=self.photo.pk)
        self.assertIn(photo.image_hash, self.big_thumbnail_name())

    def test_a_kill_after_the_rekey_leaves_a_render_request(self):
        with (
            mock.patch.object(
                file_handlers, "_regenerate_thumbnails", side_effect=SystemExit
            ),
            self.assertRaises(SystemExit),
        ):
            self.replace_picture()

        row = Thumbnail.objects.get(pk=self.photo.pk)
        self.assertGreater(row.render_version, row.rendered_version)
        render.repair_thumbnails(self.photo.pk, row.render_version)

        photo = Photo.objects.get(pk=self.photo.pk)
        self.assertTrue(os.path.exists(self._thumbnail_path(photo.image_hash)))


class RekeyTwiceTest(ReplacedFileTestCase):
    def rewrite_metadata(self):
        with Image.open(self.path) as picture:
            picture.load()
            info = PngImagePlugin.PngInfo()
            info.add_text("rating", "5")
            picture.save(self.path, pnginfo=info)

    def test_a_picture_replaced_after_a_metadata_write_is_indexed(self):
        _write_image(self.path, 1)
        first = self._index()
        self.rewrite_metadata()
        second = self._index()
        self.assertEqual(first.image_hash, second.image_hash)
        self.assertNotEqual(first.main_file.hash, second.main_file.hash)

        _write_image(self.path, 2)
        replaced = self._index()

        self.assertEqual(calculate_hash(self.user, self.path), replaced.image_hash)
        self.assertTrue(os.path.exists(self._thumbnail_path(replaced.image_hash)))
        self.assertFalse(os.path.exists(self._thumbnail_path(first.image_hash)))

    def add_copy_of_the_first_picture(self, photo):
        copy = create_test_file(
            path=os.path.join(self.tmpdir, "copy.png"), user=self.user, content=b"x"
        )
        self.assertNotEqual(copy.pk, photo.main_file_id)
        File.objects.filter(pk=copy.pk).update(hash=photo.image_hash)
        photo.files.through.objects.filter(file_id=copy.pk).delete()
        photo.files.add(File.objects.get(hash=photo.image_hash))

    def test_a_copy_of_the_first_picture_in_the_photo_does_not_hide_an_edit(self):
        _write_image(self.path, 1)
        photo = self._index()
        self.rewrite_metadata()
        self._index()
        self.add_copy_of_the_first_picture(Photo.objects.get(pk=photo.pk))

        _write_image(self.path, 2)
        replaced = self._index()

        self.assertEqual(calculate_hash(self.user, self.path), replaced.image_hash)

    def test_a_photo_scanned_by_an_older_release_shows_the_edit_and_keeps_its_data(
        self,
    ):
        _write_image(self.path, 1)
        photo = self._index()
        self.rewrite_metadata()
        self._index()
        Thumbnail.objects.filter(pk=photo.pk).update(rendered_from="")
        create_test_face(photo=photo)
        with open(self._thumbnail_path(photo.image_hash), "rb") as handle:
            old = handle.read()

        _write_image(self.path, 2)
        self._index()

        with open(self._thumbnail_path(photo.image_hash), "rb") as handle:
            self.assertNotEqual(old, handle.read())
        self.assertEqual(1, photo.faces.count())
        self.assertEqual(
            File.objects.get(path=self.path).hash,
            Thumbnail.objects.get(pk=photo.pk).rendered_from,
        )


class StandInMainFileTest(ReplacedFileTestCase):
    def setUp(self):
        super().setUp()
        _write_image(self.path, 1)
        self.photo = self._index()
        self.stand_in = os.path.join(self.tmpdir, "IMG_0001.webp")
        with Image.open(self.path) as picture:
            picture.crop((0, 0, 225, 225)).save(self.stand_in, "WEBP", lossless=True)
        self.photo.files.add(create_file_record(self.user, self.stand_in))
        create_test_face(photo=self.photo)
        self.old_hash = self.photo.image_hash

    def rewrite_stand_in(self, seed=None):
        with Image.open(self.stand_in) as picture:
            picture.load()
            changed = picture.copy()
        if seed is None:
            changed.save(self.stand_in, "WEBP", lossless=True, exif=b"Exif rating 5")
        else:
            _write_image(self.stand_in, seed, format="WEBP")
        with self.captureOnCommitCallbacks(execute=True):
            return file_handlers.rekey_replaced_file(
                self.user, self.stand_in, calculate_hash(self.user, self.stand_in)
            )

    def lose_the_main_file(self):
        os.remove(self.path)
        photo = Photo.objects.get(pk=self.photo.pk)
        with self.captureOnCommitCallbacks(execute=True):
            detach_missing_files(photo)
        photo.refresh_from_db()
        self.assertEqual(self.stand_in, photo.main_file.path)

    def test_a_metadata_write_to_the_stand_in_costs_the_photo_nothing(self):
        self.lose_the_main_file()

        result = self.rewrite_stand_in()

        self.assertEqual(file_handlers.UNCOMPARABLE, result.verdict)
        photo = Photo.objects.get(pk=self.photo.pk)
        self.assertEqual(1, photo.faces.count())
        self.assertEqual(self.old_hash, photo.image_hash)

    def test_the_stand_in_is_rendered_even_when_another_photo_already_shows_it(self):
        self.lose_the_main_file()
        with open(self._thumbnail_path(self.old_hash), "rb") as handle:
            old = handle.read()

        with mock.patch.object(
            file_handlers, "_picture_verdict", return_value=file_handlers.SAME_PICTURE
        ):
            self.rewrite_stand_in(seed=9)

        with open(self._thumbnail_path(self.old_hash), "rb") as handle:
            self.assertNotEqual(old, handle.read())
        self.assertEqual(1, self.photo.faces.count())

    def test_the_next_edit_of_the_stand_in_is_compared_with_it(self):
        self.lose_the_main_file()
        self.rewrite_stand_in()

        result = self.rewrite_stand_in(seed=9)

        self.assertEqual(file_handlers.NEW_PICTURE, result.verdict)

    def test_a_write_to_the_file_an_older_release_named_the_photo_after_costs_nothing(
        self,
    ):
        named_after = File.objects.get(path=self.stand_in)
        Photo.objects.filter(pk=self.photo.pk).update(image_hash=named_after.hash)
        Thumbnail.objects.filter(pk=self.photo.pk).update(rendered_from="")

        self.rewrite_stand_in()

        photo = Photo.objects.get(pk=self.photo.pk)
        self.assertEqual(1, photo.faces.count())
        self.assertEqual(named_after.hash, photo.image_hash)

    def test_the_other_file_of_a_photo_shown_from_its_main_file_changes_nothing(self):
        with mock.patch.object(file_handlers, "_regenerate_thumbnails") as regenerate:
            self.rewrite_stand_in(seed=9)

        regenerate.assert_not_called()
        photo = Photo.objects.get(pk=self.photo.pk)
        self.assertEqual(self.old_hash, photo.image_hash)
        self.assertEqual(1, photo.faces.count())


class RekeyHoldersTest(ReplacedFileTestCase):
    def test_a_photo_attached_during_the_comparison_becomes_the_new_picture(self):
        _write_image(self.path, 1)
        self._index()
        other = create_test_user()
        _write_image(self.path, 2)
        real_verdict = file_handlers._picture_verdict
        joined = []

        def attach_then_compare(photo, path):
            verdict = real_verdict(photo, path)
            file = File.objects.get(path=path)
            joined.append(
                file_handlers._insert_photo(
                    other,
                    hash_for_owner(file.hash, other.id),
                    file,
                    [file],
                    video=False,
                )
            )
            return verdict

        with (
            mock.patch.object(file_handlers, "_picture_verdict", attach_then_compare),
            self.captureOnCommitCallbacks(execute=True),
        ):
            file_handlers.rekey_replaced_file(
                self.user, self.path, calculate_hash(self.user, self.path)
            )

        row = Photo.objects.get(pk=joined[0].pk)
        self.assertEqual(hash_for_owner(row.main_file.hash, other.id), row.image_hash)
        self.assertTrue(os.path.exists(self._thumbnail_path(row.image_hash)))

    def test_a_photo_attached_while_the_rows_are_locked_is_looked_up_again(self):
        _write_image(self.path, 1)
        photo = self._index()
        other = create_test_photo(owner=create_test_user())
        _write_image(self.path, 2)
        real_lock = file_handlers.lock_edits_and_photos
        locked = []

        def lock(ids):
            rows = real_lock(ids)
            locked.append(set(rows))
            if len(locked) == 1:
                other.files.add(photo.main_file)
            return rows

        with (
            mock.patch.object(file_handlers, "lock_edits_and_photos", lock),
            self.captureOnCommitCallbacks(execute=True),
        ):
            file_handlers.rekey_replaced_file(
                self.user, self.path, calculate_hash(self.user, self.path)
            )

        self.assertEqual([{photo.pk}, {photo.pk}], locked)
