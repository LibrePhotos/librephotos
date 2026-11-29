# mobile-device

TLA+ models of the mobile app's session: the token refresh and the device backup against a logout and a login as another account.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 002f132c5 with the session-end fix (fix/race-session-end) applied.

## MobileSession

Promise: nothing goes to the server as an account that is not the signed-in one, the mirror holds only the signed-in account's data, and a device photo counts as backed up only if it is on this account.

| Action | Code |
|---|---|
| `StartRefresh`, `AnswerRefresh` | `packages/api-client/src/transport/client.ts` `refreshToken`; with `RefreshGuard` the answer is stored only if the stored refresh token is still the one it sent |
| `DrainPull`, `DrainUpload` | one drain step with the stored access token (`apiClient`, or `sync/run.ts` `accessTokenOf` for uploads and thumbnails, which hands out only the drain's account's token) |
| `DrainEnd` | the drain settles |
| `Logout` | `sync/account.ts` `leaveAccount`: with `LogoutWipes` stop and await the drain, clear the tokens, `wipeLocalData` (mirror, outbox, upload_queue, local_asset with its user-suffixed hashes, thumb_cache) |
| `LoginB` | `enterAccount`: wipes first when the server URL or user id differs from the one the data belongs to |

| Config | RefreshGuard | LogoutWipes | Kind | Expected |
|---|---|---|---|---|
| MobileSession | TRUE | TRUE | current code | ok |
| MobileSessionFixedBrokenNoGuard | FALSE | TRUE | mutation | NoRequestAsOtherAccount |
| MobileSessionRefresh | FALSE | FALSE | mutation | NoRequestAsOtherAccount |
| MobileSessionMirror | TRUE | FALSE | mutation | MirrorIsTheSessions |
| MobileSessionBackup | TRUE | FALSE | mutation | BackedUpMeansThisAccount |

## AuthFlip

Promise: only a refresh the server refused deletes the refresh token. Requests answered 401 share one refresh, which can get a new token, a refusal (401/400), or a transient failure (network error, 5xx, the 429 throttle).

| Action | Code |
|---|---|
| `Send` | `client.ts` `request`, answered 401 |
| `AwaitRefresh` | `refreshToken`, single-flight |
| `AnswerRefresh` | the refresh endpoint's answer |
| `Resume` | the 401 stands: `clearTokens` and `onAuthError` only after a refusal (`KeepOnTransient`); a transient failure rejects with a retryable error |

| Config | Reqs | KeepOnTransient | Kind | Expected |
|---|---|---|---|---|
| AuthFlip | r1, r2 | TRUE | current code | ok |
| AuthFlipFixed | r1, r2, r3 | TRUE | current code, one more request | ok |
| AuthFlipClears | r1, r2 | FALSE | mutation | SignedOutOnlyWhenRefused |

A refusal is a 400 or 401 from the refresh endpoint. A refresh that keeps failing for another reason ends the session once it has failed without a break, measured on a monotonic clock, for longer than the refresh token had left at its first failure; the model does not count time.

## MobileLogout

Promise: the app never hangs on a start or a logout; once the user asked to log out it is never signed in again and comes to rest only signed out, with no tokens, no local data and no cached files left unless a failed step left them, in which case the logout stays marked for the next start; a marked logout is finished eventually; and the "tries again when it starts" notice shows only while a marker exists. This holds whether the server could be told or not and wherever the app was killed. `MobileSession` treats the logout as one step; this model splits it.

