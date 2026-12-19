# mobile-sync

TLA+ models of the mobile app's sync: the switch of accounts against a running drain, the delta pull against the server's 410 rule, the local database migrations at boot, the offline outbox replay and what starts it, answers that did not come from LibrePhotos, requests that are never answered, album edits and captions against what the server sends, a person rename the server refuses, the people the owner hides, the single-flight sync drain, Restore all and Empty trash with large selections, the remap of an album made on the phone, and the Sharing screen's list after the phone shares or stops sharing photos.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 94bd69a5e (AccountSwitch, MigrationBoot, OutboxReplay with the session-end fix of #3177); DeltaHorizon also against the 1.8.0 cursor (`SyncCursor` in `apps/backend/api/views/sync.py`, `remote_delta` in `apps/mobile/src/sync/jobs/handlers.ts`); AlbumEdits, CaptionDetail, OutboxWake and SyncDrain against e0729769b with verify/mobile-actions-settings applied; ForeignAnswer against d01d7ec55 with fix/foreign-answers applied; HungRequest against 94487a40d with the Android idle timeouts of #3468 applied. PersonRename against 93ceba4b9 with feat/mobile-people-faces applied; SharedListRefresh against the code of feat/mobile-sharing-parity (on top of 97bb9d648), and again against d2bc624b23 with design/mobile-polish-2026-12 applied: the screen also reads the public links, the library shares and the groups shared with the user, and shows the empty line only when nothing is shared; none of these reads or the empty line touches the list the model follows. Again against dcf723fd84 with design/mobile-polish-2026-12 applied: the screen can open on the Shared with me tab (`initialTab`) and groups its rows in cards, and the Sync screen counts problems from the same grouped failures it lists (`jobQueueSnapshot` with a higher limit, a read); neither writes or refreshes anything the models follow. PersonHidden against dff7b5e772 with feat/hide-people applied.

The findings are numbered as in the maintainers' mobile-sync verification report. #1 is fixed; #2, #3, #4, #5 and #7 are fixed in 1.8.0 (MigrationBoot, OutboxReplay and SyncDrain last confirmed against the code of those fixes), and every configuration that recorded one of them is now a mutation of the code before it.

## AccountSwitch

Promise: once user B is signed in, the local mirror holds no row of user A, and no edit of A is sent to the server. A logs out and B logs in on one phone while a drain (outbox replay, then a delta page) may be running.

| Action | Code |
|---|---|
| `Logout` | `apps/mobile/src/stores/auth.ts` `logOut` -> `features/auth/session.ts` `endSession` -> `sync/account.ts` `leaveAccount`, which refuses new drains at once |
| `SettledWipe` | `leaveAccount`: `stopSync()` (cancel and await the drain), clear the tokens, `wipeLocalData` |
| `Login` | `onLoggedIn` -> `startSession` -> `enterAccount`, queued behind the wipe; the status flips only after it |
| `Trigger` | `sync/run.ts` `runSync` or `repair` -> `orchestrator.ts` `startRun`, only for `activeAccount()`; a run whose check passed before the cancel may still start during it, and since `startRun` registers it at once (repair included) the wipe waits for it |
| `Stop` | the worker stops between jobs once cancelled (`releaseJob`) |
| `Replay` | `outbox/replay.ts` `drainOutbox`: one row, sent with the token the client holds now |
| `Fetch` | `remote/delta.ts` `pullEntityStep`: `fetchPage` |
| `Apply` | `pullEntityStep`: with `ApplyGuard` the abort signal is checked again before `page.apply` |
| `Edit` | a mutation by whoever is signed in |

Constants: `ResetMode` (`"none"`: the code before the fix, `"wipe"`: a wipe at logout only, `"safe"`: the code), `ApplyGuard` (the code).

| Config | ResetMode | ApplyGuard | Kind | Expected |
|---|---|---|---|---|
| AccountSwitchCode | "safe" | TRUE | current code | ok |
| AccountSwitchFixed | "safe" | FALSE | fixed model without the apply guard | ok |
| AccountSwitchNaiveWipe | "wipe" | TRUE | mutation | NoForeignRows |
| AccountSwitchReplay | "none" | TRUE | mutation | NoCrossReplay |

A replay answered 401 with the session ended is modelled in OutboxReplay (`SendSignedOut`).

## AlbumEdits

One album the server has and one made offline, edited on the phone and renamed on the web.

Promises:

- `WaitingEditsShown`: the phone shows every album edit that still waits to be sent, and keeps an album made offline.
- `NoFalseDrift`: with nothing left to pull, the count check never reads the albums again.
- `TitleOnlyByRename`: only a rename changes the title on the server.
- `RefusedEditsLeave`: an edit the server refused leaves the screen with the same run; the job that reads the album again is queued or running.
- `Settled`: with nothing to send and nothing to pull, the phone shows what the server holds.

| Action | Code |
|---|---|
| `PhoneEdit`, `PhoneCreate` | `apps/mobile/src/mutations/actions.ts`: the mirror write and the outbox row in one batch |
| `WebRename` | an edit on the web |
| `Send` | `sync/outbox/replay.ts` `drainOutbox` and `executor.ts`; `album_add` sends only the photos |
| `Refuse` | a 4xx: `dropOutboxRow` in `mutations/outbox.ts` deletes the row and resets the cursor, and the `outbox_replay` handler in `sync/jobs/handlers.ts` queues a `remote_delta` for the albums (or the people) |
| `FullSync` | the next full sync, whenever it comes |
| `Fetch`, `Apply` | the `user_album` step of `remote_delta`: `upsertUserAlbumsSql` (`packages/local-db/src/writers.ts`) ends with `reapplyAlbumEditsSql` |
| `Count` | `integrity_check`: `sync/integrity.ts` with `expectedServerAlbums`; a drift reseeds the albums |
| `Clear` | Repair or a 410: `clearMirror` and `clearEntity` in `packages/local-db/src/reset.ts` |

