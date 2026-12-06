from unittest.mock import patch

from django.db.models import QuerySet
from django.test import TestCase
from rest_framework.test import APIClient

from api.models import Photo, Tag
from api.models.tag import refresh_tag_photo_counts
from api.models.user import User
from api.tests.utils import create_test_photo, create_test_tag, create_test_user
from api.views.tags import TagViewSet


class TagMergeRacesTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.real_lock = TagViewSet._lock_tags

    def _merge(self, target: Tag, source: Tag) -> int:
        return self.client.post(
            f"/api/tags/{target.id}/merge/", {"tag": source.id}, format="json"
        ).status_code

    def test_a_photo_added_before_the_lock_moves_to_the_target(self) -> None:
        p1 = create_test_photo(owner=self.user)
        p2 = create_test_photo(owner=self.user)
        target = create_test_tag(name="beach", owner=self.user)
        source = create_test_tag(name="seaside", owner=self.user)
        source.photos.add(p1)
        locks: list[list[int]] = []

        def add_then_lock(user: User, pks: list[int]) -> None:
            if not locks:
                source.photos.add(p2)
            locks.append(sorted(pks))
            self.real_lock(user, pks)

        with patch.object(TagViewSet, "_lock_tags", staticmethod(add_then_lock)):
            self.assertEqual(200, self._merge(target, source))

        self.assertEqual([sorted([target.pk, source.pk])], locks)
        self.assertFalse(Tag.objects.filter(pk=source.pk).exists())
        for photo in (p1, p2):
            self.assertEqual(["beach"], list(photo.tags.values_list("name", flat=True)))

    def test_an_add_to_the_merged_tag_after_the_merge_is_a_404(self) -> None:
        photo = create_test_photo(owner=self.user)
        tag = create_test_tag(name="gone", owner=self.user)
        target = create_test_tag(name="kept", owner=self.user)
        real_get_object = TagViewSet.get_object
        merges: list[int] = []

        def merged_meanwhile(view: TagViewSet) -> Tag:
            found = real_get_object(view)
            if not merges:
                merges.append(0)
                merges[0] = self._merge(target, tag)
            return found

        with patch.object(TagViewSet, "get_object", merged_meanwhile):
            response = self.client.post(
                f"/api/tags/{tag.id}/add/", {"photos": [str(photo.id)]}, format="json"
            )

        self.assertEqual([200], merges)
        self.assertEqual(404, response.status_code)
        self.assertFalse(Tag.objects.filter(pk=tag.pk).exists())
        self.assertFalse(photo.tags.exists())

    def test_crossing_merges_keep_one_tag_with_every_photo(self) -> None:
        p1 = create_test_photo(owner=self.user)
        p2 = create_test_photo(owner=self.user)
        a = create_test_tag(name="a", owner=self.user)
        b = create_test_tag(name="b", owner=self.user)
        a.photos.add(p1)
        b.photos.add(p2)
        real_get_object = TagViewSet.get_object
        answers: list[int] = []

        def crossing_first(view: TagViewSet) -> Tag:
            found = real_get_object(view)
            if not answers:
                answers.append(0)
                answers[0] = self._merge(a, b)
            return found

        with patch.object(TagViewSet, "get_object", crossing_first):
            second = self._merge(b, a)

        self.assertEqual([200], answers)
        self.assertEqual(404, second)
        self.assertEqual(
            ["a"], list(Tag.objects.owned_by(self.user).values_list("name", flat=True))
        )
        self.assertEqual(
            2, Photo.objects.filter(pk__in=[p1.pk, p2.pk], tags__name="a").count()
        )

    def test_add_and_remove_lock_their_tag(self) -> None:
        photo = create_test_photo(owner=self.user)
        tag = create_test_tag(name="t", owner=self.user)
        locked: list[list[int]] = []

        def record(user: User, pks: list[int]) -> None:
            locked.append(list(pks))
            self.real_lock(user, pks)

        with patch.object(TagViewSet, "_lock_tags", staticmethod(record)):
            for action in ("add", "remove"):
                response = self.client.post(
                    f"/api/tags/{tag.id}/{action}/",
                    {"photos": [str(photo.id)]},
                    format="json",
                )
                self.assertEqual(200, response.status_code)

        self.assertEqual([[tag.pk], [tag.pk]], locked)


