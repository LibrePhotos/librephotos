from __future__ import annotations

import os
import uuid
from unittest.mock import patch

from constance.test import override_config
from django.db import OperationalError, transaction
from django.test import override_settings

from api.directory_watcher import processing_jobs
from api.editing.recipe import recipe_from_json
from api.editing.renditions import reset_edit, save_edit
from api.faces import extractor, photo_faces
from api.faces.labels import relabel_faces
from api.faces.photo_faces import generate_face_encoding, restore_missing_crops
from api.metadata.photo_writer import rotate_photo
from api.models import Face, LongRunningJob, Photo, Thumbnail
from api.models.thumbnail import thumbnail_file_paths
from api.tests.faces.face_race_support import SIZE, FaceRaceTestCase, box_of
from api.tests.queue_recorder import run_queued
from api.tests.utils import create_test_face, create_test_person
from api.thumbnails import render

CROPPED = {
    "version": 1,
    "geometry": {"crop": {"cx": 0.5, "cy": 0.5, "w": 0.8, "h": 0.8}},
}

READ_REGIONS = extractor.extract_from_exif


class PictureChangedWhileDetectingTest(FaceRaceTestCase):
    def test_a_replaced_picture_gets_its_own_faces(self):
        self.service.during = [self.replace_file]

        self.scan_faces()
        self.next_scan()

        self.assert_one_face_of_the_picture()
        self.assertIsNotNone(self.fresh().faces_scanned_at)

    def test_a_photo_loaded_before_its_file_was_replaced(self):
        loaded = self.fresh()
        self.replace_file()

        photo_faces.extract_faces(loaded)
        self.next_scan()

        face = self.assert_one_face_of_the_picture()
        self.assertIn(self.fresh().image_hash, face.image.name)

    def test_a_rotated_photo_gets_boxes_on_the_turned_picture(self):
        self.service.during = [lambda: rotate_photo(self.fresh(), angle=-90)]

        self.scan_faces()
        self.next_scan()

        self.assert_one_face_of_the_picture()

    def test_a_cropped_photo_gets_boxes_on_the_cropped_picture(self):
        self.service.during = [self._crop]

        self.scan_faces()
        self.next_scan()

        self.assert_one_face_of_the_picture()

    def test_a_reverted_edit_gets_boxes_on_the_original(self):
        self._crop()
        self.service.during = [lambda: reset_edit(self.fresh())]

        self.scan_faces()
        self.next_scan()

        self.assert_one_face_of_the_picture()

    def _crop(self):
        save_edit(self.fresh(), recipe_from_json(CROPPED), [], -1)

    def test_faces_found_before_a_rotation_turn_with_the_picture(self):
        self.scan_faces()

        rotate_photo(self.fresh(), angle=-90)

        self.assert_one_face_of_the_picture()

    def test_faces_turn_once_when_the_repair_renders_two_turns(self):
        self.scan_faces()
        with patch("api.thumbnails.render.rotate_thumbnails", side_effect=OSError):
            rotate_photo(self.fresh(), angle=-90)
            rotate_photo(self.fresh(), flip_horizontal=True)

        self.run_repairs()

        self.assert_one_face_of_the_picture()

    def test_faces_turn_when_the_old_thumbnail_is_gone(self):
        self.scan_faces()
        with patch("api.thumbnails.render.rotate_thumbnails", side_effect=OSError):
            rotate_photo(self.fresh(), angle=-90)
        os.remove(self.big_thumbnail())

        self.run_repairs()

        self.assert_one_face_of_the_picture()

    def test_faces_turn_when_a_scan_makes_the_missing_thumbnails(self):
        self.scan_faces()
        with patch("api.thumbnails.render.rotate_thumbnails", side_effect=OSError):
            rotate_photo(self.fresh(), angle=-90)
        os.remove(self.big_thumbnail())

        render.generate_thumbnail(self.fresh().thumbnail)

        self.assert_one_face_of_the_picture()
        self.assertIsNone(self.fresh().thumbnail.unrendered_turn)


