from __future__ import annotations

import logging
from collections import Counter
from collections.abc import Collection, Sequence
from itertools import batched
from typing import TYPE_CHECKING, NamedTuple, Protocol

from api.lazy_import import LazyModule
from api.models.cluster import (
    UNKNOWN_CLUSTER_ID,
    Cluster,
    get_unknown_cluster,
    unit_length,
)
from api.models.face import Face
from api.models.person import Person, get_or_create_person
from api.models.user import User

if TYPE_CHECKING:
    import numpy.typing as npt
    from numpy import float64

if TYPE_CHECKING:
    import numpy as np
else:
    np = LazyModule("numpy")

logger = logging.getLogger(__name__)

FACE_PAGE = 2000


class FiledFace(Protocol):
    @property
    def id(self) -> int: ...

    @property
    def person_id(self) -> int | None: ...


class FaceLabel(NamedTuple):
    id: int
    person_id: int | None


def faces_to_file(face_ids: Sequence[int]) -> list[FaceLabel]:
    rows: list[FaceLabel] = []
    for page in batched(face_ids, FACE_PAGE):
        found = (
            Face.objects.filter(pk__in=page, encoding__isnull=False, deleted=False)
            .order_by("pk")
            .values_list("id", "person_id")
        )
        rows.extend(FaceLabel(face_id, person_id) for face_id, person_id in found)
    return rows


def encoding_sum(face_ids: Collection[int]) -> npt.NDArray[float64]:
    page_sums = []
    for page in batched(face_ids, FACE_PAGE):
        found = Face.objects.filter(pk__in=page).values_list("encoding", flat=True)
        vectors = [unit_length(np.frombuffer(bytes.fromhex(row))) for row in found]
        if vectors:
            page_sums.append(np.sum(vectors, axis=0))
    return np.sum(page_sums, axis=0) if page_sums else np.zeros(0)


def _file_faces(faces: Collection[FiledFace], **columns: object) -> None:
    for page in batched((face.id for face in faces), FACE_PAGE):
        Face.objects.filter(id__in=page).update(**columns)


class ClusterManager:
    @staticmethod
    def try_add_cluster(
        user: User, cluster_id: int, faces: Sequence[FiledFace], pad_len: int = 1
    ) -> list[Cluster]:
        unknown_cluster: Cluster = get_unknown_cluster(user=user)
        known_faces = [face for face in faces if face.person_id is not None]
        unknown_faces = [face for face in faces if face.person_id is None]

        if cluster_id == UNKNOWN_CLUSTER_ID:
            ClusterManager._move_to_unknown_cluster(
                unknown_cluster, unknown_faces, known_faces
            )
            return []

        if not faces:
            return []

        if known_faces:
            added_clusters, faces_by_person = ClusterManager._split_by_person(
                user, cluster_id, known_faces
            )
            ClusterManager._join_main_person(added_clusters, known_faces, unknown_faces)
        else:
            added_clusters, faces_by_person = ClusterManager._create_cluster_person(
                user, cluster_id, unknown_faces, pad_len
            )

        for new_cluster in added_clusters:
            person_id = new_cluster.person_id
            assert person_id is not None
            new_cluster.set_mean_encoding(encoding_sum(faces_by_person[person_id]))
            new_cluster.save()

        return added_clusters

    @staticmethod
    def _move_to_unknown_cluster(
        unknown_cluster: Cluster,
        unknown_faces: Collection[FiledFace],
        known_faces: Collection[FiledFace],
    ) -> None:
        logger.info("Adding unknown cluster")
        logger.info("Adding unknown %d faces to unknown cluster", len(unknown_faces))
        logger.info("Adding known %d faces to unknown cluster", len(known_faces))
        _file_faces(unknown_faces, cluster=unknown_cluster, cluster_person=None)
        _file_faces(known_faces, cluster=unknown_cluster)

    @staticmethod
    def _create_cluster_person(
        user: User, cluster_id: int, unknown_faces: Collection[FiledFace], pad_len: int
    ) -> tuple[list[Cluster], dict[int, list[int]]]:
        new_person = get_or_create_person(
            name="Unknown " + str(cluster_id).zfill(pad_len),
            owner=user,
            kind=Person.KIND_CLUSTER,
        )
        new_person.cluster_owner = user
        new_person.save()

        new_cluster = Cluster.get_or_create_cluster_by_id(user, cluster_id)
        new_cluster.name = "Cluster " + str(cluster_id)
        new_cluster.person = new_person
        new_cluster.save()

        _file_faces(unknown_faces, cluster=new_cluster, cluster_person=new_person)
        return [new_cluster], {new_person.id: [face.id for face in unknown_faces]}

    @staticmethod
    def _join_main_person(
        added_clusters: list[Cluster],
        known_faces: Collection[FiledFace],
        unknown_faces: Collection[FiledFace],
    ) -> None:
        """File a mixed cluster's unlabelled faces under its main person's cluster.

        HDBSCAN put them with labelled faces, so they are no unknown cluster's;
        left out, they kept no cluster at all. The main person is the one with
        the most faces in it, the first seen on a tie. The cluster's mean
        encoding stays that of the person's labelled faces, and training
        suggests a person for these faces as for any other unlabelled one.
        """
        if not unknown_faces:
            return
        votes = Counter(face.person_id for face in known_faces)
        main_person_id = votes.most_common(1)[0][0]
        main = next(c for c in added_clusters if c.person_id == main_person_id)
        _file_faces(unknown_faces, cluster=main)

    @staticmethod
    def _split_by_person(
        user: User, cluster_id: int, known_faces: Collection[FiledFace]
    ) -> tuple[list[Cluster], dict[int, list[int]]]:
        added_clusters: list[Cluster] = []
        faces_by_person: dict[int, list[FiledFace]] = {}

        for face in known_faces:
            person_id = face.person_id
            assert person_id is not None
            if person_id not in faces_by_person:
                new_cluster = Cluster.get_or_create_cluster_by_name(
                    user,
                    "Cluster " + str(cluster_id) + "-" + str(len(added_clusters) + 1),
                )
                new_cluster.cluster_id = cluster_id
                new_cluster.person_id = person_id
                added_clusters.append(new_cluster)
                faces_by_person[person_id] = []
            faces_by_person[person_id].append(face)

        for new_cluster in added_clusters:
            assert new_cluster.person_id is not None
            _file_faces(faces_by_person[new_cluster.person_id], cluster=new_cluster)

        return added_clusters, {
            person_id: [face.id for face in faces]
            for person_id, faces in faces_by_person.items()
        }
