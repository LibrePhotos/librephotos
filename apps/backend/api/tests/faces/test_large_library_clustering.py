import re
import tracemalloc
import uuid
from collections.abc import Callable
from unittest.mock import MagicMock, patch

import numpy as np
from django.db import connection
from django.test import SimpleTestCase, TestCase
from django.test.utils import CaptureQueriesContext

from api.faces import classify, cluster_manager
from api.faces.clustering_gate import latest_face_id
from api.models import Face, LongRunningJob
from api.models.cluster import UNKNOWN_CLUSTER_ID, Cluster, unit_length
from api.tests.utils import (
    create_test_face,
    create_test_person,
    create_test_photo,
    create_test_user,
)

FACES = 400
LABELLED = 3
PAGE = 50
DIMENSIONS = 512
HEX_BYTES = FACES * DIMENSIONS * 8 * 2


def peak_bytes(work: Callable[[], object]) -> int:
    tracemalloc.start()
    try:
        tracemalloc.reset_peak()
        before = tracemalloc.get_traced_memory()[0]
        work()
        return tracemalloc.get_traced_memory()[1] - before
    finally:
        tracemalloc.stop()


def ignore_page(*args: object) -> None:
    return None


def largest_id_list(sqls: list[str]) -> int:
    lists = [re.findall(r"IN \(([^)]*)\)", sql) for sql in sqls]
    return max((len(found.split(",")) for each in lists for found in each), default=0)


class LargeLibraryTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        photo = create_test_photo(owner=self.user)
        self.anna = create_test_person(name="Anna", cluster_owner=self.user)
        rng = np.random.RandomState(11)
        self.faces = [
            create_test_face(
                photo=photo,
                encoding=(rng.normal(size=DIMENSIONS) * 18).tobytes().hex(),
                person=self.anna if index < LABELLED else None,
                cluster_person=None,
                classification_person=None,
            )
            for index in range(FACES)
        ]
        self.ids = [face.id for face in self.faces]
        self.unlabelled = self.ids[LABELLED:]

    def write(self, groups: list[tuple[int, list[int]]]) -> list[str]:
        plan = classify.ClusterPlan(groups, 1, len(self.ids))
        with (
            patch.object(cluster_manager, "FACE_PAGE", PAGE),
            CaptureQueriesContext(connection) as queries,
        ):
            classify.write_clusters(self.user, plan)
        return [query["sql"] for query in queries]


