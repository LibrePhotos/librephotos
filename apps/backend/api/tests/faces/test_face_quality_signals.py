import importlib
import os
import uuid
from io import BytesIO, StringIO
from unittest.mock import patch

import PIL.Image
import PIL.ImageFilter
import requests
from django.apps import apps as global_apps
from django.core.management import CommandError, call_command
from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from api.directory_watcher import processing_jobs
from api.directory_watcher.processing_jobs import scan_faces
from api.faces import extractor, measures
from api.faces.geometry import relative_size
from api.faces.measures import measure_faces
from api.faces.photo_faces import DetectedFace, save_detected_face, write_crop
from api.faces.picture import FacePicture
from api.faces.sharpness import sharpness_of
from api.models import Face, LongRunningJob, Photo, Thumbnail, UpgradeTaskState, User
from api.models.long_running_job import JobCancelledError
from api.runtime import sidecars
from api.tests.utils import (
    create_test_face,
    create_test_job,
    create_test_person,
    create_test_photo,
    create_test_user,
)
from api.thumbnails.face_turns import turn_face_boxes

migration_0286 = importlib.import_module("api.migrations.0286_face_quality_signals")

WIDTH, HEIGHT = 160, 120
BOX = (20, 90, 80, 30)


def _jpeg(image: PIL.Image.Image) -> bytes:
    with BytesIO() as out:
        image.save(out, format="JPEG", quality=95)
        return out.getvalue()


def _stripes(size: tuple[int, int] = (64, 64)) -> PIL.Image.Image:
    image = PIL.Image.new("L", size, 0)
    for x in range(0, size[0], 8):
        image.paste(255, (x, 0, x + 4, size[1]))
    return image.convert("RGB")


