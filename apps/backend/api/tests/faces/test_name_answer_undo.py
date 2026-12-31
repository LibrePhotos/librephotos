import uuid

from django.db import transaction

from api.faces.classify import rejected_people_of, train_faces
from api.faces.labels import labels_of, relabel_faces, restore_labels
from api.faces.merge import merge_people
from api.faces.name_matching import match_shared_names
from api.faces.photo_faces import _reconcile_xmp_face_name as name_from_file
from api.faces.photo_faces import box_of
from api.models import Face, NameAcceptance, NameRejection
from api.tests.utils import create_test_person, create_test_shared_person

from .test_name_answers import BOX, barred
from .test_name_matching import NameMatchingCase, axis, near
from .test_name_suggestions_api import NameSuggestionCase


class NameAnswerUndoTest(NameSuggestionCase):
    def setUp(self) -> None:
        super().setUp()
        self.peter = create_test_person(cluster_owner=self.ben, name="Peter")
        self.own_face(person=self.peter)
        self.before, self.first, self.second, self.after = (
            self.suggested() for _ in range(4)
        )

    def answer_all(self) -> dict:
        self.answer("reject", face_ids=[self.before.pk])
        yes = [self.first.pk, self.second.pk]
        body = self.answer("accept", face_ids=yes, person_id=self.peter.pk).json()
        self.answer("reject", face_ids=[self.after.pk])
        return body

    def undo(self, body: dict, faces: list[Face]) -> None:
        wanted = {face.pk for face in faces}
        previous = [item for item in body["previous"] if item["id"] in wanted]
        response = self.client_ben.post(
            "/api/restore-face-labels/", {"faces": previous}, format="json"
        )
        self.assertEqual(200, response.status_code, response.content)

    def test_an_undone_same_person_leaves_no_trace(self):
        body = self.answer_all()
        for face in (self.before, self.after):
            self.assertEqual({self.peter.pk}, barred(face))

        self.undo(body, [self.first])
        for face in (self.before, self.after):
            self.assertEqual({self.peter.pk}, barred(face))

        self.undo(body, [self.second])
        self.answer("reject", face_ids=[self.first.pk])
        for face in (self.before, self.after, self.first):
            self.assertEqual(set(), barred(face))
            self.assertFalse(face.rejected_persons.exists())

    def test_another_name_for_the_face_ends_the_yes_too(self):
        self.answer("accept", face_ids=[self.first.pk], person_id=self.peter.pk)
        self.answer("reject", face_ids=[self.before.pk])
        karl = create_test_person(cluster_owner=self.ben, name="Karl")

        relabel_faces(self.ben, Face.objects.filter(pk=self.first.pk), karl)

        self.assertEqual(set(), barred(self.before))

    def test_a_no_taken_back_keeps_the_users_own_not_this_person(self):
        self.before.rejected_persons.add(self.peter)
        self.answer_all()

        self.answer("restore", face_ids=[self.before.pk, self.after.pk])

        self.assertEqual({self.peter.pk}, barred(self.before))
        self.assertEqual(set(), barred(self.after))

    def test_a_merge_of_an_accepted_and_a_refused_name_counts_at_once(self):
        other = create_test_shared_person(self.anna, "Oma Gerda")
        self.answer("accept", face_ids=[self.first.pk], person_id=self.peter.pk)
        refused = self.suggested(other)
        self.answer("reject", other.pk, face_ids=[refused.pk])
        for source in (self.gerda, other):
            NameRejection.objects.get_or_create(face=self.after, source_person=source)
        self.assertEqual(set(), barred(refused))

        merge_people(self.anna, other, self.gerda)

        self.assertEqual({self.peter.pk}, barred(refused))
        self.assertEqual(1, NameRejection.objects.filter(face=self.after).count())

    def test_the_answers_of_another_user_do_not_count(self):
        carla = create_test_person(cluster_owner=self.anna, name="Carla")
        face = self.own_face()
        Face.objects.filter(pk=face.pk).update(person=carla)
        NameAcceptance.objects.create(face=face, source_person=self.gerda, person=carla)

        self.answer("reject", face_ids=[self.before.pk])

        self.assertEqual(set(), barred(self.before))

    def test_naming_by_hand_leaves_out_a_face_with_a_no(self):
        self.answer("accept", face_ids=[self.first.pk], person_id=self.peter.pk)
        named, twin = self.own_face(**BOX), self.suggested(**BOX)
        self.in_a_burst(named, twin)
        self.answer("reject", face_ids=[twin.pk])
        body = {"face_ids": [named.pk], "person_name": "Peter"}

        labelled = self.client_ben.post("/api/labelfaces", body, format="json")

        self.assertEqual(200, labelled.status_code, labelled.content)
        named.refresh_from_db()
        twin.refresh_from_db()
        self.assertEqual((self.peter, None), (named.person, twin.person))
        self.assertIn(twin.pk, rejected_people_of([twin.pk]))

    def test_the_name_in_the_file_does_not_overrule_a_no(self):
        self.answer("accept", face_ids=[self.first.pk], person_id=self.peter.pk)
        face = self.suggested(**BOX)
        self.answer("reject", face_ids=[face.pk])

        self.assertFalse(name_from_file(face.photo, self.peter, box_of(face)))
        self.answer("restore", face_ids=[face.pk])
        self.assertTrue(name_from_file(face.photo, self.peter, box_of(face)))

    def test_the_name_in_the_file_counts_again_after_the_undo(self):
        body = self.answer(
            "accept", face_ids=[self.first.pk], person_id=self.peter.pk
        ).json()
        face = self.suggested(**BOX)
        self.answer("reject", face_ids=[face.pk])

        self.undo(body, [self.first])

        self.assertTrue(name_from_file(face.photo, self.peter, box_of(face)))


class NameAnswerUndoTrainingTest(NameMatchingCase):
    def test_training_suggests_the_person_again_after_the_undo(self):
        gerda = self.named(self.anna, "Gerda", axis(0))
        yes, no = (self.face(self.ben, near(0, 0.9, other=n)) for n in (20, 21))
        grandma = self.named(self.ben, "Grandma", near(0, 0.9, other=22), faces=4)
        self.named(self.ben, "Heinz", axis(5), faces=4)
        NameRejection.objects.create(face=no, source_person=gerda)
        for undone in (False, True):
            with self.subTest(undone=undone), transaction.atomic():
                before = labels_of(yes)
                Face.objects.filter(pk=yes.pk).update(person=grandma)
                NameAcceptance.objects.create(
                    face=yes, source_person=gerda, person=grandma
                )
                if undone:
                    restore_labels(self.ben, [before])

                self.assertTrue(train_faces(self.ben, uuid.uuid4()))
                match_shared_names(self.ben.pk)

                no.refresh_from_db()
                suggested = grandma if undone else None
                guess = no.classification_person
                self.assertEqual(suggested, guess if guess == grandma else None)
                transaction.set_rollback(True)
