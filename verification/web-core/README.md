# web-core

TLA+ models of the web app's session and transport: the shared token refresh (`packages/api-client/src/transport/client.ts`) with the web's cookie token supplier (`apps/frontend/src/api_client/api.ts`), against a logout.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 002f132c5 with the session-end fix (fix/race-session-end) applied.

## SessionRefresh

Promise: once a logout has cleared the cookies, no tab holds an access token again and no request is sent with a token minted after it. Two tabs share the cookie jar; tab A logs out; the server may take a refresh before or after the blacklist, and the answers arrive in any order.

| Action | Code |
|---|---|
| `Request_send` | `client.ts` `request`: `authHeader` reads the access cookie, `doFetch` sends |
| `Server_answer` | the server answers 401 for the expired token |
| `Request_on401` | `request`: a 401 calls `refreshToken()`, which joins the tab's flight or starts one that reads the refresh cookie |
| `Server_refresh` | `CustomTokenRefreshView`: a refresh token not blacklisted gets a new access token |
| `RefreshToken_resolve` | `refreshToken`: with `CheckCookieBeforeStore` the answer is stored, and the waiting requests retried, only if the refresh cookie is still the one it sent |
| `Server_retry` | the retried request reaches the server |
| `UseLogoutMutation_send`, `Server_blacklist`, `UseLogoutMutation_onSettled` | `useLogoutMutation`: blacklist, then `clearAuthCookies()` and `redirectToLogin()` |

Constants: `ReqsA`, `ReqsB` (requests per tab), `CheckCookieBeforeStore` (the code), `RetryWithCurrent` (the proposed fix for finding 3: a 401 for a token that is no longer the access cookie retries with the cookie).

| Config | CheckCookieBeforeStore | RetryWithCurrent | Kind | Expected | Finding |
|---|---|---|---|---|---|
| SessionRefresh | TRUE | FALSE | current code | ok | |
| SessionRefreshUnguarded | FALSE | FALSE | mutation | SignedOutStaysSignedOut | |
| SessionRefreshRetry | FALSE | FALSE | mutation | NoRetryAfterLogout | |
| SessionRefreshStampede | TRUE | FALSE | current code | OneRefreshPerTab | #3 |
| SessionRefreshFixed | TRUE | TRUE | fixed model | ok | |

- #3: a 401 that arrives after a refresh finished starts a second refresh for the same expired token.

The login page sends a visitor into the app only for a refresh cookie that has not expired (`hasLiveSession`); the model's `SignedOutStaysSignedOut` (no access token after the logout) is the stronger promise.