class TurnedWithoutAThumbnailTest(FaceRaceTestCase):
    def lose_the_thumbnail(self) -> None:
        os.remove(self.big_thumbnail())

    def crop(self) -> None:
        save_edit(self.fresh(), recipe_from_json(CROPPED), [], -1)

    def turn_unrendered(self) -> None:
        with patch("api.thumbnails.render.rotate_thumbnails", side_effect=OSError):
            rotate_photo(self.fresh(), angle=-90)

    def test_faces_found_after_the_turn_stay_when_rendered_again(self):
        self.lose_the_thumbnail()
        rotate_photo(self.fresh(), angle=-90)
        self.scan_faces()
        self.assert_one_face_of_the_picture()

        render.regenerate_thumbnails(self.fresh().thumbnail)

        self.assert_one_face_of_the_picture()

    def test_faces_found_after_the_turn_stay_when_the_picture_is_cropped(self):
        self.lose_the_thumbnail()
        rotate_photo(self.fresh(), angle=-90)
        self.scan_faces()

        self.crop()

        self.assert_one_face_of_the_picture()

    def test_an_upload_turned_while_its_first_thumbnails_are_made(self):
        Thumbnail.objects.filter(pk=self.photo.pk).update(
            thumbnail_big="", square_thumbnail=""
        )
        for path in thumbnail_file_paths(self.photo.image_hash):
            if os.path.exists(path):
                os.remove(path)
        stage = render.stage_thumbnails

        def turned_meanwhile(thumbnail, *args, **kwargs):
            staged = stage(thumbnail, *args, **kwargs)
            with patch.object(render, "stage_thumbnails", stage):
                rotate_photo(self.fresh(), angle=-90)
            return staged

        with patch.object(render, "stage_thumbnails", turned_meanwhile):
            render.generate_thumbnail(self.fresh().thumbnail)
        self.scan_faces()
        self.assert_one_face_of_the_picture()

        render.regenerate_thumbnails(self.fresh().thumbnail)

        self.assert_one_face_of_the_picture()

    def test_faces_turn_when_the_thumbnail_was_lost_before_the_turn(self):
        for angle in (-90, 90, 180):
            with self.subTest(angle=angle):
                self.scan_faces()
                self.lose_the_thumbnail()

                rotate_photo(self.fresh(), angle=angle)

                self.assert_one_face_of_the_picture()

    def test_boxes_are_scaled_when_the_lost_thumbnail_was_a_reduced_one(self):
        with override_settings(BIG_THUMBNAIL_HEIGHT=300):
            render.regenerate_thumbnails(self.fresh().thumbnail)
            self.scan_faces()
            self.lose_the_thumbnail()

            rotate_photo(self.fresh(), angle=-90)

            self.assert_one_face_of_the_picture()

    def test_a_turn_is_shown_by_a_crop_made_without_the_old_thumbnail(self):
        self.scan_faces()
        self.turn_unrendered()
        self.lose_the_thumbnail()

        self.crop()

        self.assert_one_face_of_the_picture()
        self.assertIsNone(self.fresh().thumbnail.unrendered_turn)
        reset_edit(self.fresh())
        self.assert_one_face_of_the_picture()

    def test_faces_are_cropped_without_the_old_thumbnail(self):
        self.scan_faces()
        self.lose_the_thumbnail()

        self.crop()

        self.assert_one_face_of_the_picture()
        self.lose_the_thumbnail()
        reset_edit(self.fresh())
        self.assert_one_face_of_the_picture()

    def test_a_first_render_of_a_turned_photo_has_its_own_revision(self):
        before = self.fresh().thumbnail.revision
        self.turn_unrendered()
        self.lose_the_thumbnail()

        render.generate_thumbnail(self.fresh().thumbnail)

        self.assertIsNone(self.fresh().thumbnail.unrendered_turn)
        self.assertGreater(self.fresh().thumbnail.revision, before)

    def test_a_lost_thumbnail_made_again_keeps_its_revision(self):
        before = self.fresh().thumbnail.revision
        self.lose_the_thumbnail()

        render.generate_thumbnail(self.fresh().thumbnail)

        self.assertEqual(before, self.fresh().thumbnail.revision)

    def test_a_turn_waits_when_no_big_thumbnail_is_made(self):
        self.scan_faces()
        self.turn_unrendered()
        Thumbnail.objects.filter(pk=self.photo.pk).update(square_thumbnail="old.webp")

        render.generate_thumbnail(self.fresh().thumbnail)

        self.assertIsNotNone(self.fresh().thumbnail.unrendered_turn)
        self.run_repairs()
        self.assert_one_face_of_the_picture()


class PhotoThatCannotBeRenderedTest(FaceRaceTestCase):
    def setUp(self) -> None:
        super().setUp()
        with override_settings(FEATURE_FACE_DETECTION=False):
            run_queued()
        self.broken = patch.object(
            render, "_render_big_thumbnail", side_effect=OSError("unreadable")
        )
        self.broken.start()
        self.addCleanup(self.broken.stop)
        rotate_photo(self.fresh(), angle=-90)

    def scan_library(self) -> list[str]:
        job_id = str(uuid.uuid4())
        processing_jobs.scan_faces(self.user, job_id)
        run_queued()
        started = LongRunningJob.objects.exclude(job_id=job_id).order_by("pk")
        jobs = [job.get_job_type_display() for job in started]
        LongRunningJob.objects.all().delete()
        return jobs

    def test_its_faces_are_found_once_the_last_try_failed(self):
        self.run_repairs()

        self.scan_library()

        self.assert_one_face_of_the_picture()
        self.assertIsNotNone(self.fresh().faces_scanned_at)
        self.assertEqual([], self.scan_library())

    def test_a_scan_that_reads_nothing_starts_no_other_job(self):
        self.assertEqual([], self.scan_library())

        self.assertEqual([], self.faces())
        self.assertIsNone(self.fresh().faces_scanned_at)

    def test_its_faces_turn_when_it_is_rendered_after_all(self):
        self.run_repairs()
        self.scan_library()

        self.broken.stop()
        render.regenerate_thumbnails(self.fresh().thumbnail)

        self.assert_one_face_of_the_picture()

    def test_the_names_in_its_file_go_on_the_picture_still_shown(self):
        self.run_repairs()
        top, right, bottom, left = self.first_face
        width, height = SIZE
        area = {
            "Unit": "normalized",
            "X": (left + right) / 2 / width,
            "Y": (top + bottom) / 2 / height,
            "W": (right - left) / width,
            "H": (bottom - top) / height,
        }
        region = {"RegionList": [{"Type": "Face", "Name": "Anna", "Area": area}]}
        with (
            patch.object(extractor, "extract_from_exif", READ_REGIONS),
            patch.object(
                extractor, "get_metadata", return_value=(region, 1, None, None)
            ),
        ):
            self.scan_library()

        face = self.assert_one_face_of_the_picture()
        self.assertEqual("Anna", face.person.name)


