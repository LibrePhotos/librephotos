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
(* RetryWithCurrent: proposed fix -- a 401 for a token that is no longer   *)
(* access cookie retries with the cookie instead of refreshing again.      *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS ReqsA, ReqsB, CheckCookieBeforeStore, RetryWithCurrent

Tabs == {"A", "B"}
Reqs == ReqsA \cup ReqsB
TabOf(r) == IF r \in ReqsA THEN "A" ELSE "B"

VARIABLES access, refreshCk, blacklisted, req, sentWith, refresh, refreshes,
          logout, loggedOut, wroteAfterLogout

vars == <<access, refreshCk, blacklisted, req, sentWith, refresh, refreshes,
          logout, loggedOut, wroteAfterLogout>>

Tokens == {"none", "old", "new"}

TypeOK ==
  /\ access \in Tokens
  /\ refreshCk \in {"none", "r"}
  /\ blacklisted \in BOOLEAN
  /\ req \in [Reqs -> {"idle", "sent", "got401", "waiting", "retried", "ok", "failed"}]
  /\ sentWith \in [Reqs -> Tokens]
  /\ refresh \in [Tabs -> {"none", "inflight", "ok", "refused"}]
  /\ refreshes \in [Tabs -> 0..3]
  /\ logout \in {"idle", "sent", "answered", "settled"}
  /\ loggedOut \in BOOLEAN
  /\ wroteAfterLogout \in BOOLEAN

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

(* client.ts:201-229 request: authHeader reads the access cookie, doFetch sends. *)
Request_send(r) ==
  /\ req[r] = "idle" /\ ~loggedOut
  /\ req' = [req EXCEPT ![r] = "sent"]
  /\ sentWith' = [sentWith EXCEPT ![r] = access]
  /\ UNCHANGED <<access, refreshCk, blacklisted, refresh, refreshes, logout, loggedOut, wroteAfterLogout>>

(* The server: the expired (old) or no token is a 401, the new one is taken. *)
Server_answer(r) ==
  /\ req[r] = "sent"
  /\ req' = [req EXCEPT ![r] = IF sentWith[r] = "new" THEN "ok" ELSE "got401"]
  /\ UNCHANGED <<access, refreshCk, blacklisted, sentWith, refresh, refreshes, logout, loggedOut, wroteAfterLogout>>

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
     ELSE IF refresh[t] # "none"
     THEN /\ req' = [req EXCEPT ![r] = "waiting"]
          /\ UNCHANGED <<refresh, refreshes, sentWith, wroteAfterLogout>>
     ELSE IF refreshCk = "none"
     THEN /\ req' = [req EXCEPT ![r] = "failed"]
          /\ UNCHANGED <<refresh, refreshes, sentWith, wroteAfterLogout>>
     ELSE /\ req' = [req EXCEPT ![r] = "waiting"]
          /\ refresh' = [refresh EXCEPT ![t] = "inflight"]
          /\ refreshes' = [refreshes EXCEPT ![t] = IF access = "new" THEN @ + 1 ELSE @]
          /\ UNCHANGED <<sentWith, wroteAfterLogout>>
  /\ UNCHANGED <<access, refreshCk, blacklisted, logout, loggedOut>>

(* CustomTokenRefreshView: a refresh token not blacklisted gets a new access token. *)
Server_refresh(t) ==
  /\ refresh[t] = "inflight"
  /\ refresh' = [refresh EXCEPT ![t] = IF blacklisted THEN "refused" ELSE "ok"]
  /\ UNCHANGED <<access, refreshCk, blacklisted, req, sentWith, refreshes, logout, loggedOut, wroteAfterLogout>>

(* client.ts:166-185: the answer arrives; setAccessToken, then             *)
(* refreshInFlight = null, and each waiting request of the tab retries     *)
(* with the new token (client.ts:234-237) or fails with its 401.           *)
RefreshToken_resolve(t) ==
  /\ refresh[t] \in {"ok", "refused"}
  /\ LET stored == refresh[t] = "ok" /\ (~CheckCookieBeforeStore \/ refreshCk = "r")
         waiting == {r \in Reqs : TabOf(r) = t /\ req[r] = "waiting"}
     IN /\ access' = IF stored THEN "new" ELSE access
        /\ req' = [r \in Reqs |-> IF r \in waiting THEN (IF stored THEN "retried" ELSE "failed") ELSE req[r]]
        /\ sentWith' = [r \in Reqs |-> IF r \in waiting /\ stored THEN "new" ELSE sentWith[r]]
        /\ wroteAfterLogout' = (wroteAfterLogout \/ (stored /\ waiting # {} /\ loggedOut))
  /\ refresh' = [refresh EXCEPT ![t] = "none"]
  /\ UNCHANGED <<refreshCk, blacklisted, refreshes, logout, loggedOut>>

(* The retried request reaches the server: the new token is taken. *)
Server_retry(r) ==
  /\ req[r] = "retried"
  /\ req' = [req EXCEPT ![r] = "ok"]
  /\ UNCHANGED <<access, refreshCk, blacklisted, sentWith, refresh, refreshes, logout, loggedOut, wroteAfterLogout>>

(* useLogoutMutation.ts:7 endpoints.logout posts the refresh cookie (tab A). *)
UseLogoutMutation_send ==
  /\ logout = "idle" /\ refreshCk = "r"
  /\ logout' = "sent"
  /\ UNCHANGED <<access, refreshCk, blacklisted, req, sentWith, refresh, refreshes, loggedOut, wroteAfterLogout>>

(* LogoutView: blacklist the refresh token, clear the jwt cookie. *)
Server_blacklist ==
  /\ logout = "sent"
  /\ blacklisted' = TRUE /\ logout' = "answered"
  /\ UNCHANGED <<access, refreshCk, req, sentWith, refresh, refreshes, loggedOut, wroteAfterLogout>>

(* useLogoutMutation.ts:15-19 onSettled: clearAuthCookies(), redirectToLogin(). *)
UseLogoutMutation_onSettled ==
  /\ logout = "answered"
  /\ logout' = "settled" /\ loggedOut' = TRUE
  /\ access' = "none" /\ refreshCk' = "none"
  /\ UNCHANGED <<blacklisted, req, sentWith, refresh, refreshes, wroteAfterLogout>>

Next ==
  \/ \E r \in Reqs : Request_send(r) \/ Server_answer(r) \/ Request_on401(r) \/ Server_retry(r)
  \/ \E t \in Tabs : Server_refresh(t) \/ RefreshToken_resolve(t)
  \/ UseLogoutMutation_send \/ Server_blacklist \/ UseLogoutMutation_onSettled

Spec == Init /\ [][Next]_vars

(* After the logout no tab holds an access token: the login page reads the *)
(* access cookie (LoginForm.tsx:23,52 via useIsAuthenticatedQuery) and     *)
(* sends a visitor who has one straight back into the app.                  *)
SignedOutStaysSignedOut == loggedOut => access = "none"

(* No request is sent with a token minted after the logout settled. *)
NoRetryAfterLogout == ~wroteAfterLogout

(* One expiry, one refresh: no tab refreshes again once a new access      *)
(* token is in the cookie (refreshes counts only those redundant ones).    *)
OneRefreshPerTab == \A t \in Tabs : refreshes[t] = 0
=============================================================================
