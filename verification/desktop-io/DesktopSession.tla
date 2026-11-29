--------------------------- MODULE DesktopSession ---------------------------
(* Desktop session (apps/desktop/src/server/session.ts) on the shared
   transport's single-flight refresh (packages/api-client/src/transport/client.ts:153-186),
   with the Rust mirror of the access token (server_set_access, src-tauri server/mod.rs:220).
   Tokens are named by the user they belong to.
   Promise: the JS session and Rust never hold an access token of anyone but the
   signed-in user, and hold none after sign-out; and a refusal of a refresh token
   that is no longer stored never signs the current account out.
   Fix: the code. refreshToken stores the answer only if getRefreshToken() still
   returns the token it sent, and a 401 clears the tokens only if no other
   session's refresh token is stored now (client.ts ownedByAnotherSession).       *)
EXTENDS Naturals

CONSTANTS Users, Fix, MaxSignIns

None == "none"

VARIABLES user, refresh, access, rust, flight, signIns, kicked

vars == <<user, refresh, access, rust, flight, signIns, kicked>>

Init ==
  /\ user = None /\ refresh = None /\ access = None /\ rust = None
  /\ flight = None /\ signIns = 0 /\ kicked = FALSE

\* refreshToken(): reads getRefreshToken() and POSTs it (client.ts:157-165), from
\* authHeader (expiry close, :194) or after a 401 (:232).
StartRefresh ==
  /\ refresh # None /\ flight = None
  /\ flight' = refresh
  /\ UNCHANGED <<user, refresh, access, rust, signIns, kicked>>

\* The answer: tokens.setAccessToken(access) -> setAccess (session.ts:53-62) -> server_set_access.
\* The fix stores it only if getRefreshToken() still returns the token that was sent.
RefreshOk ==
  /\ flight # None
  /\ IF Fix /\ refresh # flight
       THEN UNCHANGED <<access, rust>>
       ELSE access' = flight /\ rust' = flight
  /\ flight' = None
  /\ UNCHANGED <<user, refresh, signIns, kicked>>

\* The server refuses the refresh (401: the token was blacklisted at sign-out or
\* expired). The request's 401 runs clearTokens -> forget -> server_signed_out
\* (client.ts, session.ts:64-77, mod.rs:224). The fix skips it when another
\* session's refresh token is stored now.
RefreshRefused ==
  /\ flight # None
  /\ IF Fix /\ refresh # None /\ refresh # flight
       THEN UNCHANGED <<user, refresh, access, rust, kicked>>
       ELSE /\ kicked' = (kicked \/ (user # None /\ refresh # flight))
            /\ user' = None /\ refresh' = None /\ access' = None /\ rust' = None
  /\ flight' = None
  /\ UNCHANGED signIns

\* signOut (session.ts:135): forget() clears JS, server_signed_out clears Rust tokens (mod.rs:224).
SignOut ==
  /\ user # None
  /\ user' = None /\ refresh' = None /\ access' = None /\ rust' = None
  /\ UNCHANGED <<flight, signIns, kicked>>

\* signIn (session.ts:116): login, server_signed_in, setAccess.
SignIn(u) ==
  /\ user = None /\ signIns < MaxSignIns
  /\ user' = u /\ refresh' = u /\ access' = u /\ rust' = u
  /\ signIns' = signIns + 1
  /\ UNCHANGED <<flight, kicked>>

Next == StartRefresh \/ RefreshOk \/ RefreshRefused \/ SignOut \/ \E u \in Users : SignIn(u)

Spec == Init /\ [][Next]_vars

TypeOK == /\ {user, refresh, access, rust} \subseteq Users \cup {None}
          /\ flight \in Users \cup {None}
          /\ kicked \in BOOLEAN

OwnTokenOnly == /\ access \in {None, user}
                /\ rust \in {None, user}
NeverSignsOutAnotherSession == ~kicked
NoForeignWhileSignedIn == user # None => (access \in {None, user} /\ rust \in {None, user})
=============================================================================
