from __future__ import annotations

import os
import shutil
import tempfile
import uuid
from collections.abc import Callable
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
from django.db import connection, transaction
from django.test import TransactionTestCase, override_settings
from PIL import Image

from api.directory_watcher import file_handlers
from api.faces import deduplicate, extractor, labels, photo_faces
from api.faces.labels import relabel_faces
from api.faces.merge import merge_people
from api.faces.photo_faces import box_of, extract_faces
from api.models import Face, Person, Photo
from api.models.person import PersonQuerySet, recount_people
from api.models.photo_search import PhotoSearch
from api.serializers.person import PersonSerializer
from api.tests.derived_race_threads import HOLDER, WAITER, HeldRace
from api.tests.utils import (
    create_test_face,
    create_test_person,
    create_test_photo,
    create_test_user,
)

type FaceBox = tuple[int, int, int, int]

OLD_FACE: FaceBox = (20, 80, 60, 40)
NEW_FACE: FaceBox = (100, 250, 180, 170)
OLD_WIDTH = 300
NEW_WIDTH = 301


def location(box: FaceBox) -> dict[str, int]:
    top, right, bottom, left = box
    return {
        "location_top": top,
        "location_right": right,
        "location_bottom": bottom,
        "location_left": left,
    }


@override_settings(FEATURE_FACE_DETECTION=True)
class FaceRacePostgresTest(TransactionTestCase):
    def setUp(self) -> None:
        if connection.vendor != "postgresql":
            self.skipTest("two connections; SQLite serializes the two transactions")
        media_root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media_root, True)
        override = override_settings(MEDIA_ROOT=media_root)
        override.enable()
        self.addCleanup(override.disable)
        self.user = create_test_user()
        self.photo = create_test_photo(owner=self.user)
        self.draw(self.photo, OLD_WIDTH)
        for target, name, replacement in (
            (extractor, "extract_from_face_service", self.detect),
            (extractor, "extract_from_exif", lambda *args, **kwargs: []),
        ):
            patcher = patch.object(target, name, replacement)
            patcher.start()
            self.addCleanup(patcher.stop)
        self.race = HeldRace()

    def draw(self, photo: Photo, width: int) -> None:
        path = photo.thumbnail.thumbnail_big.path
        os.makedirs(os.path.dirname(path), exist_ok=True)
        Image.new("RGB", (width, 200), "white").save(path)

    def detect(self, path: str) -> list[extractor.FaceLocation]:
        with Image.open(path) as picture:
            box = NEW_FACE if picture.width == NEW_WIDTH else OLD_FACE
        return [(*box, None, np.array([1.0, 0.0, 0.0, 0.0]), None)]

    def hold_after[**P, R](self, work: Callable[P, R]) -> Callable[P, R]:
        def held(*args: P.args, **kwargs: P.kwargs) -> R:
            answer = work(*args, **kwargs)
            self.race.hold_once()
            return answer

        return held

    def scan(self) -> None:
        extract_faces(Photo.objects.get(pk=self.photo.pk))

    def rekey(self) -> None:
        with transaction.atomic():
            photo = Photo.objects.select_for_update().get(pk=self.photo.pk)
            file_handlers._discard_faces(photo)
            photo.image_hash = uuid.uuid4().hex
            photo.save(update_fields=["image_hash"])
            self.draw(photo, NEW_WIDTH)

    def person(self, name: str, box: FaceBox | None = None) -> tuple[Person, Face]:
        person = create_test_person(
            name=name, kind=Person.KIND_USER, cluster_owner=self.user
        )
        face = create_test_face(
            photo=self.photo, person=person, **location(box or OLD_FACE)
        )
        return person, face

    def test_a_face_two_scans_find_is_saved_once(self) -> None:
        held = self.hold_after(photo_faces._save_new_faces)
        with patch.object(photo_faces, "_save_new_faces", held):
            self.race.run(hold=self.scan, wait=self.scan)

        self.assertEqual({HOLDER, WAITER}, self.race.finished)
        self.assertTrue(self.race.blocked)
        self.assertEqual(1, Face.objects.filter(photo=self.photo).count())

    def test_a_scan_waits_for_the_rekey_and_reads_the_new_picture(self) -> None:
        held = self.hold_after(file_handlers._discard_faces)
        with patch.object(file_handlers, "_discard_faces", held):
            self.race.run(hold=self.rekey, wait=self.scan)

        self.assertEqual({HOLDER, WAITER}, self.race.finished)
        self.assertTrue(self.race.blocked)
        (face,) = Face.objects.filter(photo=self.photo)
        self.assertEqual(NEW_FACE, box_of(face))

    def test_a_label_and_a_rekey_do_not_wait_for_each_other(self) -> None:
        anna, face = self.person("Anna")
        ben, _ = self.person("Ben", NEW_FACE)
        real = PersonQuerySet.lock_for_update

        def hold_after_locking(people: PersonQuerySet) -> set[int]:
            locked = real(people)
            self.race.hold_once()
            return locked

        with patch.object(PersonQuerySet, "lock_for_update", hold_after_locking):
            self.race.run(
                hold=lambda: relabel_faces(
                    self.user, Face.objects.filter(pk=face.pk), ben
                ),
                wait=self.rekey,
            )

        self.assertEqual({HOLDER, WAITER}, self.race.finished)
        self.assertFalse(Face.objects.filter(photo=self.photo).exists())
        for person in Person.objects.filter(pk__in=[anna.pk, ben.pk]):
            self.assertEqual(0, person.face_count)

    def rekey_held_once_locked(self) -> None:
        with transaction.atomic():
            photo = Photo.objects.select_for_update().get(pk=self.photo.pk)
            self.race.hold_once()
            file_handlers._discard_faces(photo)

    def test_a_default_cover_waits_for_the_rekey_without_the_person(self) -> None:
        anna, _ = self.person("Anna")

        self.race.run(
            hold=self.rekey_held_once_locked,
            wait=lambda: recount_people([anna.pk]),
        )

        self.assertEqual({HOLDER, WAITER}, self.race.finished)
        self.assertTrue(self.race.blocked)
        self.assertIsNone(Person.objects.get(pk=anna.pk).cover_photo)

    def label_while_its_photo_is_locked(self) -> Person:
        _, face = self.person("Anna")
        ben = create_test_person(name="Ben", cluster_owner=self.user)

        def turn() -> None:
            with transaction.atomic():
                Photo.objects.select_for_update().get(pk=self.photo.pk)
                self.race.hold_once()

        self.race.run(
            hold=turn,
            wait=lambda: relabel_faces(self.user, Face.objects.filter(pk=face.pk), ben),
        )

        self.assertEqual({HOLDER, WAITER}, self.race.finished)
        ben.refresh_from_db()
        self.assertEqual(1, ben.face_count)
        return ben

    def test_a_person_whose_only_photo_is_locked_gets_its_cover_afterwards(
        self,
    ) -> None:
        ben = self.label_while_its_photo_is_locked()

        self.assertEqual(self.photo.pk, ben.cover_photo_id)

    def test_a_label_is_no_error_when_choosing_the_cover_afterwards_fails(self) -> None:
        failing = patch("api.models.person._choose_cover_later", side_effect=OSError)
        with failing, self.assertLogs("django.db.backends.base", "ERROR"):
            ben = self.label_while_its_photo_is_locked()

        self.assertIsNone(ben.cover_photo_id)

    def person_covered_by_another_photo(self) -> tuple[Person, Photo]:
        anna, _ = self.person("Anna")
        covered = create_test_photo(owner=self.user)
        cover = create_test_face(photo=covered, person=anna, **location(OLD_FACE))
        Person.objects.filter(pk=anna.pk).update(cover_photo=covered, cover_face=cover)
        return anna, covered

    def run_against_a_rekey_of_the_cover(
        self, covered: Photo, work: Callable[[], object]
    ) -> None:
        real = PersonQuerySet.lock_for_update

        def hold_after_locking(people: PersonQuerySet) -> set[int]:
            locked = real(people)
            self.race.hold_once()
            return locked

        def rekey() -> None:
            with transaction.atomic():
                photo = Photo.objects.select_for_update().get(pk=covered.pk)
                file_handlers._discard_faces(photo)

        with patch.object(PersonQuerySet, "lock_for_update", hold_after_locking):
            self.race.run(hold=work, wait=rekey)
        self.assertTrue(self.race.blocked)
        self.assertEqual({HOLDER, WAITER}, self.race.finished)

    def test_a_person_named_twice_in_a_file_and_a_rekey_of_the_cover(self) -> None:
        anna, covered = self.person_covered_by_another_photo()
        Face.objects.filter(photo=self.photo).delete()
        regions = [(*OLD_FACE, "Anna"), (*NEW_FACE, "Anna")]

        with patch.object(extractor, "extract_from_exif", lambda *a, **k: regions):
            self.run_against_a_rekey_of_the_cover(covered, self.scan)

        anna.refresh_from_db()
        self.assertEqual((2, self.photo.pk), (anna.face_count, anna.cover_photo_id))

    def test_a_merge_and_a_rekey_of_the_cover(self) -> None:
        anna, covered = self.person_covered_by_another_photo()
        ben, _ = self.person("Ben", NEW_FACE)

        self.run_against_a_rekey_of_the_cover(
            covered, lambda: merge_people(self.user, ben, anna)
        )

        anna.refresh_from_db()
        self.assertEqual((2, self.photo.pk), (anna.face_count, anna.cover_photo_id))

    def merge_against_a_rekey_of_the_photo(self) -> Person:
        anna, _ = self.person_covered_by_another_photo()
        ben, _ = self.person("Ben", NEW_FACE)
        create_test_face(
            photo=self.photo,
            cluster_person=ben,
            classification_person=ben,
            **location(OLD_FACE),
        )
        self.run_against_a_rekey_of_the_cover(
            self.photo, lambda: merge_people(self.user, ben, anna)
        )
        return anna

    def test_a_merge_and_a_rekey_of_a_photo_without_a_search_row(self) -> None:
        PhotoSearch.objects.filter(photo=self.photo).delete()

        anna = self.merge_against_a_rekey_of_the_photo()

        self.assertFalse(Person.objects.filter(name="Ben").exists())
        self.assertFalse(Face.objects.filter(photo=self.photo).exists())
        self.assertNotEqual(self.photo.pk, anna.cover_photo_id)

    def test_a_merge_of_a_person_suggested_twice_and_a_rekey_of_the_photo(self) -> None:
        PhotoSearch.objects.get_or_create(photo=self.photo)

        self.merge_against_a_rekey_of_the_photo()

        self.assertFalse(Person.objects.filter(name="Ben").exists())
        self.assertFalse(Face.objects.filter(photo=self.photo).exists())

    def test_a_chosen_cover_waits_for_its_photo_before_the_person(self) -> None:
        anna, _ = self.person("Anna")

        def choose() -> Person:
            request = SimpleNamespace(user=self.user)
            serializer = PersonSerializer(context={"request": request})
            return serializer.update(
                Person.objects.get(pk=anna.pk), {"cover_photo": str(self.photo.pk)}
            )

        self.race.run(hold=self.rekey_held_once_locked, wait=choose)

        self.assertEqual({HOLDER, WAITER}, self.race.finished)
        self.assertTrue(self.race.blocked)
        chosen = Person.objects.get(pk=anna.pk)
        self.assertEqual(self.photo.pk, chosen.cover_photo_id)
        self.assertIsNone(chosen.cover_face)

    def test_deduplicate_keeps_a_face_being_labelled(self) -> None:
        anna, _ = self.person("Anna", NEW_FACE)
        first = create_test_face(photo=self.photo, **location(OLD_FACE))
        second = create_test_face(photo=self.photo, **location(OLD_FACE))
        with patch.object(
            labels, "_locked_faces", self.hold_after(labels._locked_faces)
        ):
            self.race.run(
                hold=lambda: relabel_faces(
                    self.user, Face.objects.filter(pk=second.pk), anna
                ),
                wait=lambda: deduplicate.deduplicate_faces_of_photos([self.photo.pk]),
            )

        self.assertEqual({HOLDER, WAITER}, self.race.finished)
        self.assertFalse(Face.objects.filter(pk=first.pk).exists())
        self.assertEqual(anna.pk, Face.objects.get(pk=second.pk).person_id)
