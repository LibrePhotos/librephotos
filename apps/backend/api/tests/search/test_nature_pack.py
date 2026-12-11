import random
import tempfile
from pathlib import Path
from unittest.mock import patch

import numpy as np
from constance import config
from constance.test import override_config
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from api.models import LongRunningJob, PhotoNatureEmbedding
from api.models.album_thing import set_photo_album_things
from api.models.photo_nature_embedding import NATURE_MODEL
from api.nature import embed
from api.nature.gate import NATURE_SECTIONS, NATURE_THINGS, nature_photos
from api.nature.vectors import DIMENSION, from_bytes, to_bytes
from api.runtime.features import forget_site_switches
from api.runtime.ml_models import ML_MODELS, MlTypes, _is_model_selected
from api.search.semantic import OPENCLIP, TAG_THING_TYPE
from api.smart_tags.model_choice import model_for
from api.smart_tags.suggestions import ranked_hashes
from api.smart_tags.training import current_scorer, smart_tag_of
from api.tests.search.test_smart_tags import SmartTagTestCase
from api.tests.utils import create_test_photo, create_test_user

TAGS_FILE = Path(__file__).resolve().parents[3] / "service" / "tags" / "tags.txt"


def _sections() -> set[str]:
    things: set[str] = set()
    section = ""
    for raw in TAGS_FILE.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if line.startswith("## "):
            section = line[3:].split()[0]
        elif line and not line.startswith("#") and section in NATURE_SECTIONS:
            things.add(line.partition("=")[0].strip())
    return things


def _vector(axis: int, rng: random.Random) -> list[float]:
    vector = [rng.gauss(0, 0.1) for _ in range(DIMENSION)]
    vector[axis] += 3.0
    return vector


class FakeNature:
    def __init__(self, vectors: dict[str, list[float] | None]) -> None:
        self.vectors = vectors
        self.calls: list[list[str]] = []

    def __call__(self, service: str, path: str, *, json: dict, timeout: object):
        self.calls.append(json["imgs"])
        body = {"imgs_emb": [self.vectors.get(Path(p).stem) for p in json["imgs"]]}
        return type("Answer", (), {"json": lambda _self: body})()


class GateTest(TestCase):
    def test_the_nature_things_are_the_animal_and_plant_sections_of_tags_txt(self):
        self.assertEqual(NATURE_THINGS, _sections())

    def test_only_photos_tagged_as_an_animal_or_plant_pass(self):
        user = create_test_user()
        hawk = create_test_photo(owner=user)
        kitchen = create_test_photo(owner=user)
        set_photo_album_things(hawk, ["hawk", "sky"], TAG_THING_TYPE)
        set_photo_album_things(kitchen, ["kitchen"], TAG_THING_TYPE)

        self.assertEqual(list(nature_photos(user)), [hawk])