| Action | Code |
|---|---|
| `AskLogout` | `ProfileScreen` -> `stores/auth.ts` `logOut` -> `features/auth/session.ts` `endSession` (reads the refresh token first) -> `sync/account.ts` `leaveAccount`: `markPending` writes the keychain marker (`logoutFlag`, `lib/tokenStorage.ts`) and `app_meta.logout_pending`; either write may fail |
| `Stop` | `stopSync()` |
| `Tell` | `tellServerLoggedOut` with the refresh token read before the logout: the blacklist, best effort with a timeout; a failure only shows a message |
| `Clear`, `Files` | `clearTokens`, `deleteThumbFiles` plus the expo-image caches |
| `Wipe` | `wipeLocalData`; with `KeyMarker` its batch writes `logout_pending` again when an earlier step failed (`keepLogoutPending`) |
| `Settle` | the end of `finishLogout`: nothing left clears the keychain marker; something left marks both again and the notice is `dataNotRemoved` (a marker exists) or `dataLeftBehind` (none could be written) |
| `Fail` | a step throws (keychain locked, file system busy, database closed); with `CatchFailures` it is skipped and `logOut` sets the signed-out status in a `finally` |
| `Kill`, `Relaunch` | the app is killed between two steps, or opened again later; `Relaunch` is also Retry on `DatabaseGate`'s error |
| `Boot` | `DatabaseGate`: `openDb` and `runMigrations` (the rebuild after a failed migration included); with `GateCatches` a throw shows an error with Retry instead of the spinner |
| `Check` | `resumeStoredSession` -> `enterStoredAccount`: either marker finishes the logout; a throw signs out (`dataNotChecked`) |
| `RefusedRefresh` | `onAuthError` -> `endedByServer`: a marker finishes the logout, otherwise the data stays |

With `WipeFirstWhenUnmarked` a logout whose two marker writes both failed clears the tokens at once, then stops the drain, wipes and tells the server last. `MaxMarkFailures` bounds the failed marker writes, `MaxFailures` the failed steps (a failed start counts as one), `MaxCrashes` the kills. `FairSpec` adds weak fairness on every step but `AskLogout`, `Fail` and `Kill`, for `MarkerFinishes`.

| Config | Durable | CatchFailures | GateCatches | KeyMarker | WipeFirstWhenUnmarked | NoticeFromMarker | MaxCrashes | MaxFailures | MaxMarkFailures | Kind | Expected |
|---|---|---|---|---|---|---|---|---|---|---|---|
| MobileLogout | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | 2 | 1 | 1 | current code | ok |
| MobileLogoutCrashes | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | 3 | 2 | 1 | current code, more kills and failures | ok |
| MobileLogoutNoMarker | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | 2 | 1 | 2 | current code, both marker writes fail (NeverStuck, HonestNotice, MarkerFinishes) | ok |
| MobileLogoutNoMarkerLeft | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | 2 | 1 | 2 | current code, known limit | LoggedOutMeansWiped |
| MobileLogoutNotDurable | FALSE | FALSE | FALSE | FALSE | FALSE | FALSE | 2 | 0 | 0 | mutation (the first version of this fix) | LoggedOutMeansWiped |
| MobileLogoutThrows | TRUE | FALSE | FALSE | FALSE | FALSE | FALSE | 2 | 1 | 0 | mutation (the second version of this fix) | NeverStuck |
| MobileLogoutMarkFails | TRUE | TRUE | FALSE | FALSE | FALSE | FALSE | 2 | 0 | 1 | mutation (the third version: a failed marker write is ignored) | LoggedOutMeansWiped |
| MobileLogoutNoticeLies | TRUE | TRUE | FALSE | FALSE | FALSE | FALSE | 2 | 1 | 1 | mutation (the third version: the notice promises a retry without a marker) | HonestNotice |
| MobileLogoutMarkerLost | TRUE | TRUE | TRUE | FALSE | FALSE | FALSE | 1 | 1 | 0 | mutation (the third version: the wipe drops the marker before the re-mark) | MarkerFinishes (liveness) |
| MobileLogoutGateHangs | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | 2 | 1 | 1 | mutation (the third version of `DatabaseGate`: a throwing migration leaves the spinner) | NeverStuck |

Known limit (`MobileLogoutNoMarkerLeft`): when the keychain and the database both refuse the marker and the app is killed before the tokens are cleared (two keychain calls) or before the wipe, nothing on the phone records the logout. The next start then signs in again or keeps the data. Nothing durable is left to write to, so the code only makes that window as short as it can.
