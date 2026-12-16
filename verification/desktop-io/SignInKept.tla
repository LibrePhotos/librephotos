----------------------------- MODULE SignInKept -----------------------------
(* The desktop sign-in against a system keychain that can refuse
   (src-tauri/src/server/mod.rs signed_in, rotated, signed_out, and the start of
   the app). On Linux the Secret Service may not run or stay locked.
   Tokens are the numbers 1, 2, ... in the order the server mints them.
   named is the account in the settings file, held the refresh token Rust has in
   memory, stored the keychain entry of each account, told whether the account
   panel shows UNSAVED_SIGN_IN, open whether the keychain answers.
   Promise: an app that names an account right after its sign-in also holds the
   token of that sign-in (NamedIsSignedIn), and as long as the next start would
   not find the token the app holds, the person has been told (Told).
   Keeps: the code. FALSE: the code before, where signed_in gave up after the
   settings named the new account when the keychain refused the token.
   Tells: the code. FALSE: the refusal is only written to the log.               *)
EXTENDS Naturals

CONSTANTS Users, MaxToken, Keeps, Tells

None == "none"
NoToken == 0

VARIABLES named, held, stored, told, open, minted, signed

vars == <<named, held, stored, told, open, minted, signed>>

Init ==
  /\ named = None /\ held = NoToken /\ stored = [u \in Users |-> NoToken]
  /\ told = FALSE /\ open \in BOOLEAN /\ minted = 0 /\ signed = FALSE

Toggle == open' = ~open /\ UNCHANGED <<named, held, stored, told, minted, signed>>

Cleared == IF open /\ named # None THEN [stored EXCEPT ![named] = NoToken] ELSE stored

\* Server::signed_in, one step under the keychain lock.
SignIn(u) ==
  /\ minted < MaxToken
  /\ minted' = minted + 1
  /\ named' = u
  /\ stored' = IF open THEN [Cleared EXCEPT ![u] = minted + 1] ELSE Cleared
  /\ held' = IF open \/ Keeps THEN minted + 1 ELSE NoToken
  /\ told' = (~open /\ Keeps /\ Tells)
  /\ signed' = TRUE
  /\ UNCHANGED open

\* Server::rotated, one step under the keychain lock.
Rotate ==
  /\ held # NoToken /\ minted < MaxToken
  /\ minted' = minted + 1
  /\ held' = minted + 1
  /\ stored' = IF open THEN [stored EXCEPT ![named] = minted + 1] ELSE stored
  /\ told' = (~open /\ Tells)
  /\ UNCHANGED <<named, open, signed>>

SignOut ==
  /\ named # None
  /\ stored' = Cleared
  /\ named' = None /\ held' = NoToken /\ told' = FALSE /\ signed' = FALSE
  /\ UNCHANGED <<open, minted>>

Restart ==
  /\ held' = IF open /\ named # None THEN stored[named] ELSE NoToken
  /\ told' = FALSE /\ signed' = FALSE
  /\ UNCHANGED <<named, stored, open, minted>>

Next == Toggle \/ (\E u \in Users : SignIn(u)) \/ Rotate \/ SignOut \/ Restart

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ named \in Users \cup {None} /\ held \in 0..MaxToken
  /\ stored \in [Users -> 0..MaxToken] /\ told \in BOOLEAN /\ open \in BOOLEAN
  /\ minted \in 0..MaxToken /\ signed \in BOOLEAN

NamedIsSignedIn == signed => held # NoToken

Told == (held # NoToken /\ stored[named] # held) => told
=============================================================================
