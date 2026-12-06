"""Tests for ``service.tags.openclip.openclip``: preprocessing, tokens, tagging.

No model is loaded: ``inference_session`` and the tokenizer are replaced by
fakes, ``preprocess.json`` and the tag file by temporary ones, and the
embedding cache lives in a temporary directory.

What is pinned:

  * Preprocessing matches open_clip's transform for the model exactly: the
    golden values below were printed by ``scripts/build_openclip_onnx.py
    --golden`` from open_clip's own transform (torchvision ``Resize`` to the
    short edge, ``CenterCrop``, ``ToTensor``, ``Normalize``), and the export's
    parity check measured a max pixel difference of 0 on 50 photos.
  * The geometry is torchvision's: the long edge is truncated, crop offsets
    are rounded.
  * Token ids are laid out as open_clip's ``tokenize``: start, text, end, cut
    to the context with the end token last, padded with 0; HTML entities are
    unescaped first.
  * Tags are cut on the softmax over all tags at the logit scale from
    ``preprocess.json``, most likely first, at most ``max_tags``; each
    section of the tag file adds its own minimum and its own cap per photo.
  * A bare word is embedded as the mean of the prompt templates around it,
    a ``word = prompt | prompt`` line as the mean of its own prompts.
  * The shipped ``tags.txt`` parses and keeps every label document detection
    relies on.
  * The tag-embedding cache is rebuilt when its tag count or dimension is off,
    or when it was built for another tag list (its sha256 hash, #2763).
  * The admin's ``custom_tags.txt`` adds its words after the built-in ones,
    without blanks, ``#`` lines or case-insensitive duplicates (#2764).
  * The text tower is its own session, loaded with the first query.
"""

import json
import os
import tempfile
from unittest.mock import MagicMock, patch

import numpy as np
from django.test import SimpleTestCase
from PIL import Image

from service.tags.openclip import openclip as openclip_module
from service.tags.openclip.openclip import (
    ClipTokenizer,
    OpenCLIP,
    Preprocess,
    PreprocessError,
    TagFileError,
    crop_box,
    merge_tags,
    parse_tag_lines,
    prepare_image,
    resized_size,
    tag_list_hash,
)

PREPROCESS = {
    "image_size": 224,
    "mean": [0.48145466, 0.4578275, 0.40821073],
    "std": [0.26862954, 0.26130258, 0.27577711],
    "interpolation": "bicubic",
    "resize_mode": "shortest",
    "context_length": 77,
    "logit_scale": 100.0,
}

# ((width, height), values at GOLDEN_PIXELS, per-channel sums), from
# open_clip's transform for ViT-B-32 / datacomp_xl_s13b_b90k.
GOLDEN_PIXELS = ((0, 0, 0), (1, 17, 203), (2, 111, 111), (0, 223, 5), (2, 64, 190))
GOLDEN = (
    (
        (320, 200),
        [0.587281, -1.256841, 2.074797, -1.456499, 1.676635],
        [3387.731, 6444.607, 22044.883],
    ),
    (
        (199, 301),
        [0.426698, 0.333983, 2.017917, -1.63168, 1.306913],
        [3556.474, 6880.553, 21145.977],
    ),
    (
        (100, 60),
        [0.193124, -1.181802, -0.840317, -0.814168, -0.243074],
        [-352.328, 5212.394, -39657.594],
    ),
    (
        (224, 224),
        [-1.792263, 0.093858, -1.48022, 1.010635, 2.131677],
        [3336.928, 6138.658, 15069.643],
    ),
)


def golden_image(width, height):
    """The deterministic image ``build_openclip_onnx.golden_image`` makes."""
    y, x = np.mgrid[0:height, 0:width]
    arr = np.stack(
        [(x * 7 + y * 3) % 256, (x * y) % 256, (x ^ y) % 256], axis=-1
    ).astype(np.uint8)
    return Image.fromarray(arr, "RGB")