| Config | Differs from the code | Kind | Expected |
|---|---|---|---|
| AlbumEdits | | current code | ok |
| AlbumEditsOverwritten | `Reapply = FALSE` | mutation: the page wins (before 1.8.0) | WaitingEditsShown |
| AlbumEditsFalseDrift | `CountPending = FALSE` | mutation: plain counts (before 1.8.0) | NoFalseDrift |
| AlbumEditsClearForgets | `KeepUnsent = FALSE` | mutation: the clear takes the album made offline (before 1.8.0) | WaitingEditsShown |
| AlbumEditsStaleTitle | `AddSendsTitle = TRUE` | mutation: adding photos sends the title too (before 1.8.0) | TitleOnlyByRename |
| AlbumEditsRefusedStays | `ChainReread = FALSE` | mutation: a refused edit waits for the next full sync | RefusedEditsLeave |

The worker runs one job at a time, so a send never falls between the fetch and the apply of a page. A person's name is the same rule with one field (`reapplyPersonEditsSql`) and has no model of its own. The cover is left out: it behaves like the title. Photo flags have their own rule (`photoEditKept`), modelled in SyncDrain and OutboxReplay.

## BulkChunks

Restore all on the phone, the outbox rows it queues, the replay, the pull, a photo moved to the trash on the web, and Empty trash on the server. A selection of any size is one SQL statement over `json_each` with one bound value, and its outbox rows hold at most 5,000 hashes each (`apps/mobile/src/mutations/chunks.ts`); the row size is a resource limit, covered by `mutations/__tests__/large-selection.test.ts` with 40,000 photos, so the model keeps which photos have a queued row.

Promises:

- `NoRestoredPurged`: Empty trash never deletes for good a photo the user restored on the phone.
- `NoUnqueuedChange`: a photo restored on the phone and still in the server's trash has a queued restore row.

| Action | Code |
|---|---|
| `RestoreAll`, `TrashOne` | `trashPhotos` in `apps/mobile/src/mutations/actions.ts`: the mirror write, the edit base and every outbox row in one `db.batch` |
| `QueueRows`, `Crash` | only with `OneTx = FALSE`: the rows in a transaction of their own |
| `Replay` | `sync/outbox/replay.ts` `drainOutbox`; a 4xx for a purged photo drops the row |
| `WebTrash` | a photo moved to the trash on the web |
| `EmptyTrash` | `useTrashActions` in `apps/mobile/src/features/photos/useTrashActions.ts`: `liveOutboxCount(db, "trash")` before the dialog and again before `POST /photosedit/empty-trash/` |
| `Sync` | the pull after the outbox is drained |