@override_config(NATURE_PACK_ENABLED=True)
class EmbedTest(TestCase):
    def setUp(self):
        forget_site_switches()
        self.addCleanup(forget_site_switches)
        self.user = create_test_user()
        self.rng = random.Random(3)
        self.hawk = create_test_photo(owner=self.user)
        self.fern = create_test_photo(owner=self.user)
        self.kitchen = create_test_photo(owner=self.user)
        set_photo_album_things(self.hawk, ["hawk"], TAG_THING_TYPE)
        set_photo_album_things(self.fern, ["fern"], TAG_THING_TYPE)
        set_photo_album_things(self.kitchen, ["kitchen"], TAG_THING_TYPE)
        self.fake = FakeNature(
            {
                self.hawk.image_hash: _vector(0, self.rng),
                self.fern.image_hash: None,
            }
        )
        for target, value in (
            ("api.nature.embed.sidecars.post", self.fake),
            ("api.nature.embed.photos_with_existing_thumbnail", list),
            ("api.nature.embed.nature_model_exists", lambda: True),
            ("api.nature.embed.start_service", lambda service: True),
        ):
            patcher = patch(target, side_effect=value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def test_embeds_the_gated_photos_and_skips_an_unreadable_one(self):
        embed.embed_nature_photos(self.user)

        stored = PhotoNatureEmbedding.objects.get()
        self.assertEqual(stored.photo, self.hawk)
        self.assertEqual(stored.model, NATURE_MODEL)
        self.assertEqual(from_bytes(stored.embedding).shape, (DIMENSION,))
        self.assertEqual(
            [sorted(Path(p).stem for p in call) for call in self.fake.calls],
            [sorted([self.hawk.image_hash, self.fern.image_hash])],
        )
        job = LongRunningJob.objects.get(
            job_type=LongRunningJob.JOB_EMBED_NATURE_PHOTOS
        )
        self.assertTrue(job.finished)
        self.assertFalse(job.failed)

    def test_a_second_run_only_asks_for_what_is_missing(self):
        embed.embed_nature_photos(self.user)
        self.fake.calls.clear()

        embed.embed_nature_photos(self.user)

        self.assertEqual(
            [[Path(p).stem for p in call] for call in self.fake.calls],
            [[self.fern.image_hash]],
        )

    @override_config(NATURE_PACK_ENABLED=False)
    def test_does_nothing_while_the_pack_is_off(self):
        forget_site_switches()

        embed.embed_nature_photos(self.user)

        self.assertFalse(PhotoNatureEmbedding.objects.exists())
        self.assertEqual(self.fake.calls, [])


class SelectionTest(TestCase):
    def setUp(self):
        forget_site_switches()
        self.addCleanup(forget_site_switches)

    def test_the_model_is_downloaded_only_while_the_pack_is_on(self):
        model = next(m for m in ML_MODELS if m["type"] == MlTypes.NATURE)
        with override_config(NATURE_PACK_ENABLED=False):
            forget_site_switches()
            self.assertFalse(_is_model_selected(model))
        with override_config(NATURE_PACK_ENABLED=True):
            forget_site_switches()
            self.assertTrue(_is_model_selected(model))


class NatureSmartTagTest(SmartTagTestCase):
    def setUp(self):
        super().setUp()
        on_disk = patch(
            "api.smart_tags.model_choice.nature_model_exists", return_value=True
        )
        self.on_disk = on_disk.start()
        self.addCleanup(on_disk.stop)

    def _nature(self, photos, axis: int) -> None:
        PhotoNatureEmbedding.objects.bulk_create(
            PhotoNatureEmbedding(
                photo=photo,
                model=NATURE_MODEL,
                embedding=to_bytes(_vector(axis, self.rng)),
            )
            for photo in photos
        )

    def test_a_tag_of_animal_photos_learns_on_the_nature_model(self):
        self._nature(self.birds, 0)
        self._nature(self.cats, 1)
        self.tag.photos.add(*self.birds[:5])

        self.assertEqual(model_for(self.tag, smart_tag_of(self.tag)), NATURE_MODEL)
        scorer = current_scorer(self.tag)

        assert scorer is not None
        self.assertEqual(scorer.model, NATURE_MODEL)
        self.assertEqual(len(scorer.direction), DIMENSION)
        smart = smart_tag_of(self.tag)
        smart.refresh_from_db()
        self.assertEqual(smart.embedding_model, NATURE_MODEL)

    def test_a_tag_goes_back_to_the_general_model_once_the_model_is_gone(self):
        self._nature(self.birds, 0)
        self.tag.photos.add(*self.birds[:5])
        self.on_disk.return_value = False

        self.assertEqual(model_for(self.tag, smart_tag_of(self.tag)), OPENCLIP)

    def test_a_tag_with_few_nature_examples_stays_on_the_general_model(self):
        self._nature(self.birds[:3], 0)
        self.tag.photos.add(*self.birds[:5])

        self.assertEqual(model_for(self.tag, smart_tag_of(self.tag)), OPENCLIP)

    def test_nature_suggestions_are_ranked_here_not_by_the_index(self):
        PhotoNatureEmbedding.objects.bulk_create(
            [
                PhotoNatureEmbedding(
                    photo=photo,
                    model=NATURE_MODEL,
                    embedding=to_bytes(_vector(0, self.rng)),
                )
                for photo in self.birds
            ]
            + [
                PhotoNatureEmbedding(
                    photo=photo,
                    model=NATURE_MODEL,
                    embedding=to_bytes(_vector(1, self.rng)),
                )
                for photo in self.cats
            ]
        )
        self.tag.photos.add(*self.birds[:5])
        self.index.reset_mock()

        suggested = self._suggested(count=7)

        self.assertEqual(set(suggested), self._hashes(self.birds[5:]))
        self.index.assert_not_called()

    def test_ranking_keeps_the_floor_and_the_best_first(self):
        self._nature(self.birds, 0)
        self._nature(self.cats, 1)
        self.tag.photos.add(*self.birds[:5])
        scorer = current_scorer(self.tag)
        assert scorer is not None

        everything = ranked_hashes(self.user, scorer, 100, -1.0)
        floor = everything[len(self.birds) - 1][1]
        above = ranked_hashes(self.user, scorer, 100, floor)

        self.assertEqual(
            {image_hash for image_hash, _ in everything[: len(self.birds)]},
            self._hashes(self.birds),
        )
        scores = [score for _, score in everything]
        self.assertEqual(scores, sorted(scores, reverse=True))
        self.assertEqual(above, everything[: len(self.birds)])
        self.assertEqual(len(ranked_hashes(self.user, scorer, 3, -1.0)), 3)


class RemoveTest(TestCase):
    def setUp(self):
        forget_site_switches()
        self.addCleanup(forget_site_switches)
        self.admin = create_test_user(is_admin=True)
        self.user = create_test_user()
        self.client = APIClient()

    def test_removing_deletes_the_vectors_and_the_model_and_turns_the_pack_off(self):
        photo = create_test_photo(owner=self.user)
        PhotoNatureEmbedding.objects.create(
            photo=photo, embedding=to_bytes(np.zeros(DIMENSION))
        )
        with (
            tempfile.TemporaryDirectory() as media,
            override_settings(MEDIA_ROOT=media),
        ):
            folder = Path(media) / "data_models" / "bioclip2_nature"
            folder.mkdir(parents=True)
            (folder / "visual_int8.onnx").write_bytes(b"model")
            with override_config(NATURE_PACK_ENABLED=True):
                self.client.force_authenticate(user=self.admin)
                response = self.client.post("/api/sitesettings/nature-pack/remove/")
                self.assertEqual(response.status_code, 200, response.content)
                self.assertEqual(response.json(), {"removed": 1})
                self.assertFalse(config.NATURE_PACK_ENABLED)
            self.assertFalse(folder.exists())
        self.assertFalse(PhotoNatureEmbedding.objects.exists())

    def test_removing_cancels_a_running_look_at_the_photos(self):
        job = LongRunningJob.create_job(
            user=self.user, job_type=LongRunningJob.JOB_EMBED_NATURE_PHOTOS
        )
        self.client.force_authenticate(user=self.admin)

        self.client.post("/api/sitesettings/nature-pack/remove/")

        job.refresh_from_db()
        self.assertTrue(job.cancelled)

    def test_only_an_admin_may_remove_it(self):
        self.client.force_authenticate(user=self.user)

        response = self.client.post("/api/sitesettings/nature-pack/remove/")

        self.assertEqual(response.status_code, 403)

    def test_the_site_settings_show_the_pack_with_its_download_size(self):
        self.client.force_authenticate(user=self.admin)

        state = self.client.get("/api/sitesettings").json()["features"]["nature_pack"]

        self.assertFalse(state["enabled"])
        self.assertEqual(state["download_size"], 309117964 + 555 + 1372)

    def test_turning_the_pack_on_with_the_model_on_disk_starts_looking(self):
        self.client.force_authenticate(user=self.admin)
        with (
            patch("api.views.site_settings.nature_model_exists", return_value=True),
            patch("api.views.site_settings.embed_nature_photos_for_everyone") as start,
            patch("api.views.site_settings.do_all_models_exist", return_value=True),
        ):
            response = self.client.post(
                "/api/sitesettings", {"nature_pack_enabled": True}, format="json"
            )

        self.assertEqual(response.status_code, 200, response.content)
        start.assert_called_once_with()
