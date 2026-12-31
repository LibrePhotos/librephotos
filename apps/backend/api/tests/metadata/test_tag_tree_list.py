from collections.abc import Sequence
from unittest.mock import patch

from django.db import connection
from django.db.models import Model
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from api.albums.covers import attach_cover_photos
from api.models import Photo, Tag
from api.models.tag_tree import TagTree
from api.tests.utils import (
    create_test_photo,
    create_test_stack,
    create_test_tag,
    create_test_user,
)


class TagTreeListTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.travel = create_test_tag(name="Travel", owner=self.user)
        self.italy = create_test_tag(name="Italy", owner=self.user, parent=self.travel)
        self.rome = create_test_tag(name="Rome", owner=self.user, parent=self.italy)

    def _photo(self, **fields: object) -> Photo:
        return create_test_photo(owner=self.user, **fields)

    def _rows(self, url: str) -> dict[str, dict[str, object]]:
        return {row["name"]: row for row in self.client.get(url).json()["results"]}

    def test_a_tag_without_own_photos_takes_covers_from_inside(self) -> None:
        shown = self._photo()
        self.rome.photos.add(shown, self._photo(hidden=True))

        rows = self._rows("/api/tags/")

        for name in ("Travel", "Italy"):
            covers = [cover["image_hash"] for cover in rows[name]["cover_photos"]]
            self.assertEqual([shown.image_hash], covers)

    def test_covers_from_inside_read_only_the_tags_needed(self) -> None:
        empty = create_test_tag(name="Empty", owner=self.user, parent=self.travel)
        places = [
            create_test_tag(name=f"Place {n}", owner=self.user, parent=self.travel)
            for n in range(6)
        ]
        shown = [self._photo() for _ in places]
        for place, photo in zip(places, shown, strict=True):
            place.photos.add(photo)
        read: list[int] = []

        def record(albums: Sequence[Model], *args: object) -> None:
            read.extend(album.pk for album in albums)
            attach_cover_photos(albums, "cover_photos")

        with patch("api.albums.covers.attach_cover_photos", record):
            rows = self._rows("/api/tags/")

        self.assertEqual(4, len(rows["Travel"]["cover_photos"]))
        self.assertNotIn(empty.pk, read)
        self.assertLessEqual(len(read), 4)

    def test_own_photos_stay_the_cover(self) -> None:
        own, inside = self._photo(), self._photo()
        self.travel.photos.add(own)
        self.rome.photos.add(inside)

        rows = self._rows("/api/tags/")

        self.assertEqual(
            [own.image_hash],
            [cover["image_hash"] for cover in rows["Travel"]["cover_photos"]],
        )

    def test_the_tags_of_a_photo_skip_the_subtree_totals(self) -> None:
        photo = self._photo()
        self.travel.photos.add(photo)
        self.rome.photos.add(photo, self._photo())

        with CaptureQueriesContext(connection) as queries:
            rows = self._rows(f"/api/tags/?photo={photo.pk}")

        self.assertEqual(
            {"Travel": (1, 1, 1), "Rome": (0, 2, 2)},
            {
                name: (row["child_count"], row["photo_count"], row["total_photo_count"])
                for name, row in rows.items()
            },
        )
        self.assertFalse(
            any("COUNT(DISTINCT" in query["sql"] for query in queries.captured_queries)
        )

    def test_an_unknown_tag_has_no_subtree(self) -> None:
        tree = TagTree.of(self.user)
        missing = Tag.objects.order_by("-pk").values_list("pk", flat=True)[0] + 1

        self.assertEqual(set(), tree.subtree(missing))
        self.assertEqual({self.italy.pk, self.rome.pk}, tree.subtree(self.italy.pk))

    def test_select_all_on_a_tag_page_reaches_every_photo_of_a_stack(self) -> None:
        stack = create_test_stack(self.user)
        primary, frame = self._photo(), self._photo()
        stack.photos.add(primary, frame)
        stack.primary_photo = primary
        stack.save(update_fields=["primary_photo"])
        self.rome.photos.add(primary, frame, self._photo())

        response = self.client.post(
            f"/api/tags/{self.travel.pk}/remove/",
            {
                "select_all": True,
                "query": {"tag": self.travel.pk, "show_all_stack_photos": True},
                "include_descendants": True,
            },
            format="json",
        )

        self.assertEqual(3, response.json()["removed_count"])
        self.assertFalse(self.rome.photos.exists())
