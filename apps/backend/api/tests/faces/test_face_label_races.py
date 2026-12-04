from __future__ import annotations

from unittest.mock import patch

import numpy as np
from rest_framework.test import APIClient

from api.faces import classify, deduplicate, turned_faces
from api.faces.labels import relabel_faces
from api.metadata.photo_writer import rotate_photo
from api.models import Face, LongRunningJob
from api.tests.faces.face_race_support import FaceRaceTestCase, box_of
from api.tests.utils import (
    create_test_face,
    create_test_job,
    create_test_person,
    create_test_photo,
)
from api.thumbnails import render


class DrawnOnAnotherPictureTest(FaceRaceTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def _draw(self, **displayed: int):
        return self.client.post(
            "/api/addface/",
            {
                "photo": str(self.photo.pk),
                "person_name": "Anna",
                "box": {"top": 0.15, "right": 0.45, "bottom": 0.45, "left": 0.2},
                **displayed,
            },
            format="json",
        )

    def _displayed(self) -> dict[str, int]:
        details = self.client.get(f"/api/photos/{self.photo.image_hash}/").json()
        return {"thumbnail_revision": details["thumbnail_revision"]}

    def _assert_refused(self, response) -> None:
        self.assertEqual(409, response.status_code, response.content)
        self.assertEqual("picture_changed", response.json()["errors"][0]["code"])
        self.assertEqual([], self.faces())
        self.assertEqual([], self.crops_on_disk())

    def test_a_box_drawn_before_the_photo_was_turned_is_refused(self):
        displayed = self._displayed()
        rotate_photo(self.fresh(), angle=180)

        self._assert_refused(self._draw(**displayed))

        self.assertEqual(201, self._draw(**self._displayed()).status_code)

    def test_a_client_that_does_not_say_what_it_showed_still_adds_a_face(self):
        rotate_photo(self.fresh(), angle=180)

        self.assertEqual(201, self._draw().status_code)

    def test_a_face_already_there_is_another_refusal(self):
        self._draw()

        response = self._draw(**self._displayed())

        self.assertEqual(409, response.status_code)
        self.assertEqual("conflict", response.json()["errors"][0]["code"])

    def test_a_photo_that_cannot_be_rendered_again_gets_the_face(self):
        with patch.object(render, "_render_big_thumbnail", side_effect=OSError):
            rotate_photo(self.fresh(), angle=-90)
            self._assert_refused(self._draw())
            self.run_repairs()

        response = self._draw(**self._displayed())

        self.assertEqual(201, response.status_code, response.content)
        self.assertEqual(1, len(self.faces()))

    def test_a_box_drawn_on_a_replaced_picture_is_refused(self):
        def replaced_meanwhile(thumbnail, box, fit):
            self.replace_file()

        with patch("api.views.faces._face_in_drawn_box", replaced_meanwhile):
            self._assert_refused(self._draw())

    def test_a_box_on_the_picture_as_it_is_is_saved(self):
        response = self._draw()

        self.assertEqual(201, response.status_code, response.content)
        self.assertEqual("Anna", self.faces()[0].person.name)


class LabelledWhileCleaningUpTest(FaceRaceTestCase):
    def setUp(self):
        super().setUp()
        self.anna = create_test_person(cluster_owner=self.user, name="Anna")

    def _label(self, face: Face) -> None:
        relabel_faces(self.user, Face.objects.filter(pk=face.pk), self.anna)

    def test_deduplicate_keeps_the_face_labelled_meanwhile(self):
        box = {
            "location_top": 60,
            "location_right": 260,
            "location_bottom": 180,
            "location_left": 140,
        }
        older = create_test_face(photo=self.photo, **box)
        newer = create_test_face(photo=self.photo, **box)
        compare = deduplicate.duplicate_face_ids
        labelled = []

        def labelled_meanwhile(faces):
            found = compare(faces)
            if not labelled:
                labelled.append(newer)
                self._label(newer)
            return found

        with patch.object(deduplicate, "duplicate_face_ids", labelled_meanwhile):
            deduplicate.deduplicate_faces_of_photos([self.photo.pk])

        self.assertEqual([newer], self.faces(), older)

    def test_the_turned_face_repair_keeps_the_face_labelled_meanwhile(self):
        stale = create_test_face(
            photo=self.photo,
            location_top=10,
            location_right=60,
            location_bottom=50,
            location_left=20,
        )
        Face.objects.filter(pk=stale.pk).update(encoding="")
        found = create_test_face(
            photo=self.photo,
            location_top=60,
            location_right=260,
            location_bottom=180,
            location_left=140,
        )
        ben = create_test_person(cluster_owner=self.user, name="Ben")
        relabel_faces(self.user, Face.objects.filter(pk=stale.pk), ben)

        def turned(photo, faces):
            self._label(found)
            return [((10, 60, 50, 20), (60, 260, 180, 140))]

        with patch.object(turned_faces, "turned_regions", turned):
            turned_faces.repair_turned_faces([self.user])

        self.assertEqual(
            self.anna.pk, Face.objects.filter(pk=found.pk).first().person_id
        )
        self.assertEqual((10, 60, 50, 20), box_of(Face.objects.get(pk=stale.pk)))


class RejectedWhileTrainingTest(FaceRaceTestCase):
    def setUp(self):
        super().setUp()
        self.anna = create_test_person(cluster_owner=self.user, name="Anna")
        self.ben = create_test_person(cluster_owner=self.user, name="Ben")
        for person, value in ((self.anna, 0.0), (self.ben, 1.0)):
            for index in range(4):
                create_test_face(
                    photo=create_test_photo(owner=self.user),
                    person=person,
                    encoding=np.array([value, 1 - value, 0.1 * index, 0.2])
                    .tobytes()
                    .hex(),
                )
        self.face = create_test_face(
            photo=self.photo,
            classification_person=self.anna,
            encoding=np.array([0.0, 1.0, 0.1, 0.2]).tobytes().hex(),
        )

    def _train(self, meanwhile) -> Face:
        store = classify.store_predictions

        def changed_meanwhile(faces):
            meanwhile()
            store(faces)

        job = create_test_job(
            started_by=self.user, job_type=LongRunningJob.JOB_TRAIN_FACES
        )
        with patch.object(classify, "store_predictions", changed_meanwhile):
            classify.train_and_predict(self.user, job)
        return Face.objects.get(pk=self.face.pk)

    def test_a_person_rejected_meanwhile_is_not_suggested(self):
        face = self._train(
            lambda: relabel_faces(self.user, Face.objects.filter(pk=self.face.pk), None)
        )

        self.assertIn(self.anna, face.rejected_persons.all())
        self.assertNotEqual(self.anna.pk, face.classification_person_id)
        self.assertNotEqual(self.anna.pk, face.cluster_person_id)

    def test_a_face_labelled_meanwhile_gets_no_suggestion(self):
        face = self._train(
            lambda: relabel_faces(
                self.user, Face.objects.filter(pk=self.face.pk), self.ben
            )
        )

        self.assertEqual(self.ben.pk, face.person_id)
        self.assertIsNone(face.classification_person_id)
        self.assertIsNone(face.cluster_person_id)
