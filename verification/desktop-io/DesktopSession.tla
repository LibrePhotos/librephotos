--------------------------- MODULE DesktopSession ---------------------------
(* Desktop session (apps/desktop/src/server/session.ts) on the shared
   transport's refresh (packages/api-client/src/transport/client.ts), with the
   Rust mirror of the access token (server_set_access, src-tauri server/mod.rs)
   and the keychain delete on sign-out (server_signed_out), and the thumbnails Rust
   fetches with that mirror (Server::media). Every user has a server of their own, and
   addr is the owner of the address Rust has stored; it outlives a sign-out.
   Tokens are named by the user they belong to.
   Promise: the JS session and Rust never hold an access token of anyone but the
   signed-in user, and hold none after sign-out; and the refusal of a refresh
   token that is no longer stored never signs the current account out.
   A thumbnail request never takes one server's token to another.
   Guard: the code. A refresh stores its answer only if the stored refresh token
   is still the one it sent (setAccessTokenFor), and a 401 clears the tokens only
   if no other session's refresh token is stored now (ownedByAnotherSession).
   Keyed: the code. Refreshes are single-flight per refresh token, so a request
   of one session never waits on, or shares the answer of, another session's
   refresh.
   Together: the code. A thumbnail request takes the address and the token in one
   step (media_session). FALSE: the code before, which checked the address, read the
   disk cache and then took whatever token was stored.
   A media request the server answers with 401, with or without a token, is
   retried once, after Rust refreshes the access token itself
   (Server::fresh_access). Refreshes take turns, and each reads the tokens once
   its turn comes, so the one request of the model stands for any of them. Its
   refresh token only ever goes to its own server.
   RetryTogether: the code. fresh_access reads the address and the refresh
   token in one step. FALSE: it checks the address, then reads the token.
   RetryGuard: the code. The new access token is kept, and the request retried,
   only if the stored refresh token is still the one sent.                         *)
EXTENDS Naturals

CONSTANTS Users, Guard, Keyed, Together, MaxSignIns, RetryTogether, RetryGuard

None == "none"

VARIABLES user, refresh, access, rust, flights, waits, signIns, kicked,
          addr, joining, thumb

vars == <<user, refresh, access, rust, flights, waits, signIns, kicked, addr, joining, thumb>>

NoThumb == [step |-> "idle", to |-> None, token |-> None, sent |-> None]

Init ==
  /\ user = None /\ refresh = None /\ access = None /\ rust = None
  /\ flights = {} /\ waits = {} /\ signIns = 0 /\ kicked = FALSE
  /\ addr = None /\ joining = None /\ thumb = NoThumb

\* A refresh of the stored token with no request waiting on it: authHeader
\* (expiry close) or session.ts refreshNow.
StartRefresh ==
  /\ refresh # None /\ refresh \notin flights
  /\ flights' = flights \cup {refresh}
  /\ UNCHANGED <<user, refresh, access, rust, waits, signIns, kicked, addr, joining, thumb>>

\* A request of the signed-in session got a 401 and waits for a refresh
\* (client.ts refreshToken(session)). Keyed: the flight of its own refresh
\* token. Not keyed: whichever flight is running, else one of its own.
Await401 ==
  /\ refresh # None
  /\ IF Keyed \/ flights = {}
       THEN /\ waits' = waits \cup {<<refresh, refresh>>}
            /\ flights' = flights \cup {refresh}
       ELSE \E f \in flights : waits' = waits \cup {<<refresh, f>>} /\ flights' = flights
  /\ UNCHANGED <<user, refresh, access, rust, signIns, kicked, addr, joining, thumb>>

\* The answer: setAccessToken -> setAccess (session.ts) -> server_set_access.
RefreshOk(f) ==
  /\ f \in flights
  /\ IF Guard /\ refresh # f
       THEN UNCHANGED <<access, rust>>
       ELSE access' = f /\ rust' = f
  /\ flights' = flights \ {f}
  /\ waits' = {w \in waits : w[2] # f}
  /\ UNCHANGED <<user, refresh, signIns, kicked, addr, joining, thumb>>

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
  /\ UNCHANGED <<signIns, addr, joining, thumb>>

\* signOut (session.ts): forget() clears JS, server_signed_out clears Rust and the keychain.
SignOut ==
  /\ user # None
  /\ user' = None /\ refresh' = None /\ access' = None /\ rust' = None
  /\ UNCHANGED <<flights, waits, signIns, kicked, addr, joining, thumb>>

\* signIn (session.ts): the login succeeded, and Server::signed_in forgets the old
\* tokens and stores the address. The keychain write comes before the next step.
\* The window offers a sign-in only when nobody is signed in, so rust is None here
\* already and no invariant rests on rust' = None; the Rust test
\* a_new_address_is_never_seen_with_the_former_tokens checks that step.
SignInAddress(u) ==
  /\ user = None /\ joining = None /\ signIns < MaxSignIns
  /\ joining' = u /\ addr' = u /\ rust' = None
  /\ signIns' = signIns + 1
  /\ UNCHANGED <<user, refresh, access, flights, waits, kicked, thumb>>

