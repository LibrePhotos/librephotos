from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from typing import Self

from django.contrib.auth.models import AnonymousUser
from django.db.models import Count, Q, QuerySet

from api.models.photo import Photo
from api.models.tag import VISIBLE_PHOTO_FILTER, Tag
from api.models.user import User


class TagTree:
    def __init__(self, parents: Iterable[tuple[int, int | None]]) -> None:
        self.parents = dict(parents)
        self.children: defaultdict[int, list[int]] = defaultdict(list)
        for pk, parent in self.parents.items():
            if parent is not None:
                self.children[parent].append(pk)

    @classmethod
    def of(cls, owner: User | AnonymousUser | None) -> Self:
        return cls(Tag.objects.owned_by(owner).values_list("pk", "parent_id"))

    def __contains__(self, pk: object) -> bool:
        return pk in self.parents

    def child_count(self, pk: int) -> int:
        return len(self.children.get(pk, ()))

    def subtree(self, pk: int) -> set[int]:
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


def attach_tree_counts(tags: Sequence[Tag], tree: TagTree) -> None:
    nested = {tag.pk: tree.subtree(tag.pk) for tag in tags if tree.child_count(tag.pk)}
    totals = _visible_photo_counts(nested)
    for tag in tags:
        tag.child_count = tree.child_count(tag.pk)
        tag.total_photo_count = totals.get(tag.pk, tag.photo_count)


def _visible_photo_counts(subtrees: Mapping[int, set[int]]) -> dict[int, int]:
    if not subtrees:
        return {}
    links = Tag.photos.through.objects.filter(
        tag_id__in=set().union(*subtrees.values()),
        **{f"photo__{field}": value for field, value in VISIBLE_PHOTO_FILTER.items()},
    )
    totals = links.aggregate(
        **{
            f"tag_{pk}": Count("photo_id", distinct=True, filter=Q(tag_id__in=pks))
            for pk, pks in subtrees.items()
        }
    )
    return {pk: totals[f"tag_{pk}"] for pk in subtrees}
