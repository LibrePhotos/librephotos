# mobile-device

TLA+ models of the mobile app's session (the token refresh and the device backup against a logout and a login as another account) and of the camera-roll backup: the scan, the hash, the upload and the Wi-Fi gate.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 002f132c5 with the session-end fix (fix/race-session-end) applied; CameraRollBackup, UploadItem and GateResume against 159a3d30a with fix/race-mobile-device applied.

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

## CameraRollBackup

Promise: once a scan has run after the last change the mirror is the camera roll, and once every worker is idle the server has the current bytes of every photo. The OS adds (with a creation date older than the newest photo, as AirDrop and restores do), deletes and edits photos; an edit keeps the id and the creation date and bumps modificationTime and the bytes.

| Action | Code |
|---|---|
| `OsAdd`, `OsDelete`, `OsEdit` | the photo library; each one sets `scanDue`, which stands for a diff request: the media-library listener (`registerDeviceMediaListener` in `sync/run.ts` through `createMediaChangeGate`, at most one request every ten minutes and one scan a minute), the start of a session, opening the Backup screen, or a day since the last diff |
| `Scan` | one pass of `syncDeviceMedia` (`sync/device/media-sync.ts`): the fast path after the album watermark, then, in a pass that a request or the daily interval made a diff pass, `fullDiff` on every album (with `FullDiffAlways`; without it only when the album count differs), then `sweepOrphanAssets`. A pass spans several `device_scan` chunks; the pass and each album's last creation time read are stored in `app_meta` (`media_scan_pass`) and the photos read in `local_album_asset.seen_round`, so a round cut short by the budget or a kill resumes from there (`ScanResume` models the chunks) |
| `Hash` | `runHashPass` with `storeAssetHash` or `deferAssetHash` (`packages/local-db`); with `ReenqueueOnChange` the same batch puts a row in `RependStates` back to `pending` when the asset's hash had been cleared, the asset is selected for backup and not excluded, and the mirror has no photo with the new hash (an iCloud-only asset is re-pended when it is deferred) |
| `Enqueue` | `enqueueBackups`: only an asset with no `upload_queue` row and whose hash the mirror (`remote_photo`) lacks |
| `Pull` | the photos delta: the mirror catches up with the server |
| `Check`, `Send` | `processItem` (`sync/upload/worker.ts`): `exists` with the stored hash, then the transport checksums and sends the bytes on disk now |

The existence check uses the stored hash: a photo edited after it was hashed and before the scan saw the edit is skipped as already on the server, and the next diff, which clears its hash, puts it back to `pending`. `ServerHasA1` puts a1 on the server and not in the mirror, so `skipped_exists` is reachable.

| Config | MaxVer | MaxOs | ServerHasA1 | FullDiffAlways | ReenqueueOnChange | RependSkipped | Kind | Expected |
|---|---|---|---|---|---|---|---|---|
| CameraRollBackup | 1 | 2 | TRUE | TRUE | TRUE | TRUE | current code | ok |
| CameraRollBackupBig | 2 | 3 | TRUE | TRUE | TRUE | TRUE | current code, more edits and changes | ok |
| CameraRollBackupCountDiff | 1 | 2 | FALSE | FALSE | FALSE | TRUE | mutation (the code before this fix) | MirrorIsLibrary |
| CameraRollBackupCountDiffNoEdits | 0 | 2 | FALSE | FALSE | FALSE | TRUE | mutation (the code before this fix, no edits: a delete plus an older add) | MirrorIsLibrary |
| CameraRollBackupCountDiffUpload | 1 | 2 | FALSE | FALSE | FALSE | TRUE | mutation (the code before this fix, upload promise only) | BackedUpLatest |
| CameraRollBackupNoDiff | 1 | 2 | TRUE | FALSE | TRUE | TRUE | mutation (count-only diff) | MirrorIsLibrary |
| CameraRollBackupNoReenqueue | 1 | 2 | TRUE | TRUE | FALSE | TRUE | mutation (a done row blocks the edit) | BackedUpLatest |
| CameraRollBackupRependDoneOnly | 1 | 2 | TRUE | TRUE | TRUE | FALSE | mutation (only done rows are re-pended, a skipped_exists row blocks the edit) | BackedUpLatest |

## ScanResume

