from typing import Any
from unittest.mock import patch

from django.db import connection
from django.db.models import RestrictedError
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from api.models import Photo, SmartTagPhoto, Tag
from api.models.user import User
from api.serializers.tag import TAG_INSIDE_ITSELF, UNKNOWN_TAG
from api.smart_tags.training import smart_tag_of
from api.tests.openapi_responses import openapi_mismatches
from api.tests.utils import create_test_photo, create_test_tag, create_test_user


def _nested(owner: User, *names: str) -> list[Tag]:
    tags: list[Tag] = []
    for name in names:
        tags.append(
            create_test_tag(name=name, owner=owner, parent=tags[-1] if tags else None)
        )
    return tags


def _parent_error(code: str, message: str) -> dict[str, list[dict[str, str]]]:
    return {"errors": [{"field": "parent", "code": code, "message": message}]}


def _parent_of(tag: Tag) -> int | None:
    return Tag.objects.values_list("parent_id", flat=True).get(pk=tag.pk)


class TagTreeTestCase(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.other = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def _patch(self, tag: Tag, body: dict[str, Any]) -> Any:
        return self.client.patch(f"/api/tags/{tag.pk}/", body, format="json")

    def _photos(self, count: int, **fields: Any) -> list[Photo]:
        return [create_test_photo(owner=self.user, **fields) for _ in range(count)]


class TagParentTest(TagTreeTestCase):
    def test_create_inside_a_tag(self) -> None:
        travel = create_test_tag(name="Travel", owner=self.user)

        response = self.client.post(
            "/api/tags/", {"name": "Italy", "parent": travel.pk}, format="json"
        )

        self.assertEqual(201, response.status_code)
        self.assertEqual(travel.pk, response.json()["parent"])

    def test_a_foreign_parent_is_refused_like_a_missing_one(self) -> None:
        foreign = create_test_tag(name="Travel", owner=self.other)
        answers = [
            self.client.post(
                "/api/tags/", {"name": "Italy", "parent": pk}, format="json"
            )
            for pk in (foreign.pk, foreign.pk + 1000)
        ]

        self.assertEqual([400, 400], [answer.status_code for answer in answers])
        self.assertEqual(
            _parent_error("does_not_exist", UNKNOWN_TAG), answers[0].json()
        )
        self.assertEqual(answers[0].json(), answers[1].json())
        self.assertFalse(Tag.objects.filter(name="Italy").exists())
        self.assertFalse(foreign.children.exists())

    def test_an_existing_name_is_returned_unchanged(self) -> None:
        travel = create_test_tag(name="Travel", owner=self.user)
        italy = create_test_tag(name="Italy", owner=self.user)

        response = self.client.post(
            "/api/tags/", {"name": "Italy", "parent": travel.pk}, format="json"
        )

        self.assertEqual(200, response.status_code)
        self.assertEqual(
            {"id": italy.pk, "parent": None},
            {key: response.json()[key] for key in ("id", "parent")},
        )

    def test_move_inside_and_back_to_the_top_level(self) -> None:
        travel = create_test_tag(name="Travel", owner=self.user)
        italy = create_test_tag(name="Italy", owner=self.user)

        self.assertEqual(
            travel.pk, self._patch(italy, {"parent": travel.pk}).json()["parent"]
        )
        self.assertEqual(travel.pk, _parent_of(italy))
        self.assertIsNone(self._patch(italy, {"parent": None}).json()["parent"])
        self.assertIsNone(_parent_of(italy))

    def test_a_move_into_itself_or_a_tag_inside_it_is_refused(self) -> None:
        travel, italy, rome = _nested(self.user, "Travel", "Italy", "Rome")

        for target in (travel, italy, rome):
            response = self._patch(travel, {"parent": target.pk})
            self.assertEqual(400, response.status_code)
            self.assertEqual(
                _parent_error("invalid", TAG_INSIDE_ITSELF), response.json()
            )
        self.assertIsNone(_parent_of(travel))

    def test_a_move_into_another_users_tag_is_refused(self) -> None:
        italy = create_test_tag(name="Italy", owner=self.user)
        foreign = create_test_tag(name="Travel", owner=self.other)

        response = self._patch(italy, {"parent": foreign.pk})

        self.assertEqual(_parent_error("does_not_exist", UNKNOWN_TAG), response.json())
        self.assertIsNone(_parent_of(italy))

    def test_a_rename_keeps_the_parent(self) -> None:
        travel, italy = _nested(self.user, "Travel", "Italy")

        response = self._patch(italy, {"name": "Italia"})

        self.assertEqual(
            ("Italia", travel.pk), (response.json()["name"], response.json()["parent"])
        )

    def test_a_delete_moves_the_tags_inside_up(self) -> None:
        travel, italy, rome = _nested(self.user, "Travel", "Italy", "Rome")
        create_test_tag(name="Pisa", owner=self.user, parent=italy)

        self.assertEqual(204, self.client.delete(f"/api/tags/{italy.pk}/").status_code)
        self.assertEqual(
            {"Rome": travel.pk, "Pisa": travel.pk},
            dict(travel.children.values_list("name", "parent_id")),
        )
        self.assertEqual(204, self.client.delete(f"/api/tags/{travel.pk}/").status_code)
        self.assertIsNone(_parent_of(rome))

    def test_a_tag_with_tags_inside_cannot_be_deleted_alone(self) -> None:
        travel, _ = _nested(self.user, "Travel", "Italy")

        with self.assertRaises(RestrictedError):
            travel.delete()
        Tag.objects.owned_by(self.user).delete()
        self.assertFalse(Tag.objects.owned_by(self.user).exists())


class TagMergeTreeTest(TagTreeTestCase):
    def _merge(self, target: Tag, source: Tag) -> Any:
        return self.client.post(
            f"/api/tags/{target.pk}/merge/", {"tag": source.pk}, format="json"
        )

    def test_a_merge_moves_the_tags_inside_to_the_target(self) -> None:
        source, child = _nested(self.user, "Holidays", "Summer")
        target = create_test_tag(name="Travel", owner=self.user)

        self.assertEqual(200, self._merge(target, source).status_code)
        self.assertEqual(target.pk, _parent_of(child))

    def test_a_merge_into_a_tag_inside_it_takes_the_sources_place(self) -> None:
        top, source, middle, target = _nested(
            self.user, "Top", "Travel", "Italy", "Rome"
        )
        sibling = create_test_tag(name="Spain", owner=self.user, parent=source)

        response = self._merge(target, source)

        self.assertEqual(top.pk, response.json()["parent"])
        self.assertEqual(
            {target.pk: top.pk, middle.pk: target.pk, sibling.pk: target.pk},
            dict(
                Tag.objects.filter(
                    pk__in=[target.pk, middle.pk, sibling.pk]
                ).values_list("pk", "parent_id")
            ),
        )

    def test_a_merge_into_a_direct_child(self) -> None:
        source, target = _nested(self.user, "Travel", "Italy")
        sibling = create_test_tag(name="Spain", owner=self.user, parent=source)

        self.assertIsNone(self._merge(target, source).json()["parent"])
        self.assertEqual(target.pk, _parent_of(sibling))


class TagTreeReadTest(TagTreeTestCase):
    def test_the_list_counts_the_tags_inside_and_their_photos_once(self) -> None:
        travel, italy, rome = _nested(self.user, "Travel", "Italy", "Rome")
        p1, p2, p3 = self._photos(3)
        (hidden,) = self._photos(1, hidden=True)
        travel.photos.add(p1, p2)
        italy.photos.add(p2, p3)
        rome.photos.add(hidden)

        rows = {
            row["name"]: (
                row["parent"],
                row["child_count"],
                row["photo_count"],
                row["total_photo_count"],
            )
            for row in self.client.get("/api/tags/").json()["results"]
        }

        self.assertEqual(
            {
                "Travel": (None, 1, 2, 3),
                "Italy": (travel.pk, 1, 2, 2),
                "Rome": (italy.pk, 0, 0, 0),
            },
            rows,
        )

    def _list_queries(self) -> int:
        with CaptureQueriesContext(connection) as queries:
            self.assertEqual(200, self.client.get("/api/tags/").status_code)
        return len(queries.captured_queries)

    def test_the_list_queries_do_not_grow_with_the_tags(self) -> None:
        photo = self._photos(1)[0]

        def add_pairs(count: int) -> None:
            for _ in range(count):
                parent, child = _nested(
                    self.user, f"a{Tag.objects.count()}", f"b{Tag.objects.count()}"
                )
                child.photos.add(photo)

        add_pairs(2)
        self._list_queries()
        few = self._list_queries()
        add_pairs(6)

        self.assertEqual(few, self._list_queries())

    def test_the_detail_covers_the_whole_subtree(self) -> None:
        travel, italy, rome = _nested(self.user, "Travel", "Italy", "Rome")
        create_test_tag(name="Spain", owner=self.user, parent=italy)
        p1, p2 = self._photos(2)
        italy.photos.add(p1)
        rome.photos.add(p1, p2)

        response = self.client.get(f"/api/tags/{italy.pk}/")

        body = response.json()["results"]
        self.assertEqual([], openapi_mismatches("/api/tags/{id}/", "get", 200, body))
        self.assertEqual([{"id": travel.pk, "name": "Travel"}], body["ancestors"])
        self.assertEqual(
            ["Rome", "Spain"], [child["name"] for child in body["children"]]
        )
        self.assertEqual((1, 2), (body["photo_count"], body["total_photo_count"]))
        self.assertEqual(
            sorted([str(p1.pk), str(p2.pk)]),
            sorted(
                item["id"]
                for group in body["grouped_photos"]
                for item in group["items"]
            ),
        )


class TagRemoveTreeTest(TagTreeTestCase):
    def setUp(self) -> None:
        super().setUp()
        self.travel, self.italy = _nested(self.user, "Travel", "Italy")
        self.p1, self.p2 = self._photos(2)
        self.travel.photos.add(self.p1)
        self.italy.photos.add(self.p1, self.p2)

    def _remove(self, **body: Any) -> Any:
        return self.client.post(
            f"/api/tags/{self.travel.pk}/remove/", body, format="json"
        )

    def test_without_descendants_only_the_tag_loses_the_photos(self) -> None:
        response = self._remove(photos=[str(self.p1.pk), str(self.p2.pk)])

        self.assertEqual(
            ([{"tag": self.travel.pk, "photos": [str(self.p1.pk)]}], 1),
            (response.json()["removed"], response.json()["removed_count"]),
        )
        self.assertEqual(2, self.italy.photos.count())

    def test_with_descendants_every_tag_inside_loses_them(self) -> None:
        smart_tag_of(self.italy)
        written: list[tuple[list[str], list[str]]] = []

        with patch(
            "api.views.tags.edits.tags_changed",
            side_effect=lambda user, ids, names: written.append(
                (sorted(map(str, ids)), list(names))
            ),
        ):
            response = self._remove(
                photos=[str(self.p1.pk), str(self.p2.pk)], include_descendants=True
            )

        self.assertEqual(
            [],
            openapi_mismatches("/api/tags/{id}/remove/", "post", 200, response.json()),
        )
        both = sorted([str(self.p1.pk), str(self.p2.pk)])
        self.assertEqual(2, response.json()["removed_count"])
        self.assertEqual(
            [
                {"tag": self.travel.pk, "photos": [str(self.p1.pk)]},
                {"tag": self.italy.pk, "photos": both},
            ],
            [
                {**row, "photos": sorted(row["photos"])}
                for row in response.json()["removed"]
            ],
        )
        self.assertEqual([([str(self.p1.pk)], ["Travel"]), (both, ["Italy"])], written)
        self.assertFalse(
            Photo.objects.filter(tags__in=[self.travel, self.italy]).exists()
        )
        self.assertEqual(
            {self.p1.pk, self.p2.pk},
            set(
                SmartTagPhoto.objects.filter(
                    verdict=SmartTagPhoto.REJECTED
                ).values_list("photo_id", flat=True)
            ),
        )

    def test_a_select_all_removal_answers_no_list(self) -> None:
        response = self._remove(select_all=True, query={}, include_descendants=True)

        self.assertEqual(
            ([], 2), (response.json()["removed"], response.json()["removed_count"])
        )
        self.assertFalse(
            Photo.objects.filter(tags__in=[self.travel, self.italy]).exists()
        )

    def test_another_users_tag_is_not_found(self) -> None:
        self.client.force_authenticate(self.other)

        response = self._remove(photos=[str(self.p1.pk)], include_descendants=True)

        self.assertEqual(404, response.status_code)
        self.assertEqual(2, self.italy.photos.count())
