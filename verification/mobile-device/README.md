# mobile-device

TLA+ models of the mobile app's session: the token refresh and the device backup against a logout and a login as another account.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 002f132c5 with the session-end fix (fix/race-session-end) applied.

## ThumbCache

Promise: a thumb_cache row the grid reads always names a file that exists, also after a kill; between prefetches and clears no file is left that no row names; and the cache directory stays within the cap plus the thumbnail being fetched.

| Action | Code |
|---|---|
| `Download`, `Record` | `prefetchThumb` (`sync/thumb-prefetch.ts`): `downloadAsync` to the photo's path, then `recordThumb`; with `Locked` both inside `withThumbLock` |
| `Select`, `EvictFirst`, `EvictSecond` | `evictForCap` (`sync/thumbs.ts`): with `Fixed` the row (`removeThumb`) before the file; without, the file first |
| `ClearRead`, `ClearRows`, `ClearFiles` | Settings "Clear cache", at any time: `clearThumbCacheFiles` runs `clearThumbRows` (`packages/local-db`, one `DELETE ... RETURNING file_path`) and then deletes those files, inside `withThumbLock` with `Locked`. `ClearRead` exists only for `ClearMode = "split"` (a SELECT, then a separate DELETE); `"rowsOnly"` deletes the rows and no files |
| `KillAndRestart` | the OS kills the app; with `Fixed` the first `prefetchNewThumbs` after a start runs `sweepThumbFiles` (files without a row, rows without a file, compared by file name so an app update that moves the container keeps the cache) before any download |

The model does not choose which row is least recently used: the grid's reads bump `last_used` (`touchThumbs`, at most once an hour per row so the write does not re-run the queries that read it).

| Config | Cap | MaxKills | Fixed | ClearMode | Locked | Kind | Expected |
|---|---|---|---|---|---|---|---|
| ThumbCache | 1 | 1 | TRUE | returning | TRUE | current code | ok |
| ThumbCacheBig | 2 | 2 | TRUE | returning | TRUE | current code, a larger cap and two kills | ok |
| ThumbCacheClearSplit | 1 | 1 | TRUE | split | FALSE | mutation (the first version of this fix: a SELECT, then a DELETE that also takes a row recorded in between) | NoOrphanFileAtRest |
| ThumbCacheClearUnlocked | 1 | 1 | TRUE | returning | FALSE | mutation (no lock: a prefetch downloads while the clear still deletes files) | DiskWithinCap |
| ThumbCacheClearRedownload | 1 | 1 | TRUE | returning | FALSE | mutation (no lock: a prefetch re-downloads a cleared photo to the same path and the clear then deletes its file) | NoDanglingRowAtRest |
| ThumbCacheDangling | 1 | 1 | FALSE | rowsOnly | FALSE | mutation (the code before this fix: a kill between the file and the row) | NoDanglingRowAtRest |
| ThumbCacheReadRace | 1 | 1 | FALSE | rowsOnly | FALSE | mutation (the code before this fix: a read between the file and the row) | NoDanglingRow |
| ThumbCacheDisk | 1 | 1 | FALSE | rowsOnly | FALSE | mutation (the code before this fix: a kill between the download and the row leaks the file) | DiskWithinCap |
| ThumbCacheDiskClear | 1 | 0 | FALSE | rowsOnly | FALSE | mutation (the code before this fix: Clear cache leaves the files) | DiskWithinCap |