class PreprocessParityTest(SimpleTestCase):
    def test_matches_open_clips_transform(self):
        preprocess = Preprocess.from_dict(PREPROCESS)
        for (width, height), values, sums in GOLDEN:
            with self.subTest(size=(width, height)):
                arr = prepare_image(golden_image(width, height), preprocess)
                self.assertEqual(arr.shape, (1, 3, 224, 224))
                self.assertEqual(arr.dtype, np.float32)
                got = [float(arr[0, c, y, x]) for c, y, x in GOLDEN_PIXELS]
                np.testing.assert_allclose(got, values, atol=1e-5)
                np.testing.assert_allclose(
                    [float(arr[0, c].sum(dtype=np.float64)) for c in range(3)],
                    sums,
                    rtol=1e-5,
                    atol=0.05,
                )

    def test_long_edge_is_truncated_not_rounded(self):
        # 224 * 333 / 200 = 372.96: torchvision makes it 372, round() 373.
        self.assertEqual(resized_size(333, 200, 224), (372, 224))
        self.assertEqual(resized_size(200, 333, 224), (224, 372))
        self.assertEqual(resized_size(224, 224, 224), (224, 224))

    def test_crop_offsets_are_rounded(self):
        self.assertEqual(crop_box(372, 224, 224), (74, 0, 298, 224))
        # (373 - 224) / 2 = 74.5 rounds to the even 74, as in torchvision.
        self.assertEqual(crop_box(373, 224, 224), (74, 0, 298, 224))
        self.assertEqual(crop_box(224, 375, 224), (0, 76, 224, 300))

    def test_small_and_grey_images_become_rgb_crops(self):
        preprocess = Preprocess.from_dict(PREPROCESS)
        arr = prepare_image(Image.new("L", (40, 60)), preprocess)
        self.assertEqual(arr.shape, (1, 3, 224, 224))

    def test_unsupported_preprocessing_is_refused(self):
        for change in (
            {"resize_mode": "longest"},
            {"interpolation": "nearest"},
            {"image_size": [224, 256]},
            {"mean": [0.5, 0.5]},
        ):
            with self.subTest(change=change), self.assertRaises(PreprocessError):
                Preprocess.from_dict({**PREPROCESS, **change})

    def test_square_size_as_a_pair_is_accepted(self):
        self.assertEqual(
            Preprocess.from_dict({**PREPROCESS, "image_size": [224, 224]}).size, 224
        )


class FakeEncoding:
    def __init__(self, ids):
        self.ids = ids


class FakeTokenizer:
    """One id per character, wrapped in start (1) and end (2) like the file's
    post-processor; ``bare`` leaves the special tokens out."""

    def __init__(self, bare=False):
        self.bare = bare
        self.seen = []

    def no_padding(self):
        pass

    def no_truncation(self):
        pass

    def token_to_id(self, token):
        return {openclip_module.START_TOKEN: 1, openclip_module.END_TOKEN: 2}[token]

    def encode(self, text):
        self.seen.append(text)
        body = [100 + ord(c) for c in text]
        return FakeEncoding(body if self.bare else [1, *body, 2])


def _tokenizer(fake, context=77):
    with patch.object(
        openclip_module, "Tokenizer", MagicMock(from_file=lambda _p: fake)
    ):
        return ClipTokenizer("tokenizer.json", context)


class ClipTokenizerTest(SimpleTestCase):
    def test_layout_is_open_clips(self):
        ids = _tokenizer(FakeTokenizer())(["ab"])
        self.assertEqual(ids.shape, (1, 77))
        self.assertEqual(ids.dtype, np.int64)
        self.assertEqual(list(ids[0, :5]), [1, 197, 198, 2, 0])
        self.assertEqual(int(ids[0, 4:].sum()), 0)

    def test_missing_special_tokens_are_added(self):
        ids = _tokenizer(FakeTokenizer(bare=True))(["ab"])
        self.assertEqual(list(ids[0, :4]), [1, 197, 198, 2])

    def test_long_text_is_cut_with_the_end_token_last(self):
        ids = _tokenizer(FakeTokenizer(), context=8)(["abcdefghijkl"])
        self.assertEqual(list(ids[0]), [1, 197, 198, 199, 200, 201, 202, 2])

    def test_html_entities_are_unescaped_like_open_clip(self):
        fake = FakeTokenizer()
        _tokenizer(fake)(["fish &amp;amp; chips"])
        self.assertEqual(fake.seen, ["fish & chips"])


