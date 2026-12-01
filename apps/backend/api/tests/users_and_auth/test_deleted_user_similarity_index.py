import tempfile
from types import SimpleNamespace
from unittest.mock import patch

import requests
from django.test import TestCase

from api.search import similarity
from api.search.similarity import forget_similarity_index
from api.tests.queue_recorder import queued_calls
from api.tests.search.test_similarity_rebuild_sessions import _load_main, unit
from api.tests.sidecar_client import test_client
from api.tests.utils import create_test_user


class DeletedUserSimilarityIndexTest(TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.sidecar = _load_main(tmp.name)
        self.addCleanup(self.sidecar.index.close)
        self.sidecar.app.config["TESTING"] = True
        self.client = test_client(self.sidecar.app)

    def delete(self, service, path, json, timeout):
        answer = self.client.delete(path, json=json)
        return SimpleNamespace(json=answer.get_json, status_code=answer.status_code)

    def test_deleting_a_user_queues_the_removal_of_their_index(self):
        user = create_test_user()
        user_id = user.id

        user.delete()

        self.assertIn(
            (
                "api.search.similarity.forget_similarity_index",
                [user_id],
            ),
            [(call.func, call.args) for call in queued_calls()],
        )

    def test_the_removal_drops_the_vectors_of_the_deleted_user_only(self):
        self.sidecar.index.build_index_for_user(5, ["gone"], [unit(0)])
        self.sidecar.index.build_index_for_user(6, ["kept"], [unit(1)])

        with patch.object(similarity.sidecars, "delete", side_effect=self.delete):
            forget_similarity_index(5)

        self.assertNotIn(5, self.sidecar.index.image_hashes)
        self.assertEqual(["kept"], self.sidecar.index.image_hashes[6])

    def test_an_unreachable_sidecar_only_logs(self):
        with (
            patch.object(
                similarity.sidecars,
                "delete",
                side_effect=requests.ConnectionError("down"),
            ),
            self.assertLogs("api.search.similarity", "WARNING"),
        ):
            forget_similarity_index(5)