class TwoScansOfOnePhotoTest(FaceRaceTestCase):
    def test_a_face_both_scans_find_is_saved_once(self):
        self.service.during = [self.scan_faces]

        self.scan_faces()

        self.assert_one_face_of_the_picture()

    def test_a_photo_deleted_meanwhile_is_no_error(self):
        self.service.during = [lambda: Photo.objects.get(pk=self.photo.pk).delete()]

        self.scan_faces()

        self.assertEqual([], self.faces())
        self.assertEqual([], self.crops_on_disk())

    def test_a_crop_whose_face_is_not_saved_is_removed(self):
        with patch.object(Face, "save", side_effect=OperationalError("gone")):
            with self.assertRaises(OperationalError), transaction.atomic():
                self.scan_faces()

        self.assertEqual([], self.crops_on_disk())

    def test_the_model_switched_meanwhile_is_asked_again(self):
        def switch():
            Face.objects.all().update(encoding="")
            override = override_config(FACE_RECOGNITION_MODEL="buffalo_s")
            override.enable()
            self.addCleanup(override.disable)

        self.service.during = [switch]

        self.scan_faces()

        self.assertEqual(2, self.service.answered)


class LabelledWhileDetectingTest(FaceRaceTestCase):
    def test_a_label_given_meanwhile_stays(self):
        self.scan_faces()
        face = self.faces()[0]
        anna = create_test_person(cluster_owner=self.user, name="Anna")
        self.service.during = [
            lambda: relabel_faces(self.user, Face.objects.filter(pk=face.pk), anna)
        ]

        self.scan_faces()

        self.assertEqual(anna.pk, self.assert_one_face_of_the_picture().person_id)


class StoredOnAnotherPictureTest(FaceRaceTestCase):
    def test_an_encoding_of_the_turned_picture_is_not_kept(self):
        self.scan_faces()
        face = self.faces()[0]
        Face.objects.filter(pk=face.pk).update(encoding="")
        self.service.during = [lambda: rotate_photo(self.fresh(), flip_horizontal=True)]

        generate_face_encoding(Face.objects.get(pk=face.pk))

        self.assertEqual("", Face.objects.get(pk=face.pk).encoding)

    def test_an_encoding_of_the_model_before_a_switch_is_not_kept(self):
        self.scan_faces()
        face = self.faces()[0]
        Face.objects.filter(pk=face.pk).update(encoding="")

        def switch():
            override = override_config(FACE_RECOGNITION_MODEL="buffalo_s")
            override.enable()
            self.addCleanup(override.disable)

        self.service.during = [switch]
        generate_face_encoding(Face.objects.get(pk=face.pk))

        self.assertEqual("", Face.objects.get(pk=face.pk).encoding)

    def test_a_face_deleted_while_its_crop_is_cut_does_not_fail_the_job(self):
        face = create_test_face(
            photo=self.fresh(),
            image="",
            location_top=60,
            location_right=260,
            location_bottom=180,
            location_left=140,
        )
        cut = photo_faces._jpeg

        def deleted_meanwhile(image):
            Face.objects.filter(pk=face.pk).delete()
            return cut(image)

        with patch.object(photo_faces, "_jpeg", deleted_meanwhile):
            self.assertEqual(0, restore_missing_crops(self.user))

        self.assertEqual([], self.crops_on_disk())

    def test_a_crop_of_a_replaced_picture_is_not_kept(self):
        self.scan_faces()
        face = self.faces()[0]
        os.remove(face.image.path)
        Face.objects.filter(pk=face.pk).update(image="")
        cut = photo_faces._jpeg

        def replaced_meanwhile(image):
            self.replace_file()
            return cut(image)

        with patch.object(photo_faces, "_jpeg", replaced_meanwhile):
            restore_missing_crops(self.user)

        self.assertEqual([], self.crops_on_disk())
        self.assertEqual([], self.faces())
        self.assertEqual((60, 260, 180, 140), box_of(face))
