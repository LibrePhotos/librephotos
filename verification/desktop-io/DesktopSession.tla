--------------------------- MODULE DesktopSession ---------------------------
(* Desktop session (apps/desktop/src/server/session.ts) on the shared
   transport's refresh (packages/api-client/src/transport/client.ts), with the
   Rust mirror of the access token (server_set_access, src-tauri server/mod.rs:220)
   and the keychain delete on sign-out (server_signed_out, mod.rs:224-226).
   Tokens are named by the user they belong to.
   Promise: the JS session and Rust never hold an access token of anyone but the
   signed-in user, and hold none after sign-out; and the refusal of a refresh
   token that is no longer stored never signs the current account out.
   Guard: the code. A refresh stores its answer only if the stored refresh token
   is still the one it sent (setAccessTokenFor), and a 401 clears the tokens only
   if no other session's refresh token is stored now (ownedByAnotherSession).
   Keyed: the code. Refreshes are single-flight per refresh token, so a request
   of one session never waits on, or shares the answer of, another session's
   refresh.                                                                       *)
EXTENDS Naturals

CONSTANTS Users, Guard, Keyed, MaxSignIns

None == "none"

VARIABLES user, refresh, access, rust, flights, waits, signIns, kicked

vars == <<user, refresh, access, rust, flights, waits, signIns, kicked>>

Init ==
  /\ user = None /\ refresh = None /\ access = None /\ rust = None
  /\ flights = {} /\ waits = {} /\ signIns = 0 /\ kicked = FALSE

\* A refresh of the stored token with no request waiting on it: authHeader
\* (expiry close) or session.ts refreshNow.
StartRefresh ==
  /\ refresh # None /\ refresh \notin flights
  /\ flights' = flights \cup {refresh}
  /\ UNCHANGED <<user, refresh, access, rust, waits, signIns, kicked>>

\* A request of the signed-in session got a 401 and waits for a refresh
\* (client.ts refreshToken(session)). Keyed: the flight of its own refresh
\* token. Not keyed: whichever flight is running, else one of its own.
Await401 ==
  /\ refresh # None
  /\ IF Keyed \/ flights = {}
       THEN /\ waits' = waits \cup {<<refresh, refresh>>}
            /\ flights' = flights \cup {refresh}
       ELSE \E f \in flights : waits' = waits \cup {<<refresh, f>>} /\ flights' = flights
  /\ UNCHANGED <<user, refresh, access, rust, signIns, kicked>>

\* The answer: setAccessToken -> setAccess (session.ts) -> server_set_access.
RefreshOk(f) ==
  /\ f \in flights
  /\ IF Guard /\ refresh # f
       THEN UNCHANGED <<access, rust>>
       ELSE access' = f /\ rust' = f
  /\ flights' = flights \ {f}
  /\ waits' = {w \in waits : w[2] # f}
  /\ UNCHANGED <<user, refresh, signIns, kicked>>

\* The server refuses the refresh (401: blacklisted at sign-out, or expired).
\* Every request whose refresh it was keeps its 401: clearTokens -> forget ->
\* server_signed_out, unless (Guard) another session's refresh token is stored.
RefreshRefused(f) ==
  /\ f \in flights
  /\ LET sessions == {f} \cup {w[1] : w \in {v \in waits : v[2] = f}}
         signsOut == \E s \in sessions : ~(Guard /\ refresh # None /\ refresh # s)
     IN IF signsOut
          THEN /\ kicked' = (kicked \/ (user # None /\ refresh # f))
               /\ user' = None /\ refresh' = None /\ access' = None /\ rust' = None
          ELSE UNCHANGED <<user, refresh, access, rust, kicked>>
  /\ flights' = flights \ {f}
  /\ waits' = {w \in waits : w[2] # f}
  /\ UNCHANGED signIns

\* signOut (session.ts): forget() clears JS, server_signed_out clears Rust and the keychain.
SignOut ==
  /\ user # None
  /\ user' = None /\ refresh' = None /\ access' = None /\ rust' = None
  /\ UNCHANGED <<flights, waits, signIns, kicked>>

\* signIn (session.ts): login, server_signed_in, setAccess.
SignIn(u) ==
  /\ user = None /\ signIns < MaxSignIns
  /\ user' = u /\ refresh' = u /\ access' = u /\ rust' = u
  /\ signIns' = signIns + 1
  /\ UNCHANGED <<flights, waits, kicked>>

Next ==
  \/ StartRefresh \/ Await401 \/ SignOut
  \/ \E f \in Users : RefreshOk(f) \/ RefreshRefused(f)
  \/ \E u \in Users : SignIn(u)

Spec == Init /\ [][Next]_vars

TypeOK == /\ {user, refresh, access, rust} \subseteq Users \cup {None}
          /\ flights \subseteq Users
          /\ waits \subseteq Users \X Users
          /\ kicked \in BOOLEAN

OwnTokenOnly == /\ access \in {None, user}
                /\ rust \in {None, user}
NeverSignsOutAnotherSession == ~kicked
NoForeignWhileSignedIn == user # None => (access \in {None, user} /\ rust \in {None, user})
=============================================================================
