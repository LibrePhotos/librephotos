---------------------------- MODULE SessionRefresh ----------------------------
(***************************************************************************)
(* The web transport's token refresh against a logout, in two tabs that    *)
(* share the cookie jar (packages/api-client/src/transport/client.ts with  *)
(* the web's cookieTokens, apps/frontend/src/api_client/api.ts:25-30).     *)
(*                                                                         *)
(* Each request is sent with the access cookie it read (authHeader), the   *)
(* server answers 401 for the expired token, and the request calls         *)
(* refreshToken(), single-flight per tab (refreshInFlight). The refresh    *)
(* reads the refresh cookie, the server answers it, and the answer is      *)
(* stored with tokens.setAccessToken; every request waiting on it retries  *)
(* at once with the new token (client.ts:233-237), in the same task, so    *)
(* resolve and retry-send are one step here.                               *)
(*                                                                         *)
(* Tab A logs out: useLogoutMutation posts the refresh token to            *)
(* /auth/token/blacklist/, and onSettled runs clearAuthCookies() and       *)
(* redirectToLogin(). The server blacklists the refresh token; access      *)
(* tokens are never revoked (LogoutView, librephotos/urls.py:205-214).     *)
(* The server may take a refresh before or after the blacklist, and the    *)
(* answers may arrive in any order.                                        *)
(*                                                                         *)
(* CheckCookieBeforeStore: the code -- refreshToken stores its answer, and *)
(* retries the waiting requests, only if the refresh cookie is still the   *)
(* one it sent.                                                            *)
(* RetryWithCurrent: the code since 1.8.0 (storedSince) -- a 401 for a    *)
(* token that is no longer the                                             *)
(* access cookie retries with the cookie instead of refreshing again.      *)
(*                                                                         *)
(* jwt: the HttpOnly cookie the server sets on every refresh answer (Set-  *)
(* Cookie, CustomTokenRefreshView) and clears on the logout answer         *)
(* (LogoutView). The browser applies it whatever the script decides.       *)
(* LogoutFirst: the code -- useLogoutMutation clears the cookies, waits    *)
(* for this tab's refresh to settle (refreshSettled), then posts the       *)
(* logout, so no refresh answer of this tab lands after the jwt was        *)
(* cleared. Another tab whose refresh answer is not stored ends its own    *)
(* session (expireSession), and its logout clears the jwt again.           *)
(* sessionOf: the refresh token a request captured when it was sent.       *)
(* RefreshOnlyForSession: the code -- a 401 refreshes only while the       *)
(* stored refresh cookie is still the one the request was sent with; with  *)
(* nothing stored the session ended and the 401 stands. Before, a request  *)
(* sent before the logout refreshed with its captured token after the       *)
(* cookies were cleared, and the answer re-set the jwt cookie.             *)
(* BoundedWait: the code -- endpoints.logout waits at most 10 s for         *)
(* refreshSettled (waitAtMost), then posts the logout anyway.              *)
(* CancelLate: the code -- a refresh still in flight when that wait ends   *)
(* is cancelled (cancelRefreshes aborts its fetch and settles it) before   *)
(* the logout is posted, so its answer can no longer set the jwt cookie    *)
(* after the logout cleared it. Without it a refresh answered after the    *)
(* timeout re-sets the jwt cookie, and this tab, ending, never clears it.  *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS ReqsA, ReqsB, CheckCookieBeforeStore, RetryWithCurrent, LogoutFirst, RefreshOnlyForSession,
          BoundedWait, CancelLate

Tabs == {"A", "B"}
Reqs == ReqsA \cup ReqsB
TabOf(r) == IF r \in ReqsA THEN "A" ELSE "B"

VARIABLES access, refreshCk, blacklisted, req, sentWith, refresh, refreshes,
          logout, loggedOut, wroteAfterLogout, jwt, clearing, sessionOf

vars == <<access, refreshCk, blacklisted, req, sentWith, refresh, refreshes,
          logout, loggedOut, wroteAfterLogout, jwt, clearing, sessionOf>>

Tokens == {"none", "old", "new"}

TypeOK ==
  /\ access \in Tokens
  /\ refreshCk \in {"none", "r"}
  /\ blacklisted \in BOOLEAN
  /\ req \in [Reqs -> {"idle", "sent", "got401", "waiting", "retried", "ok", "failed"}]
  /\ sentWith \in [Reqs -> Tokens]
  /\ refresh \in [Tabs -> {"none", "inflight", "ok", "refused"}]
  /\ refreshes \in [Tabs -> 0..3]
  /\ logout \in {"idle", "waiting", "sent", "answered", "settled"}
  /\ loggedOut \in BOOLEAN
  /\ wroteAfterLogout \in BOOLEAN
  /\ jwt \in Tokens
  /\ clearing \in [Tabs -> BOOLEAN]
  /\ sessionOf \in [Reqs -> {"none", "r"}]

Init ==
  /\ access = "old"
  /\ refreshCk = "r"
  /\ blacklisted = FALSE
  /\ req = [r \in Reqs |-> "idle"]
  /\ sentWith = [r \in Reqs |-> "none"]
  /\ refresh = [t \in Tabs |-> "none"]
  /\ refreshes = [t \in Tabs |-> 0]
  /\ logout = "idle"
  /\ loggedOut = FALSE
  /\ wroteAfterLogout = FALSE
  /\ jwt = "old"
  /\ clearing = [t \in Tabs |-> FALSE]
  /\ sessionOf = [r \in Reqs |-> "none"]

(* client.ts:201-229 request: authHeader reads the access cookie, doFetch sends. *)
Request_send(r) ==
  /\ req[r] = "idle" /\ ~loggedOut
  /\ req' = [req EXCEPT ![r] = "sent"]
  /\ sentWith' = [sentWith EXCEPT ![r] = access]
  /\ sessionOf' = [sessionOf EXCEPT ![r] = refreshCk]
  /\ UNCHANGED <<access, refreshCk, blacklisted, refresh, refreshes, logout, loggedOut, wroteAfterLogout, jwt, clearing>>

(* The server: the expired (old) or no token is a 401, the new one is taken. *)
Server_answer(r) ==
  /\ req[r] = "sent"
  /\ req' = [req EXCEPT ![r] = IF sentWith[r] = "new" THEN "ok" ELSE "got401"]
  /\ UNCHANGED <<access, refreshCk, blacklisted, sentWith, refresh, refreshes, logout, loggedOut, wroteAfterLogout, jwt, clearing, sessionOf>>

(* client.ts:232-233: a 401 calls refreshToken(), which joins the tab's    *)
(* flight or starts one that reads the refresh cookie (client.ts:154-158). *)
(* No refresh cookie: null, the 401 stands (client.ts:240-255).            *)
Request_on401(r) ==
  LET t == TabOf(r) IN
  /\ req[r] = "got401"
  /\ IF RetryWithCurrent /\ access \notin {"none", sentWith[r]}
     THEN /\ req' = [req EXCEPT ![r] = "retried"]
          /\ sentWith' = [sentWith EXCEPT ![r] = access]
          /\ wroteAfterLogout' = (wroteAfterLogout \/ loggedOut)
          /\ UNCHANGED <<refresh, refreshes>>
     ELSE IF RefreshOnlyForSession /\ (refreshCk = "none" \/ sessionOf[r] # refreshCk)
     THEN /\ req' = [req EXCEPT ![r] = "failed"]
          /\ UNCHANGED <<refresh, refreshes, sentWith, wroteAfterLogout>>
     ELSE IF refresh[t] # "none"
     THEN /\ req' = [req EXCEPT ![r] = "waiting"]
          /\ UNCHANGED <<refresh, refreshes, sentWith, wroteAfterLogout>>
     ELSE IF sessionOf[r] = "none"
     THEN /\ req' = [req EXCEPT ![r] = "failed"]
          /\ UNCHANGED <<refresh, refreshes, sentWith, wroteAfterLogout>>
     ELSE /\ req' = [req EXCEPT ![r] = "waiting"]
          /\ refresh' = [refresh EXCEPT ![t] = "inflight"]
          /\ refreshes' = [refreshes EXCEPT ![t] = IF access = "new" THEN @ + 1 ELSE @]
          /\ UNCHANGED <<sentWith, wroteAfterLogout>>
  /\ UNCHANGED <<access, refreshCk, blacklisted, logout, loggedOut, jwt, clearing, sessionOf>>

(* CustomTokenRefreshView: a refresh token not blacklisted gets a new access token. *)
Server_refresh(t) ==
  /\ refresh[t] = "inflight"
  /\ refresh' = [refresh EXCEPT ![t] = IF blacklisted THEN "refused" ELSE "ok"]
  /\ UNCHANGED <<access, refreshCk, blacklisted, req, sentWith, refreshes, logout, loggedOut, wroteAfterLogout, jwt, clearing, sessionOf>>

(* client.ts:166-185: the answer arrives; setAccessToken, then             *)
(* refreshInFlight = null, and each waiting request of the tab retries     *)
(* with the new token (client.ts:234-237) or fails with its 401.           *)
Ending(t) == t = "A" /\ (loggedOut \/ (LogoutFirst /\ logout # "idle"))

RefreshToken_resolve(t) ==
  /\ refresh[t] \in {"ok", "refused"}
  /\ LET stored == refresh[t] = "ok" /\ (~CheckCookieBeforeStore \/ refreshCk = "r")
         waiting == {r \in Reqs : TabOf(r) = t /\ req[r] = "waiting"}
         stale == CheckCookieBeforeStore /\ refresh[t] = "ok" /\ ~stored
     IN /\ access' = IF stored THEN "new" ELSE access
        /\ jwt' = IF refresh[t] = "ok" THEN "new" ELSE jwt
        /\ clearing' = [clearing EXCEPT ![t] = @ \/ (stale /\ ~Ending(t))]
        /\ req' = [r \in Reqs |-> IF r \in waiting THEN (IF stored THEN "retried" ELSE "failed") ELSE req[r]]
        /\ sentWith' = [r \in Reqs |-> IF r \in waiting /\ stored THEN "new" ELSE sentWith[r]]
        /\ wroteAfterLogout' = (wroteAfterLogout \/ (stored /\ waiting # {} /\ loggedOut))
  /\ refresh' = [refresh EXCEPT ![t] = "none"]
  /\ UNCHANGED <<refreshCk, blacklisted, refreshes, logout, loggedOut, sessionOf>>

(* The retried request reaches the server: the new token is taken. *)
Server_retry(r) ==
  /\ req[r] = "retried"
  /\ req' = [req EXCEPT ![r] = "ok"]
  /\ UNCHANGED <<access, refreshCk, blacklisted, sentWith, refresh, refreshes, logout, loggedOut, wroteAfterLogout, jwt, clearing, sessionOf>>

(* useLogoutMutation: reads the refresh cookie; with LogoutFirst it clears *)
(* the cookies at once and waits for this tab's refresh (refreshSettled).   *)
UseLogoutMutation_send ==
  /\ logout = "idle" /\ refreshCk = "r"
  /\ IF LogoutFirst
     THEN /\ logout' = "waiting" /\ access' = "none" /\ refreshCk' = "none"
     ELSE /\ logout' = "sent" /\ UNCHANGED <<access, refreshCk>>
  /\ UNCHANGED <<blacklisted, req, sentWith, refresh, refreshes, loggedOut, wroteAfterLogout, jwt, clearing, sessionOf>>

UseLogoutMutation_settled ==
  /\ logout = "waiting" /\ refresh["A"] = "none"
  /\ logout' = "sent"
  /\ UNCHANGED <<access, refreshCk, blacklisted, req, sentWith, refresh, refreshes, loggedOut, wroteAfterLogout, jwt, clearing, sessionOf>>

(* waitAtMost ran out: with CancelLate the refresh's fetch is aborted, its *)
(* waiting requests fail, and the flight settles before the logout is sent. *)
UseLogoutMutation_timeout ==
  /\ BoundedWait /\ logout = "waiting" /\ refresh["A"] # "none"
  /\ logout' = "sent"
  /\ IF CancelLate
     THEN /\ refresh' = [refresh EXCEPT !["A"] = "none"]
          /\ req' = [r \in Reqs |-> IF TabOf(r) = "A" /\ req[r] = "waiting" THEN "failed" ELSE req[r]]
     ELSE UNCHANGED <<refresh, req>>
  /\ UNCHANGED <<access, refreshCk, blacklisted, sentWith, refreshes, loggedOut, wroteAfterLogout, jwt, clearing, sessionOf>>

(* expireSession in a tab whose refresh answer was not stored: its logout  *)
(* call (logOutOnServer) clears the jwt cookie.                             *)
ExpireSession_clear(t) ==
  /\ clearing[t]
  /\ jwt' = "none" /\ clearing' = [clearing EXCEPT ![t] = FALSE]
  /\ UNCHANGED <<access, refreshCk, blacklisted, req, sentWith, refresh, refreshes, logout, loggedOut, wroteAfterLogout, sessionOf>>

(* LogoutView: blacklist the refresh token, clear the jwt cookie. *)
Server_blacklist ==
  /\ logout = "sent"
  /\ blacklisted' = TRUE /\ logout' = "answered" /\ jwt' = "none"
  /\ UNCHANGED <<access, refreshCk, req, sentWith, refresh, refreshes, loggedOut, wroteAfterLogout, clearing, sessionOf>>

(* useLogoutMutation.ts:15-19 onSettled: clearAuthCookies(), redirectToLogin(). *)
UseLogoutMutation_onSettled ==
  /\ logout = "answered"
  /\ logout' = "settled" /\ loggedOut' = TRUE
  /\ access' = "none" /\ refreshCk' = "none"
  /\ UNCHANGED <<blacklisted, req, sentWith, refresh, refreshes, wroteAfterLogout, jwt, clearing, sessionOf>>

Next ==
  \/ \E r \in Reqs : Request_send(r) \/ Server_answer(r) \/ Request_on401(r) \/ Server_retry(r)
  \/ \E t \in Tabs : Server_refresh(t) \/ RefreshToken_resolve(t) \/ ExpireSession_clear(t)
  \/ UseLogoutMutation_send \/ UseLogoutMutation_settled \/ UseLogoutMutation_timeout
  \/ Server_blacklist \/ UseLogoutMutation_onSettled

Spec == Init /\ [][Next]_vars

(* After the logout no tab holds an access token: the login page reads the *)
(* access cookie (LoginForm.tsx:23,52 via useIsAuthenticatedQuery) and     *)
(* sends a visitor who has one straight back into the app.                  *)
SignedOutStaysSignedOut == loggedOut => access = "none"

(* Once the logout settled and no tab has a refresh or a session end      *)
(* under way, the browser holds no jwt cookie (media views read it).        *)
JwtGoneAfterLogout ==
  (loggedOut /\ \A t \in Tabs : refresh[t] = "none" /\ ~clearing[t]) => jwt = "none"

(* No request is sent with a token minted after the logout settled. *)
NoRetryAfterLogout == ~wroteAfterLogout

(* One expiry, one refresh: no tab refreshes again once a new access      *)
(* token is in the cookie (refreshes counts only those redundant ones).    *)
OneRefreshPerTab == \A t \in Tabs : refreshes[t] = 0
=============================================================================
