import logging
import os
from collections.abc import Callable, Iterable
from typing import NotRequired, TypedDict

from rest_framework.exceptions import ValidationError

from api.directory_watcher.utils import is_hidden
from api.drf.exceptions import Conflict
from api.photos.allowed_folders import (
    FolderKind,
    TopFolder,
    folder_name,
    place_problem,
    top_folders,
    top_holding,
    unlisted_folders,
)
from api.photos.paths import is_valid_path, resolves_inside

logger = logging.getLogger(__name__)


class PathNode(TypedDict):
    title: str
    absolute_path: str
    children: list[PathNode]
    kind: NotRequired[FolderKind]


def list_subdirectories(path: str) -> list[str]:
    try:
        with os.scandir(path) as entries:
            children = [os.path.join(path, x) for x in entries]
    except OSError as e:
        # Directories the server is not allowed to read (e.g. folders owned by
        # another user on a network mount) are listed without children instead
        # of breaking the whole directory tree.
        logger.warning("Could not list directory %s: %s", path, e)
        return []
    return [x for x in children if os.path.isdir(x) and not is_hidden(x)]


def path_to_dict(path: str, recurse: int = 2) -> PathNode:
    return _node(path, recurse, list_subdirectories)


def _node(path: str, recurse: int, subfolders: Callable[[str], list[str]]) -> PathNode:
    children = []
    if recurse > 0:
        children = [_node(x, recurse - 1, subfolders) for x in subfolders(path)]
    children.sort(key=lambda child: child["title"].lower())
    return PathNode(title=folder_name(path), absolute_path=path, children=children)


class _Browser:
    def __init__(self, tops: list[TopFolder]) -> None:
        self.tops = tops
        self.restricted = tops[0].kind == "folder"
        self.depth = 2 if self.restricted else 1

    def subfolders_in(self, top: TopFolder) -> Callable[[str], list[str]]:
        if self.restricted:
            return list_subdirectories
        unlisted = {
            os.path.normcase(folder)
            for folder in (*unlisted_folders(top), *(each.path for each in self.tops))
        }

        def subfolders(path: str) -> list[str]:
            return [
                folder
                for folder in list_subdirectories(path)
                if os.path.normcase(folder) not in unlisted
                and not self._leaves_its_place(folder)
            ]

        return subfolders

    def _leaves_its_place(self, folder: str) -> bool:
        if not (os.path.islink(folder) or os.path.isjunction(folder)):
            return False
        return not any(resolves_inside(folder, top.path) for top in self.tops)

    def top_node(self, top: TopFolder) -> PathNode:
        depth = self.depth if self.restricted else 0
        node = _node(top.path, depth, list_subdirectories)
        node["title"] = top.name
        node["kind"] = top.kind
        return node

    def opened(self, path: str, depth: int | None = None) -> PathNode:
        depth = self.depth if depth is None else depth
        top = top_holding(path, self.tops)
        if top is None:
            return path_to_dict(path, depth)
        node = _node(path, depth, self.subfolders_in(top))
        if os.path.normcase(path) == os.path.normcase(top.path):
            node["title"] = top.name
            node["kind"] = top.kind
        return node

    def open_down_to(self, nodes: Iterable[PathNode], path: str) -> None:
        for node in nodes:
            if not is_valid_path(path, node["absolute_path"]):
                continue
            node["children"] = self.opened(node["absolute_path"])["children"]
            if not is_valid_path(node["absolute_path"], path):
                self.open_down_to(node["children"], path)


def top_nodes(open_path: str = "") -> list[PathNode]:
    browser = _Browser(top_folders())
    nodes = [browser.top_node(top) for top in browser.tops]
    if open_path and place_problem(open_path) is None:
        top = top_holding(open_path, browser.tops)
        holding = [node for node in nodes if top and node["absolute_path"] == top.path]
        browser.open_down_to(holding, open_path)
    return nodes


def folder_node(path: str, depth: int | None = None) -> PathNode:
    return _Browser(top_folders()).opened(path, depth)


#: Names Windows keeps for devices, with or without an extension (``CON.txt``):
#: a folder of that name cannot be made there, and is a trap when a library
#: moves between systems.
_RESERVED_NAMES = frozenset(
    {"CON", "PRN", "AUX", "NUL"}
    | {f"COM{n}" for n in range(1, 10)}
    | {f"LPT{n}" for n in range(1, 10)}
)
#: Characters Windows refuses in a name, or that separate paths or streams
#: (``:`` would name an NTFS stream, a backslash and ``/`` a subfolder).
_FORBIDDEN_CHARACTERS = frozenset('<>:"/\\|?*')
_MAX_NAME_LENGTH = 255


def _has_forbidden_character(name: str) -> bool:
    return any(ch in _FORBIDDEN_CHARACTERS or ord(ch) < 32 for ch in name)


#: Each rule a new folder's name must pass, with what to say when it does not.
_NAME_RULES: tuple[tuple[Callable[[str], bool], str], ...] = (
    (lambda name: name.strip() == "", "Enter a folder name."),
    (lambda name: name in (".", ".."), "A folder cannot be called '.' or '..'."),
    (
        _has_forbidden_character,
        'A folder name cannot contain / \\ : * ? " < > | or control characters.',
    ),
    (
        lambda name: name != name.strip() or name.endswith("."),
        "A folder name cannot start or end with a space, or end with a dot.",
    ),
    (
        lambda name: name.split(".", 1)[0].upper() in _RESERVED_NAMES,
        "That is a name Windows keeps for a device (CON, NUL, COM1, ...).",
    ),
    (
        lambda name: len(name) > _MAX_NAME_LENGTH,
        f"A folder name can have at most {_MAX_NAME_LENGTH} characters.",
    ),
)


def folder_name_problem(name: str) -> str | None:
    """Why ``name`` cannot be a new folder's name; None when it can.

    One folder, directly where it is created: no separators, no ``.`` or
    ``..``, nothing Windows refuses (reserved device names, ``<>:"|?*``,
    control characters, a trailing dot or space), so a library stays usable
    on every system it moves to.
    """
    for broken, problem in _NAME_RULES:
        if broken(name):
            return problem
    return None


def create_folder(parent: str, name: str) -> str:
    problem = folder_name_problem(name)
    if problem is not None:
        raise ValidationError({"name": problem}, code="invalid_folder_name")
    inside = (
        os.path.isabs(parent)
        and place_problem(parent) is None
        and any(resolves_inside(parent, top.path) for top in top_folders())
    )
    if not inside or not os.path.isdir(parent):
        raise ValidationError(
            {"parent_path": "Choose an existing folder inside the data root."},
            code="invalid_parent",
        )
    folder = os.path.join(parent, name)
    try:
        # No exist_ok and no parents: one new folder, never someone else's.
        os.mkdir(folder)
    except FileExistsError as error:
        raise Conflict(
            f"There is already a folder named {name} here.", code="folder_exists"
        ) from error
    except OSError as error:
        logger.warning("Could not create a folder (errno %s)", error.errno)
        raise ValidationError(
            f"LibrePhotos cannot create folders in {parent}. Check that the "
            "folder is writable for the LibrePhotos user.",
            code="folder_not_writable",
        ) from error
    return folder
