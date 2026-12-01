# desktop-data

TLA+ models of the desktop app's own data: the folder library against the files on disk, the metadata and hash
passes, live queries, writing edits back into files, and the outbox that replays edits on the server
(`apps/desktop/src/{library,edits,db}`, `apps/desktop/src-tauri/src/{platform/watch.rs,xmp,jpegmeta.rs,ops.rs}`,
`packages/local-db/src/queries/{library,outbox}.ts`).

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 71db3ea37.

## EditOutbox

Promise: no edit is sent to an account other than the one it was made for (`SentToItsAccount`), once the drain runs every queued edit of the signed-in account is sent (`MineSent`), and after an update the old edits of the stored account are sent while it stays signed in (`OldOfStoredSent`). An account is a server and a user id: two servers can each have a user 2. An entry is the account it was made with and the account its payload names; an older version's entry names no server.

| Action | Code |
|---|---|
| `Adopt` | `adoptLegacyEdits`, once (an `app_meta` marker), when a session is first live: an old entry gets the live account's server only if that account is `folder_account`, the entry has its user id and was created at or after `folder_account`'s `updated_at` (the last account switch); the others stay parked, never claimed |
| `Edit` | `queueServerEdit` -> `enqueueOutboxEntry`, keyed by server, md5, user id and field |
| `Claim` | `claimOutboxEntry` with the scope `{ server, userId }`: the lowest id among the signed-in account's entries (`PerAccountClaim`; by user id alone without `SameServer`) |
| `Check` | the check of the code before 1.8.0: an entry of another account is requeued and the drain stops |
| `Guarded` | with `Guard` but not `GuardAtFetch`: the account check runs before the request awaits its token, a separate step |
| `Send` | `sendEdit` then `completeOutboxEntry`; with `Guard` and `GuardAtFetch` the per-send client (`clientFor`) checks that the session is still the entry's account in its base URL, its token and the fetch that sends the request, so the check and the request are one step |
| `Bounce` | `AccountChanged` or signed out: `requeueOutboxEntry`, the drain stops |
| `Switch` | sign out, or sign in to another account, at any moment, also while an entry is in flight; the outbox is kept |

`Upgrade` picks the old entries the update finds: none, one made with the stored account (`same`), two of another user id on either server (`otherUser`), or one of the same user id on the other server (`sameUidOtherServer`).

| Config | PerAccountClaim | SameServer | Guard | Upgrade | Bounds | Kind | Expected |
|---|---|---|---|---|---|---|---|
| EditOutboxGuardBeforeAwait | TRUE | TRUE | TRUE, not at fetch | none | 3, 2 | mutation | SentToItsAccount |
| EditOutboxCode | TRUE | TRUE | TRUE | none | 3 edits, 2 switches | current code | ok |
| EditOutboxFixed | TRUE | TRUE | TRUE | none | 3 edits, 3 switches | current code, one more switch | ok |
| EditOutboxUpgradeSame | TRUE | TRUE | TRUE | same | 2, 2 | current code after the update | ok |
| EditOutboxUpgradeOtherUser | TRUE | TRUE | TRUE | otherUser | 2, 2 | current code after the update | ok |
| EditOutboxUpgradeSameUid | TRUE | TRUE | TRUE | sameUidOtherServer | 2, 2 | current code after the update | ok |
| EditOutboxForeignBlocks | FALSE | TRUE | TRUE | none | 3, 2 | mutation | liveness |
| EditOutboxUserIdOnly | TRUE | FALSE | TRUE | none | 3, 2 | mutation | liveness |
| EditOutboxUnguarded | TRUE | TRUE | FALSE | none | 3, 2 | mutation | SentToItsAccount |
| EditOutboxBefore | FALSE | FALSE | FALSE | none | 3, 2 | the code before 1.8.0 | SentToItsAccount |
| EditOutboxUpgradeBefore | FALSE | FALSE | FALSE | otherUser | 2, 2 | the code before 1.8.0 | SentToItsAccount |
| EditOutboxUpgradeAnyLive | TRUE | TRUE | TRUE | same, live account not checked | 2, 2 | mutation | SentToItsAccount |

All configs but `EditOutboxGuardBeforeAwait` set `GuardAtFetch`, and all but `EditOutboxUpgradeAnyLive` check that the live account is `folder_account` (`CheckLive`). A sign-in may come before the adoption: then nothing is adopted and the old entries stay parked until Discard, even if the stored account signs in again later; `OldOfStoredSent` holds for an adoption made while the stored account was live. An old entry made for the same user id on another server was made before the switch to the stored account, so it is parked.

## LibraryIndex

Promise: once the disk, the watcher and the walk are quiet, the rows of a root are the files on disk (`DbMatchesDisk`).

| Action | Code |
|---|---|
| `Create`, `Delete` | another app or the user adds or deletes a photo |
| `AtomicSave` | `jpegmeta::replace_file`, an editor or a download: a temp file renamed over the photo |
| `Emit` | `platform/watch.rs` `Pending::resolve`: one `fs://changed` batch, resolved against the disk |
| `Stat`, `Write` | `indexer.ts` `applyChanges`: with `Restat` the paths are stat'ed when the batch is applied; with `Serial` every batch goes through one chain |
| `WalkKnown`, `WalkList`, `WalkDone` | `indexer.ts` `scan`: the known rows, the listing, then the batch and the gone-sweep |
| `Crash` | the app is killed; the next start walks again |

