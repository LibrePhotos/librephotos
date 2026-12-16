# mobile-device

TLA+ models of the mobile app's session (the token refresh and the device backup against a logout and a login as another account, and the stored server address) and of the camera-roll backup: the scan, the hash, the upload and the Wi-Fi gate.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 002f132c5 with the session-end fix (fix/race-session-end) applied; CameraRollBackup, ScanResume, DeletedOnServer, UploadItem and GateResume against 2b0bc57f1 with fix/race-mobile-device applied; ServerAddress against 93ceba4b95 with feat/mobile-account-library applied (the login form starts with the stored address and has a show-password switch; neither writes anything, so `Submit` is unchanged). ScanResume, DeletedOnServer and BackupSetup against b910fd554 with fix/mobile-backup-completeness applied. ChunkedUpload against 99ec36825 with fix/mobile-upload-chunks applied. ServerAddress, SsoSignIn, BackupSetup and ScanResume against d2bc624b23 with design/mobile-polish-2026-12 applied: the login form gained a Forgot password panel that only asks the typed address to email a reset link and writes nothing, so `Submit` is unchanged; the Backup tab's Allow access button asks the phone for photo access and then starts a backup run, whose scan is `List`; and `sync/device/expo-media-provider.ts` asks for photo and video access only (no audio), which changes what the phone is asked, not a step of the models. ServerAddress, SsoSignIn, BackupSetup and ScanResume again against dcf723fd84 with design/mobile-polish-2026-12 applied: a failed sign-in now names wrong credentials, a non-LibrePhotos answer or an unreachable server (`signInError` only maps the error `Submit` already received), and the form scrolls above the keyboard; the Backup tab hides Back up now and Retry failed while photo access is missing and the queue while it is empty, which changes what is shown, not when a run starts or what it writes. CameraRollBackup, DeletedOnServer, ScanResume and BackupSetup against dff7b5e772 with fix/mobile-backup-original-bytes applied: `Send` now stores the hash of the bytes it sent, and the scan reads the location access apart from the photo access and asks for it once (a refusal or a phone that cannot ask now leaves the access as it was), which changes what is written to `app_meta`, not a step of `List`. DeletedOnServer and UploadItem against 709fd2e633 with fix/mobile-backup-followups applied (#3253: a photo the server had first stays deleted; an upload that fails while the app cannot read every photo waits instead of failing).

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

## ServerAddress

Promises:

- `TokensWithTheirServer`: stored tokens always lie next to the address of the server that gave them.
- `PassKnowsServer`: a background pass never sends without an address.
- `TokensStayHome`: no login and no background pass takes one server's tokens to another.
- `AppAsksOwner`: the address the app holds in memory is always the one of the stored tokens, so any other request it sends at any moment goes to their server too.
- `StartSettles` (liveness): an app that stays open ends on the photos or on the login screen.

| Action | Code |
|---|---|
| `Launch`, `Open`, `Kill` | the OS runs `sync/background/tasks.ts` in a process without a screen; a tap opens it |
| `BootRead`, `BootDone` | `features/auth/useSessionBootstrap.ts` and `bootstrap` in `stores/auth.ts`; the keychain refuses while the phone is locked |
| `Submit`, `Refused` | `LoginScreen`, whose server field starts with the address the app holds (`serverUrl`), sends the credentials to the typed address through `signInClient` (`lib/apiClient.ts`), which has no tokens; the shared transport (`packages/api-client/src/transport/client.ts`, `needsNoSession`) sends none with a login either. `Refused` is also a keychain write that fails during the steps below |
| `Forget`, `Move`, `Accepted` | `onLoggedIn` and `startSession`: `setTokens` (`lib/tokenStorage.ts`) deletes the old tokens, `moveToServer` stores the address and moves the app to it, then the new tokens are stored. `Kill` can fall between any two |
| `Written` | mutation: the address written on its own when the form is sent |
| `SignOut`, `CheckFails` | a logout (modelled in MobileLogout); `DatabaseGate` signs out on the phone and the tokens stay stored |
| `PassRead`, `PassRun` | `runBackgroundPass`: `hydrateServerUrl`, then the requests |

| Config | Differs from the code | Kind | Expected |
|---|---|---|---|
| ServerAddress | | current code | ok |
| ServerAddressStoredApart | `StoreWithTokens`, `ForgetFirst`, `MoveOnAccept` and `BareLogin` = `FALSE` | mutation: before 1.8.0 | TokensWithTheirServer |
| ServerAddressAddressFirst | `ForgetFirst = FALSE` | mutation: the address is stored while the old tokens are still there | TokensWithTheirServer |
| ServerAddressKilledBetween | `ForgetFirst = FALSE` | the same mutation, for what a kill at that moment leads to | TokensStayHome |
| ServerAddressLoginTakesTokens | `BareLogin = FALSE` | mutation: the login request carries the stored token (before 1.8.0) | TokensStayHome |
| ServerAddressMovesOnSubmit | `MoveOnAccept = FALSE` | mutation: the app uses the typed address before its server accepted (before 1.8.0) | AppAsksOwner |
| ServerAddressPassMute | `PassHydrates = FALSE`, `PassChecksServer = FALSE` | mutation: before 1.8.0 | PassKnowsServer |
| ServerAddressLateRead | `KeepMemory = FALSE` | mutation: a late read replaces the address in use | AppAsksOwner |
| ServerAddressPassElsewhere | `PassChecksServer = FALSE`, `MoveOnAccept = FALSE` | mutation | TokensStayHome |
| ServerAddressNoRetry | `RetryStart = FALSE` | mutation: before 1.8.0 | StartSettles (liveness) |

Every keychain write of a sign-in is its own step. A kill or a refused write between them leaves an address without tokens, which is signed out; never one server's tokens next to another's address. The model treats the pass's check of the address and its requests as one step: a request takes the token and then, without waiting for anything, the address.

The model starts a pass whenever it likes and lets it finish. On Android that rests on two things no model checks: `apps/mobile/index.js` defines the task in a process without a screen (`sync/background/entry.test.ts`), and the pauses of a run don't wait for timers, which don't fire there (`sync/pause.ts`, `sync/__tests__/pause.test.ts`).

### Stores without a model

These can't go wrong in the ways the models look for:

- **Preferences** (`stores/settings.ts`: theme, language, cache cap, album sort) are read synchronously before the first frame, always written as a whole from memory, and each field is checked on its own when read. They belong to the phone, not to an account.
- **Grid density, backup and reminder settings** are one key or one row each, written whole.
- **The timeline filter** lives in memory. It survived a switch of accounts until 1.8.0; now `ForgetSignedOutUser` resets it with the query caches. One reset at one place, covered by a test.
- **Online actions** (make public, share, rotate, date, location, delete for good, people and album sharing) write nothing on the phone before the server agreed, and then start a sync. All but rotate set a value instead of changing it, so a second tap sends the same request again. Rotate sends a turn of 90 degrees, so a second tap after an answer that got lost turns the photo twice; a turn that can be repeated safely needs a change to the server's `photosedit/rotate/`. Deleting for good a photo whose trashing still waits in the outbox is refused by the server, and the app says so.

## CameraRollBackup

Promise: once a scan has run after the last change the mirror is the camera roll, and once every worker is idle the server has the current bytes of every photo. The OS adds (with a creation date older than the newest photo, as AirDrop and restores do), deletes and edits photos; an edit keeps the id and the creation date and bumps modificationTime and the bytes.

| Action | Code |
|---|---|
| `OsAdd`, `OsDelete`, `OsEdit` | the photo library; each one sets `scanDue`, which stands for a diff request: the media-library listener (`registerDeviceMediaListener` in `sync/run.ts` through `createMediaChangeGate`, at most one request every ten minutes and one scan a minute), the start of a session, opening the Backup screen, or a day since the last diff |
| `Scan` | one pass of `syncDeviceMedia` (`sync/device/media-sync.ts`) as one step: the fast path after the album watermark, then, in a pass that a request or the daily interval made a diff pass, the diff of every album (with `FullDiffAlways`; without it only when the album count differs), then `sweepOrphanAssets`. `ScanResume` models the pass page by page |
| `Hash` | `runHashPass` with `storeAssetHash` or `deferAssetHash` (`packages/local-db`); with `ReenqueueOnChange` the same batch removes a row in `RependStates` (`forgetBackupOfOldBytes`) when the asset's hash had been cleared and the mirror has no photo with the new hash, so `Enqueue` queues the edit, now or when its album is selected again |
| `Enqueue` | `enqueueBackups`: only an asset with no `upload_queue` row and whose hash the mirror (`remote_photo`) lacks |
| `Pull` | the photos delta: the mirror catches up with the server |
| `Check`, `Send` | `processItem` (`sync/upload/worker.ts`): `exists` with the stored hash, then the transport checksums and sends the bytes on disk now; when they are not the bytes that were hashed, their md5 becomes the stored hash (`storeHash`) |

On Android the bytes the app reads change without an edit when the location access changes: without it Android blanks the GPS location of every photo the app reads (`sync/device/expo-media-provider.ts` reads the access apart from the photo access, so the backup goes on without the location). That is not an `OsEdit`: the modification time stays, nothing hashed is hashed again, and a photo sent without its location stays as it is. A photo hashed before the change and sent after it is `Send` of a newer version, whose hash becomes the stored one.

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

Promise: a photo in an album the user excluded is never uploaded, and neither is one that is no longer selected; a link goes only when the photo has left the album; every diff round ends, whatever happens to the album meanwhile; once nothing is left to look at, the links are the library; and the photos of an excluded album that is gone from the phone are backed up when an album the user backs up holds them. `CameraRollBackup` treats a scan pass as one step; this model goes page by page through the library and a user album ("priv"), with the queue and the upload worker running between the pages.

| Action | Code |
|---|---|
| `Delete`, `Add`, `MoveIn`, `MoveOut`, `Flicker` | the photo library, between any two pages, also of one job: a delete, a new photo at the end or with an old date, a photo moved into or out of the user album, and (with `Churn`) one that comes and goes without end |
| `StartPass`, `NextAlbum` | `loadScanPass`; an album's round done. After the last album of a full pass (with `UnlinkVanished`) `unlinkVanishedAlbums` (`sync/device/media-sync.ts`) drops the links of an album that is not in the phone's album list any more and that the phone says is gone (`albumGone` in `sync/device/expo-media-provider.ts`); the album row and its choice stay |
| `Vanish`, `Return` | the user album disappears from the phone (deleted, or its photos moved elsewhere) and comes back with the same id |
| `LookupFails` | `albumGone` throws: the links stay and the next full pass asks again (`MaxLookupFails`) |
| `Read` | one page of `readAlbum` (`sync/device/media-sync.ts`): links the photos, marks them in `local_album_asset.seen_round` (migration `0007_device_backup_marks`) and stores the cursor, so a job boundary or a kill changes nothing. `CursorKind` "offset" is Android, a position in the album as it is now; "id" is iOS, rejected when that photo was deleted (`RejectFallback` starts over and skips the marked photos) |
| `Settle` | `confirmMissing`: a linked photo the round did not read. With `Confirm` the provider is asked where it is (`locate` in `sync/device/expo-media-provider.ts`); only a photo that left the album is unlinked, and an answer that does not come keeps the link. `Silent` photos are never answered for, until `Wake`, which need not come |
| `Enqueue` | `enqueueBackups`, from the links |
| `Take`, `Start` | `processItem` (`sync/upload/worker.ts`): `DbCheck` is `isUploadSelected` and, at the start, `beginSelectedUpload`; `AskProvider` is `createExcludedAlbumCheck` (`sync/upload/selection.ts`), which asks whether an excluded album holds the photo now and links it if so; `CheckAtStart` repeats both right before the transfer. A refused photo leaves the queue (`withdrawUnselectedUpload`) and `Enqueue` takes it again once it is selected. When the phone does not answer, the photo is held (`holdUploadForAlbum`): its row waits 15 minutes, no attempt is used up, and the Backup tab says how many photos wait and why |
| `Toggle` | the Backup tab: the library selected or not, the user album excluded or not |

The liveness promise with a phone that never answers for some photos (`ScanResumeSilent`): every other selected photo is still uploaded; a photo without an answer is never uploaded while an album is excluded, and is uploaded once the phone answers or nothing is excluded any more. Its links stay as they were, so `IdleIsExact` leaves it out.

Left out: hashing; the fast path, which links and marks like `Read`; and a photo moved into an excluded album, or an album excluded, after the last check and before or during the transfer.

| Config | What differs | Kind | Expected |
|---|---|---|---|
| ScanResume | `PageSize` 2, offsets, `MaxChanges` 2, `MaxToggles` 1 | current code | ok |
| ScanResumeIds | one photo per page, ids (iOS) | current code | ok |
| ScanResumeChurn | `Churn`: a photo comes and goes without end | current code | ok |
| ScanResumeConfirmOnly | `AskProvider` FALSE, photos only deleted or moved out, one per page | control: without photos entering the album the confirmation alone keeps the promise | ok |
| ScanResumeSilent | `Silent` {a, b}, `MaxChanges` 1 | current code, a phone that may never answer for two photos | ok |
| ScanResumeNoConfirmLeaks | as ScanResumeConfirmOnly with `Confirm` FALSE | mutation (the code before: a delete moves the next photo past the cursor, the round unlinks it from the excluded album and it is uploaded) | NeverUploadsExcluded |
| ScanResumeNoConfirm | `Confirm` FALSE | mutation (unlinks on absence) | UnlinksOnlyWhatLeft |
| ScanResumeNoProviderCheck | `AskProvider` FALSE | mutation (a photo new in the excluded album is linked to the library first, queued and uploaded before that album is read) | NeverUploadsExcluded |
| ScanResumeNoDbCheck | `DbCheck` FALSE | mutation (a queued photo is uploaded after its album was deselected) | NeverUploadsUnselected |
| ScanResumeNoCheckAtStart | `CheckAtStart` FALSE | mutation (deselected while the server is asked whether it has the photo) | NeverUploadsUnselected |
| ScanResumeHoldBurns | `Silent` {a, b}, `HoldBurns` | mutation (the code before: an unanswered question counted as a failed upload, so the photo is given up and stays so once the phone answers) | HeldIsBackedUp (liveness) |
| ScanResumeCountRestart | `CountRestart` and `Churn` | mutation (the code before: a resumed read starts over when the album's size changed) | RoundEnds (liveness) |
| ScanResumeCursorRejected | ids, `RejectFallback` FALSE | mutation (the stored cursor names a deleted photo and every retry is rejected) | RoundEnds (liveness) |
| ScanResumeVanish | `Vanishes`, `MaxLookupFails` 1, `MaxToggles` 0 | current code, the excluded album disappears and may come back | ok |
| ScanResumeVanishKeepsLinks | as ScanResumeVanish with `UnlinkVanished` FALSE | mutation (the code before: the links of a vanished album stay, so its photos stay excluded for good) | IdleIsExact |
| ScanResumeVanishNotBackedUp | as ScanResumeVanishKeepsLinks, checks `FollowsAlbumsNow` | mutation, the same, against the liveness promise | liveness |

The other configs set `Vanishes` FALSE, `UnlinkVanished` TRUE and `MaxLookupFails` 0.

## DeletedOnServer

Promise: a photo deleted on the server, whether the phone uploaded it or found it there, comes back only if it was edited on the phone or shared to LibrePhotos since, not because its modification date changed, its album was deselected and selected again, or its original had to be fetched from iCloud to look at it; the latest edit of a selected photo reaches the server, also of a video; and after the server lost its database the photos it lacks are sent again.

| Action | Code |
|---|---|
| `Touch`, `Edit` | the phone changes only the modification date, or the photo |
| `Scan`, `Hash`, `Defer` | the diff clears the hash; `storeAssetHash` and `deferAssetHash` (`packages/local-db`). `runHashPass` (`sync/device/hasher.ts`) defers a video to the upload (`hash_state` "on_upload"), which hashes it like an iCloud photo (`DefersVideos`; `Video` makes the photo a video) |
| `Reinstall`, `Integrity` | the server comes back with a new, empty database; the `integrity_check` job (`sync/jobs/handlers.ts`) reads `database_id` from `/api/sync/counts/` and, when it changed (`Recheck`), `adoptServerInstance` forgets the done rows and the uploaded hashes and queues a hash pass |
| `Toggle`, `Enqueue` | the Backup tab (`withdrawUnselectedUploads`); `enqueueBackups` |
| `Send` | `processItem` (`sync/upload/worker.ts`): settles the row without an upload when the hash is the one that was uploaded (`settleUnchangedUpload`), skips what the server has, uploads the rest; `rememberUploadedHash` stores the hash in `local_asset.uploaded_hash`, which outlives the queue row, and the hash of what it sent becomes the stored hash |
| `Share` | `enqueueSharedUploads` (`sync/upload/shared.ts`) after the photo was deleted on the server; it clears `uploaded_hash` (`ShareForgets`) |
| `DeleteThere`, `Pull` | the user deletes the photo on the server; the mirror catches up. With `RemembersServer`, a photo row the mirror gains (`upsertRemotePhotosSql` in `packages/local-db/src/writers.ts`) or loses to a tombstone (`rememberDeletedServerCopiesSql` in `applyPhotosPage`, `sync/remote/applier.ts`) stores its hash as `uploaded_hash` of the phone's photo with that hash (`rememberServerCopiesSql`), so a queued one settles without an upload. A row a new server lacks is swept, not tombstoned, and marks nothing |

`ServerFirst` starts with the photo on the server before the phone backs it up, so the phone finds it in the mirror and never queues it (#3253). `linked` holds the hashes the phone could tie to the server: it sent them, found them there, or hashed the photo while the mirror held them; a photo the server deletes before that is new to the phone, and `StaysDeleted` counts only linked hashes.

| Config | Remember | ShareForgets | ICloud | Kind | Expected |
|---|---|---|---|---|---|
| DeletedOnServer | TRUE | TRUE | FALSE | current code | ok |
| DeletedOnServerICloud | TRUE | TRUE | TRUE | current code, the original is only in iCloud | ok |
| DeletedOnServerForgets | FALSE | TRUE | FALSE | mutation (the code before: only the queue row and the mirror say what was backed up) | StaysDeleted |
| DeletedOnServerShareKept | TRUE | FALSE | FALSE | mutation: sharing keeps the uploaded hash, so the shared photo counts as unchanged and is not sent | EditsAreBackedUp (liveness) |
| DeletedOnServerForgetsICloud | FALSE | TRUE | TRUE | mutation, the original is only in iCloud | StaysDeleted |
| DeletedOnServerVideo | TRUE | TRUE | FALSE | current code, `Video` | ok |
| DeletedOnServerVideoSkipped | TRUE | TRUE | FALSE | mutation (the code before: `Video`, `DefersVideos` FALSE, the hash pass skips videos and nothing else hashes them) | EditsAreBackedUp (liveness) |
| DeletedOnServerReinstall | TRUE | TRUE | FALSE | current code, `MaxReinstalls` 1, checks `EditsAreBackedUp` | ok |
| DeletedOnServerReinstallKept | TRUE | TRUE | FALSE | mutation (the code before: `MaxReinstalls` 1, `Recheck` FALSE, the done rows stay) | EditsAreBackedUp (liveness) |
| DeletedOnServerReinstallLimit | TRUE | TRUE | FALSE | current code, known limit: `MaxReinstalls` 1; a photo deleted on the new server before the app's first count check is sent again by that check | StaysDeleted |
| DeletedOnServerKnown | TRUE | TRUE | FALSE | current code, `ServerFirst`, `MaxTouches` 0 | ok |
| DeletedOnServerKnownICloud | TRUE | TRUE | TRUE | current code, `ServerFirst`, `MaxTouches` 0, the original is only in iCloud | ok |
| DeletedOnServerKnownForgets | TRUE | TRUE | FALSE | mutation (the code before #3253: `ServerFirst`, `RemembersServer` FALSE, `MaxTouches` 0) | StaysDeleted |
| DeletedOnServerKnownTouched | TRUE | TRUE | FALSE | current code, known limit: `ServerFirst`, `MaxTouches` 2; the server's copy reaches the mirror while the phone hashes the photo again after a date change, and the server deletes it before the tombstone reaches the phone | StaysDeleted |

`MaxVer` and `MaxToggles` are 2, `MaxTouches` 2 unless stated. The other configs set `Video` FALSE, `DefersVideos` TRUE, `Recheck` TRUE, `MaxReinstalls` 0, `ServerFirst` FALSE and `RemembersServer` TRUE.

## BackupSetup

Promise: setting the backup up on the Backup tab (`features/backup/BackupScreen.tsx`) never sends a photo of the album the user excludes, sends nothing before the user turned the backup on, and then backs up the library. The user taps in any order, but only albums the tab lists.

| Action | Code |
|---|---|
| `List` | the scan reaches the user album and gives it a row. With `ListEarly`, `listAlbums` (`sync/device/media-sync.ts`) gives every album its row when a pass starts, before any photo is read. The Allow access button (`onAllowAccess`) only starts such a scan, once the phone grants access |
| `Choose` | a tap on an album's choice (`onChooseAlbum`): `setAlbumBackupSelection` sets the choice tapped. With `Cycle` a tap moves Off, Backed up, Excluded as before; with `AutoEnable` choosing Backed up turned the backup on |
| `Enable` | the backup switch (`onToggleEnabled`), once All photos is backed up and every listed album has the user's choice. The dialog before backing up every album (now shown whenever All photos is backed up and nothing is excluded) can only point at listed albums, so the model lets the user confirm it |
| `Upload` | the uploader, whenever the backup is on and the choices allow the photo (`enqueueBackups`, `processItem`, `createExcludedAlbumCheck`) |

`AlreadyOn` starts with the backup on, and the user excludes the user album before backing up All photos. Left out: the five-second wait before the screen starts a run, which only makes the window smaller; with the backup on, backing up All photos before excluding an album sends its photos, which the guide warns about.

| Config | Cycle | AutoEnable | AlreadyOn | ListEarly | Kind | Expected |
|---|---|---|---|---|---|---|
| BackupSetup | FALSE | FALSE | FALSE | TRUE | current code | ok |
| BackupSetupOn | FALSE | FALSE | TRUE | TRUE | current code | ok |
| BackupSetupListLate | FALSE | FALSE | FALSE | FALSE | mutation (the code before: an album is listed only when the scan reaches it, so the user turns the backup on before the album to exclude is listed) | NeverUploadsExcluded |
| BackupSetupCycle | TRUE | TRUE | FALSE | TRUE | mutation (the code before: excluding takes two taps through Backed up, which turns the backup on) | NeverUploadsExcluded |
| BackupSetupAutoEnable | FALSE | TRUE | FALSE | TRUE | mutation (choosing Backed up turns the backup on) | NothingWhileChoosing |
| BackupSetupOnCycle | TRUE | FALSE | TRUE | TRUE | mutation (the backup is on and excluding passes through Backed up) | NeverUploadsExcluded |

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
| `Fail` | a call fails; with `RecheckOnError` a transfer that fails while the gate is closed goes back to `pending` without an attempt (the catch in `processItem` reads the gate); with `HoldsOnLostAccess` a failure (also a completion whose answer was lost) while the app cannot read every photo holds the row: `failItem` reads the photo access (`mediaAccess` in the `uploadAsset` seam) and `holdUploadForAccess` puts it back to `pending` for 15 minutes without an attempt, and the job ends |
| `LoseAccess`, `RegainAccess`, `Retake` | the user narrows the app's photo access to selected photos, or allows all photos again; after the hold's wait an upload window opens a new job for the row |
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
| UploadItemAccess | 2 | TRUE | TRUE | TRUE | TRUE | current code, `MaxAccessLosses` 1, adds NoAttemptBurnedByAccess | ok |
| UploadItemAccessCounts | 2 | TRUE | TRUE | TRUE | TRUE | mutation (the code before #3253: `MaxAccessLosses` 1, `HoldsOnLostAccess` FALSE, a photo the app can no longer read ends as a failed upload) | NoAttemptBurnedByAccess |
| UploadItemCrashBrokenNoExists | 2 | TRUE | FALSE | TRUE | TRUE | mutation (no existence check) | AtMostOnce |

`MaxKills` and `MaxFails` are 2; the configs without access in their name set `MaxAccessLosses` 0 and `HoldsOnLostAccess` TRUE. Known limit (`UploadItemSplitBytes`): between the move off Wi-Fi and the listener's cancel the transfer goes on, so some bytes can cross cellular. On iOS the upload runs in a background URLSession, which keeps sending while the app is suspended and its JavaScript cannot cancel it; expo-file-system has no option to forbid cellular for that session.

## ChunkedUpload

Promise: a photo reaches the server through a reverse proxy that refuses large requests, across kills, lost answers, uploads that expire on the server and edits on the phone; a server photo is made of one version of the file; a part the proxy refused is not sent again by itself; and a whole upload the server still holds is not thrown away.

| Action | Code |
|---|---|
| `Begin` | `processItem` reads the stored upload id and offset (`uploadResumeOf`); `uploadFile` (`expo-transport.ts`) hashes the bytes before the offset |
| `Send` | `POST /api/upload/` with one part of at most `UPLOAD_CHUNK_BYTES`; a 413 gives the photo up (`refuseUpload`), a 404 or 410 starts a new upload, "Offsets do not match" continues from the server's offset, a lost answer fails the attempt |
| `Save` | `onChunk`: `setUploadProgress` stores the upload id and offset |
| `Finish` | the file must have the size and modification time it had at `Begin`; `/api/upload/complete/` checks the md5; a 404, a 410 or a 400 for an md5 mismatch or an upload already complete forgets the stored upload (`uploadIsStale`, `forgetUploadProgress`) |
| `Other` | the completion is refused for a reason of the server's own (400 no scan directory, 403, 408, 429); the server keeps the upload and the app keeps the stored upload id and offset |
| `Kill`, `Change`, `Expire` | the OS kills the app; the file is edited on the phone; the server drops an upload after a day |

| Config | Chunk | GiveUpOnRefusal | AdoptServerOffset | ForgetOn | CheckUnchanged | Kind | Expected |
|---|---|---|---|---|---|---|---|
| ChunkedUpload | 1 | TRUE | TRUE | stale | TRUE | current code | ok |
| ChunkedUploadWholeFile | 3 | FALSE | TRUE | stale | TRUE | the code before this fix: the whole file in one request, a 413 retried | RefusedOnce |
| ChunkedUploadWholeFileGivesUp | 3 | TRUE | TRUE | stale | TRUE | mutation (the whole file with the new 413 handling) | Uploaded (liveness) |
| ChunkedUploadNoAdopt | 1 | TRUE | FALSE | stale | TRUE | mutation | Uploaded (liveness) |
| ChunkedUploadKeepRejected | 1 | TRUE | TRUE | none | TRUE | mutation | Uploaded (liveness) |
| ChunkedUploadForgetAny | 1 | TRUE | TRUE | any | TRUE | mutation (forget on every 4xx) | NoWastedUpload |
| ChunkedUploadNoChangeCheck | 1 | TRUE | TRUE | stale | FALSE | mutation | NoMixedPhoto |

`Size` is 3 and `Limit` 1; one kill, one lost answer, one edit, one expiry and one refusal of the server's own. An edit can cost two attempts (the change check, then the md5 check after a resume onto the old bytes), so these five events can fail five attempts; `MaxAttempts` is 6, one more than the code's 5, so that liveness asks whether the photo arrives once the faults stop, not whether five faults use up every attempt.

## GateResume

Promise (liveness): once the phone stays on Wi-Fi, a photo waiting for Wi-Fi is uploaded while the app is open, and every reported change to the photo library is diffed eventually; (invariant) the wake that brings uploads back never scans the camera roll.

| Action | Code |
|---|---|
| `Flip` | the phone moves between cellular and Wi-Fi; with `TriggerOnGateChange` the network listener fires on it (the code fires only on offline to online) |
| `RunJob` | an `upload_asset` job: gated (re-enqueued with `notBefore = now + GATE_RETRY_MS`) or the upload |
| `EndDrain` | the worker stops when no job is eligible now |
| `Tick` | `GATE_RETRY_MS` passes; with `ArmTimer` the wake (`sync/drain-wake.ts`, armed by every run in `sync/run.ts` at `nextJobDueAt`) starts `syncDueJobs`, which enqueues nothing; with `WakeFullSync` it starts a full sync, which scans |
| `Change` | the media-library listener (`createMediaChangeGate` in `sync/media-change.ts`): outside the ten minutes after the last diff it asks for one; inside them, with `TrailingDiff`, it arms one trailing diff for the end of the window, and without, the request is dropped |
| `Diff`, `WindowEnds` | `requestMediaDiff` (a count) plus a backup run, whose `device_scan` is dropped when one is live; `MEDIA_CHANGE_MIN_DIFF_GAP_MS` passes and an armed trailing diff fires |
| `StartPass`, `FinishPass` | a scan pass serves the requests made before it started (`media_diff_served`) and sees the library as it is then; with `ChainDue` a pass that ends with a request left enqueues another `device_scan` (`diffDue` in `jobs/handlers.ts`) |

`ChainDue` is TRUE except in `GateResumeStranded`.

| Config | TriggerOnGateChange | ArmTimer | WakeFullSync | TrailingDiff | MaxFlips | MaxChanges | Kind | Expected |
|---|---|---|---|---|---|---|---|---|
| GateResume | FALSE | TRUE | FALSE | TRUE | 2 | 2 | current code | ok |
| GateResumeBig | FALSE | TRUE | FALSE | TRUE | 3 | 3 | current code, more changes | ok |
| GateResumeNoWake | FALSE | FALSE | FALSE | TRUE | 2 | 2 | mutation (the code before this fix) | UploadsOnceOnWifi (liveness) |
| GateResumeTriggerOnly | TRUE | FALSE | FALSE | TRUE | 2 | 2 | mutation (a network trigger without the wake) | UploadsOnceOnWifi (liveness) |
| GateResumeWakeFullSync | FALSE | TRUE | TRUE | TRUE | 2 | 2 | mutation (the wake ran a full sync every minute while uploads waited for Wi-Fi) | NoScanWithoutChange |
| GateResumeDropDiff | FALSE | TRUE | FALSE | FALSE | 2 | 2 | mutation (the change gate drops a request inside the window) | EveryChangeDiffed (liveness) |
| GateResumeStranded | FALSE | TRUE | FALSE | TRUE | 2 | 2 | mutation (a diff requested during a pass waits for some later trigger) | EveryChangeDiffed (liveness) |

## GridSelection

Promise: selection mode shows exactly while something is selected, also after Select all on a grid a sync has changed; every server-side bulk edit names the photos selected when it was picked; the tag a user is choosing for the selection is never thrown away by the grid; and the answer to a stack action never clears photos selected after it was picked.

| Action | Code |
|---|---|
| `Change` | the grid's live query re-runs after a sync commit (`useReactiveQuery`); the selection keeps its keys |
| `Enter`, `Toggle`, `Cancel` | `selectionReducer` (`features/selection/reducer.ts`): `enter`, `toggle`, `clear` |
| `SelectAll` | the bar's Select all: `selectAll` with the grid's items (`useGridSelection`'s `viewItems`); with `NormalizeSelectAll` it leaves selection mode when the grid is empty |
| `Direct` | mark as photo, screenshot or document, make public or private (`useBulkEdits.tsx`): the bar reads the selection, ends selection mode and the edit sends what it read; with `ReadAfterDone` it reads after |
| `OpenSheet`, `Tag`, `Dismiss` | Add a tag: the hashes are kept for `BulkTagSheet`, which `useGridSelection` draws inside its overlay; tagging ends selection mode, closing keeps it. With `DoneAtPick` selection mode ends as the sheet opens |
| `SheetGone` | the overlay unmounts with nothing selected, taking an open sheet with it |
| `StackPick`, `StackReply` | Create, Merge and Break apart stacks (`features/organize/useStackSelectionActions.ts`, offered with the bulk edits): the hashes are read and selection mode ends as the request starts; the answer only shows a toast. With `DoneOnReply` selection mode ends when the answer comes |

| Config | Photos | ReadAfterDone | DoneAtPick | NormalizeSelectAll | DoneOnReply | Kind | Expected |
|---|---|---|---|---|---|---|---|
| GridSelection | 2 | FALSE | FALSE | TRUE | FALSE | current code | ok |
| GridSelectionBig | 3 | FALSE | FALSE | TRUE | FALSE | current code, three photos | ok |
| GridSelectionReadAfterDone | 2 | TRUE | FALSE | TRUE | FALSE | mutation | SentNonEmpty |
| GridSelectionDoneAtPick | 2 | FALSE | TRUE | TRUE | FALSE | mutation | NoLostSheet |
| GridSelectionSelectAllEmpty | 2 | FALSE | FALSE | FALSE | FALSE | mutation | ActiveIffSelected |
| GridSelectionDoneOnReply | 2 | FALSE | FALSE | TRUE | TRUE | mutation | NoClobberedSelection |

The server's answer to an edit is not modelled: an edit is sent in requests of at most 5,000 photos, one after the other (`sendInChunks.ts`), then a sync pulls the change. The server-side edits are not offered in the Trash or when the user owns none of the selected photos (a photo whose owner the grid does not know counts as not theirs); which actions the More sheet lists does not change the selection. Restore all and Empty trash are modelled in `BulkChunks` in mobile-sync. Last confirmed against the code at feat/mobile-duplicates-stacks.

## ImageToken

Promise: once no token write or read is in flight, a screen's image requests carry the access token that is stored, after a background refresh as much as after a sign-in, a server move or a logout.

| Action | Code |
|---|---|
| `Refresh` | the transport stores a refreshed access token: `setAccessToken` or `setAccessTokenFor` (`lib/tokenStorage.ts`, reached through `sessionTokens` and `storedTokens`); the auth status stays as it is |
| `SignIn` | `setTokens` after a login or a server move; it ends with no token when its session hold was abandoned. The status then flips to authenticated |
| `LogOut` | `logOutTokens`, or the transport's `clearTokens`; the status flips to unauthenticated |
| `RunWrite` | the write's step runs at the head of `oneAtATime`; with `Notify` it then calls the `subscribeAccessToken` listeners, and the hook's listener queues a read |
| `RunRead` | the hook's `getAccessToken` runs at the head of the same queue. Without `Notify` the hook queues a read only on mount and when the status changes |
| `Deliver` | the read's promise resolves and `setToken` stores the answer (`hooks/use-access-token.ts`); with `Ordered` the answers arrive in queue order |

| Config | Notify | Ordered | MaxWrites | Kind | Expected |
|---|---|---|---|---|---|
| ImageToken | TRUE | TRUE | 4 | current code | ok |
| ImageTokenBig | TRUE | TRUE | 6 | current code, more writes | ok |
| ImageTokenStatusOnly | FALSE | TRUE | 4 | mutation (the code before the fix: a refresh never reaches the hook) | HookHasStoredToken |
| ImageTokenUnordered | TRUE | FALSE | 4 | mutation (reads outside the queue resolve out of order) | HookHasStoredToken |

A token is a number: each write stores a fresh one, 0 is none. The model leaves out unmounting, after which the hook stores nothing, and the request itself: an image already loading keeps the header it was sent with. Last confirmed against the code at fix/mobile-image-token-refresh.

## SsoSignIn

Promise: a single sign-on on the login screen stores a session only with the server that issued it, also when the
server field changes while the browser is open, and never signs in to an account whose code another app slipped
to the return address.

| Action | Code |
|---|---|
| `Edit(s)` | the server field of `LoginScreen` changes |
| `Press` | `SsoSignIn.start` (`features/auth/SsoSignIn.tsx`) -> `signInWithSso` (`features/auth/sso.ts`): `newVerifier` keeps the verifier in memory and the start URL names the server of that moment; the buttons are disabled while one runs |
| `Return(k)` | `openAuthSessionAsync` answers with the code issued for this verifier (`own`), another account's code sent to the return address (`injected`), or a closed browser (`cancel`) |
| `Exchange` | `exchangeMobileSsoCode` at the server the sign-in started on (`Captured`) or the field's; the server redeems only its own codes and, with `Pkce`, only for the matching verifier |
| `Store` | `onSignedIn(access, refresh, result.serverUrl)` -> `onLoggedIn` -> `startSession` stores the tokens with that server (`StoreCaptured`) or with the field's |

| Config | Captured | StoreCaptured | Pkce | Kind | Expected |
|---|---|---|---|---|---|
| SsoSignIn | TRUE | TRUE | TRUE | current code | ok |
| SsoSignInBrokenFieldServer | FALSE | FALSE | TRUE | mutation (reads the field at the end) | TokensWithTheirServer |
| SsoSignInBrokenStoreField | TRUE | FALSE | TRUE | mutation (stores with the field's server) | TokensWithTheirServer |
| SsoSignInBrokenNoPkce | TRUE | TRUE | FALSE | mutation (the server skips the verifier) | OnlyOwnAccount |

The model leaves out the server half of the handoff (`verification/auth/MobileSsoHandoff.tla`) and an app kill while
the browser is open (the verifier is lost with it, so the code can no longer be exchanged).

## SharedUploadAlbum

Promise: the photos shared into the app with "Add to album" go into the album through one outbox write at most, and,
unless the filing turned a week old, only after every upload of the share settled, so none is left behind.

| Action | Code |
|---|---|
| `Upload(a, s)` | the upload worker ends an item: `done` with the photo id, `skipped_exists` (the id comes with the next sync) or failed for good |
| `Sync(a)` | the photos delta brings the photo of a skipped item |
| `Retry(a)` | a failed item is put back to pending |
| `Expire` | the filing turns `FILING_MAX_AGE_MS` old |
| `Read(r)` | `fileSharedUploads` (`features/shareIntent/albumFiling.ts`) reads the filing and the items (`assetRows`, `outcomeOf`); with `WaitForAll` it goes on only when no item waits |
| `ClaimStep(r)`, `Lost(r)` | `claim`: `DELETE ... RETURNING` of the filing's `app_meta` row, one winner; without `Claim` the row is deleted after the write |
| `File(r)` | `addPhotosToAlbum` or `createAlbum` through the outbox, with the photos read; none when nothing was uploaded |
| `Crash(r)` | the app dies between the claim and the write: the photos stay in the library only |

| Config | Claim | WaitForAll | Kind | Expected |
|---|---|---|---|---|
| SharedUploadAlbum | TRUE | TRUE | current code | ok |
| SharedUploadAlbumBrokenNoClaim | FALSE | TRUE | mutation (write, then delete the row) | FiledAtMostOnce |
| SharedUploadAlbumBrokenNoWait | TRUE | FALSE | mutation (file as soon as one item is done) | NoneLeftBehind |

Accepted, and left out of the promise: a crash between the claim and the write, and an item retried after its
filing ran, leave those photos in the library without the album.

## Needs no model

- **Reading a thumbnail or the original** (`useThumbSource`, `originalSource`) picks a file that is there and stores nothing; which file the cache keeps is `ThumbCache`.
- **The tags of a photo** (`usePhotoTags`, `useTagEdits`) are one request per tag added or removed, then read again. There is no draft to compare.
- **The reminders** plan all notifications in a queue of one, and the next trigger plans them afresh.
- **The dialog for a photo's place** saves one value once.
