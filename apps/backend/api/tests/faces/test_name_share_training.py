import uuid

from django.db import transaction

from api.faces.classify import train_faces
from api.faces.name_answers import (
    Answer,
    accept_name,
    reject_name,
    restore_name,
)
from api.faces.name_matching import match_shared_names
from api.faces.shared_names import SuggestionView, live_suggestions
from api.models import Face, Person, User

from .test_name_matching import NameMatchingCase, axis, near

VIEW = SuggestionView("clustering", 0.7)


class NameShareTrainingTest(NameMatchingCase):
    def train(self, user: User) -> None:
        self.assertTrue(train_faces(user, uuid.uuid4()))
        match_shared_names(self.ben.pk)

    def suggested(self) -> list[int]:
        live = live_suggestions(self.ben, VIEW)
        return list(live.values_list("source_person", flat=True))

    def test_a_no_holds_through_training_until_it_is_taken_back(self):
        gerda = self.named(self.anna, "Gerda", axis(0))
        face = self.face(self.ben, near(0, 0.8))
        self.train(self.ben)
        self.assertEqual([gerda.pk], self.suggested())

        reject_name(self.ben, gerda.pk, VIEW, None)
        for user in (self.ben, self.anna):
            self.train(user)
            self.assertEqual([], self.suggested())

        restore_name(self.ben, gerda.pk, [face.pk])
        self.train(self.ben)
        self.assertEqual([gerda.pk], self.suggested())

    def test_a_name_given_later_arrives_with_the_owners_training(self):
        self.face(self.ben, near(0, 0.8))
        self.train(self.ben)
        self.assertEqual([], self.suggested())

        gerda = self.named(self.anna, "Gerda", axis(0))
        self.train(self.anna)

        self.assertEqual([gerda.pk], self.suggested())

    def card_of_gerda(self) -> tuple[Person, list[Face], Face]:
        gerda = self.named(self.anna, "Gerda", axis(0))
        alike = [self.face(self.ben, near(0, 0.9, other=n)) for n in range(20, 24)]
        other = self.face(self.ben, near(0, 0.75, other=30))
        self.named(self.ben, "Heinz", axis(5), faces=4)
        match_shared_names(self.ben.pk)
        return gerda, alike, other

    def test_a_no_outlives_a_yes_on_the_same_card_and_the_next_training(self):
        for no_first in (True, False):
            with self.subTest(no_first=no_first), transaction.atomic():
                gerda, alike, refused = self.card_of_gerda()
                if no_first:
                    reject_name(self.ben, gerda.pk, VIEW, [refused.pk])
                yes = Answer("Gerda", [face.pk for face in alike])
                accepted = accept_name(self.ben, gerda.pk, VIEW, yes)
                self.assertEqual(4, len(accepted.face_ids))
                if not no_first:
                    reject_name(self.ben, gerda.pk, VIEW, [refused.pk])

                self.assertTrue(train_faces(self.ben, uuid.uuid4()))

                refused.refresh_from_db()
                self.assertNotEqual(accepted.person, refused.classification_person)
                self.assertNotEqual(accepted.person, refused.cluster_person)
                transaction.set_rollback(True)

    def test_a_no_taken_back_lets_training_suggest_again(self):
        gerda, alike, refused = self.card_of_gerda()
        reject_name(self.ben, gerda.pk, VIEW, [refused.pk])
        yes = Answer("Gerda", [face.pk for face in alike])
        accepted = accept_name(self.ben, gerda.pk, VIEW, yes)
        restore_name(self.ben, gerda.pk, [refused.pk])

        self.assertTrue(train_faces(self.ben, uuid.uuid4()))

        refused.refresh_from_db()
        self.assertEqual(accepted.person, refused.classification_person)