`Photos` is `{p1, p2, p3}` and `MaxClears` 1. Last confirmed against the code at 1bb9bdaf8 with fix/race-mobile-thumb-cache applied.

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
| `AskLogout` | `ProfileScreen` -> `stores/auth.ts` `logOut` -> `features/auth/session.ts` `endSession` (reads the refresh token first) -> `sync/account.ts` `leaveAccount`: the keychain marker (`logoutFlag` in `lib/tokenStorage.ts`, which holds the refresh token it marks); the write may be refused |
| `ClearEarly` | with `EndSessionFirst`, `clearTokens` right after it, read back (`tokensGone`) |
| `Mark` | `markLogoutPending` (`app_meta.logout_pending`), which may wait behind the drain in the database queue; the write may be refused |
| `Stop` | `stopSync()` |
| `Tell` | `tellServerLoggedOut`: the blacklist, best effort with a timeout; a failure only shows a message. At a start, with the refresh token the keychain marker holds |
| `Clear`, `Files` | `clearTokens` (read back), `deleteThumbFiles` plus the expo-image caches |
| `Wipe` | `wipeLocalData`; with `KeyMarker` its batch writes `logout_pending` again when an earlier step failed (`keepLogoutPending`) |
| `Settle` | the end of `finishLogout`: nothing left deletes the keychain marker (a failed delete leaves the logout unfinished); something left marks both again and the notice is `dataNotRemoved` (a marker exists) or `dataLeftBehind` (none could be written) |
| `Fail` | a step throws or leaves a token behind (keychain locked, file system busy, database closed); with `CatchFailures` it is skipped and `logOut` sets the signed-out status in a `finally` |
| `Kill`, `Relaunch` | the app is killed between two steps, or opened again later; `Relaunch` is also Retry on `DatabaseGate`'s error |
| `Boot` | `DatabaseGate`: `openDb` and `runMigrations` (the rebuild after a failed migration included); with `GateCatches` a throw shows an error with Retry instead of the spinner |
| `Check` | `resumeStoredSession` -> `enterStoredAccount`: either marker tells the server and finishes the logout; a throw signs out (`dataNotChecked`) |
| `RefusedRefresh` | `onAuthError` -> `endedByServer`: a marker finishes the logout, otherwise the data stays |

With `WipeFirstWhenUnmarked` a logout whose two marker writes both failed stops the drain and wipes before it tells the server. `MaxKeyFailures` bounds the refused keychain writes and deletes, `MaxMarkFailures` the refused database marker writes, `MaxFailures` the failed steps (a failed start counts as one), `MaxCrashes` the kills. `FairSpec` adds weak fairness on every step but `AskLogout`, `Fail` and `Kill`, for `MarkerFinishes`.

| Config | Durable | CatchFailures | GateCatches | KeyMarker | EndSessionFirst | WipeFirstWhenUnmarked | NoticeFromMarker | MaxCrashes | MaxFailures | MaxMarkFailures | MaxKeyFailures | Kind | Expected |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| MobileLogout | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | 2 | 1 | 1 | 0 | current code | ok |
| MobileLogoutCrashes | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | 3 | 2 | 1 | 0 | current code, more kills and failures | ok |
| MobileLogoutNoMarker | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | 2 | 1 | 1 | 1 | current code, the keychain refuses too (NeverStuck, HonestNotice, MarkerFinishes) | ok |
| MobileLogoutNoMarkerLeft | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | 2 | 1 | 1 | 1 | current code, known limit | LoggedOutMeansWiped |
| MobileLogoutNotDurable | FALSE | FALSE | FALSE | FALSE | FALSE | FALSE | FALSE | 2 | 0 | 0 | 0 | mutation (the first version of this fix) | LoggedOutMeansWiped |
| MobileLogoutThrows | TRUE | FALSE | FALSE | FALSE | FALSE | FALSE | FALSE | 2 | 1 | 0 | 0 | mutation (the second version of this fix) | NeverStuck |
| MobileLogoutMarkFails | TRUE | TRUE | FALSE | FALSE | FALSE | FALSE | FALSE | 2 | 0 | 1 | 0 | mutation (the third version: a failed marker write is ignored) | LoggedOutMeansWiped |
| MobileLogoutNoticeLies | TRUE | TRUE | FALSE | FALSE | FALSE | FALSE | FALSE | 2 | 1 | 1 | 0 | mutation (the third version: the notice promises a retry without a marker) | HonestNotice |
| MobileLogoutMarkerLost | TRUE | TRUE | TRUE | FALSE | FALSE | FALSE | FALSE | 1 | 1 | 0 | 0 | mutation (the third version: the wipe drops the marker before the re-mark) | MarkerFinishes (liveness) |
| MobileLogoutGateHangs | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | 2 | 1 | 1 | 0 | mutation (the third version of `DatabaseGate`: a throwing migration leaves the spinner) | NeverStuck |

Known limit (`MobileLogoutNoMarkerLeft`): when the keychain refuses the marker and the app is killed before the next keychain call clears the tokens, the next start signs in again; killed after that but before the database marker or the wipe, it keeps the data until the next sign-in and logout. Nothing durable is left to write to. The model has no time: `EndSessionFirst` matters because it moves the token clear in front of the database marker, whose write can wait seconds behind the drain, so the first window is the gap between two keychain calls rather than that wait. With a working keychain (`MaxKeyFailures` 0) every property holds.
