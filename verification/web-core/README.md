# web-core

TLA+ models of the web app's session and transport: the shared token refresh (`packages/api-client/src/transport/client.ts`) with the web's cookie token supplier (`apps/frontend/src/api_client/api.ts`), against a logout.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 002f132c5 with the session-end fix (fix/race-session-end) applied.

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

Constants: `ReqsA`, `ReqsB` (requests per tab), `CheckCookieBeforeStore` (the code), `RetryWithCurrent` (the proposed fix for finding 3: a 401 for a token that is no longer the access cookie retries with the cookie), `LogoutFirst` (the code), `RefreshOnlyForSession` (the code), `BoundedWait` (the code), `CancelLate` (the code). The model treats a cancelled refresh as one step: a fetch aborted before its answer arrived never applies that answer's `Set-Cookie`, and one that had its answer already is `RefreshToken_resolve` before the cancel.

| Config | CheckCookieBeforeStore | RetryWithCurrent | LogoutFirst | RefreshOnlyForSession | BoundedWait | CancelLate | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|---|
| SessionRefresh | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | current code | ok | |
| SessionRefreshUnguarded | FALSE | FALSE | FALSE | FALSE | FALSE | FALSE | mutation | SignedOutStaysSignedOut | |
| SessionRefreshRetry | FALSE | FALSE | FALSE | FALSE | FALSE | FALSE | mutation | NoRetryAfterLogout | |
| SessionRefreshJwtLate | TRUE | FALSE | FALSE | TRUE | FALSE | FALSE | mutation | JwtGoneAfterLogout | |
| SessionRefreshCapturedToken | TRUE | FALSE | TRUE | FALSE | FALSE | FALSE | mutation (the second version of this fix) | JwtGoneAfterLogout | |
| SessionRefreshTimeout | TRUE | FALSE | TRUE | TRUE | TRUE | FALSE | mutation (the third version of this fix) | JwtGoneAfterLogout | |
| SessionRefreshStampede | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | current code | OneRefreshPerTab | #3 |
| SessionRefreshFixed | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | fixed model | ok | |

- #3: a 401 that arrives after a refresh finished starts a second refresh for the same expired token.

The login page sends a visitor into the app only when a refresh cookie is there (`hasLiveSession`); the model's `SignedOutStaysSignedOut` (no access token after the logout) is the stronger promise. Not modelled: a tab whose refresh answer lands after another tab logged out and signed in as someone else; it fails without touching the new session, and its `jwt` answer lasts until the new session's next refresh.
