import tempfile
from types import SimpleNamespace
from unittest.mock import patch

import requests
from django.test import TestCase

from api.models import Photo
from api.search import similarity
from api.search.semantic import OPENCLIP
from api.tests.search.test_similarity_rebuild_sessions import _load_main, unit
from api.tests.sidecar_client import test_client
from api.tests.utils import create_test_photo, create_test_user


class RebuildOrderTest(TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.sidecar = _load_main(tmp.name)
        self.addCleanup(self.sidecar.index.close)
        self.sidecar.app.config["TESTING"] = True
        self.client = test_client(self.sidecar.app)
        self.user = create_test_user()
        for axis in range(3):
            photo = create_test_photo(owner=self.user)
            Photo.objects.filter(pk=photo.pk).update(
                clip_embeddings=unit(axis), clip_embeddings_model=OPENCLIP
            )
        self.new_photo = create_test_photo(owner=self.user)

    def post(self, service, path, json, timeout):
        answer = self.client.post(path, json=json)
        response = SimpleNamespace(json=answer.get_json, status_code=answer.status_code)
        if answer.status_code >= 400:
            raise requests.HTTPError(response=response)
        return response

    def indexed(self):
        return self.sidecar.index.image_hashes.get(self.user.id, [])

    def test_a_rebuild_that_read_before_a_new_embedding_does_not_commit_last(self):
        real_post_page = similarity._post_build_page
        raced = []

        def embed_and_rebuild_after_the_first_read(where, post_data):
            if post_data["image_hashes"] and not raced:
                raced.append(where)
                Photo.objects.filter(pk=self.new_photo.pk).update(
                    clip_embeddings=unit(7), clip_embeddings_model=OPENCLIP
                )
                similarity.build_image_similarity_index(self.user)
            return real_post_page(where, post_data)

        with (
            patch.object(similarity.sidecars, "post", side_effect=self.post),
            patch.object(
                similarity,
                "_post_build_page",
                side_effect=embed_and_rebuild_after_the_first_read,
            ),
        ):
            similarity.build_image_similarity_index(self.user)

        self.assertEqual(1, len(raced))
        self.assertIn(self.new_photo.image_hash, self.indexed())
        self.assertEqual(4, len(self.indexed()))

    def test_a_rebuild_alone_indexes_every_embedding(self):
        with patch.object(similarity.sidecars, "post", side_effect=self.post):
            size = similarity.build_image_similarity_index(self.user)

        self.assertEqual(3, size)
        self.assertEqual(3, len(self.indexed()))
