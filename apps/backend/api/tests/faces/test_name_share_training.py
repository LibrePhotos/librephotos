import uuid

from api.faces.classify import train_faces
from api.faces.name_answers import reject_name, restore_name
from api.faces.name_matching import match_shared_names
from api.faces.shared_names import SuggestionView, live_suggestions
from api.models import NameMatching, User

from .test_name_matching import NameMatchingCase, axis, near

VIEW = SuggestionView("clustering", 0.7)


class NameShareTrainingTest(NameMatchingCase):
    def train(self, user: User) -> None:
        self.assertTrue(train_faces(user, uuid.uuid4()))
        match_shared_names(
            self.ben.pk, NameMatching.objects.get(pk=self.ben.pk).requests
        )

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
