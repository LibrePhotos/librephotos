"""Request input of the folder views (``api/views/album_folder.py``,
``RootPathTreeView`` in ``api/views/user.py``), and the directory tree."""

from rest_framework import serializers

from api.photos.allowed_folders import FOLDER_KINDS
from api.serializers.fields import declare_fields
from api.serializers.photos import PhotoHashListSerializer


class FolderPathQuery(serializers.Serializer[None]):
    path = serializers.CharField(
        required=False,
        allow_blank=True,
        trim_whitespace=False,
        help_text="Absolute folder path; the default depends on the view",
    )


class DirTreeQuery(serializers.Serializer[None]):
    path = serializers.CharField(
        required=False,
        allow_blank=True,
        trim_whitespace=False,
        help_text="The folder to list; without it, the top of the tree",
    )
    open = serializers.CharField(
        required=False,
        allow_blank=True,
        trim_whitespace=False,
        help_text="Without a path: also list the folders on the way down to this one",
    )


class DirTreeSerializer(serializers.Serializer[None]):
    title = serializers.CharField(allow_blank=True, help_text="The folder's name")
    absolute_path = serializers.CharField()
    kind = serializers.ChoiceField(
        choices=FOLDER_KINDS,
        required=False,
        help_text="What a folder at the top of the tree is; missing below it",
    )


declare_fields(
    DirTreeSerializer,
    children=DirTreeSerializer(
        many=True, help_text="The folders in it, by name; [] at the last level"
    ),
)


class FolderEntrySerializer(serializers.Serializer[None]):
    """A subfolder with photos in it (``_folder_listing``)."""

    name = serializers.CharField()
    path = serializers.CharField(help_text="Absolute path")
    photo_count = serializers.IntegerField(
        help_text="The caller's photos in it and below"
    )
    modified = serializers.FloatField(help_text="The folder's mtime, in seconds")
    cover_photo = PhotoHashListSerializer(
        allow_null=True,
        help_text="The caller's newest visible photo in it and below (#2233)",
    )


class FolderSubfoldersPageSerializer(serializers.Serializer[None]):
    """``GET /api/folders/subfolders/``: one page of a folder's subfolders.

    The page envelope (``api/drf/pagination.py``), with the folder's own paths.
    A page holds 100 directory entries, and those without photos are dropped
    after paging, so a page can hold fewer, or none, while ``next`` says more
    follow.
    """

    count = serializers.IntegerField(help_text="Directory entries in the folder")
    next = serializers.URLField(allow_null=True)
    previous = serializers.URLField(allow_null=True)
    results = FolderEntrySerializer(many=True)
    page = serializers.IntegerField()
    page_size = serializers.IntegerField()
    num_pages = serializers.IntegerField()
    current_path = serializers.CharField(
        allow_null=True,
        help_text="The folder listed; null, with an empty page, for a user "
        "without a scan directory",
    )
    parent_path = serializers.CharField(
        allow_null=True, help_text="null at the top the caller may see"
    )


class CreateFolderRequest(serializers.Serializer[None]):
    """``POST /api/dirtree/folders/``: a new folder for the folder picker (#2035)."""

    parent_path = serializers.CharField(
        trim_whitespace=False,
        help_text="Absolute path of an existing folder the folder tree may list",
    )
    name = serializers.CharField(
        trim_whitespace=False,
        max_length=255,
        help_text="The new folder's name: one folder, no separators",
    )


class CreatedFolderSerializer(serializers.Serializer[None]):
    """The folder ``POST /api/dirtree/folders/`` made, and its parent listed again."""

    absolute_path = serializers.CharField(help_text="The new folder")
    parent = DirTreeSerializer(
        help_text="The parent folder with its subfolders, the new one among them"
    )
