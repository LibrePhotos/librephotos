from __future__ import annotations

import uuid
from collections.abc import Callable
from datetime import timedelta
from unittest.mock import patch

from django.test import SimpleTestCase, override_settings
from django.utils import timezone
from PIL import Image

from api.faces import extractor, photo_faces
from api.faces.geometry import calculate_iou
from api.faces.photo_faces import box_of, extract_faces
from api.metadata import face_regions, photo_writer
from api.metadata.orientation import region_to_display, region_turned
from api.metadata.photo_writer import FIELD_WRITERS, rotate_photo, write_photo_metadata
from api.models import Face, Person, Photo, User
from api.tests.faces.face_race_support import FaceRaceTestCase
from api.tests.metadata.exiftool_harness import RealExifToolTestCase
from api.tests.utils import create_test_face, create_test_person, create_test_user
from api.thumbnails.render import exif_orientation_showing

ALICE = {
    "location_top": 10,
    "location_right": 40,
    "location_bottom": 30,
    "location_left": 16,
}


class RegionTurnedTest(SimpleTestCase):
    def test_a_region_turns_as_the_renderer_turns_the_picture(self) -> None:
        region = (0.2, 0.3, 0.1, 0.05)
        for orientation in range(1, 9):
            with self.subTest(orientation=orientation):
                self.assertEqual(
                    region_to_display(region, exif_orientation_showing(1, orientation)),
                    region_turned(region, orientation),
                )


class RegionsOfATurnedFileTest(RealExifToolTestCase):
    def setUp(self) -> None:
        super().setUp()
        user = create_test_user(
            save_metadata_to_disk=User.SaveMetadata.MEDIA_FILE,
            save_face_tags_to_disk=True,
        )
        self.photo = self.photo_for(self.make_image(), user, thumbnails=True)
        self.alice = create_test_person(
            name="Alice", kind=Person.KIND_USER, cluster_owner=user
        )
        create_test_face(photo=self.photo, person=self.alice, **ALICE)
        write_photo_metadata(
            self.photo, use_sidecar=False, metadata_types=["face_tags"]
        )

    def _fresh(self) -> Photo:
        return Photo.objects.select_related("thumbnail", "owner").get(pk=self.photo.pk)

    def _read_regions(self) -> list[Face]:
        with (
            patch("api.faces.photo_faces.feature_enabled", return_value=True),
            patch.object(extractor, "extract_from_face_service", return_value=[]),
        ):
            extract_faces(self._fresh())
        return list(Face.objects.filter(photo=self.photo))

    def _turn_in_librephotos_only(self) -> None:
        User.objects.filter(pk=self.photo.owner_id).update(
            save_metadata_to_disk=User.SaveMetadata.OFF
        )
        rotate_photo(self._fresh(), angle=-90)

    def _while_adopting(self, during: Callable[[], object]) -> None:
        adopt = photo_writer._adopt_written_orientation

        def adopt_later(photo: Photo, folded: int, combined: int) -> None:
            during()
            adopt(photo, folded, combined)

        with patch.object(photo_writer, "_adopt_written_orientation", adopt_later):
            FIELD_WRITERS["rotation"](self._fresh(), False)

    def test_regions_read_while_the_turn_goes_into_the_file(self) -> None:
        self._turn_in_librephotos_only()
        (turned,) = Face.objects.filter(photo=self.photo)
        expected = box_of(turned)
        turned.delete()

        self._while_adopting(self._read_regions)
        if self._fresh().faces_scanned_at is None:
            self._read_regions()

        (face,) = Face.objects.filter(photo=self.photo)
        self.assertGreater(calculate_iou(box_of(face), expected), 0.8, box_of(face))
        self.assertEqual(self.alice.pk, face.person_id)

    def _regions_written(self, photo: Photo | None = None) -> list[float]:
        build = "build_face_region_exiftool_args"
        with patch.object(face_regions, build, return_value={}) as built:
            face_regions.get_face_region_tags(photo or self._fresh(), False)
        ((region,), *_) = built.call_args.args
        return [round(region[side], 1) for side in ("x", "y", "w", "h")]

    def test_regions_written_once_the_turned_thumbnail_is_there_but_not_stored(
        self,
    ) -> None:
        before = self._regions_written()
        with patch("api.thumbnails.render.rotate_thumbnails", side_effect=OSError):
            self._turn_in_librephotos_only()
        path = self._fresh().thumbnail.thumbnail_big.path
        with Image.open(path) as thumbnail:
            turned = thumbnail.transpose(Image.Transpose.ROTATE_270)
        turned.save(path)

        self.assertEqual(before, self._regions_written())

    def test_regions_of_a_photo_loaded_before_it_was_turned(self) -> None:
        loaded = self._fresh()
        before = self._regions_written()
        self._turn_in_librephotos_only()

        self.assertEqual(before, self._regions_written(loaded))

    def test_regions_written_before_the_turn_is_rendered(self) -> None:
        self._turn_in_librephotos_only()
        (turned,) = Face.objects.filter(photo=self.photo)
        expected = box_of(turned)
        with patch("api.thumbnails.render.rotate_thumbnails", side_effect=OSError):
            rotate_photo(self._fresh(), flip_horizontal=True)
            write_photo_metadata(
                self._fresh(), use_sidecar=False, metadata_types=["face_tags"]
            )
        rotate_photo(self._fresh(), flip_horizontal=True)
        Face.objects.filter(photo=self.photo).delete()

        (face,) = self._read_regions()

        self.assertGreater(calculate_iou(box_of(face), expected), 0.8, box_of(face))


@override_settings(FEATURE_FACE_DETECTION=True)
class RegionsWhileTheFileIsWrittenTest(FaceRaceTestCase):
    def test_regions_of_a_file_being_written_are_read_again(self) -> None:
        self.regions = [(*self.first_face, "Anna")]
        Photo.objects.filter(pk=self.photo.pk).update(
            file_writer=uuid.uuid4(),
            file_writer_until=timezone.now() + timedelta(minutes=1),
        )

        self.scan_faces()

        self.assertEqual([], self.faces())
        self.assertIsNone(self.fresh().faces_scanned_at)
        self.assertEqual(photo_faces.MAX_READS, self.service.answered)

        Photo.objects.filter(pk=self.photo.pk).update(file_writer=None)
        self.next_scan()

        self.assertEqual("Anna", self.assert_one_face_of_the_picture().person.name)
