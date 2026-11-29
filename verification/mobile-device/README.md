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
| MobileSessionFixed | TRUE | TRUE | fixed model | ok |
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

| Config | KeepOnTransient | Kind | Expected |
|---|---|---|---|
| AuthFlip | TRUE | current code | ok |
| AuthFlipFixed | TRUE | fixed model | ok |
| AuthFlipClears | FALSE | mutation | SignedOutOnlyWhenRefused |