| Config | Differs from the code | Kind | Expected |
|---|---|---|---|
| BulkChunks | | current code | ok |
| BulkChunksNoGuard | `Guard = FALSE` | mutation: Empty trash while a restore waits to be sent (the first version of #3404) | NoRestoredPurged |
| BulkChunksSplitTx | `OneTx = FALSE` | mutation: the rows are written after the local edit | NoUnqueuedChange |

Left out: the second check and the `POST` are two steps in the code, modelled as one; a restore made in the moment between them is not covered. A photo moved to the trash on the web after the count was read is deleted too, as on the web; the dialog shows the server's count, read when the button is pressed. Following the job (`followJob.ts`) only reports its outcome and starts a sync, and ends when the Trash view closes.

## PersonRename

A person renamed on the phone to a name the user already has for another person (#3228): since 1.8.0 the server refuses it with 400 `unique`. The outbox also holds album renames, whose refusals carry codes of their own.

Promises:

- `RefusalWorded`: a refusal's message says that the name is already used exactly when the refused row renamed a person and the server answered `unique`; every other refusal shows the server's text.
- `RefusedNameLeaves`: while the phone shows a name the server refused and nothing else waits to be sent, a read of the people is queued.

Assumption, not a promise: the server stores a person's new name only when no other person has it (`SendOk` needs a name other than `Taken`), so the spec does not check that.

| Action | Code |
|---|---|
| `Rename` | `apps/mobile/src/mutations/actions.ts` `renamePerson`: the mirror write and the outbox row in one batch |
| `RenameAlbum`, `SendAlbumOk` | an album rename queued meanwhile, and its answer 200 |
| `SendOk` | `sync/outbox/replay.ts` `drainOutbox` and `executor.ts` `personRename` |
| `SendRefused` | a refusal: `dropOutboxRow`, and `onToast` with the row's kind and the error's `serverCode`; `replayOutbox` in `executor.ts` words it with `lib/refusalMessage.ts` (`Message`), and the `outbox_replay` handler queues a `remote_delta` for the people |
| `Pull` | the `person` step of `remote_delta`: `upsertPersonsSql` ends with `reapplyPersonEditsSql` |

| Config | Differs from the code | Kind | Expected |
|---|---|---|---|
| PersonRename | | current code | ok |
| PersonRenameRawText | `ExplainTaken = FALSE` | mutation: the raw server text (before #3228) | RefusalWorded |
| PersonRenameNoKindCheck | `CheckKind = FALSE` | mutation: `refusalMessage` ignores the row's kind, so an album's `unique` reads as a person's | RefusalWorded |
| PersonRenameNoCodeCheck | `CheckCode = FALSE` | mutation: `refusalMessage` ignores the code, so any refused person rename reads as a taken name | RefusalWorded |
| PersonRenameNoReread | `Reread = FALSE` | mutation: the refused name stays until the next full sync | RefusedNameLeaves |

Bounds: three names, one of them taken by another person, three renames of people or albums, the codes `unique` and `other`. Left out: the web renaming either person meanwhile (AlbumEdits models that rule for album titles), and the server's comparison of names, which is exact (the case-insensitive half of #3228 is a server change).

## PersonHidden

People the owner hides on the web (#3038) while the phone mirrors them. The People list (`GET /api/persons/`) leaves hidden people out unless asked for them, but the delta feed and `/api/sync/counts/` keep every named person. After a sync, the integrity check compares the phone's count of people with the server's and reseeds on a difference.

Promise: `NoDrift`: once the phone has seeded and pulled everything the server changed, it has as many people as the server counts.

| Action | Code |
|---|---|
| `SetHidden` | `apps/backend/api/faces/hidden_people.py` `set_people_hidden` (`POST /api/persons/hidden/`) and `PATCH /api/persons/<id>/`: one UPDATE that moves `last_modified`, `hidden` being in `Person.SYNCED_FIELDS` |
| `Seed` | `sync/remote/seed.ts` `seedPeople` through `seed-source.ts` `people`, which asks for `visibility: "all"` |
| `Pull` | the `person` step of `remote_delta`: `SyncPersonsView` sends every named person changed past the cursor, hidden or not |

| Config | Differs from the code | Kind | Expected |
|---|---|---|---|
| PersonHidden | | current code | ok |
| PersonHiddenSeedShown | `SeedAll = FALSE` | mutation: the seed reads the list as the web does, without hidden people | NoDrift |

Bounds: two people, hidden or not at the start, three hides or unhides. Left out: deletes and renames (tombstones and the rename rule are DeltaHorizon's and PersonRename's), and the phone's own People screen, which stores no `hidden` and still lists hidden people. The seed is one read and the integrity check runs after a pull, as in the code.

## CaptionDetail

Promises: once a caption is saved on the phone, the viewer never shows an older one (`SavedCaptionStays`), and an answer the app takes for fresh is also the one it shows (`FreshDetailsShown`). `details` stands for everything else in the answer, such as the place.

| Action | Code |
|---|---|
| `Ask`, `Receive` | `apps/mobile/src/features/viewer/usePhotoDetail.ts` `fetchIntoCache`, `putPhotoDetail` in `packages/local-db/src/queries/detail.ts` |
| `ReceiveAskAgain` | `fetchIntoCache` when `putPhotoDetail` ignored the answer |
| `Save` | `captionPhoto` in `apps/mobile/src/mutations/actions.ts`: `setCachedCaptionSql` and the outbox row in one batch |
| `Send` | `deleteOutboxRow` with `captionSentSql` |
| `WebSave`, `PlaceMoved` | a caption saved, or the place changed, on the web |

| Config | Differs from the code | Kind | Expected |
|---|---|---|---|
| CaptionDetail | | current code | ok |
| CaptionDetailAnswerWins | `CacheShown = FALSE` | mutation: the last answer wins over the cached row (before 1.8.0) | SavedCaptionStays |
| CaptionDetailLateAnswer | `CompareRequest = FALSE` | mutation | SavedCaptionStays |
| CaptionDetailNoOverlay | `OverlayUnsent = FALSE` | mutation | SavedCaptionStays |
| CaptionDetailSentRace | `SentCounts = FALSE` | mutation: the first version of the fix, which the model refuted | SavedCaptionStays |
| CaptionDetailStaleRest | `AskAgain = FALSE` | mutation: an ignored answer counts as fresh for five minutes, with the old place on the screen | FreshDetailsShown |

Left out: a caption the server refuses (`forgetPhotoDetailSql` deletes the cached row, so the next answer is taken as it is), and a phone clock that is set back (`putPhotoDetail` takes any answer over a row from the future).

## DeltaHorizon

Promise: the seed of a library and every later pass end with every row applied (`CaughtUp`, liveness), the stored cursor never points past a page whose rows are missing (`CursorWithPage`), and a pass reseeds at most once (`AtMostOneReseedPerPass`).

| Action | Code |
|---|---|
| `Claim` | `apps/mobile/src/sync/jobs/worker.ts` claims the `remote_delta` job; `pullEntityStep` marks the entity running |
| `Gone` | the server answers 410 (`read_cursor` in `apps/backend/api/views/sync.py`); `pullEntityStep` (`apps/mobile/src/sync/remote/delta.ts`) clears the entity and the job chains the next page with `reseeded` |
| `GoneAgain` | a second 410 in the same pass: `allowReseed` is false, the step sets status error and the job fails |
| `Page` | a 200 page applied with its cursor in one `runBatch` (`apps/mobile/src/sync/remote/applier.ts`); a page shorter than `PageSize` ends the pass |
| `Rows` | the mutation's second write when `AtomicApply` is FALSE |
| `Kill` | the app is killed mid-job; `reclaimStaleJobs` puts the job back |
| `Offline` | the phone stays offline longer than the deletion log keeps tombstones |
| `Trigger` | the next sync trigger enqueues `remote_delta` page 0, a new pass |

Constants: `N` rows, the first `OldCount` last modified before the 90-day horizon, `PageSize`, `ServerRule` (`"item"`: the 410 rule before 1.8.0, on the cursor row's `last_modified`; `"issued"`: 1.8.0, on the anchor of the pass that issued the cursor), `AtomicApply`, `MaxKills`, `AllowOffline`, `ReseedOnce` (the client allows one reseed per pass).

Every config uses `OldCount = 2`, `PageSize = 2` and checks `TypeOK`, `CursorWithPage` and `AtMostOneReseedPerPass`.

Every config uses `N = 5`, so the last page is short, except DeltaHorizonEvenPages, whose `N = 4` ends the pass on an empty page.

| Config | ServerRule | ReseedOnce | AtomicApply | MaxKills | AllowOffline | CaughtUp | Kind | Expected |
|---|---|---|---|---|---|---|---|---|
| DeltaHorizonCode | "issued" | TRUE | TRUE | 1 | TRUE | yes | current code | ok |
| DeltaHorizonEvenPages | "issued" | TRUE | TRUE | 1 | TRUE | yes | current code, `N = 4` | ok |
| DeltaHorizonFixed | "issued" | FALSE | TRUE | 1 | TRUE | yes | the server rule alone | ok |
| DeltaHorizonItemRule | "item" | TRUE | TRUE | 1 | TRUE | yes | mutation: the 410 rule before 1.8.0 | CaughtUp (liveness) |
| DeltaHorizonUnbounded | "item" | FALSE | TRUE | 0 | FALSE | yes | mutation: the code before 1.8.0 | AtMostOneReseedPerPass |
| DeltaHorizonTorn | "issued" | TRUE | FALSE | 1 | TRUE | no | mutation: cursor before rows | CursorWithPage |

- #1 (fixed in 1.8.0): the server answered 410 when the cursor row's `last_modified` was older than 90 days, so the second seed page of a library untouched for 90 days, and the next pass of a quiet entity, were refused; the handler never passed `allowReseed`, so the client cleared and reseeded until `maxJobs` ran out.

## ForeignAnswer

A few queued changes and a server that stops and starts. While it is down, something else answers for it: a proxy with a 404 or 403 page, or a captive portal with a 200 page. The queue holds a change the server takes, one it refuses itself, and one that gets a page every time although the server is up (a route an older server does not have, a filter in front of it).

Promises:

- `OutageRefusesNothing`: only the server's own refusal ends a change.
- `DoneIsThere`: a change that left the queue as done is on the server.
- `OutageParksNothing`: the app does not give up on a change the server would take.
- `Ends` (liveness): once the server stays up, every change is sent, refused or parked, so one that is never taken holds back the others only for its tries.

The rule is shared by the phone's outbox and backup, and the desktop app's edits and backup. In the phone's backup the server's own refusal counts a try like any other failure instead of ending the upload at once (`Refusal = "count"`), and an outage puts the photo back as pending and ends the run (`processItem` in `apps/mobile/src/sync/upload/worker.ts`).

| Action | Code |
|---|---|
| `Claim`, `Window` | `nextOutboxRow` (phone, `HeadBlocks`), `claimOutboxEntry` and `claimNextUpload` (desktop), and the wait after a try |
| `OwnAnswer` | a 2xx that parses, or a 4xx with the server's own error body; the phone's backup reads it in `expo-transport.ts`, which throws an `ApiError` with the body |
| `ForeignAnswer` | `isForeignAnswer` in `packages/api-client/src/answers.ts`, called by `judgeFailure` and `isUnreachable` |
| `Asked` | `serverAnswers`: the try counts only when LibrePhotos answers `/api/imagetag/` |
| `PortalTaken` | a 200 page for a request whose answer has no body; `readBody` in `transport/client.ts` throws a `ForeignAnswerError` for it |
| `Flip` | the server stops or starts, also between the answer and the question |

| Config | Differs from the code | Kind | Expected |
|---|---|---|---|
| ForeignAnswer | | current code, phone | ok |
| ForeignAnswerDesktop | `HeadBlocks = FALSE` | current code, desktop app | ok |
| ForeignAnswerPhoneBackup | `Queued = "backup"`, `HeadBlocks = FALSE`, `Refusal = "count"` | current code, phone's backup, with an upload whose connection is always cut | ok |
| ForeignAnswerPhoneBackupDropOutage | as above, `Dropped = "outage"` | mutation: a cut connection is an outage even after the server answered for that photo | Ends |
| ForeignAnswerPhoneBackupCounted | `HeadBlocks = FALSE`, `Refusal = "count"`, `Rule = "count"` | mutation: the phone's backup before #3277 | OutageParksNothing |
| ForeignAnswerFinal | `Rule = "final"` | mutation: any 4xx refuses the change (before 1.8.0) | OutageRefusesNothing |
| ForeignAnswerPortalDeletes | `ReadBody = FALSE` | mutation: a portal's 200 deletes the album (before 1.8.0) | DoneIsThere |
| ForeignAnswerCounted | `Rule = "count"` | mutation: every foreign answer counts | OutageParksNothing |
| ForeignAnswerNeverCounted | `Rule = "never"` | mutation: none counts | Ends (liveness) |

The server stops and starts at most four times, so that at most two of the three tries can be counted wrongly. In the code it takes eight: each time the server has to come back between the page and the question. The change is then parked, not lost.

Left out: an answer that looks like the server's own. JSON that another service gives with a 200 completes a favourite, a rating, a caption, an album's deletion or an upload, and an empty 200 or a 204 completes a deletion.

## HungRequest

One request of a sync run that may never be answered, the triggers that come after it, and a logout. No JavaScript timer fires while no screen is open; on Android the native HTTP client's idle timeouts fire in every process.

Promises: the system never has to end a pass whose work a request still holds (`NoPassLost`, invariant), a logout or a sign-in never waits for a request (`StopEnds`, liveness), and what a trigger asks for is done, unless the account is left (`Served`, liveness).

| Action | Code |
|---|---|
| `Trigger` | `startRun` in `apps/mobile/src/sync/orchestrator.ts`, which first calls `expireRequests`; `runBackgroundPass` calls it too |
| `Send`, `Answer` | `runClient` and `limited` in `apps/mobile/src/lib/requests.ts` |
| `Grow`, `Timer` | the limit of `limited`, its `setTimeout`, and the native OkHttp read and write idle timeouts of `plugins/withAndroidRequestDeadline.js` (two minutes, ten for the answer to `/api/upload/complete/`) |
| `SystemAges`, `SystemEnds` | the background pass reaching the system's own limit while the request's limit cannot fire |
| `Stop`, `Stopped` | `stopSync`; the signal ends the wait in `limited`, and `runWorker` hands the job back |

| Config | Differs from the code | Kind | Expected |
|---|---|---|---|
| HungRequest | | current code on Android | ok |
| HungRequestNoNative | `Limit = "both"` | mutation: only a timer or a later trigger ends a request, as on Android before 1.9.0. iOS has no plugin; URLSession's own 60 s idle timeout likely plays the native part there (not checked against the code) | NoPassLost (invariant) |
| HungRequestNoSignal | `PassSignal = FALSE` | mutation: the signal is read between jobs only (before 1.8.0) | StopEnds (liveness) |
| HungRequestNoLimit | `Limit = "none"` | mutation: before 1.8.0 | Served (liveness) |
| HungRequestTimerOnly | `Limit = "timer"` | mutation: only the timer ends a request | Served (liveness) |

Left out: a request that keeps receiving a byte now and then without ever ending: the idle timeouts do not end it, so in a background pass it holds the pass like a request without the native limit. The transfer of a file and the download of an original from iCloud (`untilStopped` in `apps/mobile/src/sync/upload/worker.ts`) have the signal but no limit, so `Served` does not hold for them: on iOS a stuck one holds the run until a logout or a sign-in.

## MigrationBoot

Promise: a healthy database is never wiped (`NoSpuriousWipe`), a wipe keeps the outbox and upload queue (`OutboxKept`), and it keeps the `PRESERVED_META_KEYS` rows of `app_meta`, the recorded account and the logout marker (`MetaKept`).

| Action | Code |
|---|---|
| `Create`, `Read`, `Batch` | `packages/local-db/src/migrate.ts` `runMigrations`: one run per executor (a second caller gets the running one), bookkeeping table, applied tags, one `executor.batch` per migration; a failed batch whose tag another connection recorded is skipped, any other error goes to `wipeAndRebuild` |
| `WRead`, `WDrop`, `WRestore` | `wipeAndRebuild`: read the preserved rows and `preservedMeta`, then one batch drops, rebuilds, writes the meta keys back and restores the outbox and upload queue (the columns `src/schema.ts` declares) |
| `Kill` | the app is killed; both callers start over |

The two callers are `apps/mobile/src/db/DatabaseGate.tsx` and `apps/mobile/src/sync/background/tasks.ts`. Constants: `SingleFlight` (fix: the second caller awaits the first), `RestoreInBatch` (fix: restore inside the rebuild batch), `Broken` (the migration itself fails, a legitimate wipe), `MetaInBatch` (the code since #3177: the meta keys go back inside the rebuild batch), `MaxKills`. Every config checks `MetaKept` too.

| Config | SingleFlight | RestoreInBatch | Broken | MetaInBatch | MaxKills | Invariants | Kind | Expected |
|---|---|---|---|---|---|---|---|---|
| MigrationBootRace | FALSE | FALSE | FALSE | TRUE | 0 | NoSpuriousWipe | mutation: the code before 1.8.0 | NoSpuriousWipe (#7) |
| MigrationBootTornWipe | TRUE | FALSE | TRUE | TRUE | 1 | OutboxKept | mutation: restore in a second batch (before 1.8.0) | OutboxKept (#7) |
| MigrationBootFixed | TRUE | TRUE | FALSE | TRUE | 1 | NoSpuriousWipe, OutboxKept | current code | ok |
| MigrationBootFixedBroken | TRUE | TRUE | TRUE | TRUE | 1 | OutboxKept | current code, a migration that fails | ok |
| MigrationBootMetaDropped | TRUE | TRUE | TRUE | FALSE | 1 | OutboxKept | mutation: the meta keys dropped with `app_meta` (before #3177) | MetaKept |

## OutboxReplay

The model has one flag on each of the photos in `Entities`. Two outbox rows overlap when they write the same flag of the same photo, that is when they have the same entity; the code's overlap also covers the same album or person.

Promises:

- `IntentKept`: once the outbox is quiet, the server holds the user's last edit of every photo that the server did not refuse and the user did not discard.
- `MirrorTruth`: once the outbox is quiet, the mirror shows what the server holds.
- `Claimable`: a failed row that is not held can always be claimed again.
- `HeldKeepsIntent`: while a row of a photo is held after `MAX_ATTEMPTS` server errors, the phone shows the user's last edit of that photo.
- `HeldBlocksOnlyItsEntity`: whenever some row is ready and every older live row is held or overlaps a held one, a row is claimed. A held row never holds back a row of another photo.
- `NothingGivenUp`: an outage of gateway or network failures gives no row up.

| Action | Code |
|---|---|
| `Edit` | `apps/mobile/src/mutations/actions.ts` `mutate()`: mirror write, `photo_edit_base` copy and outbox row in one batch |
| `Claim` | `apps/mobile/src/mutations/outbox.ts` `nextOutboxRow` and `markInflight`. The claim walks the live rows in id order, skips a held row and every later row that overlaps a skipped one, and stops at the first other row: it claims that row, or nothing while it waits out its backoff |
| `SendOk`, `SendTransient`, `SendServerError`, `SendReject` | `apps/mobile/src/sync/outbox/replay.ts` `drainOutbox`. `SendOk` is `deleteOutboxRow`. `failOutboxRow` is uncounted for a network failure (`isNetworkFailure`), 408, 429, 502, 503, 504, 520 to 524 and 530, and for an answer that something else gave while the server was away (ForeignAnswer), honouring a `Retry-After` of at most 16 minutes. It is counted for any other 5xx, for a 401 a fresh token got too and for any other error, and it holds the row at `MAX_ATTEMPTS`. `dropOutboxRow` for a 4xx of the server's own restores the columns of the edit from `photo_edit_base` |
| `Retry` | `retryParkedOutbox` (Retry in Sync status, and `DatabaseGate` at every app start) sets the row's counted attempts to `MAX_ATTEMPTS - 1`: one more try, and the next server error holds it again |
| `Discard` | `discardParkedOutbox`: one batch deletes every held row, restores the photo of each, and only then deletes the `photo_edit_base` copies no live row needs |
| `Window` | a row's backoff window passes |
| `SendSignedOut` | a 401 with `sessionEnded`: `releaseOutboxRow` puts the row back uncounted and the pass stops (#3177) |
| `SignIn` | the same account signs in again; replay starts only while signed in |

Constants:

- `Entities`, `MaxEdits`, `MaxAttempts`.
- `HeadOfLine`: rows go in id order.
- `SkipHeld`: the claim skips held rows and the rows that overlap them. FALSE is the code of the first held-row version: the walk stopped at a row that overlapped a held one, whatever came after it.
- `ParkOnTransient`: before 1.8.0, network errors counted toward `MAX_ATTEMPTS` and parked the row.
- `RevertOnDrop`.
- `SettleOnce`: Discard deletes the unused base copies once, after all its reverts. FALSE is the first version, whose per-row revert deleted the other photos' copies.
- `AllowReject`: 4xx answers.
- `AllowServerError`: other 5xx answers.
- `DropAtCap`: mutation, the cap drops the row instead of holding it.
- `SignOut`: a 401 that ends the session may come.
- `KeepOnSignOut`: the code since #3177.

The configurations without a column below use the values of OutboxReplayFixed.

| Config | Entities | MaxEdits | Differs from Fixed | Invariants | Kind | Expected |
|---|---|---|---|---|---|---|
| OutboxReplayFixed | {1, 2} | 3 | | IntentKept, MirrorTruth, Claimable, HeldKeepsIntent, HeldBlocksOnlyItsEntity | current code | ok |
| OutboxReplayOutage | {1, 2} | 3 | no 4xx, no other 5xx | IntentKept, MirrorTruth, NothingGivenUp | current code, only gateway and network failures | ok |
| OutboxReplayOutageCounted | {1, 2} | 3 | as Outage, `ParkOnTransient` | IntentKept, MirrorTruth, NothingGivenUp | mutation: an outage counts toward the cap (before 1.8.0) | NothingGivenUp |
| OutboxReplayDropAtCap | {1, 2} | 3 | no 4xx, `DropAtCap` | IntentKept | mutation: the cap drops the row | IntentKept |
| OutboxReplayHeldBlocks | {1, 2} | 3 | no 4xx, `SkipHeld = FALSE` | HeldBlocksOnlyItsEntity | mutation: the walk stops at a row that overlaps a held one | HeldBlocksOnlyItsEntity |
| OutboxReplayDiscardFirstOnly | {1, 2} | 2 | no 4xx, `SettleOnce = FALSE` | MirrorTruth | mutation: Discard restores only the first held photo | MirrorTruth |
| OutboxReplayFifo | {1} | 2 | no 4xx or 5xx, `HeadOfLine = FALSE` | IntentKept | mutation: the code before 1.8.0 | IntentKept (#3) |
| OutboxReplayPark | {1} | 2 | no 4xx or 5xx, `ParkOnTransient` | IntentKept | mutation: the code before 1.8.0 | IntentKept (#4) |
| OutboxReplayDrop | {1} | 2 | `RevertOnDrop = FALSE` | MirrorTruth | mutation: the code before 1.8.0 | MirrorTruth (#5) |
| OutboxReplaySignOutDrops | {1} | 3 | `KeepOnSignOut = FALSE` | IntentKept | mutation: a 401 that ends the session drops the row (before #3177) | IntentKept |

The model leaves out the delta pull and the order of rows that do not overlap.

## OutboxWake

One edit made offline, the app open, the network coming and going, and a proxy or tunnel that answers while the server is down. Time passes in ticks of 15 seconds.

Promises: the edit arrives without the user doing anything more (`SentByItself`, liveness), and once the server answers again the edit waits at most one tick, doubled for each gateway error it got (`SoonOnceOnline`): being offline never makes that wait longer.

| Action | Code |
|---|---|
| `GoOnline`, `GoOffline`, `ServerDown`, `Start` | the connectivity trigger in `apps/mobile/src/sync/triggers.ts` and `runSync` |
| `Replay` | the `outbox_replay` handler in `sync/jobs/handlers.ts`: `drainOutbox`, then a job due when the waiting row is (`outboxWaitsUntil` in `mutations/outbox.ts`) |
| `Check`, `Arm`, `Wake` | `runWorker` finds nothing eligible, then `armDrainWake` in `sync/run.ts` and `sync/drain-wake.ts` |
| `Failed`, `Tick` | the wait after a failed send (`failOutboxRow`); `fails` is `outbox.retries`, and `bad` counts the gateway errors |

| Config | Differs from the code | Kind | Expected |
|---|---|---|---|
| OutboxWake | | current code | ok |
| OutboxWakeNoJob | `ChainJob = FALSE` | mutation: before 1.8.0 | SentByItself (liveness) |
| OutboxWakeOverdueDropped | `ArmOverdue = FALSE` | mutation: a job already due gets no timer (before 1.8.0) | SentByItself (liveness) |
| OutboxWakeLongWait | `FlatWait = FALSE`, `OfflineCounts = TRUE` | mutation: the wait doubles while offline (before 1.8.0) | SoonOnceOnline |
| OutboxWakeOfflineCounts | `OfflineCounts = TRUE` | mutation: network failures count, so one gateway error after 90 seconds offline waits 16 minutes | SoonOnceOnline |

Left out: a closed app (the next start or background pass replays), and server errors (500), which count an attempt and park the edit after eight (OutboxReplay).

## SyncDrain

Promise: an edit with a live outbox row is never overwritten in the mirror by a pull (`NoClobber`), no edit is left in the outbox once the drain ends (`NoStranded`), and no batch of a backup starts while an edit the run was told about waits (`EditGoesFirst`).

| Action | Code |
|---|---|
| `Trigger`, `Notify` | `apps/mobile/src/sync/orchestrator.ts` `startRun`, which returns the running drain and, since 1.8.0, records the request in its `RunState`; `apps/mobile/src/mutations/useMutations.ts` `after()` |
| `Edit` | `favoritePhotos`: mirror write and outbox row in one batch |
| `Claim`, `End` | `apps/mobile/src/sync/jobs/worker.ts` `runWorker` (`takeRequests`, then priority order; `hasEligibleJob`, `pruneJobs`); at the end `drain` in `orchestrator.ts` takes the recorded requests and runs again, or closes the run in the same step |
| `OutboxStep` | `drainOutbox` |
| `Upload` | one batch of the backup (`hash_batch`, `upload_asset`), which queues the next |
| `Fetch`, `Apply` | `pullEntityStep` and `applyPhotosPage`; since 1.8.0 `upsertRemotePhotosSql` keeps each column a live outbox row of the photo writes (`photoEditKept`), and writes the page in one statement that reads the live rows once (`liveEditsOf`), as `Apply` reads `ob` once per page |

Constants: `MaxEdits`, `MaxPages`, `MaxUploads`, `FixMode` (`"none"`: code; `"enqueue"`: a trigger enqueues `outbox_replay` into the running drain; `"rerun"`: a trigger makes the drain run again once it is done; `"intake"`: the code, the worker also takes it before its next job), `SkipPending` (fix: the applier leaves photos with a live outbox row alone).

| Config | FixMode | SkipPending | Invariants | Kind | Expected |
|---|---|---|---|---|---|
| SyncDrainStranded | "none" | TRUE | NoStranded | mutation: `startRun` before 1.8.0 | NoStranded (#2) |
| SyncDrainClobber | "intake" | FALSE | NoClobber | mutation: the upsert before 1.8.0 | NoClobber (#2) |
| SyncDrainEnqueue | "enqueue" | TRUE | NoStranded | mutation: enqueue instead of rerun | NoStranded |
| SyncDrainBehindBackup | "rerun" | TRUE | NoStranded, NoClobber, EditGoesFirst | mutation: the edit waits for the whole backup | EditGoesFirst |
| SyncDrainFixed | "intake" | TRUE | NoStranded, NoClobber, EditGoesFirst | current code | ok |

## TempAlbumRemap

An album made on the phone with a selection larger than one outbox row: an `album_create` row with the first 5,000 photos and `album_add` rows for the rest, all on the album's temporary id, and a crash after the server answers the create.

Promises:

- `NotSplit`: every chunk goes to the album the last create made, so the photos are never split over two server albums.
- `NoTempSent`: no row is sent with the temporary id.

| Action | Code |
|---|---|
| `SendCreate` | `execRow` in `apps/mobile/src/sync/outbox/replay.ts` |
| `Settle` | `reconcileTempAlbumSql` (move the album, `json_set` the queued rows to the server id) and the delete of the create row, one `runBatch` in `deleteOutboxRow` (`mutations/outbox.ts`) |
| `Crash` | the app dies before that batch commits; `reclaimStaleInflight` sends the create again |
| `Refuse` | a 4xx: `dropOutboxRow` deletes the rows on the temporary id in the same batch, so one toast |
| `SendAdd` | the `album_add` rows, in FIFO order after the create |

| Config | Differs from the code | Kind | Expected |
|---|---|---|---|
| TempAlbumRemap | | current code | ok |
| TempAlbumRemapSplitTx | `OneTx = FALSE` | mutation: rewrite and delete as separate statements (before #3404) | NotSplit |
| TempAlbumRemapKeepEdits | `DropDependents = FALSE` | mutation: a refused create leaves its edits queued (before #3404) | NoTempSent |

Left out: a crash between the server's answer and the batch still sends the create again, so the server keeps a second album with the first chunk; the create has no idempotency key. `NotSplit` holds there: every later chunk goes to the album made last.

## PhotoEditRebuild

One photo and one editable field model a mirror clear, a server tombstone,
page arrival and the rejection of an edit. The server can change its value between these actions,
and another edit can be queued before the first one is rejected.
`clearMirror` and `clearEntity` remove the row. `upsertRemotePhotosSql` rebuilds
it from the server page with queued values on top and stores the server values
in `photo_edit_base` for `revertPhotoEditSql`.

Constants: `Overlay` (a rebuilt row takes the queued values) and `BaseOnInsert`
(a rebuilt row with queued edits gets a `photo_edit_base` entry). An edit
captures the shown value as the base when none exists. `clearMirror` and
`clearEntity` drop the row and keep its base, a server tombstone
(`deleteRemotePhotosSql`) drops both, and a rejection that empties the queue
forgets the base.

| Config | Overlay | BaseOnInsert | Meaning | Expect |
|---|---|---|---|---|
| PhotoEditRebuild | TRUE | TRUE | current code | ok |
| PhotoEditRebuildOverwritten | FALSE | TRUE | mutation: the old insert path shows the server value | WaitingEditShown |
| PhotoEditRebuildNoBase | TRUE | FALSE | mutation: no base after a rebuild, so a rejected edit stays | WaitingEditShown |

`WaitingEditShown`: a displayed row shows the latest waiting edit, or the last
fetched server value when the queue is empty.

## PhotoPlaceholder

One photo's ThumbHash (the blurred preview in the grid) on its way from the server to the phone: the server samples it while the phone pulls, and an app version that starts to keep the column already holds the photo.

Promise: `PlaceholderFollows`: once the phone keeps the column and has pulled everything, its ThumbHash is the server's, also after a photo was turned or its ThumbHash cleared.

| Action | Code |
|---|---|
| `SampleFirst`, `SampleSecond` | the server stores the ThumbHash, then moves `last_modified`: `refresh_thumbhash` in `apps/backend/api/thumbnails/render.py`, `make_thumbhashes` in `apps/backend/api/thumbnails/placeholders.py` |
| `Upgrade` | `packages/local-db/migrations/0012_photo_thumbhash.sql`: adds the column and resets the photo cursor in one transaction; it runs before any sync, so no page is on its way |
| `Fetch`, `Apply` | the `photo` step of `remote_delta`: `syncPhotoToRow` in `apps/mobile/src/sync/remote/mappers.ts`, `upsertRemotePhotosSql` in `packages/local-db/src/writers.ts`; the page and its cursor are one batch |

| Config | Differs from the code | Kind | Expected |
|---|---|---|---|
| PhotoPlaceholder | | current code | ok |
| PhotoPlaceholderNoReread | `RereadOnUpgrade = FALSE` | mutation: the migration only adds the column | PlaceholderFollows |
| PhotoPlaceholderFirstKept | `PageWritesHash = FALSE` | mutation: a page leaves the ThumbHash of a photo the phone already holds | PlaceholderFollows |
| PhotoPlaceholderStampFirst | `StampAfterHash = FALSE` | mutation: the server moves `last_modified` before it stores the ThumbHash | PlaceholderFollows |

Bounds: one photo, two ThumbHashes, three samples. Left out: what the re-read does with photos the server no longer has, which is the sweep every reseed uses (`sweepUnseen`, covered by `packages/local-db/src/__tests__/photo-thumbhash.test.ts`).

## Not modelled: read-only queries

`offlineSearch` in `packages/local-db/src/queries/search.ts` runs `SELECT`s over the mirror and writes nothing, so no
spec covers it. Its type, date and order options (#3403) narrow and order one `SELECT`; the rows it reads are the ones
the specs above already govern. Checked against 2cb83e8ba with the #3403 review applied.

## SharedListRefresh

The Sharing screen's "Shared by me" list (a TanStack query kept fresh for five minutes) while the phone shares
photos with users or stops sharing them: one request per user, a loop that may fail half way, reads that start
before, during and after the change, and the screen opening and closing.

Promise: once the change is settled and no read is on its way, the open screen shows who the photo is shared
with on the server (`Fresh`, invariant). Other devices changing the sharing are left out.

| Action | Code (`apps/mobile/src`) |
|---|---|
| `Start`, `Send`, `Fail`, `Done` | `usePhotoSharingMutation` in `features/sharing/unsharePhotos.ts`: `setPhotosShared` once per user; called by `ShareSheet` (share / stop sharing with one user) and `SharingScreen` (stop sharing with one recipient or everyone) |
| `Settle` | its `onSettled`: `invalidateQueries(photoGridKeys.sharedByMe(), refetchType "all")` |
| `Refetch`, `Read`, `Land` | `useSharedPhotosByMeQuery`; a read lands and clears the stale mark, whenever it started |
| `Show`, `Expire` | the screen mounting a stale list, and `staleTime` (`providers/AppProviders.tsx`) running out |

| Config | Differs from the code | Kind | Expected |
|---|---|---|---|
| SharedListRefresh | | current code | ok |
| SharedListRefreshNever | `InvalidateOn = "never"` | mutation: the code before 1.8.0, the share sheet never refreshed the list | Fresh |
| SharedListRefreshSuccessOnly | `InvalidateOn = "success"` | mutation: refresh on success only, so a loop that fails after its first user leaves the list stale | Fresh |
| SharedListRefreshNoCancel | `CancelRefetch = FALSE` | mutation: a read that started before the change is taken as the refresh | Fresh |
| SharedListRefreshActiveOnly | `RefetchInactive = FALSE` | mutation: TanStack's default `refetchType "active"`; a read in flight while the screen is closed lands after the change and counts as fresh | Fresh |

Bounds: two users, two changes. Left out: the Sharing screen keeps the list mounted but disabled on its
"Shared with me" tab, and TanStack refetches no disabled query; a read in flight when the user switches tab
lands, but no change can be made from that tab.
