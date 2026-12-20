from api.models.album_auto import AlbumAuto
from api.models.album_collection import AlbumCollection
from api.models.album_comment import AlbumComment, AlbumLike
from api.models.album_place import AlbumPlace
from api.models.album_thing import AlbumThing
from api.models.album_user import (
    AlbumRole,
    AlbumUser,
    AlbumUserMember,
    AlbumUserPhoto,
)
from api.models.album_user_share import AlbumUserShare
from api.models.cluster import Cluster
from api.models.copy_budget import CopyBudget
from api.models.counted_job_item import CountedJobItem
from api.models.deletion_log import DeletionLog
from api.models.derived_file_removal import DerivedFileRemoval
from api.models.different_people import DifferentPeople
from api.models.duplicate import Duplicate
from api.models.email_config import EmailConfig
from api.models.error_report import ErrorReport
from api.models.face import Face
from api.models.file import File, FileCopy
from api.models.library_drive import LibraryDrive
from api.models.library_folder import LibraryFolder
from api.models.library_look import LibraryLook
from api.models.library_mount import LibraryMount
from api.models.library_share import LibraryShare
from api.models.long_running_job import LongRunningJob
from api.models.movie import Movie
from api.models.name_share import (
    NameAcceptance,
    NameMatching,
    NameRejection,
    NameShare,
    NameSuggestion,
)
from api.models.nextcloud_folder import NextcloudFolder
from api.models.pending_move import PendingMove, PendingMoveFile
from api.models.person import Person
from api.models.person_group import PersonGroup
from api.models.person_share import PersonShare, PersonSharePhoto
from api.models.photo import Photo
from api.models.photo_book import PhotoBook
from api.models.photo_caption import PhotoCaption
from api.models.photo_edit import PhotoEdit
from api.models.photo_metadata import MetadataEdit, PhotoMetadata
from api.models.photo_nature_embedding import PhotoNatureEmbedding
from api.models.photo_ocr import PhotoOcr
from api.models.photo_search import PhotoSearch
from api.models.photo_share import PhotoShare
from api.models.photo_stack import PhotoStack
from api.models.sidecar_watch_lease import SidecarWatchLease
from api.models.sign_in_family import SignInFamily
from api.models.smart_tag import SmartTag, SmartTagPhoto
from api.models.staged_deletion import StagedDeletion
from api.models.tag import Tag
from api.models.task_queue import (
    QueuedTask,
    TaskGroup,
    TaskSchedule,
    Throttle,
    WorkerProcess,
)
from api.models.thumbnail import Thumbnail
from api.models.upgrade_task_state import UpgradeTaskState
from api.models.upload_followup_state import UploadFollowupState
from api.models.user import User
from api.models.user_place import UserPlace
from api.models.waiting_write import WaitingWrite

__all__ = [
    "AlbumAuto",
    "AlbumCollection",
    "AlbumComment",
    "AlbumLike",
    "AlbumPlace",
    "AlbumThing",
    "AlbumRole",
    "AlbumUser",
    "AlbumUserMember",
    "AlbumUserPhoto",
    "AlbumUserShare",
    "Cluster",
    "CopyBudget",
    "CountedJobItem",
    "DeletionLog",
    "DerivedFileRemoval",
    "DifferentPeople",
    "Duplicate",
    "EmailConfig",
    "ErrorReport",
    "Face",
    "LibraryDrive",
    "LibraryFolder",
    "LibraryLook",
    "NameMatching",
    "NameAcceptance",
    "NameRejection",
    "NameShare",
    "NameSuggestion",
    "NextcloudFolder",
    "LibraryMount",
    "LibraryShare",
    "LongRunningJob",
    "MetadataEdit",
    "PendingMove",
    "PendingMoveFile",
    "Person",
    "PersonGroup",
    "PersonShare",
    "PersonSharePhoto",
    "Photo",
    "PhotoCaption",
    "PhotoBook",
    "PhotoEdit",
    "Movie",
    "PhotoMetadata",
    "PhotoNatureEmbedding",
    "PhotoOcr",
    "PhotoSearch",
    "PhotoShare",
    "PhotoStack",
    "QueuedTask",
    "SidecarWatchLease",
    "SignInFamily",
    "SmartTag",
    "SmartTagPhoto",
    "StagedDeletion",
    "TaskGroup",
    "TaskSchedule",
    "Throttle",
    "Tag",
    "Thumbnail",
    "UpgradeTaskState",
    "UploadFollowupState",
    "User",
    "WaitingWrite",
    "UserPlace",
    "WorkerProcess",
    "File",
    "FileCopy",
]
