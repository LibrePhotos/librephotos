"""The similarity index survives a sidecar restart, and a rebuild is atomic.

The index used to live only in the sidecar's memory: a restart (the watchdog
killed idle sidecars every two minutes) left every user without similar
photos until the next Calculate CLIP embeddings job, and a search for a user
without an index was a KeyError, a 500 and an empty list with an error line
in the backend log. The rebuild deleted the index first and posted its pages
without looking at the answers, so a failed page left a partial index behind
and the job reported success.
"""

import importlib
import json
import os
import tempfile
from unittest.mock import MagicMock, patch

import requests
from django.db import connection
from django.db.models import JSONField, Value
from django.test import SimpleTestCase, TestCase
from django.test.utils import CaptureQueriesContext

from api.models import Photo
from api.models.long_running_job import LongRunningJob
from api.search import embedding_jobs
from api.search.similarity import (
    SimilarityIndexError,
    build_image_similarity_index,
    search_ranked_embedding,
)
from api.tests.sidecar_client import test_client
from api.tests.stubs import load_backend_file
from api.tests.utils import create_test_photos, create_test_user

retrieval_index = importlib.import_module("image_similarity.retrieval_index")
RetrievalIndex = retrieval_index.RetrievalIndex
DIM = retrieval_index.embedding_size


def _load_main(base_data):
    """image_similarity/main.py as ``python image_similarity/main.py`` runs it."""
    with patch.dict(os.environ, {"BASE_DATA": base_data}):
        return load_backend_file(
            "image_similarity/main.py",
            name="image_similarity_main_under_test",
            stubs={"retrieval_index": retrieval_index},
        )


def unit(axis):
    vector = [0.0] * DIM
    vector[axis] = 1.0
    return vector


