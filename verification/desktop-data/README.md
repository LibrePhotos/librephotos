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
| `Edit` | `queueServerEdit` -> `enqueueOutboxEntry`, keyed by server, md5, user id and field (a favorite shares the key of the rating) |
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

## FavoriteAnswer

Promise: once every edit is sent and answered, the file has the rating the server has (`SameAsServer`), a rating another program wrote meanwhile stays (`ForeignStays`), and toggling the favorite never loses the rating the photo had before or as a favorite (`Lossless`). The app writes 0 or 4 stars into the file at once; the server answers with the rating the photo really goes back to.

| Action | Code |
|---|---|
| `Toggle`, `Stars` | `savePhotoEdit` in the file's lane: the file is written, the edit waits for its place in the outbox (the hash, a retry) |
| `Enqueue` | `finishSync` -> `queueServerEdit`: the newest of a favorite and a rating replaces the one that waits |
| `Claim` | `claimOutboxEntry` |
| `Serve` | `/photosedit/rating/` stores the rating, `/photosedit/favorite/` changes it only when the flag differs (`metadata/FavoriteToggle`) |
| `Lost` | no answer: `retryOutboxEntry`, dropped when a newer edit of the key waits |
| `Settle` | `takeServerRating` in the lane: only without a newer edit (`AskNewer`) and while the file still has the guess (`AskFile`); then `completeOutboxEntry` |
| `Foreign` | another program writes a rating into the file |

Left out: a server before 1.9.0, which sends no `new_ratings` and whose ratings are the guess; another program that writes exactly the guess.

| Config | Changed | Kind | Expected |
|---|---|---|---|
| FavoriteAnswerCode | | current code | ok |
| FavoriteAnswerSendsStars | `SendFavorite` FALSE | mutation, the code up to 1.8.0: the guess is sent as a rating | Lossless |
| FavoriteAnswerKeepsGuess | `Settles` FALSE | mutation: the rating in the answer is ignored | SameAsServer |
| FavoriteAnswerOverNewer | `AskNewer` FALSE | mutation: the answer is written over newer stars | SameAsServer |
| FavoriteAnswerOverFile | `AskFile` FALSE | mutation: the answer is written over another program's rating | ForeignStays |

## LibraryIndex

Promise: once the disk, the watcher and the walk are quiet, the rows of a root are the files on disk, one row per file under its name on disk (`DbMatchesDisk`); where the watcher can lose events without saying so, the rows match the disk eventually (`CatchesUp`).

