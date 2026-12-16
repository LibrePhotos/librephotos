------------------------ MODULE DesktopSessionRenewal ------------------------
(* Renewing the desktop sign-in by refresh-token rotation (#3186). DesktopSession
   names tokens by user; here they are the generations 1, 2, ... of one
   renewable sign-in (one SignInFamily row on the server).
   Server (apps/backend/api/accounts/renewal.py): rotated_session, under the
   family's row lock, rotates the family's current token: blacklists it and
   mints the next one, which becomes current; the one sent becomes previous and
   a grace window of ROTATION_GRACE opens at that rotation. Within the window
   a retry with the previous token (its answer was lost) gets the same current
   successor again, re-signed from its stored claims, while it is not
   blacklisted; nothing changes on the server and the window does not move.
   Any other rotation of a blacklisted token is reuse:
   the family ends (end_family blacklists current and previous) and stays
   ended. A plain refresh of a blacklisted token is refused and, unless it is
   the current or the previous within the window, ends the family too
   (refuse_reuse). Logout (SignInEndingSerializer -> end_sign_in) ends the
   family. A password change blacklists every token (end_sessions).
   Client: the shared transport (packages/api-client/src/transport/client.ts)
   asks to rotate inside its single flight per refresh token (askForAccess) and
   stores the answer with setTokensFor: session.ts storeRotated first asks Rust
   (server_rotated -> Server::rotated, src-tauri/src/server/mod.rs), which under
   its keychain lock writes the keychain and its own copy only while it still
   holds the token sent; then JS takes it only while it still holds the token
   sent. A renewed token nobody stores is logged out (revokeUnstored), which
   ends the family, unless it is the token already stored (a replayed answer). A refused flight clears the tokens only while the refused
   token is the stored one (session.ts refreshNow). Refreshes outside the flight
   never rotate and never clear the tokens: the edit sync's clientFor
   (clearTokens does nothing) and Rust's fresh_access.
   Lose: the network drops a flight. Before the server answered, the request
   may still reach it later (wire) or never; after, the renewed token is lost.
   The client keeps the token it sent and tries again later.
   Sign-out: forget() in JS, server_signed_out (keychain lock), then the logout
   of the token JS held once the flights settled; endpoints.logout waits 10 s
   for them and then aborts the rest (Abort: a lost flight while out =
   "rustOut").
   ExpireGrace: the grace window closes. Whatever was on its way then came more
   than a minute late: slow.
   SingleFlight: the code. FALSE: two rotating flights of one token.
   RustCas: the code. FALSE: server_rotated stores whatever it is given.
   Revoke: the code. FALSE: a renewed token that is not stored is dropped.
   PlainClears: FALSE is the code. TRUE: a refused refresh outside the flight
     clears the tokens while the token it sent is still the stored one.
   Grace: the code. FALSE: no grace window; a retry after a lost answer is
     reuse.
   FamilyRevoke: the code. FALSE: logout and revokeUnstored blacklist only the
     token they send.
   LateWire: FALSE: a request the client gave up on reaches the server before
     the client's retry (5 s later) or never. TRUE: it may come after the
     retry; the code is meant to hold either way.
   Replay: the code. FALSE: a retry within the window mints a fresh successor
     and blacklists the unseen one (review 1's design).
   SkipStored: the code. FALSE: revokeUnstored logs out a replayed answer
     that is already the stored token. With a single flight no state reaches
     that case; it guards clients whose flights are not shared.                                       *)
EXTENDS Naturals, FiniteSets

CONSTANTS MaxGen, SingleFlight, RustCas, Revoke, PlainClears, Grace, FamilyRevoke, LateWire,
          Replay, SkipStored,
          MaxFlights, MaxPlain, MaxLost

None == 0
Gens == 1..MaxGen
Steps == {"asked", "answered", "refused", "rust", "unstored"}

VARIABLES valid, next, cur, prev, inGrace, ended,
          js, rust, key, flights, started, plain, plains, wire, lost, losses,
          out, logout, kicked, serverOut, slow, passwordChanged

server == <<valid, next, cur, prev, inGrace, ended>>
client == <<js, rust, key, flights, started, plain, plains, wire, lost, losses>>
ghosts == <<out, logout, kicked, serverOut, slow, passwordChanged>>
vars == <<server, client, ghosts>>

Init ==
  /\ valid = {1} /\ next = 2 /\ cur = 1 /\ prev = None /\ inGrace = FALSE /\ ended = FALSE
  /\ js = 1 /\ rust = 1 /\ key = 1
  /\ flights = {} /\ started = 0
  /\ plain = None /\ plains = 0
  /\ wire = {} /\ lost = {} /\ losses = 0
  /\ out = "in" /\ logout = None
  /\ kicked = FALSE /\ serverOut = FALSE /\ slow = FALSE /\ passwordChanged = FALSE

Gots == {f.got : f \in flights}
Sents == {f.sent : f \in flights}

\* The sign-in is still alive on the server: a token it holds, or one on its way to it.
Alive == (valid \cap ({js, rust} \cup Gots)) # {}

\* --- server ---------------------------------------------------------------

Fresh(s) == s = cur /\ s \in valid
Retried(s) == Grace /\ s = prev /\ inGrace /\ cur \in valid
Rotates(s) == ~ended /\ (Fresh(s) \/ Retried(s))

\* replayed_successor: a retry within the window gets the current token again.
Replayed(s) == Replay /\ Retried(s)

\* rotated_session: the successor. Only a fresh rotation opens the window;
\* without Replay a retry blacklists the unseen successor and mints another.
RotateServer(s) ==
  /\ valid' = (valid \ {s, cur}) \cup {next}
  /\ prev' = IF Fresh(s) THEN s ELSE prev
  /\ cur' = next /\ next' = next + 1
  /\ inGrace' = (Fresh(s) \/ inGrace)
  /\ UNCHANGED ended

EndFamily ==
  /\ valid' = {} /\ ended' = TRUE
  /\ UNCHANGED <<next, cur, prev, inGrace>>

\* A refused rotation: the current token blacklisted by a password change is
\* refused alone; any other token of a family that is still going ends it.
RefuseServer(s) ==
  IF ended \/ s = cur THEN UNCHANGED server ELSE EndFamily

\* refuse_reuse after a refused plain refresh.
Reused(s) == s \notin valid /\ ~ended /\ s # cur /\ ~(Grace /\ s = prev /\ inGrace)

LogOutOnServer(t) ==
  IF FamilyRevoke THEN EndFamily
  ELSE /\ valid' = valid \ {t}
       /\ UNCHANGED <<next, cur, prev, inGrace, ended>>

\* --- client ---------------------------------------------------------------

\* Clearing the tokens after a refusal: forget(EXPIRED).
Clear ==
  /\ kicked' = (kicked \/ Alive)
  /\ serverOut' = TRUE
  /\ js' = None
  /\ out' = IF out = "in" THEN "forgot" ELSE out

NoLateWire == LateWire \/ wire = {}

\* renewalDue: a third of the token's lifetime (days) is left, so a token
\* minted within the grace window is never due.
Due(t) == ~(inGrace /\ t = cur)

\* askForAccess with rotate: a flight of the stored refresh token. Single
\* flight: never a second one of the same token.
AskRotate ==
  /\ js # None /\ Due(js) /\ out = "in" /\ started < MaxFlights /\ NoLateWire
  /\ SingleFlight => js \notin Sents
  /\ flights' = flights \cup {[id |-> started + 1, st |-> "asked", sent |-> js, got |-> None]}
  /\ started' = started + 1
  /\ UNCHANGED <<server, js, rust, key, plain, plains, wire, lost, losses, ghosts>>

\* The server answers a flight. Past MaxGen it answers an access token only, as
\* a server without rotation does.
ServerRotates(f) ==
  /\ f.st = "asked"
  /\ IF ~Rotates(f.sent)
       THEN /\ RefuseServer(f.sent)
            /\ flights' = (flights \ {f}) \cup {[f EXCEPT !.st = "refused"]}
     ELSE IF Replayed(f.sent)
       THEN /\ flights' = (flights \ {f}) \cup {[f EXCEPT !.st = "answered", !.got = cur]}
            /\ UNCHANGED server
     ELSE IF next > MaxGen
       THEN /\ flights' = flights \ {f}
            /\ UNCHANGED server
     ELSE /\ RotateServer(f.sent)
          /\ flights' = (flights \ {f}) \cup {[f EXCEPT !.st = "answered", !.got = next]}
  /\ UNCHANGED <<js, rust, key, started, plain, plains, wire, lost, losses, ghosts>>

\* The network drops a flight; the client keeps the token it sent.
LoseStep(f) ==
  /\ f.st \in {"asked", "answered"}
  /\ flights' = flights \ {f}
  /\ wire' = IF f.st = "asked" THEN wire \cup {f.sent} ELSE wire
  /\ lost' = IF f.st = "answered" THEN lost \cup {f.got} ELSE lost
  /\ UNCHANGED <<server, js, rust, key, started, plain, plains, ghosts>>

Lose(f) == losses < MaxLost /\ LoseStep(f) /\ losses' = losses + 1

\* endpoints.logout gave the flights 10 s: cancelRefreshes aborts the rest.
Abort(f) == out = "rustOut" /\ LoseStep(f) /\ UNCHANGED losses

\* A request the client gave up on reaches the server; nobody reads the answer.
WireArrives(s) ==
  /\ s \in wire
  /\ wire' = wire \ {s}
  /\ IF Replayed(s)
       THEN UNCHANGED <<server, lost>>
     ELSE IF Rotates(s) /\ next <= MaxGen
       THEN RotateServer(s) /\ lost' = lost \cup {next}
     ELSE IF Rotates(s)
       THEN UNCHANGED <<server, lost>>
     ELSE RefuseServer(s) /\ UNCHANGED lost
  /\ UNCHANGED <<js, rust, key, flights, started, plain, plains, losses, ghosts>>

WireDropped(s) ==
  /\ s \in wire
  /\ wire' = wire \ {s}
  /\ UNCHANGED <<server, js, rust, key, flights, started, plain, plains, lost, losses, ghosts>>

\* storeRotated, step 1: server_rotated under the keychain lock.
StoreInRust(f) ==
  /\ f.st = "answered"
  /\ LET kept == ~RustCas \/ (rust = f.sent /\ rust # None)
     IN /\ rust' = IF kept THEN f.got ELSE rust
        /\ key' = IF kept THEN f.got ELSE key
        /\ flights' = (flights \ {f}) \cup {[f EXCEPT !.st = IF kept THEN "rust" ELSE "unstored"]}
  /\ UNCHANGED <<server, js, started, plain, plains, wire, lost, losses, ghosts>>

\* storeRotated, step 2: JS takes it only while it still holds the token sent.
StoreInJs(f) ==
  /\ f.st = "rust"
  /\ IF js = f.sent
       THEN /\ js' = f.got /\ flights' = flights \ {f}
       ELSE /\ flights' = (flights \ {f}) \cup {[f EXCEPT !.st = "unstored"]}
            /\ UNCHANGED js
  /\ UNCHANGED <<server, rust, key, started, plain, plains, wire, lost, losses, ghosts>>

\* revokeUnstored: the logout of a renewed token nobody stores.
DropUnstored(f) ==
  /\ f.st = "unstored"
  /\ IF Revoke /\ ~(SkipStored /\ js = f.got) THEN LogOutOnServer(f.got) ELSE UNCHANGED server
  /\ flights' = flights \ {f}
  /\ UNCHANGED <<js, rust, key, started, plain, plains, wire, lost, losses, ghosts>>

\* A refused flight: refreshNow clears the tokens only while the refused token is stored.
Refused(f) ==
  /\ f.st = "refused"
  /\ flights' = flights \ {f}
  /\ IF js = f.sent THEN Clear ELSE UNCHANGED <<kicked, serverOut, js, out>>
  /\ UNCHANGED <<server, rust, key, started, plain, plains, wire, lost, losses, logout, slow, passwordChanged>>

\* A refresh outside the flight that does not rotate reads the stored token ...
PlainAsk ==
  /\ plain = None /\ plains < MaxPlain /\ js # None /\ out = "in" /\ NoLateWire
  /\ plain' = js /\ plains' = plains + 1
  /\ UNCHANGED <<server, js, rust, key, flights, started, wire, lost, losses, ghosts>>

\* ... a refused one may end the family, and changes nothing in the app, unless PlainClears.
PlainAnswer ==
  /\ plain # None
  /\ plain' = None
  /\ IF Reused(plain) THEN EndFamily ELSE UNCHANGED server
  /\ IF PlainClears /\ plain \notin valid /\ js = plain THEN Clear ELSE UNCHANGED <<kicked, serverOut, js, out>>
  /\ UNCHANGED <<rust, key, flights, started, plains, wire, lost, losses, logout, slow, passwordChanged>>

\* signOut: forget() in JS, keeping the token to log out with.
SignOut ==
  /\ out = "in" /\ js # None
  /\ logout' = js /\ js' = None /\ out' = "forgot"
  /\ UNCHANGED <<server, rust, key, flights, started, plain, plains, wire, lost, losses, kicked, serverOut, slow, passwordChanged>>

\* server_signed_out under the keychain lock (also after a refusal's forget).
RustSignedOut ==
  /\ out = "forgot"
  /\ rust' = None /\ key' = None /\ out' = "rustOut"
  /\ UNCHANGED <<server, js, flights, started, plain, plains, wire, lost, losses, logout, kicked, serverOut, slow, passwordChanged>>

\* endpoints.logout, after the flights settled or were aborted.
Logout ==
  /\ out = "rustOut" /\ flights = {}
  /\ IF logout # None THEN LogOutOnServer(logout) ELSE UNCHANGED server
  /\ out' = "done"
  /\ UNCHANGED <<client, logout, kicked, serverOut, slow, passwordChanged>>

\* A password change ends every sign-in (end_sessions).
PasswordChange ==
  /\ ~passwordChanged
  /\ valid' = {} /\ passwordChanged' = TRUE
  /\ UNCHANGED <<next, cur, prev, inGrace, ended, client, out, logout, kicked, serverOut, slow>>

Behind == plain # None \/ wire # {} \/ flights # {} \/ (js # None /\ js # cur)

\* A minute passes: the grace window closes.
ExpireGrace ==
  /\ inGrace
  /\ inGrace' = FALSE
  /\ slow' = (slow \/ Behind)
  /\ UNCHANGED <<valid, next, cur, prev, ended, client, out, logout, kicked, serverOut, passwordChanged>>

Next ==
  \/ AskRotate \/ PlainAsk \/ PlainAnswer
  \/ SignOut \/ RustSignedOut \/ Logout \/ PasswordChange \/ ExpireGrace
  \/ \E f \in flights :
       ServerRotates(f) \/ StoreInRust(f) \/ StoreInJs(f) \/ DropUnstored(f) \/ Refused(f)
       \/ Lose(f) \/ Abort(f)
  \/ \E s \in wire : WireArrives(s) \/ WireDropped(s)

Spec == Init /\ [][Next]_vars

TypeOK == /\ valid \subseteq Gens /\ next \in 1..(MaxGen + 1)
          /\ cur \in Gens /\ prev \in Gens \cup {None}
          /\ inGrace \in BOOLEAN /\ ended \in BOOLEAN
          /\ {js, rust, key, plain, logout} \subseteq Gens \cup {None}
          /\ \A f \in flights : f.st \in Steps /\ f.sent \in Gens /\ f.got \in Gens \cup {None}
          /\ wire \subseteq Gens /\ lost \subseteq Gens
          /\ started \in 0..MaxFlights /\ plains \in 0..MaxPlain /\ losses \in 0..MaxLost
          /\ out \in {"in", "forgot", "rustOut", "done"}
          /\ kicked \in BOOLEAN /\ serverOut \in BOOLEAN /\ slow \in BOOLEAN /\ passwordChanged \in BOOLEAN

Quiet == flights = {} /\ plain = None

\* Rust's copy and the keychain change together.
KeychainFollowsRust == key = rust

\* A renewal never signs the app out while the server still accepts its sign-in.
NeverSignsOutALiveSession == ~kicked

\* The server ends the sign-in under the app only after a password change, or
\* when a request or a retry came more than a minute late.
NoNeedlessSignOut == serverOut => (passwordChanged \/ slow)

\* The server accepts at most one token of the sign-in: a retry blacklists the lost one.
OneLiveToken == Cardinality(valid) <= 1

\* Once nothing is in flight, JS, Rust and the keychain hold the same token.
OneTokenWhenQuiet == (Quiet /\ out = "in") => (js = rust /\ rust = key)

\* After a sign-out, the keychain is empty and the server accepts none of the
\* sign-in's tokens, now or later: not one whose answer was lost or aborted.
SignOutEndsEverything == (flights = {} /\ out = "done") => (key = None /\ valid = {})

\* Every token the server accepts is held, on its way, or lost and ended by the next use of the sign-in.
NoOrphanToken == \A g \in valid : g \in {js, rust, logout} \cup Gots \cup Sents \cup wire \cup lost
=============================================================================
