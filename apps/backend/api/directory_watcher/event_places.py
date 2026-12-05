from __future__ import annotations

import os
import sys
from collections.abc import Iterable
from enum import StrEnum

from constance import config as site_config

from api.directory_watcher.mount_watch import Mount, read_mount_table
from api.models import LibraryLook
from api.photos.paths import is_valid_path
from api.runtime.drives import DRIVE_REMOTE, SystemWindowsVolumes, mac_mounts


class Place(StrEnum):
    LOCAL = "local"
    VIRTUAL = "virtual"
    NETWORK = "network"
    LIMITED = "limited"
    AWAY = "away"


LOCAL_FILE_SYSTEMS = frozenset(
    {"ext2", "ext3", "ext4", "xfs", "btrfs", "zfs", "f2fs", "jfs", "bcachefs"}
    | {"reiserfs", "overlay", "tmpfs", "vfat", "exfat", "ntfs", "ntfs3", "fuseblk"}
)
NETWORK_FILE_SYSTEMS = frozenset(
    {"cifs", "smb3", "smbfs", "nfs", "nfs4", "afs", "ceph", "glusterfs", "davfs"}
    | {"fuse.sshfs", "fuse.rclone", "fuse.glusterfs", "fuse.davfs2", "fuse.s3fs"}
)


def place_of(root: str) -> Place:
    if sys.platform == "win32":
        return _windows_place(root)
    if sys.platform == "darwin":
        return _mac_place(root)
    return mounted_place(os.path.realpath(root), read_mount_table() or [])


def too_many_folders_to_watch() -> bool:
    if not site_config.LIBRARY_WATCH:
        return False
    libraries = LibraryLook.objects.filter(owner__is_active=True)
    return any(
        Place.LIMITED in places.values()
        for places in libraries.values_list("places", flat=True)
    )


def _windows_place(root: str) -> Place:
    drive, _ = os.path.splitdrive(os.path.realpath(root))
    if drive.startswith("\\\\"):
        return Place.NETWORK
    remote = SystemWindowsVolumes().kind(f"{drive}\\") == DRIVE_REMOTE
    return Place.NETWORK if remote else Place.LOCAL


def _mac_place(root: str) -> Place:
    real = os.path.realpath(root)
    holding = [mount for mount in mac_mounts() if is_valid_path(real, mount.path)]
    mount = max(holding, key=lambda found: len(found.path), default=None)
    return Place.LOCAL if mount is None or mount.local else Place.NETWORK


def mounted_place(root: str, table: Iterable[Mount]) -> Place:
    table = list(table)
    above = [mount for mount in table if is_valid_path(root, mount.path)]
    below = [
        mount
        for mount in table
        if is_valid_path(mount.path, root) and mount not in above
    ]
    holding = max(reversed(above), key=lambda mount: len(mount.path), default=None)
    kinds = {_file_system_place(mount.fstype) for mount in below}
    kinds.add(Place.VIRTUAL if holding is None else _file_system_place(holding.fstype))
    if Place.NETWORK in kinds and Place.LOCAL in kinds:
        return Place.VIRTUAL
    return next(
        place for place in (Place.VIRTUAL, Place.NETWORK, Place.LOCAL) if place in kinds
    )


def _file_system_place(fstype: str) -> Place:
    if fstype in LOCAL_FILE_SYSTEMS:
        return Place.LOCAL
    if fstype in NETWORK_FILE_SYSTEMS:
        return Place.NETWORK
    return Place.VIRTUAL
