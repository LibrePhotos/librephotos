# desktop-io

TLA+ models of the desktop app's session on the shared transport (`apps/desktop/src/server/session.ts` with `packages/api-client/src/transport/client.ts`). The desktop mirrors the access token into Rust (`server_set_access`), and `clearTokens` ends in `server_signed_out`, which deletes the keychain secret.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 002f132c5 with the session-end fix (fix/race-session-end) applied; BackupParts against 9d44f8811 with fix/desktop-upload-chunks applied.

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

## BackupParts

Promise: a file reaches the server through a reverse proxy that refuses large requests, across quits, lost answers and uploads that expire on the server; a part the proxy refused is not sent again by itself; and a whole upload the server still holds is not thrown away.

| Action | Code |
|---|---|
| `Begin` | `prepare` (`server/backup.ts`) resumes from the stored upload id and offset |
| `Send` | `POST /api/upload/` with one part of at most `CHUNK_BYTES`; a 413 gives the file up (`refuseUpload` in `runUpload`), a 404 or 410 starts a new upload, "Offsets do not match" continues from the server's offset, a lost answer puts the row back to pending without an attempt |
| `Save` | `setUploadProgress` after each acknowledged part |
| `Finish` | `completeUpload`; a 404, a 410 or a 400 for an md5 mismatch or an upload already complete forgets the stored upload (`uploadIsStale`, `forgetUploadProgress`) |
| `Other` | the completion is refused for a reason of the server's own (400 no scan directory, 403, 408, 429); the server keeps the upload and the app keeps the stored upload id and offset |
| `Kill`, `Expire` | the app quits at any await; the server drops an upload after a day |

| Config | Size | Chunk | GiveUpOnRefusal | ForgetOn | Kind | Expected |
|---|---|---|---|---|---|---|
| BackupParts | 3 | 1 | TRUE | stale | current code | ok |
| BackupPartsBig | 4 | 1 | TRUE | stale | current code, two quits and two expiries | ok |
| BackupPartsBefore | 3 | 3 | FALSE | none | the code before this fix (8 MiB parts, a 413 counted as a failure) | RefusedOnce |
| BackupPartsWholeGivesUp | 3 | 3 | TRUE | stale | mutation | Uploaded (liveness) |
| BackupPartsKeepRejected | 3 | 1 | TRUE | none | the code before this fix, completion side | Uploaded (liveness) |
| BackupPartsForgetAny | 3 | 1 | TRUE | any | mutation (forget on every 4xx) | NoWastedUpload |

`Limit` is 1 (the 1 MB default of nginx); one quit, one lost answer, one expiry and one refusal of the server's own unless noted; `MaxAttempts` is the queue's 5.

## DesktopSession

Confirmed against e0729769b with the thumbnail fix applied.

Promise: the JS session and Rust never hold an access token of anyone but the signed-in user and hold none after sign-out, and the refusal of a refresh token that is no longer stored never signs the current account out. A thumbnail request never takes one server's token to another (`ThumbTokenStaysHome`), and the refresh token Rust sends to retry a refused media request only goes to its own server (`RefreshStaysHome`).

| Action | Code |
|---|---|
| `StartRefresh` | a refresh with no request waiting: `authHeader` (expiry close) or `session.ts` `refreshNow` |
| `Await401` | a request of the signed-in session gets a 401 and waits for `refreshToken(session)`; with `Keyed` the flight of its own refresh token |
| `RefreshOk` | `setAccessTokenFor` -> `setAccess` -> `server_set_access`; with `Guard` only if the stored refresh token is still the one sent |
| `RefreshRefused` | a 401 on the refresh: every request of that flight keeps its 401, `clearTokens` -> `forget` -> `server_signed_out`; with `Guard` skipped for a request when another session's refresh token is stored now (`ownedByAnotherSession`) |
| `SignOut` | `session.ts` `signOut`; the address stays stored |
| `SignInAddress`, `SignIn` | `session.ts` `signIn`: `Server::signed_in` forgets the old tokens and stores the address, then, after the keychain write, the tokens; then the session is set |
| `ThumbAsked`, `ThumbToken`, `ThumbAnswered` | `Server::media`; with `Together` the address and the token are read in one step (`media_session`), else the token after the disk cache. A person's face crop (`/media/faces/`, the Albums page) takes the same `media_through` path and disk cache as a thumbnail, so it is a `Thumb*` request too. `Server::original` (a server photo's original, a server video's ranges) reads both with the same one-step `media_session` and has no disk cache, so it is the `Together` case |
| `ThumbRefused`, `ThumbReadRefresh`, `ThumbRefreshed`, `ThumbRefreshFailed` | `Server::fresh_access` after a 401 on `/remote`, also for a request sent without a token; refreshes take turns (`refreshing`), and a refresh token refused less than 10 s ago is not sent again; with `RetryTogether` the address, access and refresh token are read in one step; with `RetryGuard` the new access token is kept, and the request retried once, only while the refresh token sent is still stored |

| Config | Users | Guard | Keyed | Together | MaxSignIns | Kind | Expected |
|---|---|---|---|---|---|---|---|
| DesktopSession | alice, bob | TRUE | TRUE | TRUE | 2 | current code | ok |
| DesktopSessionFixed | alice, bob | TRUE | TRUE | TRUE | 3 | current code, one more sign-in | ok |
| DesktopSessionLogoutOnly | alice | FALSE | TRUE | TRUE | 1 | mutation | OwnTokenOnly |
| DesktopSessionSwitch | alice, bob | FALSE | TRUE | TRUE | 2 | mutation | NoForeignWhileSignedIn |
| DesktopSessionStaleRefused | alice, bob | FALSE | TRUE | TRUE | 2 | mutation | NeverSignsOutAnotherSession |
| DesktopSessionSharedFlight | alice, bob | TRUE | FALSE | TRUE | 2 | mutation | NeverSignsOutAnotherSession |
| DesktopSessionMediaApart | alice, bob | TRUE | TRUE | FALSE | 2 | mutation (the code before 1.8.0) | ThumbTokenStaysHome |
| DesktopSessionRetryApart | alice, bob | TRUE | TRUE | TRUE | 2 | mutation: `RetryTogether` FALSE | RefreshStaysHome |
| DesktopSessionRetryUnguarded | alice, bob | TRUE | TRUE | TRUE | 2 | mutation: `RetryGuard` FALSE | OwnTokenOnly |

Every config not named otherwise has `RetryTogether` and `RetryGuard` TRUE.

Left out: that `Server::signed_in` forgets the old tokens itself. The window offers a sign-in only when nobody is signed in, so in the model they are gone before `SignInAddress`. The test `a_new_address_is_never_seen_with_the_former_tokens` in `apps/desktop/src-tauri/src/server/mod.rs` checks it. Also left out: `server_open_web` (**Open in the web app**), which reads the saved address once, sends no token and opens the browser; the browser's own sign-in is the web app's.

## DesktopSessionRenewal

