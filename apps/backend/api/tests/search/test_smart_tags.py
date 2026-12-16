import math
import random
from unittest.mock import patch

import requests
from django.test import TestCase
from rest_framework.test import APIClient

from api.models import Photo, SmartTag, SmartTagPhoto
from api.models.smart_tag import bump_revision
from api.search.semantic import OPENCLIP
from api.smart_tags import examples
from api.smart_tags.apply import NOTHING, apply_smart_tag, has_automatic_smart_tags
from api.smart_tags.classifier import learned, logistic, prototype
from api.smart_tags.suggestions import RankingUnavailableError
from api.smart_tags.training import current_scorer, smart_tag_of
from api.tests.utils import create_test_photo, create_test_tag, create_test_user

DIMENSIONS = 8


def _near(axis: int, rng: random.Random) -> list[float]:
    vector = [rng.gauss(0, 0.15) for _ in range(DIMENSIONS)]
    vector[axis] += 3.0
    return vector


def _cosine(left: list[float], right: list[float]) -> float:
    dot = sum(a * b for a, b in zip(left, right, strict=True))
    norms = math.sqrt(sum(a * a for a in left)) * math.sqrt(sum(b * b for b in right))
    return dot / norms


class FakeIndexResponse:
    def __init__(self, body: dict[str, object]) -> None:
        self.body = body

    def json(self) -> dict[str, object]:
        return self.body


def fake_index(service: str, path: str, *, json: dict, timeout: object):
    rows = []
    for photo in Photo.objects.filter(
        owner_id=json["user_id"], clip_embeddings_model=OPENCLIP
    ):
        score = _cosine(photo.get_clip_embeddings(), json["image_embedding"])
        if score >= json["threshold"]:
            rows.append((photo.image_hash, score))
    rows.sort(key=lambda row: -row[1])
    rows = rows[: json["n"]]
    return FakeIndexResponse(
        {
            "status": True,
            "result": [image_hash for image_hash, _ in rows],
            "scores": [score for _, score in rows],
        }
    )


def unavailable_index(service: str, path: str, *, json: dict, timeout: object):
    raise requests.ConnectionError("similarity sidecar down")


class SmartTagTestCase(TestCase):
    def setUp(self):
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        self.rng = random.Random(7)
        self.birds = [self._photo(0) for _ in range(12)]
        self.cats = [self._photo(1) for _ in range(12)]
        self.other = [self._photo(2 + index % 6) for index in range(24)]
        self.tag = create_test_tag(name="kingfisher", owner=self.user)
        index = patch(
            "api.smart_tags.suggestions.sidecars.post", side_effect=fake_index
        )
        text = patch(
            "api.smart_tags.training.calculate_query_embeddings",
            side_effect=requests.ConnectionError("tags sidecar down"),
        )
        self.index = index.start()
        text.start()
        self.addCleanup(index.stop)
        self.addCleanup(text.stop)

    def _photo(self, axis: int) -> Photo:
        return create_test_photo(
            owner=self.user,
            clip_embeddings=_near(axis, self.rng),
            clip_embeddings_model=OPENCLIP,
        )

    def _suggested(self, count: int = 10) -> list[str]:
        response = self.client.get(
            f"/api/tags/{self.tag.pk}/suggestions/", {"count": count}
        )
        self.assertEqual(response.status_code, 200, response.content)
        return [item["image_hash"] for item in response.json()["results"]]

    def _hashes(self, photos: list[Photo]) -> set[str]:
        return {photo.image_hash for photo in photos}


