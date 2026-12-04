---
title: "Folders a library may use"
description: "Which folders an admin can choose as a library, in Docker and in the desktop program, and why"
sidebar_position: 18
---

<Since version="1.8.0" />

`apps/backend/api/photos/allowed_folders.py` answers which folders may be a scan directory, an upload folder or a further library folder. There are two modes, set by `settings.LIBRARY_ON_ANY_DRIVE`:

| Mode | Where | Allowed |
| --- | --- | --- |
| off | Docker, development, and the desktop program with `--photos` or `PHOTOS` | `DATA_ROOT` and what is in it |
| on | the desktop program otherwise (`settings/standalone.py`) | the home folder and every other connected drive, without the closed folders below |

With the mode on, `DATA_ROOT` is the home folder. It stays the place for what has no folder of its own: Nextcloud downloads (`nextcloud_media_root`), the folders `AUTO_CREATE_USER_DIRECTORY` makes, and the storage figures of a user whose own folder is not reachable.

## Functions

- `top_folders()`: the tops of the folder tree. One (`DATA_ROOT`) with the mode off; otherwise Pictures, the drives, Desktop, Documents, Downloads and the home folder. Each has a `kind`, which the picker turns into an icon and a translated name.
- `place_problem(path)`: whether the folder's place is allowed. It never reads the folder.
- `folder_problem(path)`: the same, and then whether the folder is there and can be read.
- `reading_problem(path)`: only whether the folder is there and can be read. The empty timeline asks this one, because an older library may be in a place that is not offered any more and still be fine.
- `problem_without_waiting(folder)` (`api/photos/folder_answer.py`): the same for an endpoint that is polled, `GET /api/library/preparation/`. A dead network drive can block a look into it for minutes. So one thread per folder looks, the request waits for at most a second, and then answers with what is known from the last look. After 15 seconds without an answer that is `drive_not_connected`. `verification/scanning/FolderAnswer.tla` checks this.
- `problem_detail(problem, label)`: the API error, with the problem as its `code`: `folder_missing`, `folder_not_allowed`, `folder_unreadable`, `folder_blocked_by_macos`, `drive_not_connected` or `not_a_folder`. The web app shows its own text for each code.
- `UnpluggedDrives().holding(path)`: the drive a path is on when that drive is not connected, otherwise `None`. It looks up the drives once, when it is made, so make one for each batch of paths, after their files were looked for. It answers `None` for every path with the mode off. Ask it before a file that cannot be found is taken for a deleted one, or ask `LibraryDrives`, which also knows another drive under the same letter or name.

## Which drive it is

`api/photos/library_drives.py` answers whether a path that cannot be found is away with its drive. `library_drives(user)` is `None` with the mode off. `LibraryDrives.away(path)` answers `None` when the file was really deleted, otherwise the place and whether a drive is connected there. The missing-file check, **Remove missing photos** and `removed_paths` (`MountWatch`), the permanent delete (`remove_photos`) and the answers for an original that cannot be opened use it.

1. A path on the system drive is never away.
2. A drive that is not connected is away.
3. A library folder with a remembered drive is away when another drive is there now, and not when it is the same one. Then a file that cannot be found was deleted.
4. Without a remembered drive, or when its label changed, a file in the current library folder is not away: the mount checks and the **Missing photos limit** decide, as before.
5. Outside the current library, at least one known photo has to be found in the same top folder of that drive. Otherwise it counts as another drive. At most 200 files are asked for. When the same stick was formatted, or every photo of an old folder was deleted, this says "away", and the photos stay. Setting the limit to 100% removes them.

`LibraryDrive` (migration 0274) holds the volume and the label of the drive of each library folder a user has or had. `drive_identity(drive)` in `api/runtime/drives.py` reads them: the volume serial number and the label on Windows (`GetVolumeInformationW`), the volume UUID on macOS (`getattrlist`). macOS 15 makes up a random UUID for a FAT drive each time it is mounted again, so a random UUID (version 4) only counts on APFS, which stores it on the drive; other drives then count as not remembered. The serial number of an ExFAT drive that was formatted on a Mac is the second it was formatted in, so the Mac test makes its two disk images two seconds apart. `st_dev` is not stable on macOS. On Linux it answers `None`. No marker file is written to the drive, reading the identity makes macOS ask nothing, and the values are not in logs, job results, error reports or API answers.

