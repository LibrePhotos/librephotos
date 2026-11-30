# sharing

TLA+ models of what users share and the folders their libraries claim: library folders and scan directories of
different users.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code of the PR that added this folder (on top of a2368f10b).

## LibraryFolderOverlap

Promise: no two users' library folders overlap, whichever way they are added: a further library folder or a scan
directory, by two admins at once.

| Action | Backend |
|---|---|
| `Begin(r)` | with `Fixed`, `hold_library_folders` (`apps/backend/api/accounts/library_lock.py`): `pg_advisory_xact_lock` on PostgreSQL, the IMMEDIATE transaction on SQLite |
| `Check(r)` | `normalize_library_folder` (folder adds, `api/photos/library_folders.py`) or `claim_directories` (scan directories, `api/accounts/directories.py`) under the lock: every other user's committed folders and directories |
| `Insert(r)` | `LibraryFolder.objects.create` or `save_user_fields`, and the commit |
| `Kill(r)` | the request dies; its transaction and lock go with it |

Constants: `Db` (`"pg"`: READ COMMITTED, `"sqlite"`: BEGIN IMMEDIATE), `RbKind` (the second request adds a
folder or sets a scan directory), `Fixed` (every write takes the lock), `LockScanDir` (scan directory writes take it too).

| Config | Db | RbKind | Fixed | LockScanDir | Kind | Expected |
|---|---|---|---|---|---|---|
| LibraryFolderOverlapPg | pg | folder | TRUE | TRUE | current code | ok |
| LibraryFolderOverlapSqlite | sqlite | folder | TRUE | TRUE | current code | ok |
| LibraryFolderOverlapPgScanDir | pg | scandir | TRUE | TRUE | current code | ok |
| LibraryFolderOverlapSqliteScanDir | sqlite | scandir | TRUE | TRUE | current code | ok |
| LibraryFolderOverlapBrokenNoLockPg | pg | folder | FALSE | FALSE | mutation (the code before this fix) | NoTwoOwners |
| LibraryFolderOverlapBrokenNoLockSqliteScanDir | sqlite | scandir | FALSE | FALSE | mutation (the code before this fix) | NoTwoOwners |
| LibraryFolderOverlapBrokenFoldersOnly | pg | scandir | TRUE | FALSE | mutation | NoTwoOwners |

The checks before the lock only answer early and are left out. The upload folder and a new user's folder go
through the same lock and check; `auth/DirOverlap.tla` models two scan directory changes.
