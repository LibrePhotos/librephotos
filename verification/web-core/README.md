# web-core

TLA+ models of the web app's core: the shared token refresh (`packages/api-client/src/transport/client.ts`) with the web's cookie token supplier (`apps/frontend/src/api_client/api.ts`) against a logout, the tab's session phase, the upload queue and where it lives, followed jobs, the move of legacy localStorage keys, and the reload after a deploy with the error reporting it holds back.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at e9df8bdc9 with the web-core fixes (fix/race-web-core) applied.

## SessionRefresh

Promise: once a logout has cleared the cookies, no tab holds an access token again, no request is sent with a token minted after it, and once no refresh or session end is under way the browser holds no HttpOnly `jwt` cookie (the server sets it on every refresh answer and clears it on the logout answer). Two tabs share the cookie jar; tab A logs out; the server may take a refresh before or after the blacklist, and the answers arrive in any order.

| Action | Code |
|---|---|
| `Request_send` | `client.ts` `request`: `authHeader` reads the access cookie, `doFetch` sends |
| `Server_answer` | the server answers 401 for the expired token |
| `Request_on401` | `request`: a 401 calls `refreshToken(session)`; with `RefreshOnlyForSession` only while the stored refresh cookie is still the one the request was sent with (`sessionOf`), otherwise the 401 stands |
| `Server_refresh` | `CustomTokenRefreshView`: a refresh token not blacklisted gets a new access token |
| `RefreshToken_resolve` | `refreshToken`: with `CheckCookieBeforeStore` the answer is stored, and the waiting requests retried, only if the refresh cookie is still the one it sent |
| `Server_retry` | the retried request reaches the server |
| `UseLogoutMutation_send`, `UseLogoutMutation_settled` | `useLogoutMutation`: with `LogoutFirst` `beginLogout()` and `clearAuthCookies()` first, then `endpoints.logout` waits for `apiClient.refreshSettled()` |
| `UseLogoutMutation_timeout` | `endpoints.logout`: with `BoundedWait` the wait ends after 10 s (`waitAtMost`); with `CancelLate` `apiClient.cancelRefreshes()` aborts the refreshes still in flight and waits for them to settle before the logout is posted |
| `Server_blacklist` | `LogoutView`: blacklist the refresh token, clear the `jwt` cookie |
| `UseLogoutMutation_onSettled` | `clearAuthCookies()`, `redirectToLogin()` |
| `ExpireSession_clear` | a tab whose refresh answer was not stored ends its session (`expireSession`), and its logout call clears the `jwt` cookie again |

Constants: `ReqsA`, `ReqsB` (requests per tab), `CheckCookieBeforeStore` (the code), `RetryWithCurrent` (the code since 1.8.0, `storedSince`: a 401 for a token that is no longer the access cookie retries with the cookie), `LogoutFirst` (the code), `RefreshOnlyForSession` (the code), `BoundedWait` (the code), `CancelLate` (the code). The model treats a cancelled refresh as one step: a fetch aborted before its answer arrived never applies that answer's `Set-Cookie`, and one that had its answer already is `RefreshToken_resolve` before the cancel.

| Config | CheckCookieBeforeStore | RetryWithCurrent | LogoutFirst | RefreshOnlyForSession | BoundedWait | CancelLate | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|---|
| SessionRefresh | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok | |
| SessionRefreshUnguarded | FALSE | FALSE | FALSE | FALSE | FALSE | FALSE | mutation | SignedOutStaysSignedOut | |
| SessionRefreshRetry | FALSE | FALSE | FALSE | FALSE | FALSE | FALSE | mutation | NoRetryAfterLogout | |
| SessionRefreshJwtLate | TRUE | FALSE | FALSE | TRUE | FALSE | FALSE | mutation | JwtGoneAfterLogout | |
| SessionRefreshCapturedToken | TRUE | FALSE | TRUE | FALSE | FALSE | FALSE | mutation (the second version of this fix) | JwtGoneAfterLogout | |
| SessionRefreshTimeout | TRUE | FALSE | TRUE | TRUE | TRUE | FALSE | mutation (the third version of this fix) | JwtGoneAfterLogout | |
| SessionRefreshStampede | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | mutation (the code before 1.8.0) | OneRefreshPerTab | #3, fixed |

- #3 (fixed in 1.8.0): a 401 that arrived after a refresh finished started a second refresh for the same expired token.

The login page sends a visitor into the app only when a refresh cookie is there (`hasLiveSession`); the model's `SignedOutStaysSignedOut` (no access token after the logout) is the stronger promise. Not modelled: a tab whose refresh answer lands after another tab logged out and signed in as someone else; it fails without touching the new session, and its `jwt` answer lasts until the new session's next refresh.

## SessionPhase