Promise: a diff round never unlinks a photo that is still in the album; it ends with the album as the provider has it (except a photo deleted after the round read it, which the next round unlinks); and it always ends, so `device_scan` stops re-enqueueing itself. `CameraRollBackup` treats a scan pass as one step; this model splits one album's round into budgeted chunks, with three photos that share a creation time, two without one (0), an OS delete and a kill.

| Action | Code |
|---|---|
| `Chunk` | one `device_scan` job's share of `fullDiff` (`sync/device/media-sync.ts`). With `UseCursor` it resumes from the provider cursor stored with the round in `app_meta` (`media_scan_pass`), an offset into the album as on Android; with `StaleCheck` only while the album still has the count it had (`totalCount`), otherwise from `createdAfter = last - 1`. On iOS the cursor is a photo's id and `getAssetsAsync` rejects once that photo was deleted; `RejectFallback` treats that as a stale cursor |
| `Chunk`, `Mode = "seen"` | each photo read is marked in `local_album_asset.seen_round` (migration `0007_album_asset_seen_round`); a marked photo is skipped and not charged to the budget, at most `FreeCap` of them per chunk (`FREE_READS_PER_BUDGET` times the budget); when the read reaches the end, `albumMembersNotSeen` is unlinked |
| `Chunk`, `Mode = "window"` | the code before the seen marks: every read counts, each page unlinks the members created in `[last, high)` that it did not list, and the ids read at `last` are carried over |
| `Kill` | the app is killed between chunks; `"seenInMemory"` loses the marks |
| `OsDelete` | a photo is deleted during the round |

Left out: a photo whose creation date the user moves earlier during a round is unlinked and linked again by the next round; an add plus a delete before the cursor between two chunks keeps the count, so the cursor is trusted and can skip a photo, which that round then unlinks and the next one links again.

| Config | Budget | FreeCap | Mode | UseCursor | StaleCheck | Kind | Expected |
|---|---|---|---|---|---|---|---|
| ScanResume | 2 | 8 | seen | TRUE | TRUE | current code | ok |
| ScanResumeBudgetOne | 1 | 4 | seen | TRUE | TRUE | current code, one photo per chunk | ok |
| ScanResumeCapped | 1 | 1 | seen | TRUE | TRUE | current code, one skipped photo per chunk | ok |
| ScanResumeCapNoCursor | 1 | 1 | seen | FALSE | TRUE | mutation (the cap without the cursor: the undated photos already read use up every chunk) | PassCompletes (liveness) |
| ScanResumeNoStaleCheck | 1 | 4 | seen | TRUE | FALSE | mutation (a cursor trusted after a delete before it skips a photo) | NoUnlinkPresent |
| ScanResumeCursorRejected | 2 | 8 | seen | TRUE | TRUE | mutation (`RejectFallback` FALSE: the stored cursor names a deleted photo and every retry is rejected) | PassCompletes (liveness) |
| ScanResumeWindow | 2 | 8 | window | FALSE | TRUE | mutation (the code before the seen marks: three photos at one time and a budget of two re-read forever) | PassCompletes (liveness) |
| ScanResumeSeenInMemory | 2 | 8 | seenInMemory | TRUE | TRUE | mutation (the marks do not survive a kill) | NoUnlinkPresent |

`GroupTime` is 1, `MaxKills` and `MaxDeletes` are 1, and `RejectFallback` is TRUE except in `ScanResumeCursorRejected`.

## UploadItem

Promise: no transfer starts on cellular while the user asked for Wi-Fi only, a transfer broken by the move off Wi-Fi never counts against the attempt cap, each photo becomes at most one server photo across kills and retries, and a job that ended left its row settled.

| Action | Code |
|---|---|
| `Flip` | the phone moves between Wi-Fi and cellular; without `SplitAbort` a move that closes the gate during the transfer also cancels it, in the same step |
| `Abort` | with `SplitAbort`, later: `gate.watch` (`expo-probe.ts` `onChange`) reads the gate, finds it closed and cancels the task (`expo-transport.ts` `cancelAsync`); the row goes back to `pending` |
| `Claim`, `Restart` | the job queue, `runBootReclaim` |
| `Gate` | `gate.check()` in the `uploadAsset` seam (`sync/run.ts`) and in `runUploadItem` |
| `Check` | `GET /api/exists/{hash}` |
| `Start` | with `GateAtStart` the gate is read again right before the transfer (`processItem`): closed, the row goes back to `pending`; open, the upload task starts |
| `Finish` | `/api/upload/complete/`, which can commit and still look failed |
| `Fail` | a call fails; with `RecheckOnError` a transfer that fails while the gate is closed goes back to `pending` without an attempt (the catch in `processItem` reads the gate) |
| `Kill` | the OS kills the app at any await |

