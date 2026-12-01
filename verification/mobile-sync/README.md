# mobile-sync

TLA+ models of the mobile app's sync: the switch of accounts against a running drain, the delta pull against the server's 410 rule, the local database migrations at boot, the offline outbox replay, and the single-flight sync drain.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 94bd69a5e (AccountSwitch, MigrationBoot, OutboxReplay with the session-end fix of #3177); DeltaHorizon also against the 1.8.0 cursor (`SyncCursor` in `apps/backend/api/views/sync.py`, `remote_delta` in `apps/mobile/src/sync/jobs/handlers.ts`).

The findings are numbered as in the maintainers' mobile-sync verification report. #1 is fixed; #3, #4, #5 and #7 and the clobber half of #2 are fixed in 1.8.0 (MigrationBoot and OutboxReplay last confirmed against the code of that fix); the stranded half of #2 is still open.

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

Promise: once the outbox is quiet and nothing was refused by the server or discarded by the user, the server holds the last edit (`IntentKept`); the mirror shows what the server holds (`MirrorTruth`); a failed row can always be claimed again (`Claimable`); while a row is held after `MAX_ATTEMPTS` server errors, the phone shows the user's last edit (`HeldKeepsIntent`); and an outage of gateway or network failures gives no row up (`NothingGivenUp`).

| Action | Code |
|---|---|
| `Edit` | `apps/mobile/src/mutations/actions.ts` `mutate()`: mirror write and outbox row in one batch |
| `Claim` | `apps/mobile/src/mutations/outbox.ts` `nextOutboxRow` (the oldest live row, or nothing while it waits out its backoff) and `markInflight` |
| `SendOk`, `SendTransient`, `SendServerError`, `SendReject` | `apps/mobile/src/sync/outbox/replay.ts` `drainOutbox`: `deleteOutboxRow`; `failOutboxRow` uncounted for no answer, 408, 429, 502, 503 and 504 (honouring `Retry-After`), counted for any other 5xx and for a 401 a fresh token got too, which holds the row at `MAX_ATTEMPTS`; `dropOutboxRow` for a 4xx, which restores the columns of the edit from `photo_edit_base` (`settlePhotoEditsSql` in `packages/local-db`) |
| `Retry`, `Discard` | `retryParkedOutbox` (Retry in Sync status, and `DatabaseGate` at every app start) and `discardParkedOutbox` (Discard, which deletes the held rows and restores the server values) in `apps/mobile/src/mutations/outbox.ts` |
| `Window` | a row's backoff window passes |
| `SendSignedOut` | a 401 with `sessionEnded`: `releaseOutboxRow` puts the row back uncounted and the pass stops (#3177) |
| `SignIn` | the same account signs in again; replay starts only while signed in |

Constants: `MaxEdits`, `MaxAttempts`, `HeadOfLine` (a row in backoff blocks later rows), `ParkOnTransient` (before 1.8.0: network errors count toward `MAX_ATTEMPTS` and park the row), `RevertOnDrop`, `AllowReject` (4xx answers), `AllowServerError` (other 5xx answers), `DropAtCap` (mutation: the cap drops instead of holding), `SignOut` (a 401 that ends the session may come), `KeepOnSignOut` (the code since #3177). Every config has `SignOut = TRUE` and `KeepOnSignOut = TRUE` except OutboxReplaySignOutDrops.

| Config | HeadOfLine | ParkOnTransient | RevertOnDrop | AllowReject | Invariants | Kind | Expected |
|---|---|---|---|---|---|---|---|
| OutboxReplayFifo | FALSE | FALSE | TRUE | FALSE | IntentKept | mutation: the code before 1.8.0 | IntentKept (#3) |
| OutboxReplayPark | TRUE | TRUE | TRUE | FALSE | IntentKept | mutation: the code before 1.8.0 | IntentKept (#4) |
| OutboxReplayDrop | TRUE | FALSE | FALSE | TRUE | MirrorTruth | mutation: the code before 1.8.0 | MirrorTruth (#5) |
| OutboxReplayFixed | TRUE | FALSE | TRUE | TRUE | IntentKept, MirrorTruth, Claimable, HeldKeepsIntent | current code | ok |
| OutboxReplayOutage | TRUE | FALSE | TRUE | FALSE | IntentKept, MirrorTruth, NothingGivenUp | current code, only gateway and network failures | ok |
| OutboxReplayOutageCounted | TRUE | TRUE | TRUE | FALSE | IntentKept, MirrorTruth, NothingGivenUp | mutation: an outage counts toward the cap (before 1.8.0) | NothingGivenUp |
| OutboxReplayDropAtCap | TRUE | FALSE | TRUE | FALSE | IntentKept | mutation: `DropAtCap`, the cap drops the row | IntentKept |
| OutboxReplaySignOutDrops | TRUE | FALSE | TRUE | TRUE | IntentKept | mutation: a 401 that ends the session drops the row (before #3177) | IntentKept |

`AllowServerError` equals `AllowReject` in every configuration except OutboxReplayDropAtCap, which allows server errors and no 4xx, so that only the cap can end an edit. The model has one photo flag, so a held row blocks every later row; the code holds back only a later row that writes the same field of the same photo (or the same album or person), which is the same thing for one flag.

## SyncDrain

Promise: an edit with a live outbox row is never overwritten in the mirror by a pull (`NoClobber`), and no edit is left in the outbox once the drain ends (`NoStranded`).

| Action | Code |
|---|---|
| `Trigger`, `Notify` | `apps/mobile/src/sync/orchestrator.ts` `startRun`, which returns the running drain; `apps/mobile/src/mutations/useMutations.ts` `after()` |
| `Edit` | `favoritePhotos`: mirror write and outbox row in one batch |
| `Claim`, `End` | `apps/mobile/src/sync/jobs/worker.ts` `runWorker` (priority order, `hasEligibleJob`, `pruneJobs`) |
| `OutboxStep` | `drainOutbox` |
| `Fetch`, `Apply` | `pullEntityStep` and `applyPhotosPage`; since 1.8.0 `upsertRemotePhotosSql` keeps each column a live outbox row of the photo writes (`photoEditKept`) |

Constants: `MaxEdits`, `MaxPages`, `FixMode` (`"none"`: code; `"enqueue"`: a trigger enqueues `outbox_replay` into the running drain; `"rerun"`: a trigger makes the drain run again), `SkipPending` (fix: the applier leaves photos with a live outbox row alone).

| Config | FixMode | SkipPending | Invariants | Kind | Expected |
|---|---|---|---|---|---|
| SyncDrainStranded | "none" | TRUE | NoStranded | current code since 1.8.0 | NoStranded (#2) |
| SyncDrainClobber | "rerun" | FALSE | NoClobber | mutation: the upsert before 1.8.0 | NoClobber (#2) |
| SyncDrainEnqueue | "enqueue" | TRUE | NoStranded | mutation: enqueue instead of rerun | NoStranded |
| SyncDrainFixed | "rerun" | TRUE | NoStranded, NoClobber | fixed model | ok |