def _checkerboard(size: int) -> PIL.Image.Image:
    square = size // 8
    image = PIL.Image.new("L", (size, size), 0)
    for y in range(0, size, square):
        for x in range(0, size, square):
            if (x // square + y // square) % 2:
                image.paste(255, (x, y, x + square, y + square))
    return image.convert("RGB")


class SharpnessTest(SimpleTestCase):
    def test_a_flat_crop_has_no_sharpness(self) -> None:
        flat = PIL.Image.new("RGB", (40, 50), "gray")

        self.assertEqual(0.0, sharpness_of(_jpeg(flat)))

    def test_a_blurred_crop_is_less_sharp(self) -> None:
        sharp = _stripes()
        blurred = sharp.filter(PIL.ImageFilter.GaussianBlur(3))

        self.assertGreater(
            sharpness_of(_jpeg(sharp)), 10 * sharpness_of(_jpeg(blurred))
        )

    def test_a_large_crop_is_measured_at_the_size_of_a_small_one(self) -> None:
        small = _stripes((112, 112))
        large = small.resize((448, 448), PIL.Image.Resampling.NEAREST)

        self.assertAlmostEqual(
            1.0, sharpness_of(_jpeg(large)) / sharpness_of(_jpeg(small)), delta=0.05
        )

    def test_a_small_crop_enlarged_to_the_size_is_less_sharp(self) -> None:
        small = _checkerboard(32)
        large = _checkerboard(224)

        self.assertLess(5 * sharpness_of(_jpeg(small)), sharpness_of(_jpeg(large)))

    def test_bytes_that_are_no_picture_have_none(self) -> None:
        self.assertIsNone(sharpness_of(b"not a picture"))

    def test_an_empty_crop_has_none(self) -> None:
        self.assertIsNone(sharpness_of(b""))


class RelativeSizeTest(SimpleTestCase):
    def test_the_box_height_over_the_shorter_side_of_the_picture(self) -> None:
        self.assertEqual(0.5, relative_size(BOX, WIDTH, HEIGHT))
        self.assertEqual(0.5, relative_size(BOX, HEIGHT, WIDTH))
        self.assertEqual(0.25, relative_size(BOX, 480, 240))

    def test_a_tall_face_in_a_portrait_picture_is_more_than_one(self) -> None:
        self.assertEqual(1.5, relative_size((0, 100, 300, 0), 200, 400))


class SaveDetectedFaceMeasuresTest(TestCase):
    def test_the_face_keeps_its_det_score_size_and_sharpness(self) -> None:
        photo = create_test_photo(owner=create_test_user())
        detected = DetectedFace(_stripes(), BOX, det_score=0.875, relative_size=0.5)

        saved = save_detected_face(photo, detected, "measured.jpg", None, None)

        face = Face.objects.get(pk=saved.pk)
        self.addCleanup(face.image.delete, save=False)
        self.assertEqual(0.875, face.det_score)
        self.assertEqual(0.5, face.relative_size)
        with open(face.image.path, "rb") as crop:
            self.assertEqual(sharpness_of(crop.read()), face.sharpness)
        self.assertGreater(face.sharpness, 0.0)

    def test_the_crop_is_measured_before_the_face_is_saved(self) -> None:
        detected = DetectedFace(_stripes(), BOX)

        self.assertEqual(sharpness_of(detected.jpeg), detected.sharpness)


class FaceListMeasuresTest(TestCase):
    def test_the_face_list_sends_the_measures(self) -> None:
        user = create_test_user()
        client = APIClient()
        client.force_authenticate(user=user)
        person = create_test_person(cluster_owner=user)
        photo = create_test_photo(owner=user)
        measured = create_test_face(
            photo=photo,
            person=person,
            det_score=0.875,
            sharpness=12.5,
            relative_size=0.25,
        )
        unmeasured = create_test_face(photo=photo, person=person)

        response = client.get(
            reverse("faces-list"), {"person": person.id, "inferred": "false"}
        )

        self.assertEqual(200, response.status_code)
        rows = {row["id"]: row for row in response.data["results"]}
        self.assertEqual(
            (0.875, 12.5, 0.25),
            tuple(
                rows[measured.id][key]
                for key in ("det_score", "sharpness", "relative_size")
            ),
        )
        self.assertEqual(
            (None, None, None),
            tuple(
                rows[unmeasured.id][key]
                for key in ("det_score", "sharpness", "relative_size")
            ),
        )


class MeasureFacesTestCase(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.photo = self._photo(self.user)
        self.crop = _jpeg(_stripes())

    def _photo(self, owner: User) -> Photo:
        photo = create_test_photo(owner=owner)
        path = photo.thumbnail.thumbnail_big.path
        os.makedirs(os.path.dirname(path), exist_ok=True)
        PIL.Image.new("RGB", (WIDTH, HEIGHT), "white").save(path)
        self.addCleanup(os.remove, path)
        return photo

    def _face(
        self,
        photo: Photo | None = None,
        box: tuple[int, int, int, int] = BOX,
        crop: bool = True,
        image: str | None = "",
        **fields: object,
    ) -> Face:
        top, right, bottom, left = box
        face = create_test_face(
            photo=photo or self.photo,
            image=image,
            location_top=top,
            location_right=right,
            location_bottom=bottom,
            location_left=left,
            **fields,
        )
        if crop:
            write_crop(face, face.photo, self.crop)
            Face.objects.filter(pk=face.pk).update(image=face.image.name)
            self.addCleanup(face.image.delete, save=False)
        return Face.objects.get(pk=face.pk)

    def measures(self, face: Face) -> tuple[float | None, float | None]:
        face.refresh_from_db()
        return face.sharpness, face.relative_size


class TurnMeasuresTest(MeasureFacesTestCase):
    def test_a_quarter_turn_measures_the_turned_box_on_the_turned_thumbnail(
        self,
    ) -> None:
        face = self._face(box=(20, 70, 80, 30), relative_size=0.5, sharpness=1.5)
        Thumbnail.objects.filter(pk=self.photo.pk).update(
            unrendered_turn={"orientation": 6, "size": [WIDTH, HEIGHT]}
        )

        turn_face_boxes(self.photo, None)

        sharpness, size = self.measures(face)
        self.assertEqual(1.5, sharpness)
        self.assertAlmostEqual(40 / HEIGHT, size)


class MeasureFacesTest(MeasureFacesTestCase):
    def test_a_face_gets_the_sharpness_of_its_crop_and_its_relative_size(
        self,
    ) -> None:
        face = self._face()

        measured = measure_faces(Face.objects.all())

        self.assertEqual(1, measured)
        self.assertEqual((sharpness_of(self.crop), 0.5), self.measures(face))
        self.assertIsNone(face.det_score)

    def test_measured_faces_are_left_as_they_are(self) -> None:
        face = self._face(sharpness=1.5, relative_size=0.75)

        measured = measure_faces(Face.objects.all())

        self.assertEqual(0, measured)
        self.assertEqual((1.5, 0.75), self.measures(face))

    def test_a_face_without_a_crop_gets_its_relative_size_only(self) -> None:
        face = self._face(crop=False)

        measure_faces(Face.objects.all())

        self.assertEqual((None, 0.5), self.measures(face))

    def test_a_face_of_a_later_video_frame_gets_its_sharpness_only(self) -> None:
        face = self._face(video_time=3.0)

        measure_faces(Face.objects.all())

        self.assertEqual((sharpness_of(self.crop), None), self.measures(face))

    def test_a_deleted_face_is_measured_too(self) -> None:
        face = self._face(deleted=True)

        measure_faces(Face.objects.all())

        self.assertEqual((sharpness_of(self.crop), 0.5), self.measures(face))

    def test_a_box_past_the_big_thumbnail_is_measured_inside_it(self) -> None:
        face = self._face(box=(90, 100, 150, 40), crop=False)

        measure_faces(Face.objects.all())

        self.assertEqual((None, 0.25), self.measures(face))

    def test_a_crop_that_cannot_be_read_leaves_the_sharpness_empty(self) -> None:
        face = self._face(crop=False, image="faces/gone.jpg")

        measure_faces(Face.objects.all())

        self.assertEqual((None, 0.5), self.measures(face))

    def test_an_empty_crop_file_leaves_the_sharpness_empty(self) -> None:
        face = self._face()
        with open(face.image.path, "wb"):
            pass

        measure_faces(Face.objects.all())

        self.assertEqual((None, 0.5), self.measures(face))

    def test_a_missing_crop_file_is_skipped_without_a_warning(self) -> None:
        face = self._face(crop=False, image="faces/gone.jpg")

        with self.assertNoLogs(measures.logger, "WARNING"):
            measure_faces(Face.objects.all())

        self.assertEqual((None, 0.5), self.measures(face))

    def test_a_photo_being_rendered_is_left_for_the_next_run(self) -> None:
        face = self._face()

        with patch.object(measures, "picture_of", return_value=None):
            measured = measure_faces(Face.objects.all())

        self.assertEqual(0, measured)
        self.assertEqual((None, None), self.measures(face))

    def test_a_face_moved_meanwhile_is_not_measured(self) -> None:
        face = self._face()

        def move_then_lock(picture: FacePicture) -> bool:
            Face.objects.filter(pk=face.pk).update(location_top=10)
            return True

        with patch.object(measures, "lock_picture", side_effect=move_then_lock):
            measured = measure_faces(Face.objects.all())

        self.assertEqual(0, measured)
        self.assertEqual((None, None), self.measures(face))

    def test_a_face_given_another_crop_meanwhile_is_not_measured(self) -> None:
        face = self._face()

        def recut_then_lock(picture: FacePicture) -> bool:
            Face.objects.filter(pk=face.pk).update(image="faces/recut.jpg")
            return True

        with patch.object(measures, "lock_picture", side_effect=recut_then_lock):
            measure_faces(Face.objects.all())

        self.assertEqual((None, None), self.measures(face))

    def test_a_face_removed_meanwhile_stays_removed(self) -> None:
        face = self._face()

        def remove_then_lock(picture: FacePicture) -> bool:
            Face.objects.filter(pk=face.pk).delete()
            return True

        with patch.object(measures, "lock_picture", side_effect=remove_then_lock):
            measured = measure_faces(Face.objects.all())

        self.assertEqual(0, measured)
        self.assertFalse(Face.objects.filter(pk=face.pk).exists())

    def test_progress_is_reported_before_the_first_and_after_the_last_photo(
        self,
    ) -> None:
        self._face()
        self._face(self._photo(self.user))
        reported: list[tuple[int, int]] = []

        measure_faces(Face.objects.all(), progress=lambda *done: reported.append(done))

        self.assertEqual([(0, 2), (2, 2)], reported)


def _no_faces(url: str, **kwargs: object) -> requests.Response:
    response = requests.Response()
    response.status_code = 200
    response._content = b'{"face_locations": [], "encodings": [], "det_scores": []}'
    response.headers["Content-Type"] = "application/json"
    response.url = url
    return response


@override_settings(FEATURE_FACE_DETECTION=True)
class ScanFacesMeasuresTest(MeasureFacesTestCase):
    def setUp(self) -> None:
        super().setUp()
        no_regions = patch.object(extractor, "extract_from_exif", return_value=None)
        no_regions.start()
        self.addCleanup(no_regions.stop)
        for name in ("generate_face_embeddings", "cluster_all_faces"):
            tail = patch.object(processing_jobs, name)
            tail.start()
            self.addCleanup(tail.stop)

    def test_scan_faces_leaves_the_measures_to_the_upgrade_task(self) -> None:
        Photo.objects.filter(pk=self.photo.pk).update(faces_scanned_at=timezone.now())
        face = self._face()

        with patch.object(sidecars.http, "post", side_effect=_no_faces):
            scan_faces(self.user, uuid.uuid4())

        self.assertEqual((None, None), self.measures(face))


class MeasureFacesJobTest(MeasureFacesTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.admin = create_test_user(is_admin=True)
        self.job = create_test_job(self.admin, LongRunningJob.JOB_MEASURE_FACES)

    def test_the_job_measures_every_users_faces_and_counts_them(self) -> None:
        face = self._face()
        others = self._face(self._photo(create_test_user()))
        self._face(crop=False, image="faces/gone.jpg", video_time=3.0)

        measures.measure_faces_job(self.admin, self.job.job_id)

        self.job.refresh_from_db()
        self.assertTrue(self.job.finished)
        self.assertFalse(self.job.failed)
        self.assertEqual((2, 1), (self.job.result["measured"], self.job.result["left"]))
        self.assertEqual((2, 2), (self.job.progress_current, self.job.progress_target))
        self.assertEqual((sharpness_of(self.crop), 0.5), self.measures(face))
        self.assertEqual((sharpness_of(self.crop), 0.5), self.measures(others))

    def test_a_cancelled_job_stops(self) -> None:
        face = self._face()

        with patch.object(
            LongRunningJob, "stop_if_cancelled", side_effect=JobCancelledError("job")
        ):
            measures.measure_faces_job(self.admin, self.job.job_id)

        self.job.refresh_from_db()
        self.assertFalse(self.job.failed)
        self.assertIsNone(self.job.result)
        self.assertEqual((None, None), self.measures(face))

    def test_an_unexpected_error_fails_the_job(self) -> None:
        with patch.object(
            measures, "measure_faces", side_effect=RuntimeError("database gone")
        ):
            measures.measure_faces_job(self.admin, self.job.job_id)

        self.job.refresh_from_db()
        self.assertTrue(self.job.failed)


class MeasureFacesSeedingTest(TestCase):
    def seed(self) -> set[str]:
        migration_0286.seed_upgrade_task(global_apps, None)
        return set(UpgradeTaskState.objects.values_list("key", flat=True))

    def test_a_database_without_faces_gets_no_row(self) -> None:
        self.assertEqual(set(), self.seed())

    def test_faces_seed_the_measures(self) -> None:
        create_test_face(photo=create_test_photo(owner=create_test_user()))

        self.assertEqual({"measure_faces"}, self.seed())
        self.assertEqual({"measure_faces"}, self.seed())


class MeasureFacesCommandTest(MeasureFacesTestCase):
    def test_the_command_measures_the_faces_of_one_user(self) -> None:
        face = self._face()
        others = self._face(self._photo(create_test_user()))
        out = StringIO()

        call_command("measure_faces", "--user", self.user.username, stdout=out)

        self.assertIn("1/1 photos measured", out.getvalue())
        self.assertIn("Measured 1 face(s).", out.getvalue())
        self.assertEqual((sharpness_of(self.crop), 0.5), self.measures(face))
        self.assertEqual((None, None), self.measures(others))

    def test_the_command_counts_the_faces_it_could_not_measure(self) -> None:
        self._face()
        self._face(crop=False, image="faces/gone.jpg")
        out = StringIO()

        call_command("measure_faces", stdout=out)

        self.assertIn(
            "Measured 2 face(s); 1 face(s) could not be measured", out.getvalue()
        )

    def test_an_unknown_user_is_an_error(self) -> None:
        with self.assertRaises(CommandError):
            call_command("measure_faces", "--user", "nobody", stdout=StringIO())