class ClassifierTest(TestCase):
    def test_prototype_ranks_by_the_mean_of_the_examples(self):
        scorer = prototype([[1.0, 0.1], [1.0, -0.1]])

        self.assertFalse(scorer.calibrated)
        self.assertAlmostEqual(scorer.direction[0], 1.0, places=6)

    def test_logistic_gives_probabilities_that_separate_the_examples(self):
        rng = random.Random(1)
        positives = [_near(0, rng) for _ in range(10)]
        negatives = [
            _near(axis, rng) for axis in range(1, DIMENSIONS) for _ in range(5)
        ]

        scorer = logistic(positives, negatives)

        self.assertTrue(scorer.calibrated)
        inside = scorer.probability(_cosine(scorer.direction, _near(0, rng)))
        outside = scorer.probability(_cosine(scorer.direction, _near(3, rng)))
        self.assertGreater(inside, 0.8)
        self.assertLess(outside, 0.2)

    def test_matches_hidden_in_the_library_sample_stop_counting_against_the_tag(
        self,
    ):
        rng = random.Random(4)
        positives = [_near(0, rng) for _ in range(5)]
        others = [_near(axis, rng) for axis in range(1, DIMENSIONS) for _ in range(30)]
        hidden = [_near(0, rng) for _ in range(30)]

        once = logistic(positives, others + hidden)
        twice = learned(positives, [], others + hidden)

        match = _near(0, rng)
        self.assertGreater(
            twice.probability(_cosine(twice.direction, match)),
            once.probability(_cosine(once.direction, match)),
        )

    def test_the_tag_name_pulls_the_ranking_towards_it(self):
        rng = random.Random(6)
        positives = [_near(0, rng) for _ in range(5)]
        sample = [_near(axis, rng) for axis in range(1, DIMENSIONS) for _ in range(5)]
        named = [0.0, 1.0] + [0.0] * (DIMENSIONS - 2)
        between = [3.0, 1.5] + [0.0] * (DIMENSIONS - 2)

        plain = learned(positives, [], sample)
        with_name = learned(positives, [], sample, named)

        self.assertGreater(
            _cosine(with_name.direction, between), _cosine(plain.direction, between)
        )
        self.assertGreater(
            with_name.probability(_cosine(with_name.direction, _near(0, rng))), 0.5
        )
        self.assertLess(
            with_name.probability(_cosine(with_name.direction, _near(4, rng))), 0.5
        )

    def test_rejected_photos_stay_negatives_however_alike(self):
        rng = random.Random(5)
        positives = [_near(0, rng) for _ in range(5)]
        rejected = [_near(0, rng) for _ in range(5)]
        sample = [_near(axis, rng) for axis in range(1, DIMENSIONS) for _ in range(5)]

        scorer = learned(positives, rejected, sample)

        self.assertEqual(scorer, logistic(positives, rejected + sample))

    def test_cosine_floor_is_the_inverse_of_probability(self):
        scorer = logistic([[1.0, 0.0]] * 5, [[0.0, 1.0]] * 5)

        self.assertAlmostEqual(
            scorer.probability(scorer.cosine_floor(0.8)), 0.8, places=6
        )


class SuggestionsTest(SmartTagTestCase):
    def test_a_tag_without_photos_suggests_nothing(self):
        self.assertEqual(self._suggested(), [])

    def test_few_examples_rank_lookalikes_first_without_probabilities(self):
        self.tag.photos.add(*self.birds[:2])

        response = self.client.get(f"/api/tags/{self.tag.pk}/suggestions/")

        body = response.json()
        self.assertFalse(body["calibrated"])
        top = [item["image_hash"] for item in body["results"][:10]]
        self.assertEqual(set(top), self._hashes(self.birds[2:]))

    def test_photos_in_the_tag_are_never_suggested(self):
        self.tag.photos.add(*self.birds[:6])

        self.assertFalse(set(self._suggested(40)) & self._hashes(self.birds[:6]))

    def test_enough_examples_train_a_classifier_with_probabilities(self):
        self.tag.photos.add(*self.birds[:6])

        body = self.client.get(f"/api/tags/{self.tag.pk}/suggestions/").json()

        self.assertTrue(body["calibrated"])
        self.assertGreater(body["results"][0]["score"], 0.5)
        self.assertLessEqual(body["results"][0]["score"], 1.0)

    def test_hidden_photos_are_not_suggested(self):
        self.tag.photos.add(*self.birds[:3])
        Photo.objects.filter(pk=self.birds[3].pk).update(hidden=True)

        self.assertNotIn(self.birds[3].image_hash, self._suggested(40))

    def test_another_users_tag_is_not_found(self):
        stranger = create_test_tag(name="mine", owner=create_test_user())

        response = self.client.get(f"/api/tags/{stranger.pk}/suggestions/")

        self.assertEqual(response.status_code, 404)

    def test_an_unreachable_index_answers_503(self):
        self.tag.photos.add(*self.birds[:2])
        self.index.side_effect = unavailable_index

        response = self.client.get(f"/api/tags/{self.tag.pk}/suggestions/")

        self.assertEqual(response.status_code, 503)