Renewing the sign-in by refresh-token rotation (#3186), with lost answers, the sign-out and a password change. It extends DesktopSession along another axis: there the tokens are named by user, here they are the generations 1, 2, ... of one renewable sign-in (one `SignInFamily` row). Confirmed against d444faf231 with feat/desktop-account applied.

Promise: Rust's copy and the keychain change together (`KeychainFollowsRust`); a renewal never signs the app out while the server still accepts its sign-in (`NeverSignsOutALiveSession`); the server ends the sign-in under the app only after a password change or when a request or retry came more than a minute late (`NoNeedlessSignOut`); the server accepts at most one token of the sign-in (`OneLiveToken`); once nothing is in flight JS, Rust and the keychain hold the same token (`OneTokenWhenQuiet`); after a sign-out the keychain is empty and the server accepts none of the sign-in's tokens, not one whose answer was lost or aborted either (`SignOutEndsEverything`); every token the server accepts is held, on its way, or lost and ended by the next use of the sign-in (`NoOrphanToken`).

| Action | Code |
|---|---|
| `AskRotate` | `askForAccess` in the transport's single flight sends `rotate: true` for a token with less than a third of its lifetime left (`renewalDue`, `Due`: never one minted within the last minute) |
| `ServerRotates`, `RotateServer`, `RefuseServer` | `rotated_session` (`apps/backend/api/accounts/renewal.py`) under the family's row lock: the current token rotates; the previous one within `ROTATION_GRACE` of the first rotation gets the same current successor again (`replayed_successor`, re-signed from its stored claims, while it is not blacklisted); any other token ends the family |
| `Lose`, `Abort` | the network drops a flight, or `endpoints.logout` cancels it after 10 s (`cancelRefreshes`); a request already sent may still reach the server (`WireArrives`) or not (`WireDropped`) |
| `StoreInRust` | `storeRotated` -> `server_rotated` -> `Server::rotated`: under the keychain lock, only while Rust still holds the token sent |
| `StoreInJs` | `storeRotated`: the JS session takes it only while it still holds the token sent |
| `DropUnstored` | `revokeUnstored`: a renewed token that `setTokensFor` did not store is logged out, which ends the family |
| `Refused` | a refused flight: `session.ts` `refreshNow` clears the tokens only while the refused token is the stored one |
| `PlainAsk`, `PlainAnswer` | a refresh outside the flight that never rotates and never clears: the edit sync's `clientFor`, Rust's `fresh_access`; the server's `refuse_reuse` ends the family for a rotated-away token outside the window |
| `SignOut`, `RustSignedOut`, `Logout` | `signOut`: `forget`, `server_signed_out` (keychain lock), `endpoints.logout` -> `end_sign_in` ends the family |
| `PasswordChange` | `end_sessions` blacklists every token |
| `ExpireGrace` | a minute passes; whatever was on its way then is `slow` |

| Config | Changed constants | Kind | Expected |
|---|---|---|---|
| DesktopSessionRenewal | MaxGen 4, 3 flights, 2 plain refreshes, 1 loss | current code | ok |
| DesktopSessionRenewalLarger | MaxGen 5, 4 flights, 2 losses | current code | ok |
| DesktopSessionRenewalTwoFlights | SingleFlight FALSE | mutation | NoNeedlessSignOut |
| DesktopSessionRenewalNoRustCas | RustCas FALSE | mutation | SignOutEndsEverything |
| DesktopSessionRenewalNoRevoke | Revoke FALSE, FamilyRevoke FALSE, no losses | mutation | SignOutEndsEverything |
| DesktopSessionRenewalPlainClears | PlainClears TRUE | mutation | NeverSignsOutALiveSession |
| DesktopSessionRenewalNoGrace | Grace FALSE | mutation | NoNeedlessSignOut |
| DesktopSessionRenewalNoFamilyRevoke | FamilyRevoke FALSE | mutation | SignOutEndsEverything |
| DesktopSessionRenewalLateWire | LateWire TRUE | current code, late requests | ok |
| DesktopSessionRenewalFreshRetry | Replay FALSE, LateWire TRUE | mutation (review 1's retry) | NoNeedlessSignOut |

TwoFlights: the second rotation of one token is a retry within the window and gets the same token; Rust stores the first answer, so the second is not stored while JS still holds the old token, and `revokeUnstored` logs it out, which ends the sign-in. (`SkipStored`, skipping a token equal to the stored one, is not reached with a single flight; it guards clients whose flights are not shared.) NoGrace: a retry after a lost answer ends the sign-in. NoFamilyRevoke: a rotation the logout aborted is answered after the logout and stays valid. NoRevoke shows why `revokeUnstored` was needed before the family logout; with `FamilyRevoke` the logout covers it. LateWire: a request the client gave up on may reach the server after the client's retry; it gets the same token, so nothing changes. FreshRetry is review 1's retry, which minted a fresh successor: there the late request blacklists the token the retry stored and the app's next rotation ends the sign-in. Left out: time beyond the grace window. Renewing before the token expires is the code's timer, not a property here. A keychain that refuses the new token: Rust keeps it for the run and the LibrePhotos page says the sign-in may be asked for again at the next start (`KeychainFollowsRust` assumes the write succeeds). That note is written in the app's language, and the next stored renewal clears it in any language, so switching the language in between does not leave it standing.

## SignInKept

A sign-in while the system keychain refuses the token: on Linux no Secret Service may be running, or it stays locked (`apps/desktop/src-tauri/src/server/mod.rs`). Confirmed against ce5c6bb01 with feat/viewer-linux applied.

Promise: an app that names an account right after its sign-in holds the token of that sign-in (`NamedIsSignedIn`); while the next start would not find the token the app holds, the account panel says so (`Told`).

| Action | Code |
|---|---|
| `SignIn` | `Server::signed_in` under the keychain lock: the old entry goes, the settings name the account, the keychain takes the token or refuses it, the token stays in memory either way |
| `Rotate` | `Server::rotated` with the token the app holds |
| `SignOut` | `Server::signed_out` |
| `Restart` | the app starts and reads the keychain entry of the account in the settings |
| `Toggle` | the keychain is locked, unlocked, started or stopped |

| Config | Changed constants | Kind | Expected |
|---|---|---|---|
| SignInKept | none | current code | ok |
| SignInKeptBefore | Keeps FALSE | mutation (the code before) | NamedIsSignedIn |
| SignInKeptSilent | Tells FALSE | mutation | Told |

## ConvertedVideo

A video the system cannot play, converted on the fly by the ffmpeg on the computer (`apps/desktop/src/stage/convertedVideo.ts`, `src-tauri/src/ffmpeg/convert.rs`, `src-tauri/src/video_stream.rs`). Every request of the page is a turn with its own ffmpeg: the first from the start, and one more for every seek outside of what is ready.

Promise: the video never mixes pieces of two turns (`OneTurnShown`); ffmpeg is never further ahead of the page than `Ahead` (`Bounded`); no ffmpeg outlives its request (`NoLeftover`); a turn the page stays with is read to its end (`PlaysOn`); the page either plays or gives up, also when WebKit never opens the MediaSource (`Settles`), and gives up only on a source that never opened (`FailsUnopened`).

| Action | Code |
|---|---|
| `Open` | `opened`, on `sourceopen`: the buffer is added and the first request starts; WebKit may never fire it, so it has no fairness |
| `GiveUp` | the `OPEN_MS` timer (10 s): `fail` closes the video and calls `onFailed`, which starts the conversion once more (see VideoPlayer) |
| `Seek` | `convertFrom`: `turn` grows, the request before is aborted, the buffer is emptied, a new request starts |
| `Close` | `close`: another video, the window closes, or the page process ends |
| `Start` | `send`: the server starts ffmpeg, also for a request the page has left already |
| `Write`, `Finish` | `write_chunks` with `Turn::wait_to_send`; the end of ffmpeg |
| `Watch` | the watcher thread in `send`: the end of the connection kills ffmpeg |
| `Read`, `Append` | `reader.read`, then `appendBuffer` behind `current()` |
| `Tell` | `/played` -> `Turns::more`; the page waits for the answer before it reads on |

| Config | Changed constants | Kind | Expected |
|---|---|---|---|
| ConvertedVideo | none | current code | ok |
| ConvertedVideoUnguarded | Guarded FALSE | mutation | OneTurnShown |
| ConvertedVideoUnwatched | Watched FALSE | mutation | liveness |
| ConvertedVideoNoWait | Waits FALSE | mutation | Bounded |
| ConvertedVideoUntold | Tells FALSE | mutation | liveness |
| ConvertedVideoNoDeadline | GivesUp FALSE | mutation | liveness (`Settles`) |

Left out: the end of the whole app, where the kernel ends every ffmpeg with its parent thread (`PR_SET_PDEATHSIG` in `ffmpeg/running.rs`, tested by `ffmpeg_ends_with_the_thread_that_started_it`), and the pause of the page while twenty seconds are ready, which only delays `Read`.

## VideoPlayer

Which player a video gets (`apps/desktop/src/stage/useVideoPlayback.ts`): the system's, the one through ffmpeg, or the message that asks for ffmpeg, which looks again on **Retry** and when the window is used again.

Promise: an older look never replaces the answer of the youngest one (`LastLook`), the spinner ends (`Ends`), and a video whose conversion fails twice is given up (`GivesUp`).

| Action | Code |
|---|---|
| `NativeFails` | `onError`, or `onLoadedMetadata` without a picture -> `look` |
| `TryAgain`, `Return` | `retry`; the window's focus event |
| `Answer`, `Arrive` | `video_player` in Rust; its answer behind the `looks` counter |
| `ConversionFails` | `onConversionFailed`: looks again and starts over once, because WebKitGTK sometimes fails at the start of a good video |
| `Change` | the person installs or removes ffmpeg |

| Config | Changed constants | Kind | Expected |
|---|---|---|---|
| VideoPlayer | none | current code | ok |
| VideoPlayerUnnumbered | Numbered FALSE | mutation | LastLook |
| VideoPlayerEndless | OnceMore FALSE | mutation | GivesUp |

## DesktopSso

Single sign-on with the system browser, a loopback redirect and PKCE (`apps/desktop/src/server/session.ts` `signInWithSso`, `src-tauri/src/server/sso.rs`, the backend's mobile hand-off in `apps/backend/api/accounts/mobile_sso.py`). Confirmed against 896a8238b with feat/desktop-account applied.

Promise: a request that is not the provider's answer to this flow never signs anyone in (`OnlyOwnCode`); an SSO sign-in is always the one the user asked for last (`NoStaleSignIn`); Rust listens only for the flow JS waits on (`ListensForTheWaitOnly`); a session minted for a flow the user left is logged out again (`NoStraySession`); once no commit runs, Rust holds the session JS holds (`RustHoldsTheSession`); the browser that brought the code back shows the answer's page, not a reset connection (`TheBrowserShowsTheAnswer`).

| Action | Code |
|---|---|
| `Begin` | a provider button: a turn of `signInTurn`, `server_sso_begin` (`Sso::begin`: a new 127.0.0.1 port, the older listener closed), `server_sso_wait` |
| `OtherIntent` | a password `signIn`, **Cancel** (`cancelSso`) or `signOut`: a turn, and `server_sso_cancel` (`signed_out` cancels too) |
| `WaitCancelled` | `Sso::wait` returns `cancelled` once its flow is no longer the current one |
| `RequestLine`, `RequestRest` | the browser's request to `/sso?state=<state>&code=...` reaches the port in parts: its request line, then its headers |
| `Callback` | `read_target` (with `WholeRequest`, up to the blank line after the headers), the answer and the close: the answer ends the flow; a close before the whole request arrived resets the browser's connection |
| `Forge` | another program's request to the port; with `StateCheck` its guessed state is answered 404 and the wait goes on |
| `Exchange` | `exchangeMobileSsoCode` -> `redeem_code`: with `Pkce` a code needs the verifier of its own challenge |
| `Save` | `commitSignIn`: a turn that passed logs the session out; else `server_signed_in` |
| `Finish` | after the await: the turn is checked again; one that passed during the save signs Rust out (`server_signed_out`) and logs the session out |
| `PasswordCommit` | a password sign-in's `commitSignIn`, after the one in progress (the `committing` chain) |

| Config | StateCheck | Pkce | TurnCheck | Recheck | WholeRequest | Kind | Expected |
|---|---|---|---|---|---|---|---|
| DesktopSso | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| DesktopSsoNoTurnCheck | TRUE | TRUE | FALSE | TRUE | TRUE | mutation | NoStaleSignIn |
| DesktopSsoNoRecheck | TRUE | TRUE | TRUE | FALSE | TRUE | mutation | NoStaleSignIn |
| DesktopSsoNoState | FALSE | TRUE | TRUE | TRUE | TRUE | one check left out | ok |
| DesktopSsoNoPkce | TRUE | FALSE | TRUE | TRUE | TRUE | one check left out | ok |
| DesktopSsoNoStateNoPkce | FALSE | FALSE | TRUE | TRUE | TRUE | mutation | OnlyOwnCode |
| DesktopSsoRequestLineOnly | TRUE | TRUE | TRUE | TRUE | FALSE | mutation | TheBrowserShowsTheAnswer |

NoState shows PKCE alone keeps `OnlyOwnCode`: a forged request may end the wait, but its code is worthless without the verifier. NoPkce shows the state alone keeps it: a forged request never ends the wait. Only both left out let a foreign code in (NoStateNoPkce). NoRecheck is the code before review 1: a password sign-in or Cancel during `server_signed_in` was overwritten by the SSO session. RequestLineOnly is the code before the fix for the flaky `a_stray_request_is_refused_and_the_flows_answer_is_kept` test: `read_target` read only the request line, so a close while the headers were still on their way reset the browser's connection. Left out: the browser and the identity provider themselves, and the five-minute limit of the wait (a timeout is a `WaitCancelled`).

## SessionTransient

Promises: a refresh token the server still accepts is never deleted from the keychain (`KeepsValidRefresh`), and one the
server refused is (`RefusalEnds`). The transport is shared, so the phone and the web app sign out by the same rule.

| Action | Code |
|---|---|
| `Revoke` | the refresh token expires or is blacklisted |
| `Got401` | a request is answered 401 |
| `RefreshAnswer` | ok, refused, a 400 or 401 page of a proxy or a captive portal (`foreign`), network error, 5xx or 429 |
| `Settle` | with `Fix` only a refusal clears the tokens; with `Refusal = "own"` only a 400 or 401 whose body is the server's error list (`isServerErrorList` in `packages/api-client/src/transport/client.ts`) |

| Config | Fix | Refusal | MaxRequests | Kind | Expected |
|---|---|---|---|---|---|
| SessionTransient | TRUE | "own" | 2 | current code | ok |
| SessionTransientFixed | TRUE | "own" | 3 | fixed model, one more request | ok |
| SessionTransientClears | FALSE | "own" | 2 | mutation | KeepsValidRefresh |
| SessionTransientProxySignsOut | TRUE | "any" | 2 | mutation (the code before #3277) | KeepsValidRefresh |
| SessionTransientNeverEnds | TRUE | "none" | 2 | mutation | RefusalEnds |

## RotateWrite

A rotation (`ops::rotate_file` -> `jpegmeta::set_file_orientation`) against a save into the same JPEG (`xmp::files::write_jpeg`), with a crash. Confirmed against 2b0bc57f1 with the file-ops fix applied.

Promise: when nothing runs, the file has every rotation (`KeepsEveryRotation`), its EXIF and XMP orientation agree (`ExifXmpAgree`), and the XMP packet is intact (`XmpIntact`). `RotReplace` sets both orientations, which the code does also when the JPEG had no EXIF orientation tag and gets one (since #3246; before, the XMP digit was left as it was).

| Action | Code |
|---|---|
| `RotRead` | the head is read under `filelock::lock` (with `Lock`) |
| `RotReplace` | with `OneWrite`: EXIF tag and XMP digit patched in a copy, `filelock::replace_file` (refused if the file changed since the read) |
| `RotExif`, `RotXmp` | without `OneWrite`: the two in-place patches, one after the other |
| `SaveRead`, `SaveRename` | `write_jpeg`: read, rebuild the XMP segment (its length changes), `replace_file` |
| `Crash` | the app is killed; in-place writes stay, a pending rename never happens |

| Config | Lock | OneWrite | Crashes | MaxRot | MaxSave | Kind | Expected |
|---|---|---|---|---|---|---|---|
| RotateWrite | TRUE | TRUE | TRUE | 2 | 2 | current code | ok |
| RotateWriteFixed | TRUE | TRUE | TRUE | 3 | 2 | current code, one more rotation | ok |
| RotateWriteCrash | TRUE | FALSE | TRUE | 2 | 1 | mutation (the code of #3225) | ExifXmpAgree |
| RotateWriteNoLock | FALSE | FALSE | FALSE | 2 | 1 | mutation (the code before #3225) | KeepsEveryRotation |
| RotateWriteXmp | FALSE | FALSE | FALSE | 2 | 1 | mutation (the code before #3225) | XmpIntact |
| RotateWriteOneWriteNoLock | FALSE | TRUE | FALSE | 2 | 1 | mutation | KeepsEveryRotation |

## ReplaceSwap

A rewrite of a photo or sidecar on Windows (`filelock.rs` `swap_in`), from the moment the temp file holds the new content and the stamp check passed, with the app killed at any step, the user deleting or moving the file afterwards, then the next save of that file. Confirmed against the code of fix/desktop-file-writes (#3246, review fixes).

Promises: when the call returns, the file holds the content its result names: the new one on success, the old one on an error, and the old one under the backup name when the restore rename kept failing (`Truthful`); when the file is there no temp or backup file is left (`NoLeftovers`); the file is at its name or its backup name, never only under a name the app does not know (`NeverLost`); the next save starts from the file's own content, not from a new empty sidecar (`Kept`); and a file the user deleted or moved is not brought back as an old version (`DeletedStaysDeleted`).

| Action | Code |
|---|---|
| `First`, `Second` | the two renames inside `ReplaceFileW(photo, tmp, bak)`: the photo to `<photo>.<pid>-<n>.lpview-bak` (with `Backup`, else to a name of the OS's own), then the temp file `<photo>.<pid>-<n>.lpview-tmp` of the same `<pid>-<n>` to the photo's name; each can fail |
| `Cleanup` | success: the backup is removed |
| `Settle` | with `Recover`, `settle_failed_replace` looks at which of photo, temp and backup exist and either finishes the save with a plain rename or puts the old photo back (`rename_retrying`, then the temp file goes; with `RestoreFails` every try fails, the error names the backup and the temp file stays); without it the temp file is removed and the error returned |
| `Crash` | the app is killed at any step; killed after `Second`, the file and a stale backup are both left, the same state a failed backup removal after a success leaves |
| `Delete` | the user deletes or moves the file while no save runs |
| `NextSave` | `lock_all_for_write` lists the folder once and puts a backup back when the file is missing (with `Restore`), with `Paired` only when the temp file of the same `<pid>-<n>` is there too, which only a swap cut off between its two renames leaves; the newest pair wins, by mtime, then `<n>`. With `Abort` a failed put-back stops the save with an error naming the backup. While the file exists every backup and old temp files go. A save into a missing sidecar starts a new packet. The watcher's `restore_orphans` takes the same lock, only for a rename of a file to its own backup name in one batch |

| Config | Backup | Recover | Restore | RestoreFails | Crashes | Paired | Abort | Deletes | Kind | Expected |
|---|---|---|---|---|---|---|---|---|---|---|
| ReplaceSwap | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| ReplaceSwapNoBackup | FALSE | TRUE | TRUE | FALSE | FALSE | TRUE | TRUE | FALSE | mutation | NoLeftovers |
| ReplaceSwapNaive | TRUE | FALSE | TRUE | FALSE | FALSE | TRUE | TRUE | FALSE | mutation | Truthful |
| ReplaceSwapNoRestore | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | FALSE | mutation (the first version of this PR) | Kept |
| ReplaceSwapAnyBackup | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | mutation (the second version of this PR) | DeletedStaysDeleted |
| ReplaceSwapIgnoreFailedRestore | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | FALSE | mutation (the second version of this PR) | Kept |

Left out: the plain-rename fallback of `Settle` failing when nothing moved (the file is untouched then), and another process cutting off a swap while this one is not locked against it (the lock files could not be taken; the app logs that once). The test `a_replace_that_failed_halfway_settles_from_what_is_on_disk` in `filelock.rs` drives `settle_failed_replace` through every state of the table; `locking_for_a_write_puts_back_a_file_a_crash_left_under_its_backup_name`, `a_deleted_file_with_a_leftover_backup_stays_deleted`, `a_failed_put_back_stops_the_write_and_names_the_backup` and `only_a_file_moved_to_its_backup_name_is_put_back` the put-back, and the watcher tests `a_deleted_photo_with_a_leftover_backup_stays_deleted` and `a_moved_photo_with_a_leftover_backup_is_not_copied_back` the watcher side.

## MtimeCache

The caches keyed by a file's mtime (Rust memory and disk caches, tiles, the webview's immutable `lpview` URLs) against a rotation. Confirmed against 2b0bc57f1 with the file-ops fix applied.

Promise: a picture served after a rotation shows the file as it is now (`NeverStale`).

A tile's id also holds `TILE_FORMAT`, a constant bumped when what tiles show changes (3 since RAW tiles come from the camera's full-size preview, `decode/raw.rs`), so an older app's tiles on disk are never served; it is the same for every file and every step of the model, which keys by mtime alone.

| Action | Code |
|---|---|
| `Tick` | wall time moves by one mtime granule |
| `Rotate` | `rotate_file` writes the file; with `Fix`, `filelock::move_mtime_past` sets an mtime that is not newer to the old one plus `MTIME_STEP`. `replace_file` copies the old file's attributes first; with `TimesBack` that copy puts the old mtime back at the end |
| `StartRender`, `FinishRender` | a cache miss: the key is stat'ed, the decoder reads the file later |
| `Serve` | a cache hit under the mtime the UI holds |

| Config | Coarse | Fix | TimesBack | MaxRot | MaxTick | Kind | Expected |
|---|---|---|---|---|---|---|---|
| MtimeCache | TRUE | TRUE | FALSE | 2 | 2 | current code, FAT32 or HFS+ | ok |
| MtimeCacheFixed | TRUE | TRUE | FALSE | 3 | 3 | current code, more steps | ok |
| MtimeCacheFineGrain | FALSE | FALSE | FALSE | 2 | 2 | the code before, on NTFS, APFS or ext4 | ok |
| MtimeCacheBefore | TRUE | FALSE | FALSE | 2 | 2 | mutation (the code before) | NeverStale |
| MtimeCacheTimesBack | TRUE | TRUE | TRUE | 2 | 2 | mutation | NeverStale |

## ImportPublish

The Microsoft Store build's one-time import of the installer build's library (`packaged/import.rs`), killed at any step. Confirmed against 2b0bc57f1 with the file-ops fix applied.

Promise: the import is applied whole, or tried again (`WholeOrRetried`).

| Action | Code |
|---|---|
| `Start` | `import_once`: with `Fix`, `finish_publish` when the staging folder holds a marker that `staged_files` reads (any marker file without `CheckMarker`); else `has_data` stops it |
| `Stage` | `stage`: copy settings and library, settle and sync them, write the marker last; with `AtomicMarker` through `<marker>.tmp` and a rename, else a kill can leave it torn |
| `Publish` | `publish`: one rename per file (settings, library, marker), then the staging folder is removed. The model takes the renames to reach the disk in this order: NTFS, where the MSIX build keeps its package data, journals them in order, while Windows offers no directory sync and `publish` syncs nothing between renames |
| `FinishTorn` | without `CheckMarker`: `finish_publish` of a torn marker publishes no files, moves the torn marker and removes the staging folder |
| `Crash` | the app is killed; the next start runs `import_once` again |

| Config | Fix | AtomicMarker | CheckMarker | MaxCrash | Kind | Expected |
|---|---|---|---|---|---|---|
| ImportPublish | TRUE | TRUE | TRUE | 2 | current code | ok |
| ImportPublishFixed | TRUE | TRUE | TRUE | 3 | current code, one more crash | ok |
| ImportPublishAtomicOnly | TRUE | TRUE | FALSE | 2 | the marker rename alone | ok |
| ImportPublishCheckOnly | TRUE | FALSE | TRUE | 2 | the marker check alone | ok |
| ImportPublishBefore | FALSE | FALSE | FALSE | 2 | mutation (the code before) | WholeOrRetried |
| ImportPublishTornMarker | TRUE | FALSE | FALSE | 2 | mutation (the marker written in place, any marker trusted) | WholeOrRetried |

## FolderGrant

A security-scoped bookmark of a folder on an external drive in the Mac App Store build (`folder_access.rs` `FolderAccess::restore_at`), over the app's starts and the days between them. Confirmed against 2b0bc57f1 with the file-ops fix applied.

Promise: the app forgets a bookmark only when its access was revoked for good (`ForgetsOnlyRevoked`). It holds for folders under `/Volumes` and on the startup disk: the code cannot tell whether a volume mounted elsewhere is there, so a folder on one behaves like `CountUnmounted`.

| Action | Code |
|---|---|
| `Plug` | the drive is plugged in or out |
| `Revoke` | the folder is deleted or the bookmark is no longer valid, for good |
| `Tick` | a day passes |
| `Start` | `restore_at`: success clears the count; a failure on a mounted volume counts (a passing one at most `MaxFlaky` times); with the volume absent it counts only with `CountUnmounted`; the bookmark is forgotten at `MaxFailedStarts` counted failures and `ForgetDays` days (`Both`), or at either (without `Both`) |

| Config | CountUnmounted | Both | MaxFlaky | Kind | Expected |
|---|---|---|---|---|---|
| FolderGrant | FALSE | TRUE | 3 | current code | ok |
| FolderGrantFixed | FALSE | TRUE | 9 | current code, passing failures up to one below the count | ok |
| FolderGrantCountsUnplugged | TRUE | TRUE | 0 | mutation | ForgetsOnlyRevoked |
| FolderGrantEither | FALSE | FALSE | 3 | mutation | ForgetsOnlyRevoked |
| FolderGrantFirstVersion | TRUE | FALSE | 3 | mutation (the code at 354a9cf4f) | ForgetsOnlyRevoked |

## BackupReinstall

Desktop backup (`apps/desktop/src/server/backup.ts` `checkServerInstance`, `packages/local-db/src/queries/device-backup.ts` `adoptServerInstance`) against a server reinstall at the same address and user id. Confirmed against 2b8802b40 with the review fixes of #3417 applied.

Promises: under weak fairness, and a server that answers now and then, once the server has a new `database_id` the photos uploaded before are queued again and uploaded (`PhotoBackedUp`); the app checks every photo again only when the server really has a new database, never because the server could not be asked (`ForgetsOnlyOnNewDatabase`).

| Action | Code |
|---|---|
| `Reinstall` | server restarts on a fresh empty database (`database_id` changes) |
| `CheckAsk`, `CheckFetchOk`, `CheckFetchFail` | `checkServerInstance` asks `/api/sync/counts/`; the answer carries the `database_id` of the moment the server answered. A network error, an error status, a page that is not the server's, an answer without `database_id` or one that arrives after a sign-in to another account is `NoId` |
| `CheckAdopt` | with an id, `adoptServerInstance` deletes done rows and `uploaded_hash` in one batch when the id changed; with `EnqueueAfter`, `enqueueBackups` queues the photos again |
| `RunCheckStart`, `RunCheckFinish` | `claimExistenceChecks` -> `runCheck` |
| `RunUploadStart`, `RunUploadFinish` | `claimNextUpload` -> `runUpload` |
| `Crash` | app killed; `resetInFlightUploads` puts checking/uploading rows back to `pending`, the unanswered counts request is lost |

An answer and its local write are one step in `RunCheckFinish` and `RunUploadFinish`: a reinstall takes minutes, the write after an answer milliseconds. An account switch is in `BackupSwitch`; here it only turns an answer into `NoId`.

| Config | Recheck | EnqueueAfter | AdoptNoId | MaxReinstalls | MaxCrashes | Kind | Expected |
|---|---|---|---|---|---|---|---|
| BackupReinstall | TRUE | TRUE | FALSE | 1 | 2 | current code | ok |
| BackupReinstallBefore | FALSE | FALSE | FALSE | 1 | 2 | mutation (the code before) | PhotoBackedUp (liveness) |
| BackupReinstallNoEnqueue | TRUE | FALSE | FALSE | 1 | 2 | mutation (missing `enqueueBackups`) | PhotoBackedUp (liveness) |
| BackupReinstallAdoptNoId | TRUE | TRUE | TRUE | 1 | 2 | mutation (a failed or id-less answer adopted) | ForgetsOnlyOnNewDatabase |

## ServerPages

The desktop Albums pages (`apps/desktop/src/albums/pageLoader.ts`, `useServerPage.ts`) and the whole list the viewer gets later for a person still loading (`App.tsx` `openFromLibrary`, `viewer/source.ts` `withWholeList`), one page key against account switches and sign-out. LibraryView's `lastPlace` keeps the Albums route per account and goes back to the hub on a switch, which `Switch` folds in as leaving the page.

Promises: a page shows only an answer of the account signed in (`ShownIsSignedIn`); the viewer merges only the whole list of the account it was opened under, while that account is still signed in (`WholeListOfViewerAccount`).

| Action | Code |
|---|---|
| `PageStart` | `PageLoader.start`: the cached answer (`ResultCache.get`, which with `Forget` empties another account's cache), then the `Flight` in the cache's table, or a new one |
| `PageStop` | `PageLoader.stop`: `Flight.unwatch`; a `Flight` nobody watches or keeps is cancelled and leaves the table |
| `Answer` | `Flight.run` settles: taken only while `live()` (watched or kept, and with `AnswerCheck` the same account); cached under its own account, shown, handed to `keep()` |
| `Switch` | a new account or sign-out: LibraryView leaves the page; with `Forget` the `onSessionChange` listener runs `ResultCache.forget`, cancelling every `Flight` in the table |
| `ViewerOpen`, `ViewerClose` | `DetailPage` opens a photo while loading: `keep()`, then the library unmounts; a later whole list is dropped once the viewer shows something else (`openSeq`) |

`KeptInTable` is whether a kept `Flight` stays in the table until it ends (it does: only `onEnd` removes it).

| Config | Forget | AnswerCheck | KeptInTable | Kind | Expected |
|---|---|---|---|---|---|
| ServerPages | TRUE | TRUE | TRUE | current code | ok |
| ServerPagesNoForget | FALSE | TRUE | TRUE | mutation | ShownIsSignedIn |
| ServerPagesKeptOutside | TRUE | FALSE | FALSE | mutation | WholeListOfViewerAccount |

Left out: the cache's weight limit (which entry it drops changes no account), a person's parts (shown like the answer, under the same `live()`), and `AnswerCheck` alone: with `Forget` every running `Flight` is cancelled at the switch, so the check is a second guard.

## ModelDownload

One model pack of smart search or text in pictures (`src-tauri/src/ml/download.rs` `Manager`, `fetch_file`; `smart/packs.ts`). Promise: a pack that counts as ready has only files whose sha256 matched the pin in `model-packs.json` (`ReadyIsVerified`); after the user deleted it, it is not ready until turned on again, also while Windows keeps the loaded `onnxruntime.dll` (`RemovedStaysRemoved`); a download runs only when the user asked for it and did not cancel it since, also after a new start of the app (`RunsOnlyWhenAsked`); nothing works with the model files once they are deleted (`NothingWorksAfterRemoval`); a cancel ends the download, and a delete finishes even when the app quits in the middle (`CancelStops`, `RemoveFinishes`).

| Action | Code |
|---|---|
| `Install` | the switch's `turnOn` (`inTurn`: after the whole turn-off, the wait for the batch included) or `retry` -> `Manager::install`: one thread per pack; under the `changing` lock it waits for a removal and for a cancelled run to end (`Serial`); `run` refuses while the folder has `.remove` |
| `Chunk` | `fetch_file`: one read of the HTTP body (`Range` from the part's length, so a resumed part is kept) appended to `<name>.part`; the hash covers the old part plus the new bytes |
| `Complete` | `finish`: sha256 (of the inflated bytes for a zip member) against the pin; a mismatch deletes the part and fails the run; else the rename |
| `Stop`, `Cancel` | `cancel` saves `smartPaused` or `textInPicturesPaused` (`PauseSaved`), then `ml_pack_cancel` sets the job's flag; the loop checks it between reads, a waiting request or read polls it (`unless_cancelled`), and the part stays |
| `Quit`, `Start` | the app quits; at start `purge_marked` deletes every folder with `.remove`, and `start` finishes a saved deletion or goes on with the download unless it was cancelled |
| `RemoveStart`, `RemoveDone` | `turnOff(true)` saves `smartDeleting` or `textInPicturesDeleting` (`IntentSaved`) until everything is deleted; `ml_pack_remove`: cancel, wait for the thread, then `remove_dir_all`, or the marker when the runtime is loaded or the delete fails |
| `Load` | `model::environment` loads `onnxruntime.dll` from a ready pack |
| `Batch`, `BatchEnd` | `smart_embed` and `text_read` run in `Gate::work` of their own gate; `smart_release`, `text_release` and `ml_pack_remove` run in `Gate::stop`: no new batch starts, the one under way ends, then the model is dropped and the folder deleted (`BatchWaited`) |

| Config | Changed | Kind | Expected |
|---|---|---|---|
| ModelDownloadCode | nothing: 2 files of 2 chunks, 1 bad read, 2 quits | current code | ok |
| ModelDownloadNoVerify | Verify FALSE | mutation | ReadyIsVerified |
| ModelDownloadNoStop | StopOnRemove FALSE | mutation | RunsOnlyWhenAsked |
| ModelDownloadMarkerIgnored | MarkerBlocksReady FALSE | mutation | RemovedStaysRemoved |
| ModelDownloadInstallRevives | Serial FALSE: an install clears the cancel flag of the run a deletion waits for | mutation | RemoveFinishes (liveness) |
| ModelDownloadCancelForgotten | PauseSaved FALSE: the next start goes on with a cancelled download | mutation | RunsOnlyWhenAsked |
| ModelDownloadDeleteForgotten | IntentSaved FALSE: a quit during the deletion leaves the rest | mutation | RemoveFinishes (liveness) |
| ModelDownloadBatchGoesOn | BatchWaited FALSE: the deletion does not wait for the batch under way | mutation | NothingWorksAfterRemoval |

Left out: the runtime pack that two packs share (`SharedPack`), progress events, and the byte range of a zip member (a fixed offset into the pinned release zip).

## SharedPack

Smart search and text in pictures both need the pack `onnxruntime` (`src-tauri/src/ml/download.rs` `Manager`). Promise: two downloads never write the runtime's part file at the same time (`OneWriter`); deleting or cancelling one pack never takes a ready one away (`OtherStaysReady`); a pack the user asked for gets ready unless it is cancelled (`AskedGetsReady`), and a deletion finishes (`RemoveFinishes`). The files of a runtime that the app has loaded stay whole (`LoadedStaysWhole`): its folder is marked, nothing is downloaded into it (`NothingIntoMarked`), and it goes at the next start.

| Action | Code |
|---|---|
| `Install` | `Manager::install` under the `changing` lock: one thread per pack |
| `Claim` | `Manager::claim`: the run takes one pack of its closure at a time (`Claims`) and polls while another run has it; afterwards `fetch_file` sees the finished file |
| `Append`, `RuntimeDone`, `Own` | `fetch_file` of the runtime's files, then of the pack's own |
| `Cancel`, `Stop` | `Manager::cancel`; the run sees the flag while it downloads and while it waits; `Drop for Claim` gives the claim back (`ReleaseOnStop`) |
| `RemoveStart`, `RemoveDone` | `Manager::remove` under the `changing` lock: waits for its own run, then keeps what the closure of another running or complete pack needs (`KeepShared`); a runtime that is loaded (`still_loaded`) only gets the marker `.remove` (`MarkLoaded`) |
| `Load` | `model::environment` at the first use of a ready pack; the runtime is never unloaded while the app runs |
| `Blocked` | `Manager::run` finds the marker and ends with "Restart the app to go on" (`MarkerBlocks`) |
| `Restart` | the user restarts the app: `purge_marked` deletes the folder, and the switch's `start` installs what is turned on (`ResumeAtStart`) |

| Config | Changed | Kind | Expected |
|---|---|---|---|
| SharedPackCode | nothing: 2 packs, a runtime of 2 chunks, 2 cancels, 2 removals | current code | ok |
| SharedPackNoClaim | Claims FALSE | mutation | OneWriter |
| SharedPackClaimKept | ReleaseOnStop FALSE | mutation | AskedGetsReady (liveness) |
| SharedPackRuntimeGone | KeepShared FALSE | mutation | OtherStaysReady |
| SharedPackLoadedDeleted | MarkLoaded FALSE | mutation | LoadedStaysWhole |
| SharedPackMarkerMissed | MarkerBlocks FALSE | mutation | NothingIntoMarked |
| SharedPackNoResume | ResumeAtStart FALSE | mutation | AskedGetsReady (liveness) |

Left out: a failed download (the claim is given back like after a cancel), checksums and quits at any other moment (`ModelDownload`).

## SaveOriginal

**Download** in the viewer's ⋮ menu for a photo that is only on the server (`src-tauri/src/server/download.rs` `Server::save_original`), against an account switch or sign-out while the bytes arrive, a lost connection, a failed rename, a failed remove of the part file, a quit and a new start of the app.

Promise: the picked file holds its old content or the whole original (`TargetWhole`); no part is written and no rename starts while another account or none is signed in (`SavedForAsker`); the download's own part file is gone when it ends (`NoPartLeft`); an old part file of an earlier run never survives a successful start (`OldPartsSwept`).

The account check before the rename and the rename are two steps (`CheckCommit`, `Rename`), as in the code: a switch between them still renames the bytes the asking account fetched. `Remove` may fail and `Quit` may cut a download off; both leave a part file in `left`, tagged with the run (pid) that wrote it. `Restart` is a new run, and `Age` makes a leftover part at least 10 minutes old.

The sweep is narrower than "every leftover part": `sweep_stale_parts` only runs once the server answered (the success path of `Start`), and only takes part files of the same target name that another pid wrote at least 10 minutes ago. A part the running app left after a failed remove stays until a later run sweeps it, and the model allows that. All downloads in the model go to one target; parts of other targets are out of scope.

| Action | Code |
|---|---|
| `Start` | `is_account` and the request; on a 2xx answer, `sweep_stale_parts(target)` before the part file is created |
| `Write` | one `res.chunk()` written to the hidden `.lpview-part` file next to the target (`spawn_blocking`), after `is_account` |
| `Lost` | the server stops sending (60 s idle read timeout) or a read or write fails |
| `CheckCommit`, `Rename`, `RenameFails` | `sync_all`, `is_account`, then `filelock::lock_for_write` and `rename_retrying` over the target |
| `Remove` | `remove_file` of the part file on any failure; it may fail |
| `Quit`, `Restart` | the app quits mid-download; the app starts again with a new pid |
| `Age` | 10 minutes pass for a leftover part (`STALE_PART_AGE`) |
| `Switch` | `signed_in`, `signed_out` |

| Config | Direct | CheckEachChunk | CheckAtCommit | Sweep | Chunks | MaxSwitch | MaxRuns | Kind | Expected |
|---|---|---|---|---|---|---|---|---|---|
| SaveOriginal | FALSE | TRUE | TRUE | TRUE | 3 | 2 | 2 | current code | ok |
| SaveOriginalBig | FALSE | TRUE | TRUE | TRUE | 4 | 4 | 3 | current code, more parts, switches and runs | ok |
| SaveOriginalDirect | TRUE | TRUE | TRUE | TRUE | 3 | 2 | 2 | mutation | TargetWhole |
| SaveOriginalNoCommitCheck | FALSE | TRUE | FALSE | TRUE | 3 | 2 | 2 | mutation | SavedForAsker |
| SaveOriginalUnchecked | FALSE | FALSE | FALSE | TRUE | 3 | 2 | 2 | mutation | SavedForAsker |
| SaveOriginalNoSweep | FALSE | TRUE | TRUE | FALSE | 3 | 2 | 2 | mutation | OldPartsSwept |

## MapTiles

The OpenStreetMap tiles of the desktop's maps (`apps/desktop/src-tauri/src/osm.rs`): the webview asks `lpview://localhost/osm/z/x/y.png`, and Rust answers from its own disk cache or downloads the tile from `tile.openstreetmap.org` with the app's User-Agent, as OpenStreetMap's tile usage policy asks. Last confirmed against the code of feat/desktop-offline-map after review 2.

Promise: a tile is downloaded once at a time however many requests ask for it (`OneDownloadPerTile`), no more than two tiles download at once (`TwoAtATime`), and every request gets an answer (`AllAnswered`): the tile, a stale copy when the download fails, an error when there is neither (never while a copy is on disk: `NoErrorWithATileOnDisk`), or "unwanted" (HTTP 204) when every map that asked for it moved on before it got a download slot (never while one still wants it: `NeverDropAWantedTile`). While openstreetmap.org asks to wait, nothing downloads (`NeverFetchWhilePaused`).

| Action | Code |
|---|---|
| `Read` | `OsmTiles::get`: `read_cached`; a tile before its keep-until is the answer |
| `Join` | `get` under the `waiting` lock: a follower of the download already running (a `oneshot` sender), or the leader that inserts the tile |
| `ReadAgain` | `OsmTiles::lead`: `read_cached` again, since the previous leader may have written the tile between `Read` and `Join`; a fresh tile answers the leader and its followers |
| `Leave` | `map_tiles_wanted` (`OsmTiles::want`): the map sends a view without the tile |
| `Rewant` | a later `map_tiles_wanted` has the tile again |
| `Acquire` | `lead`: a permit of `slots` (`MAX_DOWNLOADS`, 2), then `wanted`: if no request waiting for the tile still wants it, all are answered "unwanted"; then, while `paused_until` is ahead, the stale copy or an error answers without a download |
| `Finish` | the fetch answers; success writes the tile with `keep_until` (the server's `max-age`, at least 7 days), failure serves the stale copy the leader read, if there was one; the tile leaves `waiting` and every follower gets the leader's answer |
| `Refuse` | the fetch answers 429/403/418 (`Fetched::Refused`): `paused_until` moves ahead (`back_off`), the stale copy or an error answers |
| `Resume` | `paused_until` passes |
| `Expire` | a cached tile passes its keep-until |

Requests 1 and 2 ask for tile 1, requests 3 and 4 for tiles 2 and 3; each tile may start cached (stale) or not; one download may fail or be refused; any request's map may move on and come back.

| Config | Coalesce | Limit | AnswerFollowers | Reread | DropAsksFollowers | HonourPause | Kind | Expected |
|---|---|---|---|---|---|---|---|---|
| MapTilesCode | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| MapTilesNoCoalesce | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | mutation | OneDownloadPerTile |
| MapTilesNoLimit | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | mutation | TwoAtATime |
| MapTilesFollowersForgotten | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | mutation | liveness |
| MapTilesNoReread | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | mutation | NoErrorWithATileOnDisk |
| MapTilesDropAsksLeaderOnly | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | mutation | NeverDropAWantedTile |
| MapTilesIgnorePause | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | mutation | NeverFetchWhilePaused |

The model leaves out the size cap's sweep (it only deletes files, which a later request downloads again; it runs on its own blocking task, one at a time, after the write and outside the download slot), the webview's own HTTP cache, and the Places map asking again for a tile that answered 204 or failed (a new request on the next settled view).

## EditedPictures

The queue that renders edited pictures (`apps/desktop/src-tauri/src/editing/queue.rs`, `apps/desktop/src/lib/imageCache.ts`). A view that moves on sends `edited_give_up` with the picture, not the request. Promises: a view that still waits is never refused because another one gave up (`NeverRefused`); nothing is rendered that nobody waits for when it starts (`NothingUnwanted`); a waiting view gets its picture (`Answered`).

| Action | Code |
|---|---|
| `Ask` | `submit`: the memory cache, the picture's job, or a new job with a ticket |
| `Leave`, `GiveUp` | `imageCache.ts` `notWanted` -> `edited_give_up` -> `State::give_up`: the job goes once all its requests gave up (`CountAll`) |
| `Start`, `Finish` | `work`: answers a job only when its ticket is the one it took (`TicketCheck`); full sizes go in front of the queue |
| `Reuse` | `work`: a picture that was made meanwhile is not rendered again |

| Config | Changed | Kind | Expected |
|---|---|---|---|
| EditedPicturesCode | | current code | ok |
| EditedPicturesNoTicket | `TicketCheck` FALSE | mutation: a cancelled render answers the request that asked for the same picture again | NeverRefused |
| EditedPicturesGiveUpAny | `CountAll` FALSE | mutation: one view that moves on cancels the picture for the others | NeverRefused |

Last confirmed against the code at feat/desktop-offline-editor.

## EditSource

Loading a photo into the editor (`apps/desktop/src-tauri/src/editing/sources.rs`): one decoder thread, one request that can wait, numbered requests. Promises: an open editor's request is never refused, also when the message of the editor that closed before it arrives late (`OpenIsNotRefused`); an open editor gets its photo or an error (`Answered`).

| Action | Code |
|---|---|
| `Ask` | `EditSources::ask`: takes the waiting place, and refuses the request that had it |
| `Close`, `GiveUp` | `PhotoEditor.tsx` unmounts -> `edit_source_give_up` with the last number (`NumberCheck`) |
| `Start`, `Finish`, `Panic` | `Inner::run`; a decoder that panics is caught (`Catch`) |

| Config | Changed | Kind | Expected |
|---|---|---|---|
| EditSourceCode | | current code | ok |
| EditSourceAnyNumber | `NumberCheck` FALSE | mutation: closing one editor refuses whatever waits, also the next editor's photo | OpenIsNotRefused |
| EditSourceNoCatch | `Catch` FALSE | mutation: a decoder that panics ends the thread, and the editor loads forever | liveness |

Last confirmed against the code at feat/desktop-offline-editor.

## ExportCopy

**Export a copy** of an edited photo (`apps/desktop/src-tauri/src/editing/export.rs`) while another program writes the photo or takes a name in its folder, and while a second export of it runs (the app makes one copy at a time; the model does not rely on it). Promises: no existing file is replaced (`NothingOverwritten`); a copy shows the photo the edit was made for (`OfTheEditedPhoto`); an export ends (`Ends`).

| Action | Code |
|---|---|
| `Open` | `export`: the file's stamp, compared with the edit's size and time (`FirstCheck`) |
| `Read`, `Check` | `rendered`, then the stamp again (`SecondCheck`) |
| `Look`, `Publish` | `publish`: the next name that is free, then `move_to_free_name`, which fails when the name was taken meanwhile (`MoveRefusesTaken`) |
| `Rewrite`, `TakeName` | another program |

| Config | Changed | Kind | Expected |
|---|---|---|---|
| ExportCopyCode | | current code | ok |
| ExportCopyNoFirstCheck | `FirstCheck` FALSE | mutation: an export does not compare the file with the one the edit was made for | OfTheEditedPhoto |
| ExportCopyNoSecondCheck | `SecondCheck` FALSE | mutation: an export does not look at the file again after it read the picture | OfTheEditedPhoto |
| ExportCopyMoveReplaces | `MoveRefusesTaken` FALSE | mutation: the copy is moved over a name that was taken since it was found free | NothingOverwritten |

Last confirmed against the code at feat/desktop-offline-editor.
