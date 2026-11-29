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

A refusal is a 400, 401 or 403 from the refresh endpoint. A refresh that keeps failing for another reason ends the session once it has failed for longer than the refresh token had left; the model does not count time.

## MobileLogout

Promise: once the user asked to log out, the app comes to rest only signed out, with no tokens, no local data and no cached files, whether the server could be told or not and wherever the app was killed. `MobileSession` treats the logout as one step; this model splits it.

| Action | Code |
|---|---|
| `AskLogout` | `ProfileScreen` -> `stores/auth.ts` `logOut` -> `sync/account.ts` `leaveAccount`: `markLogoutPending` (`app_meta.logout_pending`) |
| `Stop` | `stopSync()` |
| `Tell` | `features/auth/session.ts` `tellServerLoggedOut`: the blacklist, best effort with a timeout; a failure only shows a message |
| `Clear`, `Files`, `Wipe` | `clearTokens`, `deleteThumbFiles` plus the expo-image caches, `wipeLocalData` (which drops the marker) |
| `Kill` | the app is killed between two steps |
| `Boot` | the next start: `DatabaseGate` and the background task -> `enterStoredAccount`; a pending marker finishes the logout |
| `RefusedRefresh` | `onAuthError` -> `endedByServer`: a pending marker finishes the logout, otherwise the data stays |

| Config | Durable | MaxCrashes | Kind | Expected |
|---|---|---|---|---|
| MobileLogout | TRUE | 2 | current code | ok |
| MobileLogoutCrashes | TRUE | 4 | current code, more kills | ok |
| MobileLogoutNotDurable | FALSE | 2 | mutation (the first version of this fix) | LoggedOutMeansWiped |
