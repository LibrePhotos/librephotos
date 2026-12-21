from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from functools import reduce
from operator import or_
from typing import Self

from django.contrib.auth.models import AnonymousUser
from django.db.models import (
    Case,
    F,
    Func,
    IntegerField,
    Q,
    QuerySet,
    Subquery,
    When,
)

from api.models.photo import Photo
from api.models.tag import VISIBLE_PHOTO_FILTER, Tag
from api.models.user import User


class TagTree:
    def __init__(
        self,
        parents: Iterable[tuple[int, int | None]],
        owner: User | AnonymousUser | None = None,
    ) -> None:
        self.owner = owner
        self.parents = dict(parents)
        self.children: defaultdict[int, list[int]] = defaultdict(list)
        for pk, parent in self.parents.items():
            if parent is not None:
                self.children[parent].append(pk)

    @classmethod
    def of(cls, owner: User | AnonymousUser | None) -> Self:
        return cls(Tag.objects.owned_by(owner).values_list("pk", "parent_id"), owner)

    def __contains__(self, pk: object) -> bool:
        return pk in self.parents

    def child_count(self, pk: int) -> int:
        return len(self.children.get(pk, ()))

    def subtree(self, pk: int) -> set[int]:
        if pk not in self.parents:
            return set()
        found = {pk}
        pending = [pk]
        while pending:
            for child in self.children.get(pending.pop(), ()):
                if child not in found:
                    found.add(child)
                    pending.append(child)
        return found

    def ancestors(self, pk: int) -> list[int]:
        chain: list[int] = []
        parent = self.parents.get(pk)
        while parent is not None and parent not in chain:
            chain.append(parent)
            parent = self.parents.get(parent)
        chain.reverse()
        return chain


def take_children(tree: TagTree, tag: Tag, source: Tag) -> None:
    if tag.pk in tree.subtree(source.pk):
        tag.parent_id = tree.parents[source.pk]
        tag.save(update_fields=["parent"])
    source.children.update(parent_id=tag.pk)


def subtree_photos(tree: TagTree, pk: int) -> QuerySet[Photo]:
    links = Tag.photos.through.objects.filter(tag_id__in=tree.subtree(pk))
    return Photo.visible.filter(pk__in=links.values("photo_id"))


def attach_tree_counts(tags: Sequence[Tag], tree: TagTree, totals: bool = True) -> None:
    nested = {tag.pk: tree.subtree(tag.pk) for tag in tags if tree.child_count(tag.pk)}
    found = _visible_photo_counts(nested, tree.owner) if totals else {}
    for tag in tags:
        tag.child_count = tree.child_count(tag.pk)
        tag.total_photo_count = found.get(tag.pk, tag.photo_count)


def nested_tags(tags: Sequence[Tag], tree: TagTree) -> dict[int, list[int]]:
    return {
        tag.pk: sorted(tree.subtree(tag.pk) - {tag.pk})
        for tag in tags
        if tree.child_count(tag.pk)
    }


def _linked_photo_count(pks: set[int]) -> Subquery:
    links = Tag.photos.through.objects.filter(tag_id__in=pks)
    distinct = Func(
        F("photo_id"),
        template="COUNT(DISTINCT %(expressions)s)",
        output_field=IntegerField(),
    )
    return Subquery(links.values(total=distinct))


def _hidden_links(
    pks: set[int], owner: User | AnonymousUser | None
) -> dict[int, set[object]]:
    hidden = [Q(**{field: not value}) for field, value in VISIBLE_PHOTO_FILTER.items()]
    photos = Photo.objects.owned_by(owner).filter(reduce(or_, hidden))
    links = Tag.photos.through.objects.filter(photo_id__in=photos.values("pk"))
    found: defaultdict[int, set[object]] = defaultdict(set)
    for tag_id, photo_id in links.values_list("tag_id", "photo_id"):
        if tag_id in pks:
            found[tag_id].add(photo_id)
    return found


def _visible_photo_counts(
    subtrees: Mapping[int, set[int]], owner: User | AnonymousUser | None
) -> dict[int, int]:
    if not subtrees:
        return {}
    branches = [
        When(pk=pk, then=_linked_photo_count(pks)) for pk, pks in subtrees.items()
    ]
    rows = Tag.objects.filter(pk__in=list(subtrees)).annotate(
        total=Case(*branches, output_field=IntegerField())
    )
    hidden = _hidden_links(set().union(*subtrees.values()), owner)
    return {
        pk: max(0, total - len(set().union(*(hidden[tag] for tag in subtrees[pk]))))
        for pk, total in rows.values_list("pk", "total")
    }
