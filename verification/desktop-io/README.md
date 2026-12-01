# desktop-io

TLA+ models of the desktop app's session on the shared transport (`apps/desktop/src/server/session.ts` with `packages/api-client/src/transport/client.ts`). The desktop mirrors the access token into Rust (`server_set_access`), and `clearTokens` ends in `server_signed_out`, which deletes the keychain secret.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 002f132c5 with the session-end fix (fix/race-session-end) applied.

## BackupSwitch

The backup engine (`apps/desktop/src/server/backup.ts`, `packages/local-db/src/queries/upload-queue.ts`) against an account switch, with two checkers and two uploaders. Confirmed against eff92a4dd with the backup fix applied.

Promise: a file's queue row says "on the server" only if the server of the current library account has it (`OnServerOnlyIfThere`).

| Action | Code |
|---|---|
| `ClaimCheck`, `AnswerCheck` | `claimExistenceChecks`, then `runCheck`: `uploadExists` and `markSkipped` or `markAbsent` |
| `ClaimUpload`, `FinishUpload` | `claimNextUpload`, then `runUpload`: chunks, `completeUpload` and `markDone` |
| `AbortUpload` | `stopJobsOfOtherAccounts` on a session change aborts the old account's upload |
| `SignOut`, `SignIn` | `session.ts` `signOut`, `signIn` -> `setLibraryAccount` -> `switchFolderAccount` (the queue is deleted) |
| `Enqueue` | `enqueueBackups`: a new row with a new `enqueued_at` |
| `Crash` | the app is killed; `resetInFlightUploads` at the next start |

`Guard` is how an answer is written: `none` by asset id, `state` only while the row is in its claimed state, `full` with an `UploadClaim` (state and `enqueued_at`) while the account that asked is still signed in, else the row goes back to pending.

| Config | Guard | Workers | MaxSwitch | Checks | Kind | Expected |
|---|---|---|---|---|---|---|
| BackupSwitch | full | 2 | 2 | TRUE | current code | ok |
| BackupSwitchFixed | full | 2 | 3 | TRUE | current code, one more switch | ok |
| BackupSwitchUnguarded | none | 2 | 2 | TRUE | mutation (the code before) | OnServerOnlyIfThere |
| BackupSwitchStateOnly | state | 2 | 2 | TRUE | mutation | OnServerOnlyIfThere |
| BackupSwitchUploadOnly | none | 1 | 2 | FALSE | mutation (the code before, uploads only) | OnServerOnlyIfThere |

## BackupPause

**Pause uploads** against the file being uploaded. Confirmed against eff92a4dd with the backup fix applied.

Promise: once the app has seen the pause, the server takes no further chunk and no `completeUpload` (`NoChunkAfterPauseSeen`).

| Action | Code |
|---|---|
| `Toggle`, `Observe` | `server_set_paused` -> `server://status` -> `readPaused` -> `setUploadsPaused`; with `Abort` it aborts the running jobs, which cancels the request in flight |
| `Claim` | `uploadLoop` checks `paused`, then `claimNextUpload` |
| `Refuse` | with `CheckEachRequest`, `stoppable()` refuses the next request of an aborted job |
| `Send`, `Taken`, `Complete` | one `uploadChunk`, the server takes it (`setUploadProgress`), `completeUpload` |

| Config | Chunks | Abort | CheckEachRequest | Kind | Expected |
|---|---|---|---|---|---|
| BackupPause | 3 | TRUE | TRUE | current code | ok |
| BackupPauseFixed | 4 | TRUE | TRUE | current code, one more chunk | ok |
| BackupPauseBefore | 3 | FALSE | FALSE | mutation (the code before) | NoChunkAfterPauseSeen |
| BackupPauseNoAbort | 3 | FALSE | TRUE | mutation | NoChunkAfterPauseSeen |
| BackupPauseNoCheck | 3 | TRUE | FALSE | mutation | NoChunkAfterPauseSeen |

## DesktopSession

Promise: the JS session and Rust never hold an access token of anyone but the signed-in user and hold none after sign-out, and the refusal of a refresh token that is no longer stored never signs the current account out.

| Action | Code |
|---|---|
| `StartRefresh` | a refresh with no request waiting: `authHeader` (expiry close) or `session.ts` `refreshNow` |
| `Await401` | a request of the signed-in session gets a 401 and waits for `refreshToken(session)`; with `Keyed` the flight of its own refresh token |
| `RefreshOk` | `setAccessTokenFor` -> `setAccess` -> `server_set_access`; with `Guard` only if the stored refresh token is still the one sent |
| `RefreshRefused` | a 401 on the refresh: every request of that flight keeps its 401, `clearTokens` -> `forget` -> `server_signed_out`; with `Guard` skipped for a request when another session's refresh token is stored now (`ownedByAnotherSession`) |
| `SignOut`, `SignIn` | `session.ts` `signOut`, `signIn` |

| Config | Users | Guard | Keyed | MaxSignIns | Kind | Expected |
|---|---|---|---|---|---|---|
| DesktopSession | alice, bob | TRUE | TRUE | 2 | current code | ok |
| DesktopSessionFixed | alice, bob | TRUE | TRUE | 3 | current code, one more sign-in | ok |
| DesktopSessionLogoutOnly | alice | FALSE | TRUE | 1 | mutation | OwnTokenOnly |
| DesktopSessionSwitch | alice, bob | FALSE | TRUE | 2 | mutation | NoForeignWhileSignedIn |
| DesktopSessionStaleRefused | alice, bob | FALSE | TRUE | 2 | mutation | NeverSignsOutAnotherSession |
| DesktopSessionSharedFlight | alice, bob | TRUE | FALSE | 2 | mutation | NeverSignsOutAnotherSession |

## SessionTransient

Promise: a refresh token the server still accepts is never deleted from the keychain.

| Action | Code |
|---|---|
| `Revoke` | the refresh token expires or is blacklisted |
| `Got401` | a request is answered 401 |
| `RefreshAnswer` | ok, refused, network error, 5xx or 429 |
| `Settle` | with `Fix` only a refusal clears the tokens |

| Config | Fix | MaxRequests | Kind | Expected |
|---|---|---|---|---|
| SessionTransient | TRUE | 2 | current code | ok |
| SessionTransientFixed | TRUE | 3 | fixed model, one more request | ok |
| SessionTransientClears | FALSE | 2 | mutation | KeepsValidRefresh |
