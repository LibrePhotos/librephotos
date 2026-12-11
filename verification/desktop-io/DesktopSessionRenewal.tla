------------------------ MODULE DesktopSessionRenewal ------------------------
(* Renewing the desktop sign-in by refresh-token rotation (#3186). DesktopSession
   names tokens by user; here they are the generations 1, 2, ... of one sign-in.
   Server: a refresh with rotate (PasswordCheckedRefreshSerializer ->
   rotated_session, apps/backend/api/accounts/tokens.py) blacklists the token
   sent and mints the next one; of two rotations of one token only the one whose
   blacklist write creates the entry gets a new token. Logout blacklists the
   token it is given; a password change blacklists every token (end_sessions).
   Client: the shared transport (packages/api-client/src/transport/client.ts)
   asks to rotate inside its single flight per refresh token (askForAccess) and
   stores the answer with setTokensFor: session.ts storeRotated first asks Rust
   (server_rotated -> Server::rotated, src-tauri/src/server/mod.rs), which under
   its keychain lock writes the keychain and its own copy only while it still
   holds the token sent; then JS takes it only while it still holds the token
   sent. A renewed token nobody stores is blacklisted (revokeUnstored). A refused
   flight clears the tokens only while the refused token is the stored one
   (session.ts refreshNow). Refreshes outside the flight never rotate and never
   clear the tokens: the edit sync's clientFor (clearTokens does nothing) and
   Rust's fresh_access.
   Sign-out: forget() in JS, server_signed_out (keychain lock), then the logout
   of the token JS held once the flights settled (endpoints.logout waits for
   refreshSettled).
   SingleFlight: the code. FALSE: two rotating flights of one token.
   RustCas: the code. FALSE: server_rotated stores whatever it is given.
   Revoke: the code. FALSE: a renewed token that is not stored is dropped.
   PlainClears: FALSE is the code. TRUE: a refused refresh outside the flight
   clears the tokens while the token it sent is still the stored one.        *)
EXTENDS Naturals, FiniteSets

CONSTANTS MaxGen, SingleFlight, RustCas, Revoke, PlainClears, MaxFlights, MaxPlain

None == 0
Gens == 1..MaxGen
Steps == {"asked", "answered", "refused", "rust", "unstored"}

VARIABLES valid, next, js, rust, key, flights, started, plain, plains, out, logout, kicked, passwordChanged

vars == <<valid, next, js, rust, key, flights, started, plain, plains, out, logout, kicked, passwordChanged>>

Init ==
  /\ valid = {1} /\ next = 2
  /\ js = 1 /\ rust = 1 /\ key = 1
  /\ flights = {} /\ started = 0
  /\ plain = None /\ plains = 0
  /\ out = "in" /\ logout = None
  /\ kicked = FALSE /\ passwordChanged = FALSE

Gots == {f.got : f \in flights}

\* The sign-in is still alive on the server: a token it holds, or one on its way to it.
Alive == (valid \cap ({js, rust} \cup Gots)) # {}

\* Clearing the tokens after a refusal: forget(EXPIRED).
Clear ==
  /\ kicked' = (kicked \/ Alive)
  /\ js' = None
  /\ out' = IF out = "in" THEN "forgot" ELSE out

\* askForAccess with rotate: a flight of the stored refresh token. Single
\* flight: never a second one of the same token.
AskRotate ==
  /\ js # None /\ out = "in" /\ started < MaxFlights
  /\ SingleFlight => ~\E f \in flights : f.sent = js
  /\ flights' = flights \cup {[id |-> started + 1, st |-> "asked", sent |-> js, got |-> None]}
  /\ started' = started + 1
  /\ UNCHANGED <<valid, next, js, rust, key, plain, plains, out, logout, kicked, passwordChanged>>

\* rotated_session: the blacklist write decides the winner. Past MaxGen the
\* server answers an access token only, as a server without rotation does.
ServerRotates(f) ==
  /\ f.st = "asked"
  /\ IF f.sent \notin valid
       THEN /\ flights' = (flights \ {f}) \cup {[f EXCEPT !.st = "refused"]}
            /\ UNCHANGED <<valid, next>>
     ELSE IF next > MaxGen
       THEN /\ flights' = flights \ {f}
            /\ UNCHANGED <<valid, next>>
     ELSE /\ valid' = (valid \ {f.sent}) \cup {next}
          /\ next' = next + 1
          /\ flights' = (flights \ {f}) \cup {[f EXCEPT !.st = "answered", !.got = next]}
  /\ UNCHANGED <<js, rust, key, started, plain, plains, out, logout, kicked, passwordChanged>>

\* storeRotated, step 1: server_rotated under the keychain lock.
StoreInRust(f) ==
  /\ f.st = "answered"
  /\ LET kept == ~RustCas \/ (rust = f.sent /\ rust # None)
     IN /\ rust' = IF kept THEN f.got ELSE rust
        /\ key' = IF kept THEN f.got ELSE key
        /\ flights' = (flights \ {f}) \cup {[f EXCEPT !.st = IF kept THEN "rust" ELSE "unstored"]}
  /\ UNCHANGED <<valid, next, js, started, plain, plains, out, logout, kicked, passwordChanged>>

\* storeRotated, step 2: JS takes it only while it still holds the token sent.
StoreInJs(f) ==
  /\ f.st = "rust"
  /\ IF js = f.sent
       THEN /\ js' = f.got /\ flights' = flights \ {f}
       ELSE /\ flights' = (flights \ {f}) \cup {[f EXCEPT !.st = "unstored"]}
            /\ UNCHANGED js
  /\ UNCHANGED <<valid, next, rust, key, started, plain, plains, out, logout, kicked, passwordChanged>>

\* revokeUnstored: the logout of a renewed token nobody stores.
DropUnstored(f) ==
  /\ f.st = "unstored"
  /\ valid' = IF Revoke THEN valid \ {f.got} ELSE valid
  /\ flights' = flights \ {f}
  /\ UNCHANGED <<next, js, rust, key, started, plain, plains, out, logout, kicked, passwordChanged>>

\* A refused flight: refreshNow clears the tokens only while the refused token is stored.
Refused(f) ==
  /\ f.st = "refused"
  /\ flights' = flights \ {f}
  /\ IF js = f.sent THEN Clear ELSE UNCHANGED <<kicked, js, out>>
  /\ UNCHANGED <<valid, next, rust, key, started, plain, plains, logout, passwordChanged>>

\* A refresh outside the flight that does not rotate reads the stored token ...
PlainAsk ==
  /\ plain = None /\ plains < MaxPlain /\ js # None /\ out = "in"
  /\ plain' = js /\ plains' = plains + 1
  /\ UNCHANGED <<valid, next, js, rust, key, flights, started, out, logout, kicked, passwordChanged>>

\* ... and its refusal changes nothing, unless PlainClears.
PlainAnswer ==
  /\ plain # None
  /\ plain' = None
  /\ IF PlainClears /\ plain \notin valid /\ js = plain THEN Clear ELSE UNCHANGED <<kicked, js, out>>
  /\ UNCHANGED <<valid, next, rust, key, flights, started, plains, logout, passwordChanged>>

\* signOut: forget() in JS, keeping the token to log out with.
SignOut ==
  /\ out = "in" /\ js # None
  /\ logout' = js /\ js' = None /\ out' = "forgot"
  /\ UNCHANGED <<valid, next, rust, key, flights, started, plain, plains, kicked, passwordChanged>>

\* server_signed_out under the keychain lock (also after a refusal's forget).
RustSignedOut ==
  /\ out = "forgot"
  /\ rust' = None /\ key' = None /\ out' = "rustOut"
  /\ UNCHANGED <<valid, next, js, flights, started, plain, plains, logout, kicked, passwordChanged>>

\* endpoints.logout, after the flights settled.
Logout ==
  /\ out = "rustOut" /\ flights = {}
  /\ valid' = valid \ {logout}
  /\ out' = "done"
  /\ UNCHANGED <<next, js, rust, key, flights, started, plain, plains, logout, kicked, passwordChanged>>

\* A password change ends every sign-in (end_sessions).
PasswordChange ==
  /\ ~passwordChanged
  /\ valid' = {} /\ passwordChanged' = TRUE
  /\ UNCHANGED <<next, js, rust, key, flights, started, plain, plains, out, logout, kicked>>

Next ==
  \/ AskRotate \/ PlainAsk \/ PlainAnswer
  \/ SignOut \/ RustSignedOut \/ Logout \/ PasswordChange
  \/ \E f \in flights : ServerRotates(f) \/ StoreInRust(f) \/ StoreInJs(f) \/ DropUnstored(f) \/ Refused(f)

Spec == Init /\ [][Next]_vars

TypeOK == /\ valid \subseteq Gens /\ next \in 1..(MaxGen + 1)
          /\ {js, rust, key, plain, logout} \subseteq Gens \cup {None}
          /\ \A f \in flights : f.st \in Steps /\ f.sent \in Gens /\ f.got \in Gens \cup {None}
          /\ started \in 0..MaxFlights /\ plains \in 0..MaxPlain
          /\ out \in {"in", "forgot", "rustOut", "done"}
          /\ kicked \in BOOLEAN /\ passwordChanged \in BOOLEAN

Quiet == flights = {} /\ plain = None

\* Rust's copy and the keychain change together.
KeychainFollowsRust == key = rust

\* A renewal never signs the app out while the server still accepts its sign-in.
NeverSignsOutALiveSession == ~kicked

\* Once nothing is in flight, JS, Rust and the keychain hold the same token.
OneTokenWhenQuiet == (Quiet /\ out = "in") => (js = rust /\ rust = key)

\* After a sign-out, the keychain is empty and the server accepts none of the sign-in's tokens.
SignOutEndsEverything == (Quiet /\ out = "done") => (key = None /\ valid = {})

\* Every token the server accepts is held, or on its way to being stored or revoked.
NoOrphanToken == \A g \in valid : g \in {js, rust, logout} \cup Gots \cup {f.sent : f \in flights}
=============================================================================
