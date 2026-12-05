import os
import stat
from collections.abc import Callable, Iterable, Iterator
from contextlib import suppress
from datetime import datetime
from typing import Any, Literal, NamedTuple

from django.db.models import QuerySet

from api.models.file import File, content_hash
from api.models.photo import Photo
from api.models.user import User
from api.photos.media_files import calculate_hash
from api.photos.paths import folder_path_q

SAMPLE = 200
READ = 20

Share = Literal["any", "some", "most", "all"]


class FileState(NamedTuple):
    device: int
    size: int
    mtime_ns: int


class KnownFile(NamedTuple):
    path: str
    hash: str
    indexed_mtime_ns: int | None
    added_on: datetime

    def changed_since(self, state: FileState) -> bool:
        return state.mtime_ns > self.added_on.timestamp() * 1e9


def state_of(path: str) -> FileState | None:
    try:
        found = os.stat(path)
    except FileNotFoundError:
        return None
    if not stat.S_ISREG(found.st_mode):
        return None
    return FileState(found.st_dev, found.st_size, found.st_mtime_ns)


def is_the_file(user: User, known: KnownFile, path: str, state: FileState) -> bool:
    written_here = state.mtime_ns == known.indexed_mtime_ns
    if written_here and known.changed_since(state):
        return True
    return content_hash(calculate_hash(user, path)) == content_hash(known.hash)


def known_files(user: User, folder: str) -> QuerySet[Any, Any]:
    photos = Photo.objects.owned_by(user).filter(removed=False)
    types = [File.IMAGE, File.VIDEO, File.RAW_FILE, File.UNKNOWN]
    return (
        photos.filter(folder_path_q("files__path", folder), files__type__in=types)
        .order_by("in_trashcan", "image_hash")
        .values_list(
            "files__path", "files__hash", "files__indexed_mtime_ns", "added_on"
        )
    )


def photos_found(
    user: User,
    files: QuerySet[Any, Any],
    share: Share,
    place: Callable[[str], str] = str,
) -> bool | None:
    sample = [KnownFile(*row) for row in files[:SAMPLE]]
    if not sample:
        return None
    here = [known for known in sample if os.path.isfile(place(known.path))]
    most = 2 * len(here) > len(sample)
    if not here or (share in ("most", "all") and not most):
        return False
    if share == "all" and not all(
        os.path.isfile(place(KnownFile(*row).path)) for row in files.iterator()
    ):
        return False
    ours = _are_ours(user, here, place)
    return (most or share == "any") if ours is None else ours


def photos_not_there(user: User, folder: str, place: Callable[[str], str]) -> int:
    files = known_files(user, folder).values_list("pk", "files__path")
    return len({pk for pk, path in files.iterator() if not os.path.isfile(place(path))})


def _are_ours(
    user: User, here: Iterable[KnownFile], place: Callable[[str], str]
) -> bool | None:
    smallest = sorted(_sized(here, place), key=lambda entry: entry[1].size)
    changed = foreign = 0
    for known, state in smallest[:READ]:
        try:
            if is_the_file(user, known, place(known.path), state):
                return True
        except OSError:
            continue
        changed += known.changed_since(state)
        foreign += not known.changed_since(state)
    return None if changed and not foreign else False


def _sized(
    here: Iterable[KnownFile], place: Callable[[str], str]
) -> Iterator[tuple[KnownFile, FileState]]:
    for known in here:
        with suppress(OSError):
            state = state_of(place(known.path))
            if state is not None:
                yield known, state
