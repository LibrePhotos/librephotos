# mobile-sync

TLA+ models of the mobile app's local database against the sync drain.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 002f132c5 with the session-end fix (fix/race-session-end) applied.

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

Not modelled here: a replay answered 401 (the session ended) puts its row back without counting an attempt and stops the pass, so the outbox waits for the next sign-in instead of dropping one row per 401. The outbox replay model of the sync-cursor batch (`OutboxReplay`, #3178) is the place to add it once both are on dev.