| Config | Serial | Restat | AllowSave | Walk | Kind | Expected |
|---|---|---|---|---|---|---|
| LibraryIndexFixed | TRUE | TRUE | TRUE | TRUE | fixed model | ok |
| LibraryIndexCode | FALSE | FALSE | TRUE | TRUE | current code | DbMatchesDisk |
| LibraryIndexWalkRace | FALSE | FALSE | FALSE | TRUE | current code, no saves | DbMatchesDisk |
| LibraryIndexEvents | FALSE | FALSE | FALSE | FALSE | current code, events only | DbMatchesDisk |
| LibraryIndexRestatOnly | FALSE | TRUE | TRUE | TRUE | mutation | DbMatchesDisk |
| LibraryIndexSerialOnly | TRUE | FALSE | FALSE | TRUE | mutation | DbMatchesDisk |

## StaleRead

Promise: once quiet, the metadata (or hash) a row holds was read from the file's current version (`StoredIsCurrent`).

| Action | Code |
|---|---|
| `Modify`, `Upsert` | another app saves the file; the watcher's batch marks the row pending again |
| `Claim` | `pendingMetadata` / `pendingHashes` |
| `Read` | `readMetadata` / `md5File` |
| `Apply` | `applyFileMetadata` / `setFileHashes`; with `Guard` only while the row still has the size and mtime it was claimed with |

| Config | Guard | Kind | Expected |
|---|---|---|---|
| StaleReadFixed | TRUE | fixed model | ok |
| StaleReadCode | FALSE | current code | StoredIsCurrent |

## LiveQuery

Promise: once quiet, a live query shows the last commit (`SeesLastCommit`).

| Action | Code |
|---|---|
| `Commit`, `HubEmit` | a write, then the Rust change hub's `db://changed` |
| `JsRecv`, `FlushStart`, `FlushEnd` | the JS change hub: dirty, then `flush()` calls each watcher |
| `LoadExec`, `LoadDone` | `live.ts` `run()`: the read, and its answer shown only if it is the newest |

| Config | SeqCheck | ResetFirst | Kind | Expected |
|---|---|---|---|---|
| LiveQuery | TRUE | TRUE | current code | ok |
| LiveQueryNoSeq | FALSE | TRUE | mutation | SeesLastCommit |
| LiveQueryResetAfter | TRUE | FALSE | mutation | SeesLastCommit |

## WriteBack

Promises: the photo is always a whole file (`Intact`); no write of the app drops an edit another write of the app made after it read the file (`AppEditsKept`); and none drops an edit another app made after the read (`ExternalEditsKept`).

| Action | Code |
|---|---|
| `Read` | `filelock::stamp` (size, mtime), then the bytes: `xmp/files.rs` `write_jpeg` / `write_sidecar`, `jpegmeta.rs` `set_file_orientation`, `ops.rs` `rotate_reencode`; with `Lock` under `filelock::lock_all` of every file the call writes, which `xmp::files::write` and `ops::rotate_file` hold until the rename |
| `Open`, `Write1`, `Write2` | `filelock::replace_file` creates the temp file (with `Unique` one name per write: `<file>.<pid>-<n>.lpview-tmp`), writes it in two parts and syncs it |
| `Verify` | with `Check`, the file still has the stamp that was read; otherwise the write gives up and removes its temp file |
| `Rename` | renames the temp file over the file. With `Split` the app's `Verify` and `Rename` are two steps, as the code's two system calls are; without it they are one (an idealisation). The external editor renames without any check |

| Config | Unique | Lock | Check | Split | Invariants | Kind | Expected |
|---|---|---|---|---|---|---|---|
| WriteBackCode | TRUE | TRUE | TRUE | TRUE | Intact, AppEditsKept | current code | ok |
| WriteBackAtomic | TRUE | TRUE | TRUE | FALSE | all | current code with check and rename as one step | ok |
| WriteBackExternal | TRUE | TRUE | TRUE | TRUE | Intact, ExternalEditsKept | known residual | ExternalEditsKept |
| WriteBackNoLock | TRUE | FALSE | TRUE | TRUE | Intact, AppEditsKept | mutation | AppEditsKept |
| WriteBackBefore | FALSE | FALSE | FALSE | FALSE | all | the code before 1.8.0 | Intact |
| WriteBackUniqueOnly | TRUE | FALSE | FALSE | FALSE | Intact, AppEditsKept | mutation | AppEditsKept |
| WriteBackFixedNoCheck | TRUE | TRUE | FALSE | FALSE | all | mutation | NoAppClobber |

`WriteBackExternal` is the residual: another app that saves between the check and the rename loses its save, a window of two system calls instead of the whole read, edit and write. `WriteBackNoLock` shows the lock is needed once the check and the rename are separate steps.
