from collections.abc import Callable
from typing import Any
from unittest.mock import patch

from django.test import TestCase
from rest_framework.test import APIClient

from api.accounts.user_locks import lock_account
from api.models import Tag
from api.models.user import User
from api.serializers.tag import TAG_INSIDE_ITSELF, UNKNOWN_TAG
from api.tests.utils import create_test_tag, create_test_user
from api.views.tags import TagViewSet


class TagTreeRacesTest(TestCase):
    def setUp(self) -> None:
        self.user = create_test_user()
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.real_lock = TagViewSet._lock_tags

    def _move(self, tag: Tag, parent: Tag | None) -> Any:
        return self.client.patch(
            f"/api/tags/{tag.pk}/",
            {"parent": parent.pk if parent else None},
            format="json",
        )

    def _first_then_lock(self, module: str, first: Callable[[], object]) -> Any:
        done: list[object] = []

        def run_then_lock(user: User) -> None:
            if not done:
                done.append(0)
                done[0] = first()
            lock_account(user)

        return patch(f"{module}.lock_account", run_then_lock)

    def _parents(self) -> dict[str, str | None]:
        return {
            tag.name: tag.parent.name if tag.parent else None
            for tag in Tag.objects.owned_by(self.user).select_related("parent")
        }

    def test_crossing_moves_never_make_a_cycle(self) -> None:
        a = create_test_tag(name="a", owner=self.user)
        b = create_test_tag(name="b", owner=self.user)
        answers: list[int] = []
        real_get_object = TagViewSet.get_object

        def crossing_first(view: TagViewSet) -> Tag:
            found = real_get_object(view)
            if not answers:
                answers.append(0)
                answers[0] = self._move(b, a).status_code
            return found

        with patch.object(TagViewSet, "get_object", crossing_first):
            response = self._move(a, b)

        self.assertEqual([200], answers)
        self.assertEqual("invalid", response.json()["errors"][0]["code"])
        self.assertEqual(TAG_INSIDE_ITSELF, response.json()["errors"][0]["message"])
        self.assertEqual({"a": None, "b": "a"}, self._parents())

    def test_a_parent_deleted_before_the_lock_is_refused(self) -> None:
        tag = create_test_tag(name="italy", owner=self.user)
        parent = create_test_tag(name="travel", owner=self.user)

        with self._first_then_lock(
            "api.views.tag_edits",
            lambda: self.client.delete(f"/api/tags/{parent.pk}/"),
        ):
            response = self._move(tag, parent)

        self.assertEqual(UNKNOWN_TAG, response.json()["errors"][0]["message"])
        self.assertEqual(400, response.status_code)
        self.assertIsNone(self._parents()["italy"])

    def test_a_tag_created_inside_before_a_delete_moves_up(self) -> None:
        top = create_test_tag(name="top", owner=self.user)
        doomed = create_test_tag(name="doomed", owner=self.user, parent=top)

        with self._first_then_lock(
            "api.views.tags",
            lambda: self.client.post(
                "/api/tags/", {"name": "late", "parent": doomed.pk}, format="json"
            ),
        ):
            status = self.client.delete(f"/api/tags/{doomed.pk}/").status_code

        self.assertEqual(204, status)
        self.assertEqual({"top": None, "late": "top"}, self._parents())

    def test_a_tag_moved_into_the_source_before_a_merge_follows_it(self) -> None:
        source = create_test_tag(name="source", owner=self.user)
        target = create_test_tag(name="target", owner=self.user)
        late = create_test_tag(name="late", owner=self.user)

        with self._first_then_lock("api.views.tags", lambda: self._move(late, source)):
            response = self.client.post(
                f"/api/tags/{target.pk}/merge/", {"tag": source.pk}, format="json"
            )

        self.assertEqual(200, response.status_code)
        self.assertEqual({"target": None, "late": "target"}, self._parents())

    def test_a_move_and_a_delete_lock_the_owner_before_the_tags(self) -> None:
        top = create_test_tag(name="top", owner=self.user)
        middle = create_test_tag(name="middle", owner=self.user)
        child = create_test_tag(name="child", owner=self.user, parent=middle)
        order: list[object] = []

        def record_owner(user: User) -> None:
            order.append("owner")
            lock_account(user)

        def record_tags(user: User, pks: list[int]) -> None:
            order.append(sorted(pks))
            self.real_lock(user, pks)

        with (
            patch("api.views.tag_edits.lock_account", record_owner),
            patch("api.views.tags.lock_account", record_owner),
            patch.object(TagViewSet, "_lock_tags", staticmethod(record_tags)),
        ):
            self.assertEqual(200, self._move(middle, top).status_code)
            self.assertEqual(
                204, self.client.delete(f"/api/tags/{middle.pk}/").status_code
            )

        self.assertEqual(
            ["owner", [middle.pk], "owner", sorted([middle.pk, child.pk])], order
        )