| Action | Code |
|---|---|
| `Create`, `Delete`, `CaseRename`, `FolderCaseRename` | another app or the user adds or deletes a photo, or renames a photo or its folder in case only (`a.jpg` to `A.jpg`, `Trip` to `trip`; with `Insensitive`, a volume that still finds it under the old spelling). A name is the file with the spelling of its folder and its own |
| `AtomicSave` | `filelock::replace_file`, an editor or a download: a temp file renamed over the photo |
| `Emit` | `platform/watch.rs` `Pending::resolve`: one `fs://changed` batch, resolved against the disk |
| `Stat`, `Write` | `indexer.ts` `syncPaths`: with `Restat` the batch's paths are stat'ed (`stat_many`) right before the write; with `RealName = "full"` the stat answers the whole path as on disk (the OS real path), `"last"` only its last component, `"none"` the path asked; a path found under another spelling is renamed to it; with `Serial` walk batches, the gone-sweep and events go through one chain (`inLane`) |
| `WalkKnown`, `WalkStamp`, `WalkList`, `WalkDone` | `indexer.ts` `scan`: the known rows (in the chain with `KnownInLane`), the folder's time (`walk_since`; before the listing with `StampFirst`, after it otherwise), the listing, then the batch and the gone-sweep. With `KnownInLane` and `Restat` the sweep reads the rows again in the chain and re-stats every row the walk did not see and every walked file whose row changed (`Sweep`) |
| `Overflow` | the watcher drops its events; with `Rescan` it says so (notify's `Rescan` flag, a watcher error) and `applyChanges` watches the root again and walks it, after the walk that runs; with `Silent` it says nothing, as notify 8's Windows backend |
| `SafetyWalk` | with `SafetyWalks` (Windows): every 15 minutes each root is watched again and walked; with `Light` the walk passes the folder time of the last walk and skips the folder when its time has not changed (`safetyWalk`) |
| `Crash` | the app is killed; the next start walks again |

| Config | Kind | Expected |
|---|---|---|
| LibraryIndexCode | current code: one chain, re-stat, rescan, known rows in the chain; 2 files, 3 disk changes, 1 crash, 1 overflow | ok |
| LibraryIndexFixed | current code without overflows | ok |
| LibraryIndexCaseInsensitive | current code on a case-insensitive volume, 1 file, 2 spellings of the file and of its folder | ok |
| LibraryIndexWindows | current code, silent overflow, safety walk, `CatchesUp` under fairness | ok |
| LibraryIndexWindowsStamps | as LibraryIndexWindows, the safety walk skips unchanged folders | ok |
| LibraryIndexStampAfterList | mutation: the folder time is read after the listing | CatchesUp (liveness) |
| LibraryIndexCaseStatAsked | mutation: stat answers the spelling it was asked | DbMatchesDisk |
| LibraryIndexCaseLastOnly | mutation: stat corrects only the file name, not its folder | DbMatchesDisk |
| LibraryIndexWindowsNoSafetyWalk | mutation: no safety walk where overflows are silent | CatchesUp (liveness) |
| LibraryIndexBefore | the code before 1.8.0 | DbMatchesDisk |
| LibraryIndexNoRescan | mutation: a reported overflow is ignored | DbMatchesDisk |
| LibraryIndexKnownOutsideLane | mutation: the walk reads the known rows outside the chain | DbMatchesDisk |
| LibraryIndexWalkRace | the code before, no saves | DbMatchesDisk |
| LibraryIndexEvents | the code before, events only | DbMatchesDisk |
| LibraryIndexRestatOnly | mutation: re-stat without the chain | DbMatchesDisk |
| LibraryIndexSerialOnly | mutation: the chain without the re-stat | DbMatchesDisk |

`LibraryIndexKnownOutsideLane` is how the first version of the fix failed: a rescan walk read the known rows while a write queued before it was still waiting. `LibraryIndexCaseStatAsked` is how the second failed: on Windows and macOS a stat of the old spelling still found the file, so its row stayed next to the new one. `LibraryIndexCaseLastOnly` is how the third failed: the stat corrected the file name but not a folder renamed in case only. `LibraryIndexStampAfterList` is how the first safety walk with folder times failed: a file added between the listing and the time read was missed, and every later walk skipped the folder. Checking the folder times also showed that a sweep against the rows read when the walk started misses a row written after that whose file is gone again, so the sweep reads the rows again in the chain.

## StaleRead

Promise: once quiet, the metadata (or fingerprint) a row holds was read from the file's current version (`StoredIsCurrent`).

| Action | Code |
|---|---|
| `Modify`, `Upsert` | another app saves the file (or its XMP sidecar); the watcher's batch marks the row pending again |
| `Claim` | `pendingMetadata` / `pendingFingerprints`, which return the size and stamp they claimed |
| `Read` | `readMetadata` / `fingerprintFile` (the MD5 and the perceptual hash of the decoded thumbnail, `fs_fingerprint`) |
| `Apply` | `applyFileMetadata` / `setFingerprints` and `markFingerprintUnreadable`; with `Guard` only `WHERE size_bytes IS ? AND modified_at IS ?` of the claim |
| none (a re-mark) | local-db migrations that add columns read from the file (0010 the camera maker and model, 0011 ISO, aperture, focal lengths and shutter speed, and the location of videos without one, 0017 the burst tags of Canon, Panasonic, Sony and Fujifilm photos) set `pending` on read rows without a new file version, so `ver` and `dbVer` stay as they are. The model has no action for it: it only starts one more `Claim`, `Read` and `Apply` of the current version, under the same guard |

| Config | Guard | MaxVer | Kind | Expected |
|---|---|---|---|---|
| StaleReadCode | TRUE | 3 | current code | ok |
| StaleReadFixed | TRUE | 5 | current code, more versions | ok |
| StaleReadBefore | FALSE | 3 | the code before 1.8.0 | StoredIsCurrent |

## StackLayout

Promise: once no pass is due and no metadata batch waits to wake it, the stored RAW+JPEG pairs and burst stacks are the ones the current rows give (`LayoutIsCurrent`). The pass computes the whole layout from the rows and writes only the difference, so a pass that runs again on the same rows writes nothing.

| Action | Code |
|---|---|
| `Change` | a walk that removes or renames files, a removed folder, or Hide, Unhide, Trash or Restore (`setHidden`, `moveToTrash`, `restoreFromTrash`) writes rows, then `wakeStacksSoon()` starts the debounce timer unless it runs |
| `Meta` | `metadataPass` writes a batch (new burst tags) and sets `metadataWritten`, or `fingerprintPass` writes MD5s (copies leave bursts) and sets `md5sWritten`; neither wakes the stack pass |
| `Drained` | that pass finds no batch left: when its flag is set, it clears it and calls `wakeStacksSoon()`, so a first scan plans stacks once, not per batch |
| `Fire` | the timer: `stackTimer = null`, then `wakeStacks()`: a worker that runs sets `again`, otherwise it starts |
| `Start` | `worker()`: `again = false` at the top of each round |
| `Read` | `stackPass`: `stackCandidates` and `storedStackLayout`, then `planStackLayout` |
| `Write` | `writeStackLayout`: one batch of deletes and inserts |
| `Check` | `worker()`: `while (again)` another round, else `running = false` |

| Config | Rerun | ResetFirst | DrainWakes | MaxChanges | Kind | Expected |
|---|---|---|---|---|---|---|
| StackLayoutCode | TRUE | TRUE | TRUE | 3 | current code | ok |
| StackLayoutWider | TRUE | TRUE | TRUE | 5 | current code, more changes | ok |
| StackLayoutNoRerun | FALSE | TRUE | TRUE | 3 | mutation: a wake during a round is dropped | LayoutIsCurrent |
| StackLayoutResetLate | TRUE | FALSE | TRUE | 3 | mutation: `again` is cleared after the write | LayoutIsCurrent |
| StackLayoutNoDrainWake | TRUE | TRUE | FALSE | 3 | mutation: the drained metadata pass never wakes the stack pass | LayoutIsCurrent |

The layout is one value in the model: the pass is the only writer of `local_variant`, `local_stack` and `local_stack_member`, so which rows changed does not matter, only whether the stored layout was computed from the current rows. A removed file leaves its pair or stack row until the next round; the timeline only hides a variant or stack member, so the file shows again once that round has run.

## DuplicatesLoad

Promise: once no load is due, the Duplicates page shows the groups and dismissals of the current rows (`ShownIsCurrent`), with one load at a time: each load compares every pHash, so overlapping loads would repeat that work.

| Action | Code |
|---|---|
| `Change` | a write to a file table: `loader.poke()` restarts the quiet timer (2 s, at most 15 s after the first poke) |
| `Fire` | the timer calls `run()` |
| `Dismiss` | a write to `local_duplicate_dismissal`: `loader.now()` calls `run()` at once |
| `Read` | `loadDuplicates`: `duplicateCandidates`, `phash_groups`, the dismissals |
| `Done` | `deliver(value)` unless `again`; `while (again)` loads once more, else `running = false` |

`run()` sets `again` when a load runs, otherwise starts one. The page starts with a load (`Init`).

| Config | Rerun | NowRuns | MaxChanges | Kind | Expected |
|---|---|---|---|---|---|
| DuplicatesLoadCode | TRUE | TRUE | 3 | current code | ok |
| DuplicatesLoadWider | TRUE | TRUE | 5 | current code, more changes | ok |
| DuplicatesLoadNoRerun | FALSE | TRUE | 3 | mutation: a run during a load is dropped | ShownIsCurrent |
| DuplicatesLoadNowWaits | TRUE | FALSE | 3 | mutation: a dismissal waits for a file change | ShownIsCurrent |

## ClusterFeed

Promise: the Places map of a large library shows clusters even while its points keep changing (`SomethingShows`), and once no build runs they are those of the newest points (`ShownIsCurrent`).

| Action | Code |
|---|---|
| `Change` | the map's live store delivers new points: `clusterFeed.want` keeps the newest and starts a build if none runs |
| `Slice` | `clusterPointsInSlices` works for 8 ms, then yields to other tasks |
| `Done` | `show`; another build if newer points came meanwhile |

The versions go round, so changes never stop coming.

| Config | CancelOnChange | Rerun | Kind | Expected |
|---|---|---|---|---|
| ClusterFeedCode | FALSE | TRUE | current code | ok |
| ClusterFeedCancelOnChange | TRUE | TRUE | mutation: every reload cancels the build under way | liveness |
| ClusterFeedNoRerun | FALSE | FALSE | mutation: points that came during a build are forgotten | ShownIsCurrent |

The model leaves out the zoom: a zoom change on the same points only stops a build whose result the map no longer needs.

## ServerHashFill

Promise: when signed in and quiet, a fingerprinted file's server hash (`hash` = MD5 and user id, which the upload queue dedupes by) names the signed-in user (`HashIsTheUsers`). The MD5 is stored without a user, so files are fingerprinted with no server at all.

| Action | Code |
|---|---|
| `Hash` | `fingerprintPass` stores the MD5, then `backUpHashed(paths)` |
| `Account` | `setLibraryAccount`: `switchFolderAccount` and `hashUser`, then `backUpHashed()` for every row |
| `FillRead` | `backUpHashed` reads `hashUser` |
| `FillWrite` | `fillServerHashes` writes `md5 \|\| user` where it differs, then `enqueueBackups` |

`Lane` is `inAccountLane`: account changes and fills run one after the other in the order they were asked for.

| Config | Lane | Users, Slots, MaxSwitches | Kind | Expected |
|---|---|---|---|---|
| ServerHashFillCode | TRUE | 2, 2, 3 | current code | ok |
| ServerHashFillNoLane | FALSE | 2, 2, 3 | mutation: fills outside the lane | HashIsTheUsers |

## KeysetPage

Promise: the library timeline, read in keyset pages while edits change the key it is ordered by (the date taken, or a file's size once a rating is written into it), never shows a row twice (`NoDuplicates`), and once no reload is due it shows every row once, in order (`ShowsTheTable`).

| Action | Code |
|---|---|
| `ReadPage` | `localTimelinePage` (one statement: the rows after the cursor `(created_at, id)`, `(size_bytes, id)` or, for Recently added, `(added_at, id)`), then `libraryFiles` appends them, skipping an id it already has (`Dedupe`); an empty page ends the read and the live store shows it |
| `Write` | an edit, a metadata pass or a rescan changes a row's `created_at` or `size_bytes`; the change hub re-runs the live query (`Notify`) |
| `Reload` | `createLiveStore` `run()`: a new read from the first page; an older read's answer is dropped (`seq`) |

A page is one row in the model: a page of 5,000 is one statement, so one step, and one row a page gives the writes the most places to fall between pages.

| Config | Dedupe | Notify | Rows, MaxKey, MaxWrites | Kind | Expected |
|---|---|---|---|---|---|
| KeysetPageCode | TRUE | TRUE | 3, 2, 2 | current code | ok |
| KeysetPageWider | TRUE | TRUE | 4, 2, 3 | current code, one more row and write | ok |
| KeysetPageBefore | FALSE | TRUE | 3, 2, 2 | the code before 1.9.0 | NoDuplicates |
| KeysetPageNoReload | TRUE | FALSE | 3, 2, 2 | mutation: a write does not re-run the query | ShowsTheTable |

The model leaves out the rows a write adds or removes (the same reload covers them) and the filter, which narrows the rows a page can return without changing how pages follow each other.

## AddedAt

Promise: a file in the library shows the time it joined the library (`local_asset.added_at`, the order of Recently added): a rescan of a changed file, a metadata or hash pass, a rename and a move keep it, also a move the watcher could not pair (made while the app was closed, after an overflow rescan, or when pairing the names failed), and a file opened in the viewer before its folder was added gets the time of the walk that added it (`AddedWhenJoined`).

| Action | Code |
|---|---|
| `Create`, `Change`, `Move`, `Delete` | the disk: a new picture, an edit (new size and mtime), a move to another path, a delete |
| `Loose` | `upsertLooseFile`: a row for a file opened outside the library; `LooseStamps` stamps it as added |
| `Walk` | `upsertWalkedFiles(now)`: a known row keeps a set `added_at` (`COALESCE`) when `Coalesce`; else, with `Inherit`, it takes the earliest `added_at` of another row with the same name, size and mtime that this walk does not report; else it gets `now` |
| `Rename` | `renameLocalPaths`: the watcher paired the move, the row moves with `added_at` |
| `Remove` | `removeLocalPaths`: the row of a gone path is deleted; with `WalkFirst` only once every file on disk is walked: a scan removes missing rows last, and `syncPaths` upserts before it removes |
| `Tick` | time passes |

`pic` is all the code knows of a file: its name, size and mtime. `due` is a ghost variable: the time the picture on disk at a path joined the library, carried along by `Move`.

| Config | Coalesce | LooseStamps | Inherit | WalkFirst | Paths, Pics, MaxTime | Kind | Expected |
|---|---|---|---|---|---|---|---|
| AddedAtCode | TRUE | FALSE | TRUE | TRUE | 3, 2, 3 | current code | ok |
| AddedAtNoCoalesce | FALSE | FALSE | TRUE | TRUE | 3, 2, 3 | mutation: a walk stamps a known row again | AddedWhenJoined |
| AddedAtLooseStamps | TRUE | TRUE | TRUE | TRUE | 3, 2, 3 | mutation: a loose file is stamped as added | AddedWhenJoined |
| AddedAtNoInherit | TRUE | FALSE | FALSE | TRUE | 3, 2, 3 | mutation: the code before moves kept the time, a new row always gets `now` | AddedWhenJoined |
| AddedAtRemoveFirst | TRUE | FALSE | TRUE | FALSE | 3, 2, 3 | mutation: `syncPaths` removes before it upserts | AddedWhenJoined |

The model leaves out:

- migration 0009, which gives rows from before 1.9.0 the time their folder was added;
- a row kept after its folder was removed because an upload of it is running: added again later, it keeps its first time;
- a file edited and moved between two walks (`Move` and `Change` exclude it): it no longer has the name, size and mtime of its old row, so it is added again;
- a move across two library folders whose removal the watcher reports before the new path: the old row is gone first, so the file is added again;
- a copy with the same name and mtime found in another walk than its original: the code cannot tell it from a move, so it takes the original's time (`Create` makes only new pictures).

## LiveQuery

Promise: once quiet, a live query shows the last commit (`SeesLastCommit`) and its per-key cache holds it too (`CacheHoldsLastCommit`).

| Action | Code |
|---|---|
| `Commit`, `HubEmit` | a write, then the Rust change hub's `db://changed`, lost while no JS listener is registered |
| `Listen` | `executor.ts` `onDbChanged`: the listener is registered; with `ResyncOnListen` it reports one change of unknown tables |
| `JsRecv`, `FlushStart`, `FlushEnd` | the JS change hub: dirty, then `flush()` calls each watcher |
| `LoadExec`, `LoadDone` | `live.ts` `run()`: the read, its answer shown only if it is the newest, and cached only if no later-started read is cached (`CacheOrder`) |

| Config | SeqCheck | ResetFirst | CacheOrder | ResyncOnListen | Kind | Expected |
|---|---|---|---|---|---|---|
| LiveQuery | TRUE | TRUE | TRUE | TRUE | current code | ok |
| LiveQueryNoSeq | FALSE | TRUE | TRUE | TRUE | mutation | SeesLastCommit |
| LiveQueryCacheLastAnswer | TRUE | TRUE | FALSE | TRUE | mutation | CacheHoldsLastCommit |
| LiveQueryLateListen | TRUE | TRUE | TRUE | FALSE | mutation | SeesLastCommit |
| LiveQueryBefore | TRUE | TRUE | FALSE | FALSE | the code before 1.8.0 | SeesLastCommit |
| LiveQueryResetAfter | TRUE | FALSE | TRUE | TRUE | mutation | SeesLastCommit |

## LibrarySearch

Promise: once the search effect has run for what is on screen, the server results shown belong to the signed-in account (`ServerForAccount`), none show while signed out (`SignedOutNoServer`), an empty request shows nothing (`NothingWhenEmpty`), and when a search is no longer busy its results are the answer to the newest words, filters and sort (`LocalIsLatest`, `ServerIsLatest`), however typing, account switches and slow answers interleave. A request searches both places, only this computer (a folder filter) or only the server (people or an opened album, place or thing). Last confirmed against the code at cc5b27d6c plus the camera, exposure, location and extension filters (`apps/desktop/src/library/{searchState,useLibrarySearch,searchModel}.ts`).

| Action | Code |
|---|---|
| `Type` | `LibraryView` `typeQuery`, a filter, the sort or a picked suggestion: the request (words and whether it searches this computer, the server or both) and its `requestKey` change. Every filter is part of `requestKey`: `filtersKey` reads `FILTER_KEY_PARTS`, a `Record` over every `SearchFilters` key, so TypeScript refuses a new filter that is missing from it, and `searchRanges.test.ts` changes each filter once and checks that the key changes. Every filter searches both places except the people (server only) and the folder (this computer only) |
| `Switch` | sign in to another account or sign out (`NoAccount`): `useAccountKey()` changes; with `KeyHasAccount` it is part of `requestKey` |
| `Start` | the `useLibrarySearch` effect (`useLibrarySearch.ts`): `gen.current + 1`, the previous effect's cleanup clears its timers. An empty request dispatches `reset` (`ResetClears`); otherwise `dispatch("start")`: `searchReducer` keeps the server results only for the same account (`ClearOnSwitch`) and shows no local results when `searchesLocally` is false (`LocalOffClears`), then the timers of the searches that are on are armed; the server one only when signed in (`searchesServer`, `ServerNeedsAccount`) |
| `Fire` | a debounce timer fires (`LOCAL_DEBOUNCE_MS`, `SERVER_DEBOUNCE_MS`) with the request the effect captured |
| `Answer`, `Fail` | `librarySearch` / `serverAnswer` settle: `dispatch("local" / "server" / "serverFailed")`, applied only when `action.gen === state.gen` (`GenCheck`) |

Bounds: two words and the empty request, two accounts and none, four requests (`MaxGen`).

| Config | GenCheck | ClearOnSwitch | KeyHasAccount | ResetClears | LocalOffClears | ServerNeedsAccount | Kind | Expected |
|---|---|---|---|---|---|---|---|---|
| LibrarySearchCode | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| LibrarySearchNoGenCheck | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | mutation | LocalIsLatest |
| LibrarySearchKeepOnSwitch | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | mutation | ServerForAccount |
| LibrarySearchAccountNotInKey | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | mutation | ServerForAccount |
| LibrarySearchNoReset | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | mutation | NothingWhenEmpty |
| LibrarySearchKeepLocalWhenOff | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | mutation | LocalIsLatest |
| LibrarySearchServerSignedOut | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | mutation | SignedOutNoServer |

The model leaves out the render between a change and its effect (one frame can show the previous results), and the filters and the sort beyond which places they search (they change the request as words do). It also leaves out that `searchServer` and `openedResultHits` read the global `client` and `signedInUser()` when the timer fires, not when the request was made: that is safe only because every account change is part of `requestKey`, so it bumps `gen` and the answer is dropped.

## SuggestionLists

Promise: the cached suggestion lists always belong to the signed-in account (`CacheForAccount`), a load that failed is never served from the cache again (`NoFailedCache`), and the lists the search box shows are the signed-in account's (`ShownForAccount`), however account switches and slow loads interleave. Last confirmed against the code at d444faf23 plus this change (`apps/desktop/src/library/{serverSearch,useSearchSuggestions}.ts`).

| Action | Code |
|---|---|
| `Switch` | sign in to another account or sign out: the `onSessionChange` listener in `serverSearch.ts` forgets `listsFor` unless it is the new account's (`ForgetOnSwitch`); `useServerLists`' effect for the old account is cleaned up |
| `Ask` | `useServerLists`' effect calls `suggestionLists()`: the cached promise of this account, or `loadLists(account)`, whose requests go out at once with the signed-in client, cached in `listsFor` |
| `Resolve` | `loadLists` settles, whole or with a failed list: a failed load forgets `listsFor` when it is still this account's (`DropFailed`); a live hook keeps the result when `result.account` is its account |
| `Shown` | what `useServerLists` renders: the kept result only while its account is the signed-in one (`current`, `CheckAccount`) |

Bounds: two accounts and none, four loads (`MaxLoads`).

| Config | ForgetOnSwitch | DropFailed | CheckAccount | Kind | Expected |
|---|---|---|---|---|---|
| SuggestionListsCode | TRUE | TRUE | TRUE | current code | ok |
| SuggestionListsKeepOnSwitch | FALSE | TRUE | TRUE | mutation | CacheForAccount |
| SuggestionListsKeepFailed | TRUE | FALSE | TRUE | mutation | NoFailedCache |
| SuggestionListsNoAccountCheck | TRUE | TRUE | FALSE | mutation | ShownForAccount |

`CheckAccount` is the render check only. The `.then` check (`result.account === account`) is always on in the model, and there it never drops a result: a hook waits only on its own account's promise, because a switch cleans up the effect of the old account. So the model does not show that the `.then` check is needed; `ShownForAccount` rests on the render check. The model also leaves out which lists failed (one failed list fails the load) and the local suggestions, which are a debounced query per keystroke with no state kept between them.

## WriteBack

Promises: the photo is always a whole file (`Intact`); no write of the app drops an edit another write of the app made after it read the file (`AppEditsKept`); and none drops an edit another app made after the read (`ExternalEditsKept`).

| Action | Code |
|---|---|
| `Read` | `filelock::stamp` (size, mtime), then the bytes: `xmp/files.rs` `write_jpeg` / `write_sidecar`, `jpegmeta.rs` `set_file_orientation`, `ops.rs` `rotate_reencode`; with `Lock` under `filelock::lock_all` of every file the call writes, which `xmp::files::write` and `ops::rotate_file` hold until the rename. With `Apart` the save and the rotation run in two instances of the app, and the lock holds them apart only with `ProcessLock`: an OS lock (`File::lock`) on one of 256 files in `<data dir>/write-locks/`, picked by a hash of the file name in its canonical folder |
| `Open`, `Write1`, `Write2` | `filelock::replace_file` creates the temp file (with `Unique` one name per write: `<file>.<pid>-<n>.lpview-tmp`), writes it in two parts and syncs it |
| `Verify` | with `Check`, the file still has the stamp that was read; otherwise the write gives up and removes its temp file |
| `Rename` | renames the temp file over the file. With `Split` the app's `Verify` and `Rename` are two steps, as the code's two system calls are; without it they are one (an idealisation). The external editor renames without any check |

`Apart` is FALSE and `ProcessLock` TRUE unless noted.

| Config | Unique | Lock | Check | Split | Invariants | Kind | Expected |
|---|---|---|---|---|---|---|---|
| WriteBackCode | TRUE | TRUE | TRUE | TRUE | Intact, AppEditsKept | current code | ok |
| WriteBackAtomic | TRUE | TRUE | TRUE | FALSE | all | current code with check and rename as one step | ok |
| WriteBackTwoInstances | TRUE | TRUE | TRUE | TRUE | Intact, AppEditsKept | current code, two instances (`Apart`) | ok |
| WriteBackExternal | TRUE | TRUE | TRUE | TRUE | Intact, ExternalEditsKept | known residual | ExternalEditsKept |
| WriteBackNoLock | TRUE | FALSE | TRUE | TRUE | Intact, AppEditsKept | mutation | AppEditsKept |
| WriteBackTwoInstancesBefore | TRUE | TRUE | TRUE | TRUE | Intact, AppEditsKept | the code before #3232: two instances, a lock of one process (`Apart`, no `ProcessLock`) | AppEditsKept |
| WriteBackBefore | FALSE | FALSE | FALSE | FALSE | all | the code before 1.8.0 | Intact |
| WriteBackUniqueOnly | TRUE | FALSE | FALSE | FALSE | Intact, AppEditsKept | mutation | AppEditsKept |
| WriteBackFixedNoCheck | TRUE | TRUE | FALSE | FALSE | all | mutation | NoAppClobber |

`WriteBackExternal` is the residual: another app that saves between the check and the rename loses its save, a window of two system calls instead of the whole read, edit and write. `WriteBackNoLock` shows the lock is needed once the check and the rename are separate steps, and `WriteBackTwoInstancesBefore` that it has to reach a second instance of the app. The rename itself is one step here; on Windows it is `ReplaceFileW`, whose two inner renames and their recovery are in `desktop-io/ReplaceSwap.tla`.

## ServerPhotoEdit

Promises, for a photo that is only on the LibrePhotos server, opened in the viewer: while the newest edit of a field is still being sent, the panel shows it (`ShowsTheNewestEdit`); and once every edit is answered and the details were read again, the panel shows what the server holds (`ShowsTheServer`). Two fields and one photo stand for all: the overlay is keyed by server, user and image hash, and each field keeps the generation of its last `Save`.

| Action | Code |
|---|---|
| `Save` | `serverEdits.ts` `saveServerEdit`: `begin()` puts the field's value in the overlay with the photo's next generation and chains a run |
| `SendOk`, `SendFail` | the run's `send()` through `serverSync.ts` `sendField`; on an error `failed()` drops the field only if the overlay still holds this run's generation (`FailGenCheck`) |
| `Settle` | `settled()`; `put()` deletes an overlay with no field and none in flight, so its generation starts at 0 again; the run that leaves none in flight reads the details again |
| `RefreshOk`, `RefreshFail` | `viewer/serverPhoto.ts` `loadServerPhoto`; on an answer the overlay becomes `EMPTY_OVERLAY` (every field at once, generation 0) only if `caughtUp()`: no run in flight and no `Save` since the refresh began (`CaughtUpCheck`) |

| Config | FailGenCheck | CaughtUpCheck | MaxVal | MaxEdits | MaxFail | Kind | Expected |
|---|---|---|---|---|---|---|---|
| ServerPhotoEdit | TRUE | TRUE | 2 | 3 | 2 | current code | ok |
| ServerPhotoEditBig | TRUE | TRUE | 2 | 4 | 2 | current code, more edits | ok |
| ServerPhotoEditNoGenCheck | FALSE | TRUE | 2 | 3 | 2 | mutation | ShowsTheNewestEdit |
| ServerPhotoEditNoCaughtUp | TRUE | FALSE | 2 | 3 | 2 | mutation | ShowsTheNewestEdit |

Every config has the fields `rating` and `caption`. Moving a server photo to the trash and Undo are not modelled: each is one request, and the viewer list changes only when the server's answer names the photo in `updated_hashes`. `ShowsTheServer` is checked only after a refresh that answered: when reading the details again fails the panel keeps the overlay of edits the server took, and a refused one shows the details last read until the next refresh.

## PreferenceMirror

Promise: once the app is running and its writes have landed, the app database, the localStorage mirror and memory hold
the same preferences (`CopiesAgree`), and that is the last look, language, slideshow interval or memories row setting the person chose, unless the
only copy of a choice was wiped: its database write was lost in a crash and the mirror was reset before the next start
(`KeepsLastChoice`). A reset WebView2 profile or the move to the Store build keeps the choice, since the database wins
over an older mirror.

| Action | Code |
|---|---|
| `Start` | `db/preferences.ts` `createPreferenceStore`: memory starts from the mirror (first paint) |
| `Connect`, `Read`, `ReadFails`, `Apply` | `connect()` from `main.tsx`: the `desktop_preferences` row is read; an older (`at`) or missing copy is overwritten, any other that differs is shown and mirrored; skipped when the person changed something meanwhile |
| `UserSet` | `set()`: `at = max(now, current.at + 1)`, mirrored, and a database write queued once connected |
| `WriteLand` | the serialized `writes` chain (`setMeta`) |
| `Crash`, `Reset` | the app is killed (queued writes lost); while it is down the mirror is wiped (profile reset, Store move) |

The language is one more field of the same record (`language`: System, English, Deutsch or Français), so it follows the same last-writer-wins
rules; `i18n/index.ts` only reads it (`refreshLanguage` applies the stored choice and the system language, and tells listeners when only the regional format changed) and passes the result to
Rust (`set_language`), which keeps it in one atomic for its own texts and stores nothing.

The clock never goes back in the model; the edit-count guard in `connect()` is what keeps a change made during the read
when it does. Bounds: 2 values, 3 changes, 2 crashes, 1 reset.

| Config | UseStamps | UseDatabase | Kind | Expected |
|---|---|---|---|---|
| PreferenceMirrorCode | TRUE | TRUE | current code | ok |
| PreferenceMirrorDatabaseWins | FALSE | TRUE | mutation: the database copy always wins | KeepsLastChoice |
| PreferenceMirrorBefore | TRUE | FALSE | the first version of #3438 (localStorage only) | KeepsLastChoice |

## LocalAlbums

Albums on this computer (`packages/local-db/src/queries/local-my-albums.ts` and the triggers of migration
`0013_local_my_album`) against the library index, which sees files come, go and move in any order, and a wipe and rebuild of
the database. A file is its contents (size and mtime): a rename keeps it, another file is another. A row is separate from
being in a library folder (a row kept for a waiting upload is not). Promises: an attached member is the file it was added as
(`RightPhoto`); an album shows only files the person put in it (`NoStranger`); once the index agrees with the disk, every file
put in an album that is on disk shows in it (`Kept`); a cover is one of the album's members (`CoverIsMember`); the model keeps
one member per (album, asset id), as the primary key does (`OneRowPerKey`).

| Action | Code |
|---|---|
| `Add`, `Remove`, `SetCover`, `Delete` | `addToLocalMyAlbum` (rows in a library folder only), `removeFromLocalMyAlbum` (every member of the same file), `setLocalMyAlbumCover` (members only; `CoverCheck = FALSE` takes the photo as shown), `deleteLocalMyAlbum` |
| `IndexNew` | `upsertWalkedFiles` inserts a row: `local_my_album_asset_reused` detaches members of a reused id whose file differs (`IdCheck`) to a fresh `'~' \|\| id \|\| '#' \|\| hex` (`UniqueDetach`); the row joins the library and `local_my_album_asset_back` attaches detached members of the same file with their cover (`Reattach`) |
| `IndexGone` | `removeLocalPaths`: the `local_album_asset` row goes first and `local_my_album_asset_moved` moves members and cover to another library row of the same file (`Successor`); then the row goes, or stays outside the library while its upload waits |
| `IndexBack` | `upsertWalkedFiles` finds a kept row's file again; it joins the library (`local_my_album_asset_back`) |
| `IndexRename` | `renameLocalPaths` for a rename the watcher paired; a row at the target leaves first |
| `Wipe` | `wipeAndRebuild`: `local_my_album` and `local_my_album_asset` stay, every `local_asset` row goes |
| `RemoveFolder`, `AddFolder` | `removeFolderRoot`, `addFolderRoot` |
| `Put`, `Erase`, `Move` | the disk, unseen until an index action |

`DropOnGone` is the first version of the code: members were deleted with their row. Each SQL statement or batch is one
action. A file replaced in place while nothing watched keeps its row and counts as an edit of it: the model leaves that out.
Bounds: 2 paths, 2 files, 1 album, ids `path` and `path#hex` per path.

| Config | Successor | Reattach | IdCheck | UniqueDetach | DropOnGone | ClearCover | CoverCheck | Kind | Expected |
|---|---|---|---|---|---|---|---|---|---|
| LocalAlbumsCode | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | current code | ok |
| LocalAlbumsNoSuccessor | FALSE | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | mutation: a rescan inserts the new path first and nothing moves the members | Kept |
| LocalAlbumsNoReattach | TRUE | FALSE | TRUE | TRUE | FALSE | TRUE | TRUE | mutation: a row read after a wipe or a move takes no detached members | Kept |
| LocalAlbumsNoIdCheck | TRUE | TRUE | FALSE | TRUE | FALSE | TRUE | TRUE | mutation: after a wipe another file at the old path joins by id | RightPhoto |
| LocalAlbumsSharedDetachId | TRUE | TRUE | TRUE | FALSE | FALSE | TRUE | TRUE | mutation: detached to `'~' \|\| id`, which the key refuses after an earlier reuse, so the member is dropped | Kept |
| LocalAlbumsDropOnGone | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | mutation: the first version, members deleted with their row | Kept |
| LocalAlbumsNoCoverClear | TRUE | TRUE | TRUE | TRUE | FALSE | FALSE | TRUE | mutation: no trigger on `local_my_album_asset` | CoverIsMember |
| LocalAlbumsUncheckedCover | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | FALSE | mutation: Set as cover takes the photo as shown | CoverIsMember |

Last confirmed against the code at feat/desktop-offline-local-albums (on dev f015d3ffe3).

## LocalTrash

The Trash on this computer (`apps/desktop/src/edits/localFlags.ts`, `packages/local-db/src/queries/local-flags.ts`). Deleting a photo of the library sets `trashed_at` on its row and leaves the file; Restore clears it; Empty trash and the cleaner that empties photos trashed 30 days ago send the file to the Recycle Bin (`trash_file`) and drop the row. Promise: a photo the user was told is restored keeps its file (`Kept`), the cleaner recycles only photos that have been in the trash for 30 days at that moment (`AutoOnlyExpired`), it never deletes a file for good on a drive without a Recycle Bin (`NoSilentDelete`), and no file another app saved under a trashed photo's name goes to the Recycle Bin (`NoStranger`).

| Action | Code |
|---|---|
| `Trash` | `moveToTrash` -> `trashLocalAssets` |
| `Age` | 30 days pass |
| `Restore` | `restoreFromTrash` -> `restoreLocalAssets`, in the photo's lane (`inPhotoLane`); outside it with `Lane` FALSE |
| `List` | Empty trash: the Trash view's list when the dialog is confirmed; the cleaner: `emptyExpiredTrash` -> `expiredLocalTrash` minus the paths `withoutRecycleBin` names (`BinCheck`) |
| `Claim` | `recycle` -> `trashedLocalAsset` in the lane: a photo no longer in the trash is skipped (`ClaimCheck`), and the cleaner skips one trashed again since it listed it (`AgeCheck`, `trashedBefore`); the claim keeps the row's size and mtime |
| `Recycle` | `statPaths`, then `trash_file`: the Recycle Bin, or gone for good on a drive without one; with `IdentityCheck` a file whose size or mtime differs from the claim is skipped |
| `Drop` | `removeLocalPaths` and `clearTrashMark`; the lane is free again |
| `Replace` | another app saves a different file under the photo's name (a new generation, `MaxGen` bounds them) |
| `Rescan` | `upsertWalkedFiles` takes the new size and mtime; with `WalkClears` it drops `trashed_at` when they changed |

Moving to the trash needs no lane: it only adds photos to what Empty trash may take, and the cleaner checks the date in the lane. `MaxTrash` bounds how often each photo is deleted. The user's Empty trash on a drive without a Recycle Bin is allowed: its dialog names those files and says they may be deleted for good. `NoBin` stands for every file `without_recycle_bin` cannot confirm (`recyclebin.rs`); whether that check is right for a drive is the Rust unit tests' job. The cleaner drops a photo whose file is gone without recycling anything (`onlyGone`: a file that is back when the lane rechecks is skipped), like `Drop` without `Recycle`. Left out: a replace between `statPaths` and `trash_file` (milliseconds, inside the user's own Empty trash or the cleaner), the row an upload keeps after its file was recycled (`clearTrashMark` leaves it out of the trash), and the clock: `emptyExpiredTrash` does nothing while a mark is up to a day in the future, which `Age` does not model.

Every config has one replacement per file (`MaxGen` 1); the checks not named are TRUE.

| Config | Changed | Bounds | Kind | Expected |
|---|---|---|---|---|
| LocalTrashCode | | 2 photos (one without a Recycle Bin), 2 deletes each | current code | ok |
| LocalTrashBig | | 3 photos, 3 deletes each | current code | ok |
| LocalTrashNoLane | `Lane` FALSE | 2, 2 | mutation: Restore outside the lane | Kept |
| LocalTrashNoClaimCheck | `ClaimCheck` FALSE | 2, 2 | mutation: Empty trash recycles what it listed | Kept |
| LocalTrashNoAgeCheck | `AgeCheck` FALSE | 2, 2 | mutation: the cleaner does not check the date again | AutoOnlyExpired |
| LocalTrashNoBinCheck | `BinCheck` FALSE | 2, 2 | mutation: the cleaner takes drives without a Recycle Bin | NoSilentDelete |
| LocalTrashNoIdentityCheck | `IdentityCheck` FALSE | 2, 2 | mutation: emptying checks only row and path (the code before review) | NoStranger |
| LocalTrashKeepMarkOnWalk | `WalkClears` FALSE | 2, 2 | mutation: a rescan keeps `trashed_at` on a changed file | NoStranger |

Last confirmed against the code at feat/desktop-offline-hide-trash (on dev e650649df2).

## FlagMirror

**Hide** and **Archive** of a library photo mirrored to the LibrePhotos server (`apps/desktop/src/edits/localFlags.ts`, `edits/serverSync.ts`, `server/backup.ts`, `library/indexer.ts`, `packages/local-db/src/queries/local-flags.ts`). Promise: once nothing is left to do and the account is signed in, a photo the server has is hidden there exactly when it is hidden on this computer (`Agree`). Archive is the same with its own bit.

| Action | Code |
|---|---|
| `Toggle` | `setLocalHidden`: the flag and its `flag_sync` bit in one UPDATE, then `syncLocalFlags` |
| `Read` | `syncLocalFlags` -> `flagsToSync`: signed out it does nothing; a row without an MD5 (not hashed yet) stays marked |
| `Enqueue` | `queueServerEdit`, then `flagsQueued`; with `CondClear` the bit is cleared only while the flag still has the value read |
| `SignIn`, `SignOut` | `onSessionChange` -> `syncLocalFlags` (`SignInSync`) |
| `Hash` | `setFileHashes` in the indexer -> `syncLocalFlags` (`HashSync`) |
| `Upload`, `Mark` | `runUpload` or `runCheck`: the server has the photo, not hidden; with `MarkOnUpload` `markSetFlagsForSync` marks the flags the photo has and `syncLocalFlags` runs |
| `Send` | the drain -> `sendEdit` -> `sendFlag`: hidden on the server when it has the photo, else completed as not on the server |

`syncLocalFlags` runs one pass at a time and runs again when asked meanwhile, so `Read` and `Enqueue` are one process. One outbox entry per photo and field, a newer enqueue replacing a waiting one; accounts and claims are `EditOutbox`'s. Left out: `sendFlag` trying the photo's id when the server keys the photo by another hash, and failing (to be tried again) when neither key changed a photo; that is a retry of `Send`, tested in `serverSync.test.ts`. The photo starts on the server (no backup) or waiting for its backup, signed in or out.

| Config | CondClear | SignInSync | HashSync | MarkOnUpload | Bounds | Kind | Expected |
|---|---|---|---|---|---|---|---|
| FlagMirrorCode | TRUE | TRUE | TRUE | TRUE | 3 toggles, 2 sign-outs | current code | ok |
| FlagMirrorNoSignInSync | TRUE | FALSE | TRUE | TRUE | 3, 2 | mutation: signed-out Hide only sent when made (the code before review 2) | Agree |
| FlagMirrorNoHashSync | TRUE | TRUE | FALSE | TRUE | 3, 2 | mutation: hashing does not send marked flags | Agree |
| FlagMirrorClearAlways | FALSE | TRUE | TRUE | TRUE | 3, 2 | mutation: the mark is cleared whatever the flag is now | Agree |
| FlagMirrorNoUploadMark | TRUE | TRUE | TRUE | FALSE | 3, 2 | mutation: no mark after an upload | Agree |

Last confirmed against the code at feat/desktop-offline-hide-trash.

## BulkEdit

A bulk edit of the library's selection (`apps/desktop/src/edits/bulkEdits.ts`: `bulkEdit` -> `planPhotoEdit`) against a single edit of the same picture in the viewer (`savePhotoEdit`) and another app that saves the picture. The storage file a write lands in (the sidecar when there is one, else the photo) can be shared by `NPhotos` selected photos, as `IMG_1.CR2` and `IMG_1.JPG` share `IMG_1.xmp`. Confirmed against the code of the selection PR (feat/desktop-selection).

Promises: when no save runs or waits to resync, the app saved the file last and the user was not told that a sync gave up, the file, the library row and the change waiting for the server hold the same value (`Agree`); when another app saved last and the library read the file again, no late write of the app puts an older value back (`LibraryFollowsFile`); a date shift moves the date the file has when it is written (`NoStaleShift`); a bulk edit shifts a storage file at most once, however many selected photos share it and however often it is tried again (`NoDoubleShift`).

| Action | Code |
|---|---|
| `StartSingle` | `savePhotoEdit` in the lane (`inPhotoLane`, `photoEdits.ts`); with `Lane` a save starts only after every earlier save in the lane finished. The lane is keyed by the file name without extension (`laneKey`), so photos that share a sidecar share a lane |
| `Pick` | `planPhotoEdit` in the lane reads the current value and the photo's and sidecar's mtimes (`currentEditable`) and plans from them (`shiftPlan`: the date plus a delta). With `Once` a storage file this run already wrote (`BulkRun.written`) is not written again: the photo gets the written value in its library row and outbox, and only if the sidecar still has the mtime of that write; otherwise it is skipped |
| `Reclaim` | with `Reclassify` a photo that failed in a run that wrote its storage file is planned again after the run (`bulkEdit`) and gets the written value the same way, so it counts as done |
| `NewRun` | trying again: only the photos `leftToDo` (`selection.ts`) keeps selected (failed or not started); with `RetryWritten` all of them |
| `WriteFile`, `FailFile` | `writeMetadata` -> `write_metadata` -> `write_unless_changed`, whole under the file locks (its inside is `WriteBack`); with `Guard` the mtimes the bulk edit read are compared under the lock and a change refuses the write; `stampWrite` stamps the field's generation; the mtimes after the write are returned (`WriteOutcome.sidecarMs`) and kept as the app's last write |
| `WriteDb` | `setLocalAssetEdits` |
| `Enqueue` | `queueServerEdit`: the outbox entry is keyed per server, MD5, user and field, so the newest enqueue replaces a waiting one |
| `FailSync` | `setLocalAssetEdits` or `queueServerEdit` throws after the write: `PartialFailure`, reported apart (`result.partial`) and not selected again |
| `Resync` | `resyncLater` -> `resync` in the lane; with `FreshCheck` it drops the sync when the file's mtimes are not those of the app's last write (`changedElsewhere`) and tells the user; with `GenCheck` it keeps only the fields no later write stamped (`unsupersededPart`) |
| `GiveUp` | the fourth try failed: the user is told (`onLateSyncProblem`, a toast in `App.tsx`); `told` holds until a later save is sent in full |
| `ExtSave`, `Rescan` | another app saves the date; the library reads the file again after it changed (watcher and indexer) |

| Config | Lane | Ext | Guard | GenCheck | RetryWritten | Once | Reclassify | FreshCheck | Invariants | Kind | Expected |
|---|---|---|---|---|---|---|---|---|---|---|---|
| BulkEditCode | TRUE | FALSE | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | Agree, LibraryFollowsFile, NoStaleShift, NoDoubleShift | current code | ok |
| BulkEditExternal | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | Agree, LibraryFollowsFile, NoStaleShift, NoDoubleShift | current code with another app's save | ok |
| BulkEditExternalShift | TRUE | TRUE | FALSE | TRUE | FALSE | TRUE | TRUE | TRUE | NoStaleShift | mutation | NoStaleShift |
| BulkEditNoLane | FALSE | FALSE | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | Agree | mutation | Agree |
| BulkEditNoGenCheck | TRUE | FALSE | TRUE | FALSE | FALSE | TRUE | TRUE | TRUE | Agree | mutation | Agree |
| BulkEditRetryWritten | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | NoDoubleShift | mutation | NoDoubleShift |
| BulkEditNoOnce | TRUE | FALSE | TRUE | TRUE | FALSE | FALSE | TRUE | TRUE | NoDoubleShift | mutation | NoDoubleShift |
| BulkEditNoReclassify | TRUE | FALSE | TRUE | TRUE | FALSE | TRUE | FALSE | TRUE | NoDoubleShift | mutation | NoDoubleShift |
| BulkEditNoFreshCheck | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | FALSE | LibraryFollowsFile | mutation | LibraryFollowsFile |
| BulkEditInFile | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | Agree, LibraryFollowsFile, NoStaleShift, NoDoubleShift, OwnFileWritten | current code, edits saved into the file (`InFile`) | ok |
| BulkEditSkipOwn | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | the same | mutation: `InFile` with `SkipOwn`, the shared sidecar counts as enough | OwnFileWritten |

Every config has `MaxSingle = 2` and `NPhotos = 2`. With `InFile` every selected photo also keeps its details in its own file, as two JPEGs beside one sidecar do when edits are saved into the file: each file gets the value the run already wrote, so a photo reported as done has it (`OwnFileWritten`) and it is still shifted once. A file that refuses the write while its sidecar has the value is reported as partly saved and is not tried again (`FailFile`). The other configs have `InFile` FALSE. `BulkEditExternalShift` shows why the mtime check is needed: the date a shift starts from is read before `write_metadata` takes the file's lock, so without it another app that changes the date in between has it replaced by the shifted old date. The check compares mtimes, so a change within the file system's mtime resolution goes unseen. `BulkEditNoLane` shows why the lane is needed: the file lock alone orders the file writes, but not the library row and the outbox entry that follow them. `BulkEditNoGenCheck` shows why a late sync must drop fields a newer write replaced. `BulkEditRetryWritten` shows why a photo that was written must leave the selection. `BulkEditNoOnce` and `BulkEditNoReclassify` show why a storage file two selected photos share is shifted once per run and why the second photo counts as done. `BulkEditNoFreshCheck` shows why a late sync compares the file's mtimes with the app's last write.

Not modelled:

- The MD5 of a video that was never hashed is computed after the write, outside the lane and one file at a time (`hashFor`), and stored. The edit waits for it like a failed sync (`FailSync` at the outbox, then `Resync`), so it is dropped when a newer edit of the field or another app's save came first. The keywords before the oldest unsent keyword edit are kept (`unsentKeywords`), so a dropped one is part of the next; that is tested, not modelled.
- Which file is the storage file (a video beside a picture of the same name has its own sidecar, `find_sidecar`) is decided in Rust and tested there.
- Resyncs live in memory and give up after four tries (`RESYNC_DELAYS_MS`), telling the user. After a restart the library reads a file or sidecar write again from the file, but a missing outbox entry stays missing until the field is edited again.
- A writer does not start again while its own sync waits; another writer's write covers the same interleaving.
- The bounded queue (`runBounded`, two pictures at a time) only orders work; the test `bulkEdits.test.ts` checks the bound.
- The viewer's trash and rotate also run in the lane (`App.tsx`), so they never interleave with a bulk edit of the same file.
- `useEditable.save` in the viewer reads the value it changes (the rating for Favourite, the keywords before a change) from the panel, outside the lane. A bulk edit of the same picture that lands between the read and the save is overwritten by the viewer's value, as if the viewer had saved last. Its file, library row and outbox still agree, because the save itself runs in the lane.
- The photos that share a storage file are one value in the model: their library rows and outbox entries move together.

## PlaceLookup

Promise: a row whose `geocoded_lat`/`geocoded_lon` equal its `latitude`/`longitude` has the names of that position from the bundled data (`PlaceOfPosition`), a place name the library shows (`FRESH_PLACE`, read by `localAssetPlace`, the place search, its suggestions and `localPlaces`) belongs to the position the file has now, from this or an older version of the data (`ShownIsOfPosition`), a location the user removed stays removed when the file is read again (`RemovedStaysRemoved`), and once the edits stop every row is named from the current data (`AllNamed`).

| Action | Code |
|---|---|
| `Set` | `savePhotoEdit({ location })` -> `writeMetadata` (sidecar `exif:GPSLatitude`/`GPSLongitude`, or the JPEG's EXIF GPS IFD) and `setLocalAssetEdits`, which writes `latitude`/`longitude` and drops `location` from `app_only_fields`; `finishSync` calls `placesChanged` |
| `ClearSidecar` | `savePhotoEdit({ location: null })` into the sidecar: the file keeps its EXIF position; `keptInApp` (nothing written into the file) makes `location` app-only |
| `ClearFile` | the same into a JPEG (`xmp/gps.rs` `jpeg_with_gps` without a position): the file loses it too |
| `Reread` | `applyFileMetadata` after a change or a rescan: `latitude`/`longitude` from the file unless `location` is app-only; `metadataPass` then calls `wakePlaces` |
| `Claim` | `placePass` in `worker()`: `pendingPlaces` (rows whose position differs from the geocoded one) and `places_lookup`; a pass with nothing to do ends the worker until the next wake |
| `Apply` | `applyPlaces` for one row: `WHERE` the row still has the looked-up position (`ClaimCheck`), then the names and `geocoded = latitude, longitude` |
| `Update` | at start, `renameForNewPlaceData`: `places_version` differs from `app_meta` `places_data_version`, so `requestPlaceLookups` gives a settled row with a position `geocoded_lat = latitude + 1000` (`Older`, still shown for that position, `ResetSettledOnly`) and a pending row not already named from older data for its position `2000` (`Stale`, never a position, `MarkStale`); then `wakePlaces` |

`Origin` is the position 0, 0: it gets no names (`hasPosition`), as on the server.

| Config | Changed | Bounds | Kind | Expected |
|---|---|---|---|---|
| PlaceLookupCode | nothing | 2 files, 2 positions and 0, 0, 3 edits, 2 data versions | current code | ok |
| PlaceLookupNoClaimCheck | ClaimCheck FALSE | one data version | mutation | PlaceOfPosition |
| PlaceLookupNoKeepInApp | KeepInApp FALSE | one data version | mutation | RemovedStaysRemoved |
| PlaceLookupNoWakeOnEdit | WakeOnEdit FALSE | one data version | mutation | AllNamed (liveness) |
| PlaceLookupNoRename | RenameOnUpdate FALSE: a new version renames nothing | same as code | mutation | PlaceOfPosition |
| PlaceLookupResetPending | ResetSettledOnly FALSE: a pending row is marked as named for its new position | same as code | mutation | ShownIsOfPosition |
| PlaceLookupNoStale | MarkStale FALSE: a pending row keeps its geocoded, and settles on old names when its position comes back | same as code | mutation | PlaceOfPosition |

Left out: the batch size (a pass claims every pending row), the lookup itself (a pure function of the position in Rust, `places.rs`), and positions that differ by float rounding (`applyPlaces` compares within 1e-9 and stores the row's own value, so a round trip never leaves a row pending). Another app writing a new position after the user removed one in the app stays hidden, as for every app-only field.

## LocalEvents

Promise: once nothing is left to regroup, the stored events are exactly the server's groups of the event photos (sorted by time, a new event after a gap of 36 hours or more, at least two photos), with the towns of their photos and the number of them neither hidden nor trashed, with nothing held or remembered (`Settled`); stored events never overlap and never share an id (`Disjoint`, `Unique`); after the last change they get there (`AllGrouped`); and, when no change came during the rebuild, the ids are those of one rebuild that reads everything: each group, in time order, takes the earliest-ending event of before it meets, unless the group before took that one, then the next (`Matched`), so an event whose photos did not change keeps its id (`Kept`). An event photo is a dated file in a library folder (`eventPhotoSql`); an event is its first and last time, count and towns, and holds every event photo between those times.

| Action | Code |
|---|---|
| `Move` | a file gets another date (metadata pass, date edit), loses it, joins or leaves the library (scan, removal, folder removed): the triggers of migration 0018 on `local_asset`, `local_album_asset` and `local_album` write its old and new time into `local_event_dirty` (`DirtyOld`) |
| `Rename` | the town of a dated file changes, or its position leaves or gets its town (`applyPlaces`, a location edit): the trigger writes its time (`DirtyPlace`). `requestPlaceLookups` keeps the towns and writes nothing |
| `Hide` | a dated file is hidden, trashed, or comes back (`setLocalHidden`, `trashLocalAssets`, `restoreLocalAssets`): the trigger writes its time (`DirtyShown`). Like the server (`generate_event_albums` groups every dated photo, `visible_photo_q` counts), hidden and trashed photos still group, while an event counts (`v`, `shown_count`), covers and lists only the others, and `localEvents` leaves out an event with none. Archived photos stay in events. A photo stacked under a shown main picture (a variant or a non-primary burst frame, as on the timeline) is not shown either; stacking or unstacking it, or a main picture that is hidden, trashed, comes back, moves in time or leaves the library, writes the time of each photo under it, so this is the same flip of `v` with its time dirty |
| `Rebuild` | `rebuildLocalEvents`, one batch: `lo` the earliest dirty time, `p` the latest event photo before it, `L` the stored event holding `p`. If `L` ends before `lo` the group continues from `L`'s count and town counts (`local_event_place`) and reads from `lo`; if `L` reaches `lo` its photos are read again from its start (`Straddle`); without `L`, `p` is read again (`Anchor`). At most `Cap` photos are read (`EVENT_READ_LIMIT`, 1,000), never splitting one time. The groups of what was read end at `x`: the first group that ends 36 hours before the next photo and reaches the latest dirty time read; else the last photo read, and `x + 1` is marked dirty (`Marker`), as when a replaced event reached past `x`. The events meeting `[start, x]` are replaced (a new group takes the earliest of them the group before it did not take), the dirty times up to `x` settled. A replaced event that reaches `keep` (`x + 1`, or the open group's start) keeps its range of before in `local_event_old` while the batches go on (`Remember`), and a range is matched only while no stored event outside the batch holds its id. An open group that took no id or has one photo is held in `local_event_open` (hidden from the lists, with the id taken before it) and matched again as it grows (`Hold`). Woken by `wakeEvents` when the change hub reports `local_asset` or `local_album_asset` (`Wake`) and at start; it loops while dirty times are left |

Init is a library before the update: migration 0018 writes the time of every event photo into `local_event_dirty`. A time is the photo's wall clock in ms (`created_at` of a dated file). The model takes at least two photos as the code does (`EVENT_MIN_PHOTOS`): a photo before `lo` in no event is then a group of its own. Two old events and a group after a cut need six files, too many to start from every library, so Scenario 1 starts from one (Scenario 0, the other configs, starts from all). `Matched` and `Kept` compare with the events at the last time nothing was dirty, and skip a rebuild that saw a change after its first batch.

| Config | Changed | Bounds | Kind | Expected |
|---|---|---|---|---|
| LocalEventsCode | nothing | 3 files, times 1..5, gap 2, 1 photo read per batch, 2 places, 2 changes | current code | ok |
| LocalEventsWide | Cap 3: a batch reads every photo | same as code | current code | ok |
| LocalEventsBig | nothing | times 1..6, 1 place, 2 changes | current code | ok |
| LocalEventsNoOldDirty | DirtyOld FALSE | same as code | mutation | Settled |
| LocalEventsNoPlaceDirty | DirtyPlace FALSE | same as code | mutation | Settled |
| LocalEventsNoShownDirty | DirtyShown FALSE | same as code | mutation | Settled |
| LocalEventsNoAnchor | Anchor FALSE: reads from `lo` with no stored event before it | same as code | mutation | Settled |
| LocalEventsNoStraddle | Straddle FALSE: continues from an `L` that reaches `lo`, counting its changed photos again | same as code | mutation | TypeOK (a count above the number of files) |
| LocalEventsNoMarker | Marker FALSE: a cut read marks nothing | same as code | mutation | Settled |
| LocalEventsNoWake | Wake FALSE | same as code | mutation | AllGrouped (liveness) |
| LocalEventsNoHold | Hold FALSE: an open group cut by the limit is stored like a closed one | same as code | mutation | Matched (a read that holds one photo of an event drops it; it comes back with a new id) |
| LocalEventsRemember | Scenario 1: six photos at 1, 2, 4, 5, 6, 7 | 6 files, times 1..7, 1 place, 2 changes | current code | ok |
| LocalEventsNoRemember | Remember FALSE, Scenario 1 | 1 change | mutation | Matched (moving 5 to 3 joins 1..4, the cut there drops 4..7, and 6..7 gets a new id) |

Left out: the cover (the first photo, the continued event's cover), the top-two cut of the town counts (the model keeps the set of towns), and the interleaving inside a rebuild (one batch, one transaction on the connection).

## EmbeddingPass

Smart search and text in pictures on this computer. The two are one shape: the table names `smartPass`, and `textPass` does the same with `text_state`, `local_asset_text`, `adoptTextVersion`, `pendingTexts`, `text_read`, `applyTexts` and `clearTexts`; both ask the model through `askModel`, which holds `RunGuard` and `WalkGuard`, and one `worker()` runs them one after the other. Smart search (`library/indexer.ts` `smartPass` in a `worker()`, local-db `queries/smart.ts`, `smart_embed` in `src-tauri/src/ml`). Promise: a row of `local_asset_embedding` that counts as current for a file (same `size_bytes` and `modified_at`) was computed from that version of the file (`RecordedIsOfItsVersion`, `CurrentIsTrue`); after **Delete files** nothing is stored until smart search is turned on again (`ClearedStaysEmpty`); and once files stop changing and smart search is on, every file that can be read has a current embedding with the Things of the current tag list (`AllEmbedded`). A feature that is off never shows an error of its model (`NoErrorWhileOff`).

| Action | Code |
|---|---|
| `Edit` | the walk or the watcher writes the file's new size and modified time; the trigger `local_asset_smart_file` sets its state to pending and `metadataPass` calls `wakeModels` |
| `Unplug`, `Replug` | the drive is away: decoding fails and the file cannot be opened or read to its end (`readable`); the next walk of that folder that succeeds calls `retryUnread`, for its own files only |
| `NewTags` | an app update with another `tags.txt`: `adoptSmartVersion` sets the finished files to pending |
| `Begin` | the top of `smartPass`: `runs()` and `const run = smartFeature.run()` (`RunAtTop`) in one step; then come the awaits of `adoptSmartVersion`, the count and the claim |
| `Claim` | `pendingEmbeddings`, when the switch may have gone off since: the newest pending and visible rows of `local_asset_smart`, by its partial index; a row whose embedding is of this version comes with it, so only its Things are computed again |
| `Embed` | `smart_embed`: decode at 1080 px, preprocess, the visual tower, Things from `tags.txt` (or the stored embedding reused); a file that cannot be read now is answered with `retry` |
| `Refuse` | `smart_embed` answers with an error because `smart_release` or the deletion came first; `askModel` calls `setFailed` only if the run is still the same. `setEnabled` clears the error |
| `Apply` | `askModel` drops the answer when the feature's `run()` changed since the pass began (`RunGuard`); `applyEmbeddings` writes only `WHERE size_bytes IS` the claimed size `AND modified_at IS` the claimed time (`VersionGuard`), and the state `retry` for a file that could not be read (`RetryUnread`), unless a walk ended since the claim (`walksDone`, `WalkGuard`): then it stays pending. Nothing is written for a file that left the library (no row in `local_asset_smart`) |
| `TurnOff`, `Clear`, `TurnOn` | `turnOff` of the switch (`smart/packs.ts`) switches off first, then releases the model and (Delete files) removes the pack and calls `clearEmbeddings`; `turnOn` waits for all of that (`inTurn`) |
| `Restart` | the app quits mid-pass; at start the switch's `start` publishes the ready pack and `onChange` wakes the pass |

| Config | Changed | Bounds | Kind | Expected |
|---|---|---|---|---|
| EmbeddingPassCode | nothing | 2 files, 2 edits or restarts, 2 tag lists, 1 unplugged drive, 1 turn-off | current code | ok |
| EmbeddingPassNoGuard | VersionGuard FALSE: the row gets the file's version at write time | same | mutation | RecordedIsOfItsVersion |
| EmbeddingPassNoTagsInPending | TagsInPending FALSE: a new `things_version` sets nothing to pending | same | mutation | AllEmbedded (liveness) |
| EmbeddingPassNoWake | WakeOnEdit FALSE | same | mutation | AllEmbedded (liveness) |
| EmbeddingPassLateWrite | RunGuard FALSE: an answer is written although smart search was turned off meanwhile | same | mutation | ClearedStaysEmpty |
| EmbeddingPassUnreadIsDone | RetryUnread FALSE: a file that cannot be read now counts as looked at | same | mutation | AllEmbedded (liveness) |
| EmbeddingPassMissedReplug | WalkGuard FALSE: a walk that ends during the batch does not count | same | mutation | AllEmbedded (liveness) |
| EmbeddingPassLateRun | RunAtTop FALSE: the run is noted after the claim, so a turn-off between the two is missed | same | mutation | NoErrorWhileOff |

Left out: the batch size, a file that cannot be decoded (it gets the state `failed`, so it is not tried again until it changes), the rest between batches on battery, a failing runtime (the pass stops and Settings offers Retry), pictures whose inference fails (`src/ml/failures.rs` counts them), and the search side (it reads the rows; a stale row of an older version is not shown as Things, `localAssetThings` checks the version).

## DocumentFlag

Which photos of the desktop library are documents (local-db `queries/documents.ts`, table `local_document`; `library/indexer.ts` `documentPass`). The verdict follows from a photo's text and its Things, which two passes write independently. Promise: when no photo waits to be looked at, every photo is under **Documents** exactly when its stored text and Things say so (`RightWhenNothingIsDue`), and that state is reached (`EndsRight`).

| Action | Code |
|---|---|
| `Write` | `applyTexts`, `applyEmbeddings`: the fact and `document_due + 1` in one transaction |
| `Forget`, `Recheck` | `clearTexts`, `clearEmbeddings` empty their table; then `recheckDocuments` raises `document_due` of the photos in `local_document` and of those still due (`DueToo`) |
| `Read`, `Store` | `classifyDocuments`: one read, then one transaction that writes only `WHERE document_due =` what was read (`DueGuard`) and sets it to 0; `worker()` runs one at a time and the hub wakes it for every write to `local_asset_smart` |

| Config | Changed | Bounds | Kind | Expected |
|---|---|---|---|---|
| DocumentFlagCode | nothing | 1 photo, 3 writes, 2 deletions | current code | ok |
| DocumentFlagNoGuard | DueGuard FALSE | same | mutation | RightWhenNothingIsDue |
| DocumentFlagFlaggedOnly | DueToo FALSE: only photos that are documents are looked at again after a deletion | same | mutation | RightWhenNothingIsDue |

Left out: the rules themselves (`isDocument`, tested against the server's cases), and a photo that leaves the library (its rows go in one trigger).

## FileDetails

Promise: a file counts as read (`done`) only after its current version was really read (`DoneWasRead`): a drive or network share that goes away while details are read is never stored as a file without details, and what the library knew of the file before stays (`NothingForgotten`). Such a file is tried once per round, not in a loop (`OneTry`), and once the drive stays every file is read (`AllRead`), however drives, changes and quits interleave. The same holds for the one reread of all videos that an app before 1.9.0 indexed without their camera, size and date.

| Action | Code |
|---|---|
| `Request` | `requestVideoDetails` at start: every `done` or `failed` video is `pending`, unless `app_meta` `desktop_video_details` is set. `pending` is in the database, so a reread cut off by a quit goes on at the next start |
| `Mark` | `setMeta(desktop_video_details)`, after the request (before it with `MarkFirst`) |
| `Begin` | `retryMetadata` (`RetryAtStart`) and `wakeMetadata` in `startLibrary` |
| `Claim` | `pendingMetadata` in `metadataPass` |
| `ReadFile` | `image_info` reads the photo or video: its details, or `unread: "file"` when it could not be opened or read (a broken file is no error and has no details) |
| `ReadSide` | `find_sidecar` and `read_fields_of`: the sidecar's details, or `unread: "sidecar"`. Only a missing sidecar beside a file that is still there counts as none |
| `Apply` | `applyFileMetadata` `WHERE` the row has the claimed size and times: details and `done`; only `meta_state = 'retry'` for an unread file; for an unread sidecar the file's own details, while a date, position, rating, caption and keywords that the row has stay, and `retry`. `retryUnreadLater` starts the timer (`Timer`) |
| `Fire` | `retryMetadata` after 1 minute, doubling up to 6 hours while the same files stay unread, or as soon as a folder that could not be walked can be walked again (`reachable`), then `wakeMetadata` |
| `Change`, `Notice` | another app writes the file; `upsertWalkedFiles` makes the row `pending` with the new version |
| `Quit` | the app ends anywhere; only the database stays |

| Config | Changed | Bounds | Kind | Expected |
|---|---|---|---|---|
| FileDetailsCode | nothing | 2 files, 1 change each, the drive goes 2 times, 1 quit | current code | ok |
| FileDetailsStoreUnread | StoreUnread TRUE: an unread file is stored as one without details | 1 unplug | mutation | DoneWasRead |
| FileDetailsRetryAtOnce | RetryAtOnce TRUE: an unread file stays `pending` | 1 unplug | mutation | OneTry |
| FileDetailsNoTimer | Timer FALSE | 1 unplug | mutation | AllRead (liveness) |
| FileDetailsNoRetryAtStart | RetryAtStart FALSE: the timer is lost with the app | 1 unplug | mutation | AllRead (liveness) |
| FileDetailsMarkFirst | MarkFirst TRUE: the mark is set before the rows are `pending` | 1 unplug | mutation | DoneWasRead |
| FileDetailsSideGone | SideGone TRUE: a sidecar that could not be read counts as none | 1 unplug | mutation | DoneWasRead |

Left out: the batch size (a claim takes every pending row), a parser that panics (`failed`, read again when the file changes), and the skip of the other files of a volume that is gone (they come back as `unread` too). Confirmed against the code of feat/desktop-offline-video-meta (on dev 1166f9be6e).

## ReadGuard

Promise: a file whose details cannot be read without ending the app (memory that runs out cannot be caught) ends it at most once in a batch and twice alone (`FewDeaths`), then it is given up (`failed`, read again when it changes or a later reader version asks for every file) and every other file is read (`AllRead`). Closing the app never counts against a file: a good file is given up only after the app was ended from outside (a forced shutdown, a crash elsewhere) twice while that file was read alone (`OnlyBadGivenUp`), and a file whose details are stored is never given up (`ReadStaysRead`).

| Action | Code |
|---|---|
| `Start` | `readGuard.start` in `startLibrary`: paths in `app_meta` `desktop_meta_reading` mean the app ended while it read them. They become suspects; one that was read alone gets one more end. The marker is saved without the paths, so an end counts once. `giveUpMetadata` sets a file with two ends (`MOST_ENDS`) to `failed` only while its row is `pending` |
| `Claim` | `metadataPass`: `readGuard.next` takes one suspect alone (the one with the fewest ends), else the whole batch; `readGuard.reading` writes the marker before `read_metadata` |
| `Finish` | `applyFileMetadata`, then `readGuard.read` |
| `Die` | the read ends the app |
| `Quit` | the user closes the app: `LocalDb::end_reading` at `RunEvent::Exit` takes the paths out of the marker; suspects and ends stay |
| `Kill` | the app ends from outside: a forced shutdown, or a crash in another part of it |
| `Idle` | nothing is pending: `readGuard.idle` empties the marker |

| Config | Changed | Bounds | Kind | Expected |
|---|---|---|---|---|
| ReadGuardCode | nothing | 3 files, 1 of them bad, 2 quits, 2 kills | current code | ok |
| ReadGuardTwoBad | nothing | 3 files, 2 of them bad, 1 quit, 1 kill | current code | ok |
| ReadGuardNoMarker | Marker FALSE: nothing is noted before a read | as ReadGuardCode | mutation | FewDeaths |
| ReadGuardGiveUpBatch | GiveUpBatch TRUE: every file of the batch is given up | the same | mutation | OnlyBadGivenUp |
| ReadGuardNoSuspects | Suspects FALSE: the batch is read together again | the same | mutation | FewDeaths |
| ReadGuardQuitCounts | QuitClears FALSE: closing the app leaves the paths in the marker | the same | mutation | OnlyBadGivenUp |
| ReadGuardOneStrike | Strikes 1: one end alone is enough | the same | mutation | OnlyBadGivenUp |
| ReadGuardGiveUpRead | OnlyPending FALSE: a file is given up although its details are stored | the same | mutation | ReadStaysRead |

Confirmed against the code of feat/desktop-offline-video-meta.

## LocalPhotoEdit

The photo editor's edits on this computer (`apps/desktop/src/edits/pictureEdits.ts` and `movedEdits.ts`, `packages/local-db/src/queries/local-photo-edits.ts`, `apps/desktop/src-tauri/src/localdb/migrate.rs`). An edit belongs to a path and to the size and time the file had there. Different pictures share a size and time in the model, any path can hold a copy of any file, and one path is on a drive that can be unplugged.

Promises: an edit goes only with Revert or a newer save of the same photo (`NeverLost`); it is only shown on the picture it was made for (`RightPicture`); a photo that only the app and watched renames touched keeps showing its edit, whatever happens to copies of it (`StaysShown`); a photo that moved while nothing watched gets its edit when the library reads it (`FollowsMove`); an edit never goes to a file the library knew already, such as the copy that is kept when the edited one is deleted (`CopiesLeftAlone`); a photo has one edit (`OneEditPerPhoto`).

| Action | Code |
|---|---|
| `Open`, `Close`, `Save`, `Revert` | `openPictureEdit`, `savePictureEdit`, `revertPictureEdit` in the photo's lane. A save compares the file with the one the editor opened (`SaveCheck`) and detaches the edit of another file at that path |
| `AppWrite` | `keepingPictureEdit` around `writeMetadata` and `rotateFile`, in the index's lane, then `followLocalPhotoEdit` (`FollowWrites`) |
| `MoveSeen` | a rename the watcher paired, also one that only changes upper and lower case (`watch.rs::has_left`, `CaseSeen`): `renameLocalPaths` with `renamePhotoEditsSql`. The edit at the target stays when it was made for the file that is there now and is not older than the arriving one, which is then kept to be offered (`editsReplacedBy`, `KeepNewer`); otherwise it is detached (`RenameDetaches`) |
| `MoveLate`, `Told` | the same rename, told after the person opened, edited or rated the file at its new name |
| `Index` | `syncPaths`: `moveEditsWithTheirFiles` hands an edit to a file that is new to the library (`ArrivalCheck`) and has its md5 (`Md5Check`), when the edit's own file is gone while its folder can be read (`RootCheck`), or only its name's case changed (`RespellCheck`), and no second edit fits |
| `IndexGone`, `Wipe` | `removeLocalPaths`; `wipe_and_rebuild`, which keeps `local_photo_edit` (`WipeKeeps`) |
| `Put`, `Erase`, `MoveUnseen`, `Unplug` | another program, or the person |

Assumed (`Clash`): another program never puts a different picture with exactly the edit's size and time at the edit's own path, unless the watcher reports the rename. Only reading the whole file could tell the two apart. While a rename is on its way (`late`), no other program touches its two names.

Left out: a move to a disk that keeps times less exactly (the md5 decides there too, and the edit takes the new time); a rename told after a scan or after the app wrote to the moved file, whose edit is then only offered; rows of photos deleted for good.

LocalPhotoEditCode has 3 paths and one edit, LocalPhotoEditTwoEdits 2 paths, two edits and files of both revisions; together they stay under half a million states. LocalPhotoEditLate adds renames told late, LocalPhotoEditCase makes the two paths one name in two spellings on a disk that ignores case (`Spellings`).

| Config | Changed | Kind | Expected |
|---|---|---|---|
| LocalPhotoEditCode | | current code | ok |
| LocalPhotoEditTwoEdits | | current code, two edits | ok |
| LocalPhotoEditLate | `Lateness` | current code, renames told late | ok |
| LocalPhotoEditCase | `Spellings` | current code, names that differ only in case | ok |
| LocalPhotoEditLateReplaces | `KeepNewer` FALSE | mutation, the first version: a rename told late puts the older edit over the newer one | StaysShown |
| LocalPhotoEditCaseUnseen | `CaseSeen` FALSE | mutation, the first version: the watcher reports a change of case as a new file | StaysShown |
| LocalPhotoEditNoRespell | `RespellCheck` FALSE | mutation, the first version: a walk takes the old spelling for a file that is still there | FollowsMove |
| LocalPhotoEditNoStamp | `StampShown` FALSE | mutation: an edit is shown on a file without comparing the file on disk with the one it was made for | RightPicture |
| LocalPhotoEditNoSaveCheck | `SaveCheck` FALSE | mutation: a save does not check that the file is still the one the editor opened | RightPicture |
| LocalPhotoEditNoFollow | `FollowWrites` FALSE | mutation: saving a rating or turning the file does not move the edit to the new size and time | StaysShown |
| LocalPhotoEditNoHandOver | `HandOver` FALSE | mutation: the library does not hand the edit of a moved photo over | FollowsMove |
| LocalPhotoEditNoMd5 | `Md5Check` FALSE | mutation: the same size and time is taken for the same photo | RightPicture |
| LocalPhotoEditNoRoot | `RootCheck` FALSE | mutation: a photo on an unplugged drive counts as gone | StaysShown |
| LocalPhotoEditNoArrival | `ArrivalCheck` FALSE | mutation: an edit can go to a copy the library knew already | CopiesLeftAlone |
| LocalPhotoEditNoDetach | `RenameDetaches` FALSE | mutation: a file renamed over an edited one is shown with its edit | RightPicture |
| LocalPhotoEditWipeDrops | `WipeKeeps` FALSE | mutation: the desktop's rebuild of the database drops the edits (the Rust list of kept tables lacked them) | NeverLost |
| LocalPhotoEditDropStrays | `DropStrays` TRUE | mutation: a save deletes edits of the same file whose path has no file now, as the first version did | NeverLost |

Last confirmed against the code at feat/desktop-offline-editor.

## ServerDetails

Promise: the info panel's LibrePhotos row shows the first answer about the photo on screen that arrives (`NothingLost`), never replaces an answer with one asked before it (`NeverOlder`), and asks the server again only after a change to the upload queue, not because of its own answer (`AsksSettle`), however re-checks, other writes to the upload queue and slow answers interleave. Last confirmed against fix/viewer-visual-review on dev 01e5d52b6c.

| Action | Code |
|---|---|
| `Init` | `useServerDetails` (`apps/desktop/src/edits/serverDetails.ts`) opens a photo: `Checking`, question 1. The key holds the server, the user, the path and the file version, so an answer for another photo or account is never shown |
| `Record` | `serverRemoteOf` (`library/api.ts`) hears from `/api/exists/` that the server has the file; `recordServerHas` writes `upload_queue` only when the row did not say so yet (`RecordAlways` FALSE) |
| `Deliver` | the answer and the photo details reach the hook; `show` keeps it unless an answer asked later is already shown (`KeepOrder`) |
| `Change` | any other write to `upload_queue`, such as backup progress |
| `Recheck` | the `upload_queue` watch, 2.5 s after a change: the effect runs again and asks the next question; a re-check no longer drops the answers on their way (`DropOnRecheck` FALSE) |

| Config | Changed | Bounds | Kind | Expected |
|---|---|---|---|---|
| ServerDetailsCode | nothing | 1 other change, 5 questions | current code | ok |
| ServerDetailsBefore | RecordAlways, DropOnRecheck TRUE | same | mutation (the code before) | NothingLost |
| ServerDetailsRecordAlways | RecordAlways TRUE | same | mutation | AsksSettle |
| ServerDetailsAnyOrder | KeepOrder FALSE | same | mutation | NeverOlder |

Left out: a server that does not have the file (it writes nothing, so it cannot loop), errors (shown like answers), and leaving the photo (the key changes, so the answers on their way are dropped).

## Needs no model

- **Editable fields** (`useEditable`) and rotations enter the photo's lane when the key is pressed and run one after the other, and the typed value stays on screen until the file shows it (`WriteBack` is the file).
- **Folder listings and JPEG headers** are read for the photo on screen; an answer for a photo that was left is dropped. Server details are [ServerDetails](#serverdetails).
- **The info cache** is keyed by the file's version, and the thumbnail queue only orders reads.