\* The rest of Server::signed_in stores the tokens, then signIn sets the session.
SignIn(u) ==
  /\ joining = u
  /\ user' = u /\ refresh' = u /\ access' = u /\ rust' = u
  /\ joining' = None
  /\ UNCHANGED <<flights, waits, signIns, kicked, addr, thumb>>

\* Server::media: the web view asks for a thumbnail, whose URL must lie under the
\* stored address. The page can show the old server's thumbnails after a sign-out.
ThumbAsked ==
  /\ thumb.step = "idle" /\ addr # None
  /\ thumb' = IF Together
                THEN [step |-> "sent", to |-> addr, token |-> rust, sent |-> None]
                ELSE [step |-> "cache", to |-> addr, token |-> None, sent |-> None]
  /\ UNCHANGED <<user, refresh, access, rust, flights, waits, signIns, kicked, addr, joining>>

\* Not together: the disk cache does not have it, and the token is read only now.
ThumbToken ==
  /\ thumb.step = "cache"
  /\ thumb' = [thumb EXCEPT !.step = "sent", !.token = rust]
  /\ UNCHANGED <<user, refresh, access, rust, flights, waits, signIns, kicked, addr, joining>>

ThumbAnswered ==
  /\ thumb.step \in {"sent", "resent"}
  /\ thumb' = NoThumb
  /\ UNCHANGED <<user, refresh, access, rust, flights, waits, signIns, kicked, addr, joining>>

\* The server answered the first try with 401: Server::fresh_access. It gives up
\* when the address is another now; with a newer access token stored it retries
\* with that; else it sends the stored refresh token to the request's server.
ThumbRefused ==
  /\ thumb.step = "sent"
  /\ thumb' = IF addr # thumb.to THEN NoThumb
              ELSE IF ~RetryTogether THEN [thumb EXCEPT !.step = "checked"]
              ELSE IF refresh = None THEN NoThumb
              ELSE IF rust # thumb.token THEN [thumb EXCEPT !.step = "resent", !.token = rust]
              ELSE [thumb EXCEPT !.step = "refreshing", !.sent = refresh]
  /\ UNCHANGED <<user, refresh, access, rust, flights, waits, signIns, kicked, addr, joining>>

\* Not together: the refresh token is read after the address was checked.
ThumbReadRefresh ==
  /\ thumb.step = "checked"
  /\ thumb' = IF refresh = None THEN NoThumb ELSE [thumb EXCEPT !.step = "refreshing", !.sent = refresh]
  /\ UNCHANGED <<user, refresh, access, rust, flights, waits, signIns, kicked, addr, joining>>

\* The server's new access token. Guarded: kept, and the request retried with it,
\* only while the refresh token sent is still stored; stored in Rust only if no
\* newer access token came meanwhile.
ThumbRefreshed ==
  /\ thumb.step = "refreshing"
  /\ LET current == ~RetryGuard \/ refresh = thumb.sent
     IN /\ rust' = IF current /\ (~RetryGuard \/ rust = thumb.token) THEN thumb.sent ELSE rust
        /\ thumb' = IF current THEN [thumb EXCEPT !.step = "resent", !.token = thumb.sent] ELSE NoThumb
  /\ UNCHANGED <<user, refresh, access, flights, waits, signIns, kicked, addr, joining>>

ThumbRefreshFailed ==
  /\ thumb.step = "refreshing"
  /\ thumb' = NoThumb
  /\ UNCHANGED <<user, refresh, access, rust, flights, waits, signIns, kicked, addr, joining>>

Next ==
  \/ StartRefresh \/ Await401 \/ SignOut
  \/ \E f \in Users : RefreshOk(f) \/ RefreshRefused(f)
  \/ \E u \in Users : SignInAddress(u) \/ SignIn(u)
  \/ ThumbAsked \/ ThumbToken \/ ThumbAnswered
  \/ ThumbRefused \/ ThumbReadRefresh \/ ThumbRefreshed \/ ThumbRefreshFailed

Spec == Init /\ [][Next]_vars

TypeOK == /\ {user, refresh, access, rust} \subseteq Users \cup {None}
          /\ flights \subseteq Users
          /\ waits \subseteq Users \X Users
          /\ kicked \in BOOLEAN
          /\ {addr, joining} \subseteq Users \cup {None}
          /\ thumb \in [step : {"idle", "cache", "sent", "checked", "refreshing", "resent"},
                        to : Users \cup {None}, token : Users \cup {None}, sent : Users \cup {None}]

OwnTokenOnly == /\ access \in {None, user}
                /\ rust \in {None, user}
NeverSignsOutAnotherSession == ~kicked
ThumbTokenStaysHome == thumb.token \in {None, thumb.to}
RefreshStaysHome == thumb.sent \in {None, thumb.to}
NoForeignWhileSignedIn == user # None => (access \in {None, user} /\ rust \in {None, user})
=============================================================================