| Config | MaxFlips | GateAtStart | ExistsCheck | SplitAbort | RecheckOnError | Kind | Expected |
|---|---|---|---|---|---|---|---|
| UploadItem | 2 | TRUE | TRUE | TRUE | TRUE | current code | ok |
| UploadItemBig | 3 | TRUE | TRUE | TRUE | TRUE | current code, one more network change | ok |
| UploadItemCrash | 2 | TRUE | TRUE | TRUE | TRUE | current code, crash properties only | ok |
| UploadItemAtomicCancel | 2 | TRUE | TRUE | FALSE | TRUE | the cancel as one step with the move, adds WifiOnlyHonoured | ok |
| UploadItemSplitBytes | 2 | TRUE | TRUE | TRUE | TRUE | current code, known limit | WifiOnlyHonoured |
| UploadItemNoRecheck | 2 | TRUE | TRUE | TRUE | FALSE | mutation (the first version of this fix: the transfer's network error races the listener) | NoAttemptBurnedByGate |
| UploadItemGateOnce | 2 | FALSE | TRUE | TRUE | TRUE | mutation (the code before this fix: the gate is read once) | NoStartOnCellular |
| UploadItemCrashBrokenNoExists | 2 | TRUE | FALSE | TRUE | TRUE | mutation (no existence check) | AtMostOnce |

`MaxKills` and `MaxFails` are 2. Known limit (`UploadItemSplitBytes`): between the move off Wi-Fi and the listener's cancel the transfer goes on, so some bytes can cross cellular. On iOS the upload runs in a background URLSession, which keeps sending while the app is suspended and its JavaScript cannot cancel it; expo-file-system has no option to forbid cellular for that session.

## GateResume

Promise (liveness): once the phone stays on Wi-Fi, a photo waiting for Wi-Fi is uploaded while the app is open, and every reported change to the photo library is diffed eventually; (invariant) the wake that brings uploads back never scans the camera roll.

| Action | Code |
|---|---|
| `Flip` | the phone moves between cellular and Wi-Fi; with `TriggerOnGateChange` the network listener fires on it (the code fires only on offline to online) |
| `RunJob` | an `upload_asset` job: gated (re-enqueued with `notBefore = now + GATE_RETRY_MS`) or the upload |
| `EndDrain` | the worker stops when no job is eligible now |
| `Tick` | `GATE_RETRY_MS` passes; with `ArmTimer` the wake (`sync/drain-wake.ts`, armed by every run in `sync/run.ts` at `nextJobDueAt`) starts `syncDueJobs`, which enqueues nothing; with `WakeFullSync` it starts a full sync, which scans |
| `Change` | the media-library listener (`createMediaChangeGate` in `sync/media-change.ts`): outside the ten minutes after the last diff it asks for one; inside them, with `TrailingDiff`, it arms one trailing diff for the end of the window, and without, the request is dropped |
| `Diff`, `WindowEnds` | `requestMediaDiff` plus a backup scan; `MEDIA_CHANGE_MIN_DIFF_GAP_MS` passes and an armed trailing diff fires |

| Config | TriggerOnGateChange | ArmTimer | WakeFullSync | TrailingDiff | MaxFlips | MaxChanges | Kind | Expected |
|---|---|---|---|---|---|---|---|---|
| GateResume | FALSE | TRUE | FALSE | TRUE | 2 | 2 | current code | ok |
| GateResumeBig | FALSE | TRUE | FALSE | TRUE | 3 | 3 | current code, more changes | ok |
| GateResumeNoWake | FALSE | FALSE | FALSE | TRUE | 2 | 2 | mutation (the code before this fix) | UploadsOnceOnWifi (liveness) |
| GateResumeTriggerOnly | TRUE | FALSE | FALSE | TRUE | 2 | 2 | mutation (a network trigger without the wake) | UploadsOnceOnWifi (liveness) |
| GateResumeWakeFullSync | FALSE | TRUE | TRUE | TRUE | 2 | 2 | mutation (the wake ran a full sync every minute while uploads waited for Wi-Fi) | NoScanWithoutChange |
| GateResumeDropDiff | FALSE | TRUE | FALSE | FALSE | 2 | 2 | mutation (the change gate drops a request inside the window) | EveryChangeDiffed (liveness) |