class TagPhotoCountLockTest(TestCase):
    def test_the_count_is_read_after_locking_the_tag(self) -> None:
        user = create_test_user()
        tag = create_test_tag(name="t", owner=user)
        photo = create_test_photo(owner=user)
        order: list[str] = []
        real_lock = QuerySet.select_for_update
        real_count = QuerySet.count

        def select_for_update(
            queryset: QuerySet[Tag], *args: bool, **kwargs: bool
        ) -> QuerySet[Tag]:
            if queryset.model is Tag:
                order.append("lock")
            return real_lock(queryset, *args, **kwargs)

        def count(queryset: QuerySet[Photo]) -> int:
            if queryset.model is Photo:
                order.append("count")
            return real_count(queryset)

        with (
            patch.object(QuerySet, "select_for_update", select_for_update),
            patch.object(QuerySet, "count", count),
        ):
            tag.photos.add(photo)

        self.assertEqual(["lock", "count"], order)
        tag.refresh_from_db()
        self.assertEqual(1, tag.photo_count)


class TagRenameAndDeleteRacesTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.real_lock = TagViewSet._lock_tags

    def _rename(self, tag: Tag, name: str) -> int:
        return self.client.patch(
            f"/api/tags/{tag.id}/", {"name": name}, format="json"
        ).status_code

    def test_a_rename_during_an_add_keeps_the_count(self) -> None:
        photo = create_test_photo(owner=self.user)
        tag = create_test_tag(name="beach", owner=self.user)

        def add_then_lock(user: User, pks: list[int]) -> None:
            Tag.objects.get(pk=tag.pk).photos.add(photo)
            self.real_lock(user, pks)

        with patch.object(TagViewSet, "_lock_tags", staticmethod(add_then_lock)):
            response = self.client.patch(
                f"/api/tags/{tag.id}/", {"name": "seaside"}, format="json"
            )

        self.assertEqual(200, response.status_code)
        self.assertEqual(1, response.json()["photo_count"])
        tag.refresh_from_db()
        self.assertEqual(("seaside", 1), (tag.name, tag.photo_count))

    def test_a_rename_of_a_tag_merged_meanwhile_is_a_404(self) -> None:
        photo = create_test_photo(owner=self.user)
        source = create_test_tag(name="gone", owner=self.user)
        target = create_test_tag(name="kept", owner=self.user)
        source.photos.add(photo)
        real_get_object = TagViewSet.get_object
        merges: list[int] = []

        def merged_meanwhile(view: TagViewSet) -> Tag:
            found = real_get_object(view)
            if not merges:
                merges.append(0)
                merges[0] = self.client.post(
                    f"/api/tags/{target.id}/merge/", {"tag": source.id}, format="json"
                ).status_code
            return found

        with patch.object(TagViewSet, "get_object", merged_meanwhile):
            status = self._rename(source, "renamed")

        self.assertEqual([200], merges)
        self.assertEqual(404, status)
        self.assertEqual(
            ["kept"],
            list(Tag.objects.owned_by(self.user).values_list("name", flat=True)),
        )
        self.assertEqual(["kept"], list(photo.tags.values_list("name", flat=True)))

    def test_rename_and_delete_lock_their_tag(self) -> None:
        tag = create_test_tag(name="t", owner=self.user)
        locked: list[list[int]] = []

        def record(user: User, pks: list[int]) -> None:
            locked.append(list(pks))
            self.real_lock(user, pks)

        with patch.object(TagViewSet, "_lock_tags", staticmethod(record)):
            self.assertEqual(200, self._rename(tag, "u"))
            self.assertEqual(
                204, self.client.delete(f"/api/tags/{tag.id}/").status_code
            )

        self.assertEqual([[tag.pk], [tag.pk]], locked)

    def test_a_delete_reads_the_photos_after_the_lock(self) -> None:
        photo = create_test_photo(owner=self.user)
        tag = create_test_tag(name="t", owner=self.user)
        changed: list[list[object]] = []

        def add_then_lock(user: User, pks: list[int]) -> None:
            Tag.objects.get(pk=tag.pk).photos.add(photo)
            self.real_lock(user, pks)

        with (
            patch.object(TagViewSet, "_lock_tags", staticmethod(add_then_lock)),
            patch(
                "api.views.tags.edits.tags_changed",
                side_effect=lambda user, ids, names: changed.append(list(ids)),
            ),
        ):
            self.assertEqual(
                204, self.client.delete(f"/api/tags/{tag.id}/").status_code
            )

        self.assertEqual([[photo.id]], changed)


class TagNamesReadUnderTheLockTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.real_lock = TagViewSet._lock_tags
        self.changed: list[list[str]] = []

    def _renamed_before_the_lock(self, renames: dict[int, str]) -> object:
        def rename_then_lock(user: User, pks: list[int]) -> None:
            for pk, name in renames.items():
                Tag.objects.filter(pk=pk).update(name=name)
            self.real_lock(user, pks)

        return patch.object(TagViewSet, "_lock_tags", staticmethod(rename_then_lock))

    def _recording(self) -> object:
        return patch(
            "api.views.tags.edits.tags_changed",
            side_effect=lambda user, ids, names: self.changed.append(sorted(names)),
        )

    def test_a_merge_writes_the_names_the_tags_have_under_the_lock(self) -> None:
        photo = create_test_photo(owner=self.user)
        target = create_test_tag(name="beach", owner=self.user)
        source = create_test_tag(name="seaside", owner=self.user)
        source.photos.add(photo)

        with (
            self._renamed_before_the_lock({target.pk: "coast", source.pk: "shore"}),
            self._recording(),
        ):
            response = self.client.post(
                f"/api/tags/{target.id}/merge/", {"tag": source.id}, format="json"
            )

        self.assertEqual(200, response.status_code)
        self.assertEqual([["coast", "shore"]], self.changed)
        self.assertEqual("coast", response.json()["name"])

    def test_an_add_writes_the_name_the_tag_has_under_the_lock(self) -> None:
        photo = create_test_photo(owner=self.user)
        tag = create_test_tag(name="beach", owner=self.user)

        with self._renamed_before_the_lock({tag.pk: "coast"}), self._recording():
            response = self.client.post(
                f"/api/tags/{tag.id}/add/", {"photos": [str(photo.id)]}, format="json"
            )

        self.assertEqual(200, response.status_code)
        self.assertEqual([["coast"]], self.changed)


class TagCountRefreshLockTest(TestCase):
    def test_the_counts_are_written_after_locking_the_tags_in_pk_order(self) -> None:
        user = create_test_user()
        tags = [create_test_tag(name=name, owner=user) for name in ("b", "a")]
        photo = create_test_photo(owner=user)
        for tag in tags:
            tag.photos.add(photo)
        Tag.objects.update(photo_count=0)
        order: list[object] = []
        real_lock = QuerySet.select_for_update
        real_update = QuerySet.update

        def select_for_update(
            queryset: QuerySet[Tag], *args: bool, **kwargs: bool
        ) -> QuerySet[Tag]:
            if queryset.model is Tag:
                order.append("lock")
            return real_lock(queryset, *args, **kwargs)

        def update(queryset: QuerySet[Tag], **kwargs: object) -> int:
            if queryset.model is Tag:
                order.append("update")
            return real_update(queryset, **kwargs)

        with (
            patch.object(QuerySet, "select_for_update", select_for_update),
            patch.object(QuerySet, "update", update),
        ):
            self.assertEqual(2, refresh_tag_photo_counts([t.pk for t in tags]))

        self.assertEqual(["lock", "update"], order)
        self.assertEqual(
            [1, 1],
            list(Tag.objects.order_by("pk").values_list("photo_count", flat=True)),
        )