class ReviewTest(SmartTagTestCase):
    def test_confirmed_photos_join_the_tag_and_rejected_ones_are_remembered(self):
        self.tag.photos.add(*self.birds[:2])

        response = self.client.post(
            f"/api/tags/{self.tag.pk}/review/",
            {
                "confirmed": [self.birds[2].image_hash],
                "rejected": [self.cats[0].image_hash],
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["examples"], 3)
        self.assertEqual(response.json()["rejections"], 1)
        self.assertTrue(self.tag.photos.filter(pk=self.birds[2].pk).exists())
        self.assertNotIn(self.cats[0].image_hash, self._suggested(60))

    def test_review_retrains_the_scorer(self):
        self.tag.photos.add(*self.birds[:2])
        current_scorer(self.tag)
        trained = SmartTag.objects.get(tag=self.tag).trained_revision

        self.client.post(
            f"/api/tags/{self.tag.pk}/review/",
            {"rejected": [self.cats[0].image_hash]},
            format="json",
        )
        self.assertGreater(SmartTag.objects.get(tag=self.tag).revision, trained)

    def test_removing_a_photo_from_a_smart_tag_rejects_it(self):
        self.tag.photos.add(*self.birds[:3])
        smart_tag_of(self.tag)

        self.client.post(
            f"/api/tags/{self.tag.pk}/remove/",
            {"photos": [self.birds[0].image_hash]},
            format="json",
        )

        self.assertTrue(
            SmartTagPhoto.objects.filter(
                photo=self.birds[0], verdict=SmartTagPhoto.REJECTED
            ).exists()
        )

    def test_adding_a_rejected_photo_by_hand_forgets_the_rejection(self):
        smart = smart_tag_of(self.tag)
        SmartTagPhoto.objects.create(
            smart_tag=smart, photo=self.birds[0], verdict=SmartTagPhoto.REJECTED
        )

        self.client.post(
            f"/api/tags/{self.tag.pk}/add/",
            {"photos": [self.birds[0].image_hash]},
            format="json",
        )

        self.assertFalse(SmartTagPhoto.objects.filter(photo=self.birds[0]).exists())

    def test_photos_of_another_user_cannot_be_reviewed(self):
        foreign = create_test_photo(owner=create_test_user())

        response = self.client.post(
            f"/api/tags/{self.tag.pk}/review/",
            {"confirmed": [foreign.image_hash]},
            format="json",
        )

        self.assertEqual(response.status_code, 404)
        self.assertFalse(self.tag.photos.exists())


class TrainingTest(SmartTagTestCase):
    def test_retraining_on_the_same_examples_draws_the_same_negatives(self):
        self.tag.photos.add(*self.birds[:6])
        smart = smart_tag_of(self.tag)

        first = examples.library_sample(self.tag, smart, size=4)

        for _ in range(5):
            self.assertEqual(examples.library_sample(self.tag, smart, size=4), first)

    def test_a_change_during_training_keeps_the_scorer_stale(self):
        self.tag.photos.add(*self.birds[:6])
        smart = smart_tag_of(self.tag)
        positives = examples.positives

        def change_meanwhile(tag, smart_tag, model):
            self.tag.photos.add(self.birds[6])
            return positives(tag, smart_tag, model)

        with patch("api.smart_tags.examples.positives", side_effect=change_meanwhile):
            current_scorer(self.tag)

        smart.refresh_from_db()
        self.assertLess(smart.trained_revision, smart.revision)

    def test_photos_added_automatically_are_not_examples(self):
        self.tag.photos.add(*self.birds[:5], self.cats[0])
        smart = smart_tag_of(self.tag)
        SmartTagPhoto.objects.create(
            smart_tag=smart, photo=self.cats[0], verdict=SmartTagPhoto.AUTO
        )

        self.assertEqual(examples.positive_photos(self.tag, smart).count(), 5)


class ApplyTest(SmartTagTestCase):
    def _enable(self, threshold: float = 0.7) -> SmartTag:
        smart = smart_tag_of(self.tag)
        smart.auto_apply = True
        smart.threshold = threshold
        smart.save()
        SmartTagPhoto.objects.create(
            smart_tag=smart, photo=self.cats[0], verdict=SmartTagPhoto.REJECTED
        )
        return smart

    def test_nothing_is_added_before_a_suggestion_was_rejected(self):
        self.tag.photos.add(*self.birds[:6])
        smart = self._enable()
        smart.verdicts.all().delete()

        self.assertEqual(apply_smart_tag(self.tag), NOTHING)

    def test_matching_photos_are_added_and_marked_automatic(self):
        self.tag.photos.add(*self.birds[:6])
        self._enable()

        applied = apply_smart_tag(self.tag)

        tagged = set(self.tag.photos.values_list("pk", flat=True))
        self.assertGreater(applied.added, 0)
        self.assertEqual(
            tagged, {photo.pk for photo in self.birds[:6]} | self._automatic()
        )
        self.assertFalse(self._automatic() & {photo.pk for photo in self.cats})

    def test_adding_photos_automatically_keeps_the_scorer_current(self):
        self.tag.photos.add(*self.birds[:6])
        smart = self._enable()
        current_scorer(self.tag)

        applied = apply_smart_tag(self.tag)

        smart.refresh_from_db()
        self.assertGreater(applied.added, 0)
        self.assertEqual(smart.trained_revision, smart.revision)

    def test_applying_again_changes_nothing(self):
        self.tag.photos.add(*self.birds[:6])
        self._enable()
        apply_smart_tag(self.tag)
        bump_revision([self.tag.pk])

        self.assertEqual(apply_smart_tag(self.tag), NOTHING)

    def test_more_matches_than_one_page_are_all_added(self):
        self.tag.photos.add(*self.birds[:6])
        self._enable()

        with patch("api.smart_tags.apply.FIRST_PAGE", 1):
            applied = apply_smart_tag(self.tag)

        self.assertGreater(applied.added, 1)
        self.assertEqual(applied.added, len(self._automatic()))
        self.assertEqual(self._automatic(), {photo.pk for photo in self.birds[6:]})

    def test_rejected_photos_are_never_added(self):
        self.tag.photos.add(*self.birds[:6])
        smart = self._enable()
        SmartTagPhoto.objects.create(
            smart_tag=smart, photo=self.birds[7], verdict=SmartTagPhoto.REJECTED
        )

        apply_smart_tag(self.tag)

        self.assertFalse(self.tag.photos.filter(pk=self.birds[7].pk).exists())

    def test_a_stricter_threshold_takes_automatic_photos_away_but_not_examples(self):
        self.tag.photos.add(*self.birds[:6])
        smart = self._enable(threshold=0.5)
        apply_smart_tag(self.tag)
        smart.threshold = 0.99
        smart.save()
        with patch("api.smart_tags.apply.ranked_hashes", return_value=[]):
            applied = apply_smart_tag(self.tag)

        self.assertGreater(applied.removed, 0)
        self.assertEqual(self._automatic(), set())
        self.assertEqual(self.tag.photos.count(), 6)

    def test_an_unreachable_index_changes_nothing(self):
        self.tag.photos.add(*self.birds[:6])
        self._enable()
        apply_smart_tag(self.tag)
        before = set(self.tag.photos.values_list("pk", flat=True))
        self.index.side_effect = unavailable_index

        with self.assertRaises(RankingUnavailableError):
            apply_smart_tag(self.tag)

        self.assertEqual(set(self.tag.photos.values_list("pk", flat=True)), before)

    def test_too_few_examples_add_nothing(self):
        self.tag.photos.add(*self.birds[:2])
        self._enable(threshold=0.5)

        self.assertEqual(apply_smart_tag(self.tag).added, 0)

    def test_turning_it_on_through_the_api_queues_the_apply(self):
        with patch("api.views.tags.enqueue_task") as enqueue:
            with self.captureOnCommitCallbacks(execute=True):
                response = self.client.patch(
                    f"/api/tags/{self.tag.pk}/smart/",
                    {"auto_apply": True, "threshold": 0.8},
                    format="json",
                )

        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(response.json()["auto_apply"])
        self.assertTrue(has_automatic_smart_tags(self.user))
        enqueue.assert_called_once()

    def test_the_threshold_is_bounded(self):
        response = self.client.patch(
            f"/api/tags/{self.tag.pk}/smart/", {"threshold": 1.5}, format="json"
        )

        self.assertEqual(response.status_code, 400)

    def _automatic(self) -> set:
        return set(
            SmartTagPhoto.objects.filter(verdict=SmartTagPhoto.AUTO).values_list(
                "photo_id", flat=True
            )
        )