class SavingClustersTest(LargeLibraryTest):
    def test_the_unknown_group_is_filed_without_its_encodings(self) -> None:
        sqls = self.write([(UNKNOWN_CLUSTER_ID, self.ids)])

        selected = [sql.split(" FROM ")[0] for sql in sqls]
        self.assertFalse([sql for sql in selected if '"api_face"."encoding"' in sql])
        self.assertLessEqual(largest_id_list(sqls), PAGE)
        unknown = Cluster.objects.get(owner=self.user, cluster_id=UNKNOWN_CLUSTER_ID)
        filed = Face.objects.filter(pk__in=self.ids, cluster=unknown)
        self.assertEqual(filed.count(), FACES)

    def test_a_cluster_reads_its_faces_in_pages_and_only_the_columns_it_needs(
        self,
    ) -> None:
        sqls = self.write([(1, self.unlabelled)])

        self.assertFalse([sql for sql in sqls if '"api_face"."image"' in sql])
        self.assertLessEqual(largest_id_list(sqls), PAGE)
        cluster = Cluster.objects.get(owner=self.user, cluster_id=1)
        expected = unit_length(
            np.mean(
                [face.get_encoding_array() for face in self.faces[LABELLED:]], axis=0
            )
        )
        np.testing.assert_allclose(cluster.get_mean_encoding_array(), expected)
        self.assertEqual(
            Face.objects.filter(cluster=cluster, cluster_person=cluster.person).count(),
            len(self.unlabelled),
        )

    def test_a_mixed_cluster_takes_the_mean_of_its_labelled_faces(self) -> None:
        self.write([(1, self.ids)])

        cluster = Cluster.objects.get(owner=self.user, person=self.anna)
        expected = unit_length(
            np.mean([face.get_encoding_array() for face in self.faces[:LABELLED]], 0)
        )
        np.testing.assert_allclose(cluster.get_mean_encoding_array(), expected)
        self.assertEqual(Face.objects.filter(cluster=cluster).count(), FACES)

    def test_saving_the_unknown_group_holds_less_than_its_encodings(self) -> None:
        plan = classify.ClusterPlan([(UNKNOWN_CLUSTER_ID, self.ids)], 1, FACES)

        with patch.object(cluster_manager, "FACE_PAGE", PAGE):
            peak = peak_bytes(lambda: classify.write_clusters(self.user, plan))

        self.assertLess(peak, HEX_BYTES // 8)


class TrainingTest(LargeLibraryTest):
    def train(self) -> None:
        job = LongRunningJob.create_job(
            self.user, LongRunningJob.JOB_TRAIN_FACES, job_id=str(uuid.uuid4())
        )
        classify.train_and_predict(self.user, job)

    def test_training_predicts_every_unlabelled_face_page_by_page(self) -> None:
        pages: list[list[int]] = []

        def classify_page(
            classifiers: object,
            encodings: list[np.ndarray],
            ids: list[int],
            lrj: object,
            target: int,
        ) -> None:
            self.assertEqual(target, len(self.unlabelled))
            self.assertEqual(len(encodings), len(ids))
            pages.append(ids)

        with (
            patch.object(classify, "ENCODING_PAGE", PAGE),
            patch.object(classify, "fit_mlp", return_value=MagicMock()) as fit,
            patch.object(classify, "classify_face_page", side_effect=classify_page),
        ):
            self.train()

        self.assertEqual(
            [face_id for page in pages for face_id in page], self.unlabelled
        )
        self.assertLessEqual(max(len(page) for page in pages), classify.CLASSIFY_PAGE)
        person_fit, cluster_fit = fit.call_args_list
        self.assertEqual(person_fit.args[0].shape, (LABELLED, DIMENSIONS))
        self.assertEqual(list(person_fit.args[1]), [self.anna.pk] * LABELLED)
        self.assertEqual(cluster_fit.args[0].shape, (LABELLED, DIMENSIONS))

    def test_training_holds_less_than_the_encodings_of_its_faces(self) -> None:
        with (
            patch.object(classify, "ENCODING_PAGE", PAGE),
            patch.object(classify, "fit_mlp", return_value=MagicMock()),
            patch.object(classify, "classify_face_page", new=ignore_page),
        ):
            peak = peak_bytes(self.train)

        self.assertLess(peak, HEX_BYTES // 2)

    def test_the_centroids_of_the_clusters_are_learned_after_the_faces(self) -> None:
        self.write([(1, self.unlabelled[:10])])
        unknown_person = Cluster.objects.get(owner=self.user, cluster_id=1).person_id

        rows, labelled = classify.known_encodings(self.user)

        self.assertEqual(labelled, LABELLED)
        self.assertEqual(rows.ids, [self.anna.pk] * LABELLED + [unknown_person])
        self.assertEqual(rows.data()["encoding"].shape, (LABELLED + 1, DIMENSIONS))


class EncodingRowsTest(SimpleTestCase):
    def test_a_face_past_the_count_is_left_out_instead_of_growing_the_matrix(
        self,
    ) -> None:
        rows = classify._EncodingRows(2)

        for face_id in (1, 2, 3):
            rows.add(face_id, np.ones(4))

        self.assertEqual(rows.ids, [1, 2])
        self.assertEqual(rows.data()["encoding"].shape, (2, 4))
        assert rows.matrix is not None
        self.assertEqual(rows.matrix.shape, (2, 4))


class ReadingForClusteringTest(LargeLibraryTest):
    def test_a_face_added_while_the_encodings_are_read_is_left_for_later(
        self,
    ) -> None:
        watermark = latest_face_id(self.user)
        real_pages = classify._encoding_pages
        added: list[int] = []

        def add_a_face_first(faces: object) -> object:
            face = create_test_face(
                photo=self.faces[0].photo,
                encoding=np.ones(DIMENSIONS).tobytes().hex(),
            )
            added.append(face.pk)
            return real_pages(faces)

        with (
            patch.object(classify, "ENCODING_PAGE", PAGE),
            patch.object(classify, "_encoding_pages", side_effect=add_a_face_first),
        ):
            data = classify.collect_face_encodings(self.user, watermark)

        self.assertEqual(data["id"], self.ids)
        self.assertNotIn(added[0], data["id"])
        self.assertEqual(data["encoding"].shape, (FACES, DIMENSIONS))