Promise: every session that ends sends the tab to the login page, even when the page load for an earlier session was refused ("Leave site?" while files upload or an edit is unsaved) and someone signed in again in that tab or another one.

| Action | Code |
|---|---|
| `ExpireSession` | `api_client/session.ts` `expireSession`, called by `handleUnauthorized` in `api.ts` with the refresh token the request was sent with (the `session` argument of `onUnauthorized`) |
| `BeforeUnload_stay` | the user stays on "Leave site?" (`useBeforeUnloadWarning`, `askBeforeLeavingWhileUploading`) |
| `LoadPage_commit` | `pageLoad.ts` `loadPage`: the login page loads and the module starts over |
| `SignIn` | `useLoginMutation` sets the cookies, in this tab or another |
| `LogoutInOtherTab`, `RefreshTokenRunsOut` | the session ends on the server |

Constants: `PhaseFollowsSession` (the code since 1.8.0: the phase belongs to the session it ended).

| Config | PhaseFollowsSession | Kind | Expected | Finding |
|---|---|---|---|---|
| SessionPhase | TRUE | current code | ok | |
| SessionPhaseLatch | FALSE | mutation (the code before 1.8.0) | EverySessionEndReachesLogin | #2, fixed |

## UploadQueue

Promise: the card's run and the worker agree, no file waits with no worker, no file is uploaded twice, a cancel starts no new request for the file in flight, and the queue drains. One worker over three files (one into an album), with chunk failures, lost completion answers, retries and cancels at any time.

| Action | Code |
|---|---|
| `Start`, `Retry`, `Cancel` | `components/upload/useUploadQueue.ts` `start`, `retry`, `cancel` |
| `CalculateMD5_done`, `UploadExists_answer`, `UploadChunk_answer` | `processOne`, `uploadFile` (`throwIfCancelled` before each chunk) |
| `CompleteUpload_albumRefused` | `completeUpload`: an album refusal completes again into the library; since 1.8.0 not after a cancel |
| `CompleteUpload_done`, `CompleteUpload_answerLost`, `FileExisting_done` | the completion's answer, and the end of `drain` |

Constants: `CheckExists` (the code: a retry asks `uploadExists` first), `CheckCancelBeforeLibraryComplete` (the code since 1.8.0).

| Config | CheckExists | CheckCancelBeforeLibraryComplete | Kind | Expected | Finding |
|---|---|---|---|---|---|
| UploadQueue | TRUE | TRUE | current code | ok | |
| UploadQueueLibraryRetry | TRUE | FALSE | mutation (the code before 1.8.0) | CancelStopsRequests | #5, fixed |
| UploadQueueBroken | FALSE | TRUE | mutation | NeverUploadedTwice | |

## UploadProviderMount