class _TempStore(SimpleTestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.store = os.path.join(self.tmp.name, "similarity")

    def index_at(self):
        index = RetrievalIndex(self.store)
        self.addCleanup(index.close)  # Windows cannot delete a mapped file
        return index

    def rebuild(self, index, user_id, pages):
        token = index.begin_rebuild(user_id)
        for hashes, embeddings in pages:
            index.add_to_rebuild(user_id, token, hashes, embeddings)
        return index.commit_rebuild(user_id, token)


class PersistenceTest(_TempStore):
    def test_a_restarted_sidecar_answers_from_the_saved_index(self):
        self.rebuild(self.index_at(), 3, [(["a", "b"], [unit(0), unit(1)])])

        restarted = self.index_at()
        self.assertEqual(restarted.indices, {})
        self.assertEqual(restarted.search_similar(3, unit(1), n=5, thres=0.5), ["b"])
        self.assertEqual(restarted.indices[3].ntotal, 2)

    def test_the_index_is_a_manifest_and_one_generation_per_user(self):
        self.rebuild(self.index_at(), 3, [(["a"], [unit(0)])])

        names = sorted(os.listdir(self.store))
        self.assertEqual(len(names), 3, names)
        self.assertRegex(names[0], r"^3\.[0-9a-f]{16}\.f32$")
        self.assertEqual(names[1], names[0].replace(".f32", ".hashes"))
        self.assertEqual(names[2], "3.index.json")

    def test_a_user_without_an_index_has_no_similar_photos(self):
        index = self.index_at()
        with patch.object(retrieval_index, "logger") as logger:
            self.assertEqual(index.search_similar(9, unit(0)), [])
            self.assertEqual(index.search_similar(9, unit(0)), [])
        # The hint is logged once, not per search.
        logger.warning.assert_called_once()
        self.assertIn("Calculate CLIP embeddings", logger.warning.call_args.args[0])

    def test_fewer_photos_than_asked_for_are_not_padded(self):
        index = self.index_at()
        self.rebuild(index, 1, [(["a"], [unit(0)])])

        self.assertEqual(index.search_similar(1, unit(0), n=10, thres=-1e30), ["a"])

    def test_a_file_that_does_not_add_up_is_ignored(self):
        self.rebuild(self.index_at(), 4, [(["a"], [unit(0)])])
        manifest_path = os.path.join(self.store, "4.index.json")
        with open(manifest_path, encoding="utf-8") as handle:
            manifest = json.load(handle)
        manifest["count"] = 2  # two photos, one vector
        with open(manifest_path, "w", encoding="utf-8") as handle:
            json.dump(manifest, handle)

        with patch.object(retrieval_index, "logger") as logger:
            self.assertEqual(self.index_at().search_similar(4, unit(0)), [])
        self.assertIn("ignoring it", logger.error.call_args.args[0])

    def test_delete_forgets_the_file_too(self):
        index = self.index_at()
        self.rebuild(index, 5, [(["a"], [unit(0)])])

        index.remove_user(5)

        self.assertEqual(os.listdir(self.store), [])
        self.assertEqual(self.index_at().search_similar(5, unit(0)), [])

    def test_the_incremental_path_is_saved_as_well(self):
        self.index_at().build_index_for_user(6, ["a"], [unit(0)])

        self.assertEqual(self.index_at().search_similar(6, unit(0), thres=0.5), ["a"])


class AtomicRebuildTest(_TempStore):
    def test_searches_use_the_old_index_until_the_rebuild_commits(self):
        index = self.index_at()
        self.rebuild(index, 1, [(["old"], [unit(0)])])

        token = index.begin_rebuild(1)
        index.add_to_rebuild(1, token, ["new"], [unit(0)])
        self.assertEqual(index.search_similar(1, unit(0), thres=0.5), ["old"])

        index.commit_rebuild(1, token)
        self.assertEqual(index.search_similar(1, unit(0), thres=0.5), ["new"])

    def test_pages_add_up(self):
        index = self.index_at()
        size = self.rebuild(
            index, 1, [(["a"], [unit(0)]), (["b", "c"], [unit(1), unit(2)])]
        )

        self.assertEqual(size, 3)
        self.assertEqual(index.image_hashes[1], ["a", "b", "c"])

    def test_a_failed_write_keeps_the_old_file_and_leaves_no_temporary(self):
        index = self.index_at()
        self.rebuild(index, 1, [(["old"], [unit(0)])])
        before = sorted(os.listdir(self.store))

        token = index.begin_rebuild(1)
        index.add_to_rebuild(1, token, ["new"], [unit(0)])
        with patch.object(retrieval_index.os, "replace", side_effect=OSError("full")):
            with self.assertRaises(OSError):
                index.commit_rebuild(1, token)

        self.assertEqual(sorted(os.listdir(self.store)), before)
        self.assertEqual(self.index_at().search_similar(1, unit(0), thres=0.5), ["old"])
        # Nor did the half-finished rebuild reach the live index.
        self.assertEqual(index.search_similar(1, unit(0), thres=0.5), ["old"])

    def test_a_page_with_mismatched_hashes_is_refused(self):
        index = self.index_at()
        token = index.begin_rebuild(1)
        with self.assertRaises(retrieval_index.IndexBuildError):
            index.add_to_rebuild(1, token, ["a", "b"], [unit(0)])

    def test_a_page_without_a_begun_rebuild_is_refused(self):
        with self.assertRaises(retrieval_index.IndexBuildError):
            self.index_at().commit_rebuild(1, "never begun")


class SidecarRoutesTest(_TempStore):
    def setUp(self):
        super().setUp()
        self.main = _load_main(self.tmp.name)
        self.addCleanup(self.main.index.close)
        self.main.app.config["TESTING"] = True
        self.client = test_client(self.main.app)

    def test_the_index_lives_under_base_data(self):
        self.assertEqual(
            self.main.INDEX_ROOT,
            os.path.join(self.tmp.name, "protected_media", "similarity"),
        )

    def test_searching_a_user_without_an_index_is_an_empty_200(self):
        response = self.client.post(
            "/search/", json={"user_id": 1, "image_embedding": unit(0)}
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {"status": True, "result": []})

    def test_a_paged_rebuild_then_a_search(self):
        pages = [
            {"image_hashes": ["a"], "image_embeddings": [unit(0)], "begin": True},
            {"image_hashes": ["b"], "image_embeddings": [unit(1)]},
            {"image_hashes": [], "image_embeddings": [], "commit": True},
        ]
        sizes = []
        token = None
        for page in pages:
            if token is not None:
                page["rebuild_token"] = token
            response = self.client.post("/build/", json={"user_id": 2, **page})
            self.assertEqual(response.status_code, 200, response.get_json())
            sizes.append(response.get_json()["index_size"])
            token = response.get_json()["rebuild_token"]
        self.assertEqual(sizes, [1, 2, 2])

        response = self.client.post(
            "/search/",
            json={"user_id": 2, "image_embedding": unit(1), "threshold": 0.5},
        )
        self.assertEqual(response.get_json()["result"], ["b"])

    def test_a_bad_page_abandons_the_rebuild_with_a_400(self):
        begun = self.client.post(
            "/build/",
            json={
                "user_id": 2,
                "image_hashes": ["a", "b"],
                "image_embeddings": [unit(0)],
                "begin": True,
            },
        )
        self.assertEqual(begun.status_code, 400)
        response = self.client.post(
            "/build/",
            json={
                "user_id": 2,
                "image_hashes": [],
                "image_embeddings": [],
                "commit": True,
                "rebuild_token": "anything",
            },
        )

        self.assertEqual(response.status_code, 409)
        self.assertIs(response.get_json()["status"], False)

    def test_a_user_id_must_be_an_integer(self):
        # It names a file under the index root.
        response = self.client.post(
            "/search/", json={"user_id": "../x", "image_embedding": unit(0)}
        )

        self.assertEqual(response.status_code, 400)

    def test_the_old_unflagged_build_and_delete_still_work(self):
        response = self.client.post(
            "/build/",
            json={"user_id": 3, "image_hashes": ["a"], "image_embeddings": [unit(0)]},
        )
        self.assertEqual(response.get_json(), {"status": True, "index_size": 1})

        response = self.client.delete("/build/", json={"user_id": 3})
        self.assertEqual(response.get_json(), {"status": True})


def _build_reply(status=True, index_size=0):
    response = MagicMock()
    response.status_code = 200
    response.raise_for_status.return_value = None
    response.json.return_value = {
        "status": status,
        "index_size": index_size,
        "rebuild_token": "token",
    }
    return response


def _error_reply(status_code=500):
    response = MagicMock()
    response.status_code = status_code
    response.json.return_value = {"status": False, "error": "disk full"}
    response.raise_for_status.side_effect = requests.HTTPError(
        f"{status_code} Error", response=response
    )
    return response


class BuildImageSimilarityIndexTest(TestCase):
    def setUp(self):
        self.user = create_test_user()

    def _with_embeddings(self, count):
        photos = create_test_photos(number_of_photos=count, owner=self.user)
        for number, photo in enumerate(photos):
            photo.clip_embeddings = unit(number)
            # OpenCLIP's, the one model.
            photo.clip_embeddings_model = "openclip_vitb32"
            photo.save()
        return photos

    @patch("api.runtime.sidecars.http.delete")
    @patch("api.runtime.sidecars.http.post")
    def test_earlier_models_embeddings_are_left_out(self, post, delete):
        """A library half converted to OpenCLIP has only those indexed."""
        photos = self._with_embeddings(3)
        photos[0].clip_embeddings_model = None  # CLIP ViT-B/32, not converted
        photos[0].save()
        post.return_value = _build_reply(index_size=2)

        build_image_similarity_index(self.user)

        sent = post.call_args.kwargs["json"]
        self.assertEqual(len(sent["image_hashes"]), 2)
        self.assertNotIn(photos[0].image_hash, sent["image_hashes"])

    @patch("api.runtime.sidecars.http.delete")
    @patch("api.runtime.sidecars.http.post")
    def test_one_page_is_a_whole_rebuild(self, post, delete):
        self._with_embeddings(2)
        post.return_value = _build_reply(index_size=2)

        self.assertEqual(build_image_similarity_index(self.user), 2)

        delete.assert_not_called()
        self.assertEqual(2, post.call_count)
        self.assertEqual(post.call_args.args[0], "http://127.0.0.1:8002/build/")
        begin, page = (call.kwargs["json"] for call in post.call_args_list)
        self.assertEqual((begin["begin"], begin["commit"]), (True, False))
        self.assertEqual(begin["image_hashes"], [])
        self.assertEqual((page["begin"], page["commit"]), (False, True))
        self.assertEqual(len(page["image_hashes"]), 2)

    @patch("api.runtime.sidecars.http.post")
    def test_pages_are_flagged_first_and_last(self, post):
        self._with_embeddings(3)
        post.return_value = _build_reply()

        with patch("api.search.similarity.INDEX_PAGE_SIZE", 1):
            build_image_similarity_index(self.user)

        flags = [
            (call.kwargs["json"]["begin"], call.kwargs["json"]["commit"])
            for call in post.call_args_list
        ]
        self.assertEqual(
            flags,
            [(True, False), (False, False), (False, False), (False, True)],
        )

    @patch("api.runtime.sidecars.http.post")
    def test_a_user_without_embeddings_gets_an_empty_index(self, post):
        post.return_value = _build_reply()

        build_image_similarity_index(self.user)

        body = post.call_args.kwargs["json"]
        self.assertEqual(body["image_hashes"], [])
        self.assertEqual((body["begin"], body["commit"]), (False, True))

    @patch("api.runtime.sidecars.http.post")
    def test_an_error_reply_fails_the_rebuild(self, post):
        self._with_embeddings(1)
        post.return_value = _error_reply()

        with self.assertRaisesRegex(SimilarityIndexError, "disk full"):
            build_image_similarity_index(self.user)

    @patch("api.runtime.sidecars.http.post")
    def test_a_refused_page_fails_the_rebuild(self, post):
        self._with_embeddings(1)
        post.return_value = _build_reply(status=False)

        with self.assertRaises(SimilarityIndexError):
            build_image_similarity_index(self.user)

    @patch("api.runtime.sidecars.http.post")
    def test_an_unreachable_sidecar_fails_the_rebuild(self, post):
        post.side_effect = requests.ConnectionError("refused")

        with self.assertRaises(SimilarityIndexError):
            build_image_similarity_index(self.user)


class SearchSimilarEmbeddingTest(SimpleTestCase):
    @patch("api.runtime.sidecars.http.post")
    def test_an_error_reply_is_no_result(self, post):
        post.return_value = _error_reply()

        self.assertEqual(search_ranked_embedding(1, unit(0), 10, 0.15), [])

    @patch("api.runtime.sidecars.http.post")
    def test_the_result_is_returned(self, post):
        post.return_value = _build_reply()
        post.return_value.json.return_value = {
            "status": True,
            "result": ["a"],
            "scores": [0.3],
        }

        self.assertEqual(search_ranked_embedding(1, unit(0), 10, 0.15), [("a", 0.3)])
        sent = post.call_args.kwargs["json"]
        self.assertEqual((sent["metric"], sent["with_scores"]), ("cosine", True))


class ClipJobFailsWithTheIndexTest(TestCase):
    def test_a_failed_rebuild_fails_the_job(self):
        user = create_test_user()
        with (
            patch.object(
                embedding_jobs,
                "build_image_similarity_index",
                side_effect=SimilarityIndexError("page 1 of 1 was refused"),
            ),
            self.assertRaises(SimilarityIndexError),
        ):
            embedding_jobs.batch_calculate_clip_embedding(user)

        job = LongRunningJob.objects.filter(started_by=user).latest("queued_at")
        self.assertTrue(job.failed)
        self.assertTrue(job.finished)
        self.assertIn("refused", job.result["error"])


class BuildImageSimilarityIndexPagesTest(TestCase):
    """The rebuild pages by id (keyset), not by OFFSET (#2868)."""

    def setUp(self):
        self.user = create_test_user()
        self.photos = create_test_photos(number_of_photos=5, owner=self.user)
        for number, photo in enumerate(self.photos):
            photo.clip_embeddings = [float(number), 1.0]
            photo.clip_embeddings_model = "openclip_vitb32"
            photo.save()

    @patch("api.runtime.sidecars.http.post")
    def test_every_photo_is_sent_once_across_pages(self, post):
        post.return_value = _build_reply()

        with patch("api.search.similarity.INDEX_PAGE_SIZE", 2):
            build_image_similarity_index(self.user)

        pages = [call.kwargs["json"]["image_hashes"] for call in post.call_args_list]
        self.assertEqual([len(page) for page in pages], [0, 2, 2, 1])
        sent = [image_hash for page in pages for image_hash in page]
        self.assertCountEqual(sent, [photo.image_hash for photo in self.photos])

    @patch("api.runtime.sidecars.http.post")
    def test_a_json_null_embedding_is_left_out(self, post):
        """Stored as JSON null rather than SQL NULL, it is skipped like an empty one."""
        Photo.objects.filter(pk=self.photos[0].pk).update(
            clip_embeddings=Value(None, JSONField())
        )
        post.return_value = _build_reply()

        build_image_similarity_index(self.user)

        sent = post.call_args.kwargs["json"]["image_hashes"]
        self.assertEqual(len(sent), 4)
        self.assertNotIn(self.photos[0].image_hash, sent)

    @patch("api.runtime.sidecars.http.post")
    def test_no_offset_in_the_page_queries(self, post):
        post.return_value = _build_reply()

        with patch("api.search.similarity.INDEX_PAGE_SIZE", 2):
            with CaptureQueriesContext(connection) as queries:
                build_image_similarity_index(self.user)

        self.assertFalse(
            any("OFFSET" in q["sql"].upper() for q in queries.captured_queries)
        )