class _IO:
    def __init__(self, name):
        self.name = name


class FakeSession:
    """Stands in for an onnxruntime InferenceSession; records what it was fed."""

    def __init__(self, output, input_name):
        self.output = output
        self.input_name = input_name
        self.calls = []

    def get_inputs(self):
        return [_IO(self.input_name)]

    def run(self, _outputs, feed):
        self.calls.append(feed)
        value = self.output(feed) if callable(self.output) else self.output
        return [value]


def _unit(vectors):
    arr = np.array(vectors, dtype=np.float32)
    return arr / np.linalg.norm(arr, axis=-1, keepdims=True)


DIM = openclip_module.EMBEDDING_DIM


def _direction(*values):
    vector = np.zeros(DIM, np.float32)
    vector[: len(values)] = values
    return vector


def _hash(*lines):
    return tag_list_hash(parse_tag_lines(lines).entries)


def _text_direction(ids):
    """The fake text tower's output for one row of FakeTokenizer ids."""
    text = "".join(chr(i - 100) for i in ids if i > 2)
    for axis, word in enumerate(("beach", "dog", "cat")):
        if word in text:
            return _direction(*([0.0] * axis), 1.0)
    return np.ones(DIM, np.float32)


class OpenCLIPTaggerTest(SimpleTestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        tags_file = os.path.join(self.tmp.name, "tags.txt")
        with open(tags_file, "w", encoding="utf-8") as f:
            f.write("## scene max=3 min=0\nbeach\n\ndog\n  cat  \n")
        preprocess_file = os.path.join(self.tmp.name, "preprocess.json")
        with open(preprocess_file, "w", encoding="utf-8") as f:
            json.dump(PREPROCESS, f)
        self.cache = os.path.join(self.tmp.name, "cache", "tag_embeddings.npy")
        self.cache_hash = os.path.join(self.tmp.name, "cache", "tag_embeddings.sha256")
        # Absent unless a test writes it.
        self.custom_tags = os.path.join(self.tmp.name, "custom_tags.txt")

        patches = [
            patch.object(openclip_module, "TAGS_FILE", tags_file),
            patch.object(openclip_module, "PREPROCESS_PATH", preprocess_file),
            patch.object(openclip_module, "EMBEDDINGS_CACHE", self.cache),
            patch.object(openclip_module, "CUSTOM_TAGS_FILE", self.custom_tags),
            patch.object(
                openclip_module,
                "Tokenizer",
                MagicMock(from_file=lambda _p: FakeTokenizer()),
            ),
        ]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)

        # Text tower: a prompt naming beach, dog or cat points one way each,
        # any other prompt (a query, a custom word) all ones.
        def text_output(feed):
            return np.stack([_text_direction(row) for row in feed["input_ids"]])

        self.text_session = FakeSession(text_output, "input_ids")
        self.vision_session = FakeSession(
            lambda feed: np.tile(_direction(9.0, 8.5), (len(feed["pixel_values"]), 1)),
            "pixel_values",
        )
        self.sessions_made = []

        self.mapped_sessions = []

        def make_session(path, mapped=False):
            self.sessions_made.append(os.path.basename(path))
            if mapped:
                self.mapped_sessions.append(os.path.basename(path))
            return (
                self.text_session
                if path.endswith("textual.onnx")
                else self.vision_session
            )

        p = patch.object(openclip_module, "inference_session", side_effect=make_session)
        p.start()
        self.addCleanup(p.stop)

        p = patch.object(openclip_module.Image, "open", side_effect=self._open_image)
        p.start()
        self.addCleanup(p.stop)

    @staticmethod
    def _open_image(path):
        if "broken" in str(path):
            raise OSError("cannot identify image file")
        return Image.new("RGB", (300, 200))

    def test_load_reads_tags_and_builds_cache(self):
        tagger = OpenCLIP()
        tagger.load()

        self.assertEqual(tagger.tag_list.names, ["beach", "dog", "cat"])
        self.assertTrue(tagger.is_loaded)
        self.assertTrue(os.path.exists(self.cache))
        self.assertEqual(tagger.tag_embeddings.shape, (3, DIM))
        np.testing.assert_allclose(
            np.linalg.norm(tagger.tag_embeddings, axis=1), 1.0, atol=1e-6
        )
        # Every tag through every prompt template, in one batch.
        (feed,) = self.text_session.calls
        templates = len(openclip_module.PROMPT_TEMPLATES)
        self.assertEqual(feed["input_ids"].shape, (3 * templates, 77))
        # The tag-building session is not kept for queries.
        self.assertIsNone(tagger.text_session)

    def _write_cache(self, embeddings, tags_hash):
        os.makedirs(os.path.dirname(self.cache), exist_ok=True)
        np.save(self.cache, _unit(embeddings))
        if tags_hash is not None:
            with open(self.cache_hash, "w", encoding="utf-8") as f:
                f.write(tags_hash)

    def test_good_cache_is_used_without_touching_the_text_tower(self):
        self._write_cache(np.eye(3, DIM), _hash("beach", "dog", "cat"))

        tagger = OpenCLIP()
        tagger.load()

        self.assertEqual(self.text_session.calls, [])
        self.assertNotIn("textual.onnx", self.sessions_made)

    def test_an_unchanged_list_reuses_the_cache_it_built(self):
        OpenCLIP().load()
        with open(self.cache_hash, encoding="utf-8") as f:
            self.assertEqual(f.read(), _hash("beach", "dog", "cat"))
        self.text_session.calls.clear()

        OpenCLIP().load()

        self.assertEqual(self.text_session.calls, [])

    def test_a_renamed_tag_rebuilds_the_cache_of_the_same_size(self):
        OpenCLIP().load()
        with open(openclip_module.TAGS_FILE, "w", encoding="utf-8") as f:
            f.write("## scene max=3 min=0\nbeach\ndog\nkitten\n")
        self.text_session.calls.clear()

        tagger = OpenCLIP()
        tagger.load()

        self.assertEqual(len(self.text_session.calls), 1)
        self.assertEqual(tagger.tag_list.names, ["beach", "dog", "kitten"])
        with open(self.cache_hash, encoding="utf-8") as f:
            self.assertEqual(f.read(), _hash("beach", "dog", "kitten"))

    def _write_scenes(self, *names):
        with open(openclip_module.TAGS_FILE, "w", encoding="utf-8") as f:
            f.write("## scene max=3 min=0" + "".join(f"{chr(10)}{n}" for n in names))

    def test_a_build_killed_before_its_hash_is_not_taken_for_the_earlier_list(self):
        first = OpenCLIP()
        first.load()
        self._write_scenes("dog", "cat", "beach")
        with (
            patch.object(openclip_module, "_write_text", self._no_cache_hash),
            self.assertRaises(SystemExit),
        ):
            OpenCLIP().build_tag_embeddings()
        self._write_scenes("beach", "dog", "cat")

        tagger = OpenCLIP()
        tagger.load()

        np.testing.assert_allclose(tagger.tag_embeddings, first.tag_embeddings)

    def _no_cache_hash(self, path, text):
        if path == self.cache_hash:
            raise SystemExit("killed")

    def test_a_damaged_cache_is_rebuilt(self):
        OpenCLIP().load()
        with open(self.cache, "r+b") as f:
            f.truncate(40)
        self.text_session.calls.clear()

        OpenCLIP().load()

        self.assertEqual(len(self.text_session.calls), 1)

    def test_an_old_cache_without_a_hash_is_rebuilt_once(self):
        self._write_cache(np.eye(3, DIM), None)

        OpenCLIP().load()
        OpenCLIP().load()

        self.assertEqual(len(self.text_session.calls), 1)
        self.assertTrue(os.path.exists(self.cache_hash))

    def test_the_hash_follows_order_and_prompt_not_just_the_count(self):
        self.assertEqual(_hash("a", "b"), _hash("a", "b"))
        self.assertNotEqual(_hash("a", "b"), _hash("b", "a"))
        self.assertNotEqual(_hash("ab"), _hash("a", "b"))
        self.assertNotEqual(_hash("a = x | y"), _hash("a = x", "a = y"))
        self.assertNotEqual(_hash("a = a photo of a"), _hash("a = a picture of a"))
        with patch.object(openclip_module, "PROMPT_TEMPLATES", ("a picture of {tag}",)):
            other_prompt = _hash("a", "b")
        self.assertNotEqual(other_prompt, _hash("a", "b"))
        # Sections only steer the selection: they leave the embeddings alone.
        self.assertEqual(_hash("## x max=1 min=0.5", "a"), _hash("a"))

    def test_stale_caches_are_rebuilt(self):
        tags_hash = _hash("beach", "dog", "cat")
        for stale in (np.eye(2, DIM), np.eye(3, 256)):
            with self.subTest(shape=stale.shape):
                self._write_cache(stale, tags_hash)
                self.text_session.calls.clear()

                tagger = OpenCLIP()
                tagger.load()

                self.assertEqual(len(self.text_session.calls), 1)
                self.assertEqual(tagger.tag_embeddings.shape, (3, DIM))

    def _small_batches(self) -> None:
        for name, value in (("TEXT_BATCH_SIZE", 4), ("CHECKPOINT_PROMPTS", 8)):
            p = patch.object(openclip_module, name, value)
            p.start()
            self.addCleanup(p.stop)

    def _fail_text_tower_after(self, batches: int) -> None:
        self._working_text_tower = self.text_session.output

        def failing(feed):
            if len(self.text_session.calls) > batches:
                raise RuntimeError("killed")
            return self._working_text_tower(feed)

        self.text_session.output = failing

    def _restore_text_tower(self) -> None:
        self.text_session.output = self._working_text_tower
        self.text_session.calls.clear()

    def test_a_killed_build_resumes_where_its_last_checkpoint_left_off(self):
        self._small_batches()
        uninterrupted = OpenCLIP()
        uninterrupted.load()
        expected = uninterrupted.tag_embeddings
        os.remove(self.cache)
        self.text_session.calls.clear()
        self._fail_text_tower_after(3)

        with self.assertRaises(RuntimeError):
            OpenCLIP().build_tag_embeddings()

        self.assertFalse(os.path.exists(self.cache))
        partial = os.path.join(self.tmp.name, "cache", "tag_embeddings.partial.npy")
        self.assertEqual(np.load(partial).shape, (8, DIM))
        self._restore_text_tower()

        tagger = OpenCLIP()
        tagger.load()

        self.assertEqual(len(self.text_session.calls), 4)
        np.testing.assert_allclose(tagger.tag_embeddings, expected, atol=1e-6)
        self.assertFalse(os.path.exists(partial))
        self.assertTrue(tagger.load_cached())

    def test_an_empty_checkpoint_starts_the_build_again(self):
        self._small_batches()
        self._fail_text_tower_after(3)
        with self.assertRaises(RuntimeError):
            OpenCLIP().build_tag_embeddings()
        partial = os.path.join(self.tmp.name, "cache", "tag_embeddings.partial.npy")
        open(partial, "wb").close()
        self._restore_text_tower()

        OpenCLIP().build_tag_embeddings()

        self.assertTrue(OpenCLIP().load_cached())

    def test_a_checkpoint_of_another_tag_list_is_not_resumed(self):
        self._small_batches()
        self._fail_text_tower_after(3)
        with self.assertRaises(RuntimeError):
            OpenCLIP().build_tag_embeddings()
        with open(openclip_module.TAGS_FILE, "w", encoding="utf-8") as f:
            f.write("## scene max=3 min=0\nbeach\ndog\nkitten\n")
        self._restore_text_tower()

        OpenCLIP().load()

        self.assertEqual(len(self.text_session.calls), 6)

    def test_load_cached_loads_nothing_while_the_cache_is_missing(self):
        tagger = OpenCLIP()

        self.assertFalse(tagger.load_cached())

        self.assertFalse(tagger.is_loaded)
        self.assertEqual(self.sessions_made, [])

    def test_load_cached_uses_a_good_cache_without_the_text_tower(self):
        self._write_cache(np.eye(3, DIM), _hash("beach", "dog", "cat"))
        tagger = OpenCLIP()

        self.assertTrue(tagger.load_cached())

        self.assertTrue(tagger.is_loaded)
        self.assertEqual(self.sessions_made, ["visual.onnx"])
        self.assertEqual(tagger.predict("/a.jpg")["tags"][0], "beach")

    def _write_custom_tags(self, text):
        with open(self.custom_tags, "w", encoding="utf-8") as f:
            f.write(text)

    def test_custom_tags_are_added_after_the_built_in_ones(self):
        self._write_custom_tags(
            "# my own words\ntortoise\n\n  sourdough  \nDOG\nclimbing wall\nTortoise\n"
        )
        tagger = OpenCLIP()
        with self.assertLogs("tags", "INFO") as logs:
            tagger.load()

        self.assertEqual(
            tagger.tag_list.names,
            ["beach", "dog", "cat", "tortoise", "sourdough", "climbing wall"],
        )
        self.assertEqual(tagger.tag_embeddings.shape, (6, DIM))
        self.assertTrue(any("added 3 of 5 custom tags" in line for line in logs.output))

    def test_without_a_custom_file_the_built_in_list_is_used(self):
        tagger = OpenCLIP()
        tagger.load()
        self.assertEqual(tagger.tag_list.names, ["beach", "dog", "cat"])

    def test_a_changed_custom_file_rebuilds_the_cache(self):
        OpenCLIP().load()
        self._write_custom_tags("tortoise\n")
        self.text_session.calls.clear()

        OpenCLIP().load()

        self.assertEqual(len(self.text_session.calls), 1)
        with open(self.cache_hash, encoding="utf-8") as f:
            self.assertEqual(f.read(), _hash("beach", "dog", "cat", "tortoise"))

    def test_an_unreadable_custom_file_is_skipped(self):
        with open(self.custom_tags, "wb") as f:
            f.write(b"\xff\xfe not utf-8")
        tagger = OpenCLIP()
        with self.assertLogs("tags", "WARNING"):
            tagger.load()
        self.assertEqual(tagger.tag_list.names, ["beach", "dog", "cat"])

    def test_merge_tags_keeps_the_first_spelling(self):
        merged = merge_tags(
            parse_tag_lines(["Dog", "cat"]),
            parse_tag_lines(["dog", "fox", "FOX", "Cat", "owl"]),
        )
        self.assertEqual(merged.names, ["Dog", "cat", "fox", "owl"])

    def test_a_custom_file_cannot_loosen_a_built_in_section(self):
        merged = merge_tags(
            parse_tag_lines(["## activity max=1 min=0.5", "dancing"]),
            parse_tag_lines(["## activity max=9 min=0", "## pets max=4", "ferret"]),
        )
        self.assertEqual(merged.section("activity").min_probability, 0.5)
        self.assertEqual(merged.section("pets").max_tags, 4)
        (ferret,) = [e for e in merged.entries if e.name == "ferret"]
        self.assertEqual(ferret.section, "pets")

    def test_predict_cuts_on_probability_at_the_bundles_logit_scale(self):
        tagger = OpenCLIP()
        # Cosines: beach 0.727, dog 0.687, cat 0. At logit scale 100 dog
        # sits at about 1.7 %, so a 2 % cut keeps beach alone ...
        self.assertEqual(
            tagger.predict("/photo.jpg", threshold=0.02, max_tags=10),
            {"tags": ["beach"]},
        )
        # ... a 1 % cut admits dog as well, most likely first, and max_tags
        # stops the list before cat could ever appear.
        self.assertEqual(
            tagger.predict("/photo.jpg", threshold=0.01, max_tags=2),
            {"tags": ["beach", "dog"]},
        )

    def test_a_lower_logit_scale_spreads_the_probability(self):
        with open(openclip_module.PREPROCESS_PATH, "w", encoding="utf-8") as f:
            json.dump({**PREPROCESS, "logit_scale": 10.0}, f)
        tagger = OpenCLIP()
        # At scale 10 dog holds about 40 %, cat almost nothing.
        self.assertEqual(
            tagger.predict("/photo.jpg", threshold=0.2)["tags"], ["beach", "dog"]
        )

    def test_predict_feeds_one_224_crop_and_can_return_the_raw_embedding(self):
        tagger = OpenCLIP()
        result = tagger.predict("/photo.jpg", threshold=0.02, with_embedding=True)

        self.assertEqual(result["tags"], ["beach"])
        # Unnormalised, exactly the tower's output.
        np.testing.assert_allclose(result["embedding"][:3], [9.0, 8.5, 0.0])
        self.assertEqual(len(result["embedding"]), DIM)
        (feed,) = self.vision_session.calls
        self.assertEqual(feed["pixel_values"].shape, (1, 3, 224, 224))

    def test_images_are_embedded_in_batches_with_a_slot_per_path(self):
        tagger = OpenCLIP()
        paths = [f"/p{i}.jpg" for i in range(20)]
        paths[3] = "/broken.jpg"

        embeddings = tagger.embed_images_raw(paths)

        self.assertEqual(len(embeddings), 20)
        self.assertIsNone(embeddings[3])
        self.assertTrue(all(e is not None for i, e in enumerate(embeddings) if i != 3))
        self.assertEqual(
            [len(call["pixel_values"]) for call in self.vision_session.calls],
            [openclip_module.IMAGE_BATCH_SIZE, 19 - openclip_module.IMAGE_BATCH_SIZE],
        )
        # Embedding needs neither the tags nor the text tower.
        self.assertFalse(tagger.is_loaded)
        self.assertEqual(self.text_session.calls, [])

    def test_tags_for_an_embedding_of_a_batch(self):
        tagger = OpenCLIP()
        (embedding,) = tagger.embed_images_raw(["/p.jpg"])
        self.assertEqual(tagger.tags_for(embedding, threshold=0.02), ["beach"])
        # The default floor (0.5 %) admits dog at 1.7 % too.
        self.assertEqual(tagger.tags_for(embedding), ["beach", "dog"])

    def test_text_queries_use_their_own_session_and_keep_it(self):
        tagger = OpenCLIP()
        first = tagger.embed_texts_raw(["a fox"])[0]
        tagger.embed_texts_raw(["an owl"])

        self.assertEqual(first.shape, (DIM,))
        np.testing.assert_allclose(first, 1.0)  # raw, not normalised
        self.assertEqual(self.sessions_made, ["textual.onnx"])
        self.assertEqual(
            [c["input_ids"].shape for c in self.text_session.calls], [(1, 77)] * 2
        )
        self.assertIs(tagger.text_session, self.text_session)
        tagger.unload()
        self.assertIsNone(tagger.text_session)

    def test_the_text_tower_is_mapped_from_disk_and_runs_once_a_query(self):
        self.text_session.output = lambda feed: np.stack(
            [_direction(1.0) for _ in feed["input_ids"]]
        )

        OpenCLIP().embed_query("fox")

        self.assertEqual(["textual.onnx"], self.mapped_sessions)
        self.assertEqual(1, len(self.text_session.calls))

    def test_a_query_is_the_mean_direction_of_its_words_and_a_photo_of_them(self):
        def text_output(feed):
            texts = [
                "".join(chr(i - 100) for i in row if i > 2) for row in feed["input_ids"]
            ]
            return np.stack(
                [
                    _direction(0.0, 5.0) if "photo" in t else _direction(3.0)
                    for t in texts
                ]
            )

        self.text_session.output = text_output
        tagger = OpenCLIP()

        query = tagger.embed_query("fox")

        self.assertEqual(
            [
                "".join(chr(i - 100) for i in row if i > 2)
                for call in self.text_session.calls
                for row in call["input_ids"]
            ],
            ["fox", "a photo of fox."],
        )
        np.testing.assert_allclose(query, _direction(1.0, 1.0) / np.sqrt(2), atol=1e-6)
        self.assertEqual(query.dtype, np.float32)
        self.assertEqual(self.sessions_made, ["textual.onnx"])

    def _write_tags(self, text):
        with open(openclip_module.TAGS_FILE, "w", encoding="utf-8") as f:
            f.write(text)

    def test_a_section_minimum_drops_a_thing_the_floor_would_keep(self):
        # dog (1.7 %) is in a section that wants 5 %; cat stays out anyway.
        self._write_tags("## scene min=0\nbeach\n## animal min=0.05\ndog\ncat\n")
        tagger = OpenCLIP()
        self.assertEqual(
            tagger.predict("/photo.jpg", threshold=0.01)["tags"], ["beach"]
        )

    def test_a_full_section_is_skipped_not_the_rest_of_the_photo(self):
        # At scale 1 all three clear the floor; the scene section holds one.
        with open(openclip_module.PREPROCESS_PATH, "w", encoding="utf-8") as f:
            json.dump({**PREPROCESS, "logit_scale": 1.0}, f)
        self._write_tags("## scene max=1 min=0\nbeach\ndog\n## animal min=0\ncat\n")
        tagger = OpenCLIP()
        self.assertEqual(
            tagger.predict("/photo.jpg", threshold=0.01)["tags"], ["beach", "cat"]
        )

    def test_a_bare_word_is_embedded_through_every_template(self):
        tagger = OpenCLIP()
        tagger.load()
        (feed,) = self.text_session.calls
        prompts = [
            "".join(chr(i - 100) for i in row if i > 2) for row in feed["input_ids"]
        ]
        self.assertEqual(
            prompts[: len(openclip_module.PROMPT_TEMPLATES)],
            [t.format(tag="beach") for t in openclip_module.PROMPT_TEMPLATES],
        )

    def test_spelled_out_prompts_replace_the_templates_and_are_averaged(self):
        # "glasses" points half towards beach and half towards dog.
        self._write_tags(
            "## scene min=0\nglasses = beach eyeglasses | dog eyeglasses\ncat\n"
        )
        tagger = OpenCLIP()
        tagger.load()
        (feed,) = self.text_session.calls
        templates = len(openclip_module.PROMPT_TEMPLATES)
        self.assertEqual(feed["input_ids"].shape, (2 + templates, 77))
        np.testing.assert_allclose(
            tagger.tag_embeddings[0][:2], [2**-0.5, 2**-0.5], atol=1e-6
        )
        self.assertEqual(tagger.tag_list.names, ["glasses", "cat"])

    def test_a_malformed_line_is_refused(self):
        for line in (
            "## scene maximum=2",
            "## scene max=two",
            "glasses = ",
            " = a photo",
        ):
            with self.subTest(line=line), self.assertRaises(TagFileError):
                parse_tag_lines([line])

    def test_a_malformed_custom_file_is_skipped(self):
        self._write_custom_tags("## pets max=lots\nferret\n")
        tagger = OpenCLIP()
        with self.assertLogs("tags", "WARNING"):
            tagger.load()
        self.assertEqual(tagger.tag_list.names, ["beach", "dog", "cat"])

    def test_custom_words_get_their_own_section(self):
        self._write_custom_tags("tortoise\n")
        tagger = OpenCLIP()
        tagger.load()
        (tortoise,) = [e for e in tagger.tag_list.entries if e.name == "tortoise"]
        section = tagger.tag_list.section(tortoise.section)
        self.assertEqual(section.name, openclip_module.OTHER_SECTION)
        self.assertEqual(section.max_tags, openclip_module.OTHER_SECTION_MAX)


class ShippedTagListTest(SimpleTestCase):
    """The tags.txt that ships, as the sidecar reads it."""

    def setUp(self):
        self.tag_list = openclip_module.read_tag_file(openclip_module.TAGS_FILE)

    def test_it_parses_into_sections_with_unique_names(self):
        names = [name.casefold() for name in self.tag_list.names]
        self.assertGreater(len(names), 300)
        self.assertEqual(len(names), len(set(names)))
        for section in self.tag_list.sections:
            self.assertGreaterEqual(section.max_tags, 1, section)
            self.assertTrue(0 <= section.min_probability < 1, section)
        # Every thing is in a section the file declares.
        declared = {s.name for s in self.tag_list.sections} - {
            openclip_module.OTHER_SECTION
        }
        self.assertTrue({e.section for e in self.tag_list.entries} <= declared)

    def test_it_keeps_every_label_document_detection_reads(self):
        from api.classification.documents import STRONG_TAG_LABELS, WEAK_TAG_LABELS

        names = set(self.tag_list.names)
        self.assertEqual(STRONG_TAG_LABELS - names, set())
        self.assertEqual(WEAK_TAG_LABELS - names, set())
