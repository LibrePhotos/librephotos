------------------------------ MODULE DesktopSso ------------------------------
(* Single sign-on in the desktop app: the system browser and a loopback
   redirect (RFC 8252) with PKCE. session.ts signInWithSso takes a turn of
   signInTurn, makes a code_verifier and a state, server_sso_begin
   (Sso::begin, src-tauri/src/server/sso.rs) listens on a new 127.0.0.1 port as
   the next flow (an older flow's listener is closed), server_sso_wait opens the
   browser at /api/auth/sso/mobile/start/ and waits for one request to
   /sso?state=<state>: a request with another state is answered 404 and the wait
   goes on. The answer ends the flow. The code is exchanged with the verifier
   (/api/auth/sso/mobile/token/, apps/backend/api/accounts/mobile_sso.py
   redeem_code), and finishSignIn (commitSignIn) checks the turn, awaits
   server_signed_in (Rust saves the sign-in) and checks the turn again before
   JS sets the session; a turn that passed before or during the save logs that
   session out (server_signed_out in Rust first). Commits run one at a time
   (the committing chain), so a password sign-in's own commit waits for the
   one in progress.
   A password sign-in, Cancel and a sign-out take a turn of signInTurn and
   cancel the flow in Rust (server_sso_cancel; signed_out cancels it too).
   Another program on the computer, or a page the browser shows, can send
   requests to the port: Forge sends one with a guessed state and a code of
   another session.
   StateCheck: the code. FALSE: any request to /sso ends the wait.
   Pkce: the code. FALSE: a code works without its verifier.
   TurnCheck: the code. FALSE: finishSignIn keeps a session whatever happened
   since the flow began.
   Recheck: the code. FALSE: no check after the save, as before review 1.
   The browser's callback request can reach the port in parts: the request
   line first, its headers later. Sso::wait answers it and closes the
   connection; a close with part of the request still unread or still on its
   way resets the connection, and the browser shows a network error instead of
   the page that says the sign-in finished.
   WholeRequest: the code (read_target reads up to the blank line that ends
   the headers). FALSE: it answers after the request line.                   *)
EXTENDS Naturals

CONSTANTS StateCheck, Pkce, TurnCheck, Recheck, WholeRequest, MaxTurns

None == 0
NoWait == [flow |-> None, turn |-> None, st |-> "idle", forged |-> FALSE]
Nobody == [kind |-> "none", turn |-> 0]

VARIABLES turn, rustFlow, listening, wait, intent, signedIn, minted, revoked, rust, password, request, page

vars == <<turn, rustFlow, listening, wait, intent, signedIn, minted, revoked, rust, password, request, page>>

Init ==
  /\ turn = 0 /\ rustFlow = 0 /\ listening = None
  /\ wait = NoWait
  /\ intent = [kind |-> "none", turn |-> 0]
  /\ signedIn = [kind |-> "none", turn |-> 0]
  /\ minted = {} /\ revoked = {}
  /\ rust = Nobody /\ password = None
  /\ request = "none" /\ page = "none"

\* The user clicks a provider: a turn, server_sso_begin, server_sso_wait.
Begin ==
  /\ turn < MaxTurns /\ wait.st = "idle" /\ signedIn.kind = "none"
  /\ turn' = turn + 1 /\ rustFlow' = rustFlow + 1 /\ listening' = rustFlow + 1
  /\ wait' = [flow |-> rustFlow + 1, turn |-> turn + 1, st |-> "waiting", forged |-> FALSE]
  /\ intent' = [kind |-> "sso", turn |-> turn + 1]
  /\ request' = "none" /\ page' = "none"
  /\ UNCHANGED <<signedIn, minted, revoked, rust, password>>

\* A password sign-in or Cancel (the form shows only while signed out), or Log
\* out, which logs the session out: a turn, and the Rust flow is cancelled. The
\* password sign-in commits later (PasswordCommit).
OtherIntent(kind) ==
  /\ turn < MaxTurns
  /\ (kind = "signOut") = (signedIn.kind # "none")
  /\ turn' = turn + 1 /\ rustFlow' = rustFlow + 1 /\ listening' = None
  /\ intent' = [kind |-> kind, turn |-> turn + 1]
  /\ password' = IF kind = "password" THEN turn + 1 ELSE password
  /\ signedIn' = IF kind = "signOut" THEN [kind |-> "none", turn |-> turn + 1] ELSE signedIn
  /\ rust' = IF kind = "signOut" THEN [kind |-> "none", turn |-> turn + 1] ELSE rust
  /\ revoked' = IF kind = "signOut" THEN revoked \cup {signedIn.turn} ELSE revoked
  /\ UNCHANGED <<wait, minted, request, page>>

\* The password sign-in's commitSignIn, after the commit in progress.
PasswordCommit ==
  /\ password # None /\ wait.st # "saving"
  /\ IF turn = password
       THEN /\ signedIn' = [kind |-> "password", turn |-> password]
            /\ rust' = [kind |-> "password", turn |-> password]
       ELSE UNCHANGED <<signedIn, rust>>
  /\ password' = None
  /\ UNCHANGED <<turn, rustFlow, listening, wait, intent, minted, revoked, request, page>>

\* Sso::wait ends when its flow is no longer Rust's current one.
WaitCancelled ==
  /\ wait.st = "waiting" /\ wait.flow # rustFlow
  /\ wait' = NoWait
  /\ UNCHANGED <<turn, rustFlow, listening, intent, signedIn, minted, revoked, rust, password, request, page>>

\* The provider sends the browser back with the flow's own state and code:
\* the request line reaches the port, then the rest of the request.
RequestLine ==
  /\ wait.st = "waiting" /\ listening = wait.flow /\ request = "none"
  /\ request' = "line"
  /\ UNCHANGED <<turn, rustFlow, listening, wait, intent, signedIn, minted, revoked, rust, password, page>>

RequestRest ==
  /\ listening = wait.flow /\ request = "line"
  /\ request' = "whole"
  /\ UNCHANGED <<turn, rustFlow, listening, wait, intent, signedIn, minted, revoked, rust, password, page>>

\* read_target, respond and the close: the answer ends the flow.
Callback ==
  /\ wait.st = "waiting" /\ listening = wait.flow
  /\ (request = "whole" \/ (~WholeRequest /\ request = "line"))
  /\ listening' = None /\ rustFlow' = rustFlow + 1
  /\ wait' = [wait EXCEPT !.st = "code"]
  /\ page' = IF request = "whole" THEN "shown" ELSE "reset"
  /\ request' = "none"
  /\ UNCHANGED <<turn, intent, signedIn, minted, revoked, rust, password>>

\* Someone else's request to the port, with a guessed state and a foreign code.
Forge ==
  /\ wait.st = "waiting" /\ listening = wait.flow /\ ~StateCheck
  /\ listening' = None /\ rustFlow' = rustFlow + 1
  /\ wait' = [wait EXCEPT !.st = "code", !.forged = TRUE]
  /\ UNCHANGED <<turn, intent, signedIn, minted, revoked, rust, password, request, page>>

\* redeem_code: a foreign code is refused without its own verifier.
Exchange ==
  /\ wait.st = "code"
  /\ IF wait.forged /\ Pkce
       THEN /\ wait' = NoWait /\ UNCHANGED minted
       ELSE /\ wait' = [wait EXCEPT !.st = "minted"]
            /\ minted' = minted \cup {wait.turn}
  /\ UNCHANGED <<turn, rustFlow, listening, intent, signedIn, revoked, rust, password, request, page>>

Kept == [kind |-> IF wait.forged THEN "forged" ELSE "sso", turn |-> wait.turn]

\* commitSignIn, first check: a turn that already passed logs the session out;
\* else server_signed_in, and Rust holds the session.
Save ==
  /\ wait.st = "minted"
  /\ IF ~TurnCheck \/ turn = wait.turn
       THEN /\ wait' = [wait EXCEPT !.st = "saving"]
            /\ rust' = Kept
            /\ UNCHANGED revoked
       ELSE /\ revoked' = revoked \cup {wait.turn}
            /\ wait' = NoWait
            /\ UNCHANGED rust
  /\ UNCHANGED <<turn, rustFlow, listening, intent, signedIn, minted, password, request, page>>

\* After the await: check the turn again; one that passed during the save
\* signs Rust out and logs the session out.
Finish ==
  /\ wait.st = "saving"
  /\ IF ~(TurnCheck /\ Recheck) \/ turn = wait.turn
       THEN /\ signedIn' = Kept
            /\ UNCHANGED <<revoked, rust>>
       ELSE /\ revoked' = revoked \cup {wait.turn}
            /\ rust' = [kind |-> "none", turn |-> turn]
            /\ UNCHANGED signedIn
  /\ wait' = NoWait
  /\ UNCHANGED <<turn, rustFlow, listening, intent, minted, password, request, page>>

Next ==
  \/ Begin \/ WaitCancelled \/ RequestLine \/ RequestRest \/ Callback \/ Forge \/ Exchange \/ Save \/ Finish \/ PasswordCommit
  \/ \E k \in {"password", "cancel", "signOut"} : OtherIntent(k)

Spec == Init /\ [][Next]_vars

TypeOK == /\ turn \in 0..MaxTurns /\ rustFlow \in Nat /\ listening \in Nat
          /\ wait.st \in {"idle", "waiting", "code", "minted", "saving"}
          /\ rust.kind \in {"none", "sso", "password", "forged"} /\ password \in 0..MaxTurns
          /\ intent.kind \in {"none", "sso", "password", "cancel", "signOut"}
          /\ signedIn.kind \in {"none", "sso", "password", "forged"}
          /\ minted \subseteq 1..MaxTurns /\ revoked \subseteq 1..MaxTurns
          /\ request \in {"none", "line", "whole"} /\ page \in {"none", "shown", "reset"}

\* A request that is not the provider's answer to this flow never signs anyone in.
OnlyOwnCode == signedIn.kind # "forged"

\* An SSO sign-in is always the one the user asked for last.
NoStaleSignIn == signedIn.kind = "sso" => (intent.kind = "sso" /\ intent.turn = signedIn.turn)

\* Rust listens only for the flow JS is waiting on.
ListensForTheWaitOnly == listening # None => (wait.st = "waiting" /\ listening = wait.flow)

\* A session minted for a flow the user left is logged out again.
NoStraySession == \A t \in minted : t = signedIn.turn \/ t \in revoked \/ (wait.st \in {"minted", "saving"} /\ wait.turn = t)

\* Once no commit is in progress, Rust holds the session JS holds.
RustHoldsTheSession == (wait.st # "saving" /\ password = None) => rust.kind = signedIn.kind

\* The browser that brought the code back shows the page the answer sent.
TheBrowserShowsTheAnswer == page # "reset"
=============================================================================