Promise: logging out or closing the tab while files upload asks first, whatever the router mounted since the upload started. The protected shell, which mounts the `UploadProvider`, unmounts on a page outside it (the user's public photos) and mounts again on the way back.

| Action | Code |
|---|---|
| `UseUploadQueue_start`, `UploadFile_chunk` | the queue's worker, which runs whatever is mounted |
| `ProtectedShell_unmount`, `ProtectedShell_mount` | `routes/_protected/route.tsx` |
| `UseLogoutGuard_requestLogout` | `useLogoutGuard`, which reads `uploadQueueStore` |
| `CloseTab` | the `beforeunload` listener of `askBeforeLeavingWhileUploading` (`index.tsx`) |

Constants: `MaxMounts`, `Chunks`, `StoreOutlivesShell` (the code since 1.8.0: one module-level store per tab).

| Config | StoreOutlivesShell | Kind | Expected | Finding |
|---|---|---|---|---|
| UploadProviderMount | TRUE | current code | ok | |
| UploadProviderMountPerShell | FALSE | mutation (the code before 1.8.0) | LogoutAsksWhileUploading | #1, fixed |
| UploadProviderMountPerShellClose | FALSE | mutation (the code before 1.8.0), tab close only | CloseAsksWhileUploading | #1, fixed |

## FollowedJob

Promise: the end of a job the tab follows is reported at most once, and eventually, however many components follow it and mount or unmount (`api_client/jobs/followedJobs.ts`, `useFollowJob`).

| Config | SettleOnce | Kind | Expected |
|---|---|---|---|
| FollowedJob | TRUE | current code | ok |
| FollowedJobBroken | FALSE | mutation | ReportedAtMostOnce |

## StorageMigration

Promise: moving a value from its legacy localStorage key never overwrites an edit saved since, and the legacy value is never lost before the user replaced it. Two tabs, each reading its own copy of the storage area, which another tab's writes reach later.

| Action | Code |
|---|---|
| `ReadRaw` | `util/storage.ts` `readRaw` |
| `WriteStored` | `writeStored`: writes the new key and removes the legacy one |
| `Propagate` | another tab's writes reach this tab's copy |

Constants: `Tabs`, `SharedView` (every tab sees every write at once), `ReadOnlyMigration` (the code since 1.8.0: the read only falls back to the legacy value).

| Config | SharedView | ReadOnlyMigration | Kind | Expected | Finding |
|---|---|---|---|---|---|
| StorageMigration | FALSE | TRUE | current code | ok | |
| StorageMigrationSharedView | TRUE | TRUE | current code, shared view | ok | |
| StorageMigrationMoveOnRead | FALSE | FALSE | mutation (the code before 1.8.0) | MigrationNeverOverwritesAnEdit | #6, fixed |

The key `lp:faces.guideRead.v1` (whether this browser closed the guide on the Faces page) needs no model of its own: it has no legacy key, and one boolean is written by a click and read when the page opens. Two tabs can only differ in whether the guide is shown once more.

## NewBuildReload

Promise: a page that outlived its new-build reload (the user stayed on "Leave site?") reports errors again once the guard time passed, and a failed load of the Sentry client does not drop every later report.

| Action | Code |
|---|---|
| `StaleChunkError` | `service/newBuildReload.ts` `reloadsForNewBuild` -> `reloadOnce` |
| `OtherError` | `service/errorReporting/reportBrowserError.ts` `reportBrowserError` -> `loadClient` |
| `EmptyError` | `reportBrowserError(undefined)` or `(null)`: an unhandled rejection without a reason |
| `BeforeUnload_stay`, `Reload_commit` | `location.reload()` refused or done |
| `Tick` | the guard time (`NEW_BUILD_RELOAD_GUARD_MS`) passes |

Constants: `LatchExpires` (the code since 1.8.0: errors are held back only for the guard time), `RetryClientLoad` (the code since 1.8.0: a failed client load is not kept), `DropEmpty` (the code since 1.9.0: a value of undefined or null is dropped, tracker issue 66), `MaxLoadFailures`.

| Config | LatchExpires | RetryClientLoad | DropEmpty | Kind | Expected | Finding |
|---|---|---|---|---|---|---|
| NewBuildReload | TRUE | TRUE | TRUE | current code | ok | |
| NewBuildReloadLatch | FALSE | TRUE | TRUE | mutation (the code before 1.8.0) | ReportsResumeAfterRefusedReload | #4, fixed |
| NewBuildReloadCachedClient | TRUE | FALSE | TRUE | mutation (the code before 1.8.0) | FailedClientLoadIsRetried | #4, fixed |
| NewBuildReloadEmptyError | TRUE | TRUE | FALSE | mutation (the code before 1.9.0) | EmptyValueNeverReported | tracker issue 66, fixed |

## UploadQueueOwner

Promise: a signed-in user never sees another user's files in the tab's upload queue, no request for a file goes with another user's session, a new token for the same user (a password change) never stops the queue, and once the sessions stop changing the tab shows the browser's user. The signed-in user changes without a page load: "Leave site?" answered with Stay during a logout or a session end, an in-app sign-in after the shell's client-side redirect to `/login`, or a sign-in or logout in another tab of the browser, which shares the cookies and runs no boundary in this tab.

| Action | Code |
|---|---|
| `Start`, `Retry` | `useUploadQueue` `start`, `retry`; the store records the refresh cookie's `user_id` at the queue session's first file (`owner()`) |
| `Take`, `Answer`, `Fail` | `drain`, `processOne`, `uploadFile`; the worker's `fenceFor`, which with `CheckPerRequest` compares the queue's owner with the refresh cookie's user before each `exists`, chunk and `complete` request, and the transport's `forUser` guard, which compares it with the `user_id` of the bearer token it is about to send |
| `SessionEnds` | `api_client/session.ts` `beginLogout`, `expireSession` -> `onSessionBoundary` -> `endSession` (`clearAtSessionBoundary` in `index.tsx`) |
| `SignIn` | `useLoginMutation` -> `beginSession` -> `onSessionBoundary` -> `endSession` |
| `ElsewhereChanges` | another tab's `useLoginMutation`, `beginLogout` or `expireSession`: the shared cookies change, and with `Signal` a message naming the user left signed in (`null` after a logout) goes out on the `librephotos-session` `BroadcastChannel` |
| `Renew` | `renew_session` (`api/accounts/sessions.py`) after a password change: new cookies for the same user, no message |
| `Deliver`, `Lose` | `followOtherTabs` -> `sessionChangedElsewhere`: for another user than the tab shows, the boundary listeners run and the page loads again, for the same user nothing happens; or the message never arrives |

Constants: `Users`, `Files`, `Chunks`, `MaxBoundaries` (boundaries in this tab and changes in other tabs together), `MaxFaults`, `MaxLost` (messages missed), `MaxRenewals`, `ClearAtBoundary` (the code since 1.8.0: a session boundary empties the queue), `FenceWorker` (the code since 1.8.0: the worker of an ended queue session sends and changes nothing), `OtherTab` (another tab can sign in or out), `Signal` (the code since 1.8.0: the session BroadcastChannel), `CheckPerRequest` (the code since 1.8.0: the owner check before each request), `KeyByUser` (the code since 1.8.0: the check compares users, not tokens).

The model checks and sends in one step. In the code the transport compares the user of the very access token it puts in the `Authorization` header, which the server reads before the `jwt` cookie, so the request goes as the user it checked; it reads no token more than an unguarded request does. `TabFollowsSession` needs every message to arrive (weak fairness on `Deliver`), so `UploadQueueOwnerLostSignal` checks the invariants only.

| Config | ClearAtBoundary | FenceWorker | OtherTab | Signal | CheckPerRequest | KeyByUser | MaxLost | MaxRenewals | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|---|---|---|
| UploadQueueOwner | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | 0 | 1 | current code | ok | |
| UploadQueueOwnerLostSignal | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | 1 | 1 | current code, a missed message | ok | |
| UploadQueueOwnerOtherTab | TRUE | TRUE | TRUE | FALSE | FALSE | TRUE | 0 | 0 | mutation (the code before this fix, #3208 included) | NoForeignSend | cross-tab sign-in, fixed |
| UploadQueueOwnerNoCheck | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | 0 | 0 | mutation | NoForeignSend | |
| UploadQueueOwnerNoSignal | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | 0 | 1 | mutation | TabFollowsSession | |
| UploadQueueOwnerRawToken | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | 0 | 1 | mutation (the first version of this fix) | RenewalKeepsUploading | |
| UploadQueueOwnerKept | FALSE | FALSE | FALSE | FALSE | FALSE | TRUE | 0 | 0 | mutation (the first version of the module store) | NoForeignSend | |
| UploadQueueOwnerKeptShown | FALSE | FALSE | FALSE | FALSE | FALSE | TRUE | 0 | 0 | mutation (the first version of the module store), card only | NoForeignItemShown | |
| UploadQueueOwnerUnfenced | TRUE | FALSE | FALSE | FALSE | FALSE | TRUE | 0 | 0 | mutation | NoForeignSend | |

## ScanRefresh

Promise (`apps/frontend/src/components/preparation/`): the timeline shows every photo a scan added without a reload (`AllShown`), also when the whole scan ran between two questions to the server.

| Action | Code |
|---|---|
| `Begin`, `Add`, `End` | the scan; `GET /api/library/preparation/` names the newest finished one (`last_finished_job`) |
| `Poll` | `LibraryRefresher`: `nextRefresh` compares the answer with its mark and invalidates the photo lists for another finished scan, and during one when the number of photos has grown by half |
| `Send`, `Receive` | TanStack Query reads the list again; an invalidation meanwhile starts it over |

A page that loaded an empty library takes any finished scan as news (`firstMark`), so one that ended between the empty list and the first answer is not lost. A page that loaded photos does not, or every visit would read the timeline twice: `EarlyEnd = FALSE` leaves that moment out, and what such a scan added shows with the next refresh. `Cadence` says which questions are sure to come. `queue`: one for every scan, because the page started it or the job queue showed it. `scan`: after the first answer only while a scan is open or was seen open, which is all a page with photos has for a scan the folder watch starts by itself and that begins and ends between two polls of the job queue. `watch`: every 15 seconds while `watch.on` (`useLibraryPreparationQuery`). The exact times are left out: every two seconds while a scan is open, every 15 on an empty timeline or while `watch.on`, else when the job queue changes or the window gets the focus. Constants: `MaxPhotos`, `MaxScans`, `Design`, `AtLoad` (photos at the page load), `EarlyEnd`, `Cadence`.

| Config | AtLoad | EarlyEnd | Kind | Expected |
|---|---|---|---|---|
| ScanRefresh | 0 | TRUE | code, `queue` | ok |
| ScanRefreshLibrary | 1 | FALSE | code, `queue` | ok |
| ScanRefreshWatched | 1 | FALSE | code, `watch` | ok |
| ScanRefreshBrokenNever | 0 | TRUE | the code before 1.8.0: nothing reads the list again | liveness AllShown |
| ScanRefreshBrokenSawRunning | 0 | TRUE | mutation: only a scan seen running counts | liveness AllShown |
| ScanRefreshUnwatched | 1 | FALSE | mutation: the cadence before `watch` with scans the watch starts | liveness AllShown |

## Needs no model

- **The message of a failed upload** (`errorMessage` in `apps/frontend/src/components/upload/useUploadQueue.ts`): the row shows the server's message of an `ApiError` (`serverMessage`) instead of its status line. It is text on an item that is already in the `error` state; what moves the queue (UploadQueue) is unchanged.