The missing-file check learns the identity at the end of its tally (`remember`), when more than half of the known files of the folder were found and the drive was the same before and after. Files that were added after the last time do not count, so a scan of a foreign drive does not make it the photo drive. A check with the limit at 100% accepts the drive that is there.

`verification/scanning/ScanMissing.tla` (`DriveRule`) and `verification/trash/TrashDriveAway.tla` are the models.

## Where the places come from

The drives (`api/runtime/drives.py`) and the user's folders (`api/runtime/user_folders.py`) are looked up for every request. A drive that was plugged in a second ago can be chosen, and one that was pulled out is refused.

| System | Drives | User's folders |
| --- | --- | --- |
| Windows | every drive letter but the system drive, named by its label; a network drive by its share, without asking its server | the registry (`User Shell Folders`), so a folder moved to OneDrive is found |
| macOS | the mounted folders in `/Volumes` | the English folder names, which macOS uses on disk in every language |
| Linux | `/proc/self/mounts` in `/media`, `/run/media` and `/mnt` | `~/.config/user-dirs.dirs` |

## The folder tree

`GET /api/dirtree/` without a path answers the tops. With the mode on it reads into none of them: on macOS each first look into Desktop, Documents, Downloads or a drive makes the system ask the user. `path` lists one folder, `open` answers the tops with the folders on the way down to one folder listed. Each folder that cannot be listed has its own code and is not answered as an empty one.

The picker (`apps/frontend/src/components/setup/useFolderTree.ts`) builds its rows from three answers: the tops, the tree opened to the chosen folder, and one listing for each opened folder. It asks for the tops every `POLL_DRIVES_MS`. When they changed, it asks for everything else again. A refused folder is asked for again after the same time, so the message goes away once the user has allowed or plugged in something. `verification/web-ui/FolderPicker.tla` checks this.

## The Folders page

`GET /api/folders/subfolders/` always opens a user's own library, also for an admin whose library is a link out of the home folder. An admin may open every other allowed folder too. When the drive with the folder is not connected, the answer is a 403 with the code `drive_not_connected`, and the Folders page and the Folders card under **Albums** say so (`code` of `useListFailure`).

## Security

Choosing a library lets LibrePhotos read the folder, show its photos to its owner, and write to it (uploads, edits, deleting).

- Only admins list folders, make folders and choose a library (`IsAdminUser`). Someone who runs the program with `--host 0.0.0.0` and has not finished the setup lets everyone on the network become that admin. That was so before and already opened the home folder; now it also opens the connected drives. Finish the setup before you open the program to the network, or start it with `--photos`.
- Closed, as written and by any other way to them: the data folder of LibrePhotos (database, secret key, thumbnails), its program folder, and on a drive with another system on it the folders of that system. `_is_closed` compares the file system's own identity of the folder and of every folder above it, so a short name, another case or a link does not get around it.
- A path is made absolute first, so `..` does not lead out. A symlink or junction has to end in an allowed place too.
- On Windows a path has to start with a drive letter that is offered. `\\server\share` and `\\?\` are refused, so nobody can make the program contact a server by typing one.
- `AppData` and `~/Library` are not listed but may be typed, because cloud drives keep their folders there.
- A scan of the home folder leaves out the folders of LibrePhotos (`_own_data_in` in `api/directory_watcher/scan_jobs.py`).

## Tests

`api/tests/photos/test_allowed_folders.py`, `test_drive_away.py`, `api/tests/scanning/test_missing_on_another_drive.py`, `api/tests/infra/test_dirtree_any_drive.py`, `test_drives.py`, `test_user_folders.py`, `test_standalone_library_places.py` and `api/tests/scanning/test_missing_on_unplugged_drive.py` in the backend, with a made-up computer (`api/tests/infra/any_drive.py`); `src/components/setup/DirectoryPicker.test.tsx` in the web app.
