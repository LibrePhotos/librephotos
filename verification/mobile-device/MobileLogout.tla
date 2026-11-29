----------------------------- MODULE MobileLogout -----------------------------
(***************************************************************************)
(* The steps of a mobile logout, with the app killed between any two of    *)
(* them, and what the next start makes of it.                              *)
(*                                                                         *)
(* Durable (the code): ProfileScreen -> stores/auth.ts logOut ->            *)
(* features/auth/session.ts endSession -> sync/account.ts leaveAccount:    *)
(* mark logout_pending in app_meta, stop the drain and wait for it, tell   *)
(* the server (best effort: offline, a 5xx or a timeout only shows a        *)
(* message), clear the tokens, delete the thumbnail files and the image    *)
(* cache, then wipeLocalData, which drops the marker with the data. At the *)
(* next start (DatabaseGate, the background task: enterStoredAccount) a     *)
(* pending marker finishes the logout; otherwise stored tokens sign the    *)
(* app in. A refused refresh (onAuthError -> endedByServer) finishes a      *)
(* pending logout too, and otherwise only stops syncing and keeps the data *)
(* for the same account.                                                    *)
(*                                                                         *)
(* ~Durable (the first version of the fix): useLogoutMutation's onSuccess, *)
(* so nothing happens when the server cannot be told; then stop, clear the *)
(* tokens, wipe, delete the files; no marker, so a start with tokens signs *)
(* in and one without keeps the data.                                       *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Durable, MaxCrashes

VARIABLES pc, asked, marker, tokens, data, files, blacklisted, crashes

vars == <<pc, asked, marker, tokens, data, files, blacklisted, crashes>>

Steps == {"in", "stop", "tell", "clear", "files", "wipe", "out", "boot"}

TypeOK ==
  /\ pc \in Steps
  /\ {asked, marker, tokens, data, files, blacklisted} \subseteq BOOLEAN
  /\ crashes \in 0..MaxCrashes

Init ==
  /\ pc = "in" /\ asked = FALSE /\ marker = FALSE
  /\ tokens = TRUE /\ data = TRUE /\ files = TRUE /\ blacklisted = FALSE
  /\ crashes = 0

After(step) ==
  IF Durable
  THEN CASE step = "stop" -> "tell" [] step = "tell" -> "clear" [] step = "clear" -> "files"
         [] step = "files" -> "wipe" [] OTHER -> "out"
  ELSE CASE step = "tell" -> "stop" [] step = "stop" -> "clear" [] step = "clear" -> "wipe"
         [] step = "wipe" -> "files" [] OTHER -> "out"

\* The user taps Log out.
AskLogout ==
  /\ pc = "in"
  /\ asked' = TRUE
  /\ IF Durable THEN marker' = TRUE /\ pc' = "stop" ELSE pc' = "tell" /\ UNCHANGED marker
  /\ UNCHANGED <<tokens, data, files, blacklisted, crashes>>

\* stopSync(): cancel the drain and wait for it.
Stop ==
  /\ pc = "stop" /\ pc' = After("stop")
  /\ UNCHANGED <<asked, marker, tokens, data, files, blacklisted, crashes>>

\* POST /auth/token/blacklist/; ok = the server answered.
Tell(ok) ==
  /\ pc = "tell"
  /\ blacklisted' = (blacklisted \/ ok)
  /\ pc' = IF Durable \/ ok THEN After("tell") ELSE "in"
  /\ UNCHANGED <<asked, marker, tokens, data, files, crashes>>

Clear ==
  /\ pc = "clear" /\ tokens' = FALSE /\ pc' = After("clear")
  /\ UNCHANGED <<asked, marker, data, files, blacklisted, crashes>>

Files ==
  /\ pc = "files" /\ files' = FALSE /\ pc' = After("files")
  /\ UNCHANGED <<asked, marker, tokens, data, blacklisted, crashes>>

\* wipeLocalData: one batch, app_meta (and the marker) with it.
Wipe ==
  /\ pc = "wipe" /\ data' = FALSE /\ marker' = FALSE /\ pc' = After("wipe")
  /\ UNCHANGED <<asked, tokens, files, blacklisted, crashes>>

Kill ==
  /\ pc \notin {"in", "out", "boot"} /\ crashes < MaxCrashes
  /\ pc' = "boot" /\ crashes' = crashes + 1
  /\ UNCHANGED <<asked, marker, tokens, data, files, blacklisted>>

\* The next start: bootstrap, DatabaseGate -> resumeStoredSession.
Boot ==
  /\ pc = "boot"
  /\ pc' = IF Durable /\ marker THEN "clear" ELSE IF tokens THEN "in" ELSE "out"
  /\ UNCHANGED <<asked, marker, tokens, data, files, blacklisted, crashes>>

\* The stored refresh token is refused: onAuthError -> onLoggedOut.
RefusedRefresh ==
  /\ pc = "in" /\ tokens /\ blacklisted
  /\ IF Durable /\ marker
       THEN pc' = "clear" /\ UNCHANGED tokens
       ELSE pc' = "out" /\ tokens' = FALSE
  /\ UNCHANGED <<asked, marker, data, files, blacklisted, crashes>>

Spec == Init /\ [][AskLogout \/ Stop \/ (\E ok \in BOOLEAN : Tell(ok)) \/ Clear \/ Files \/ Wipe
                   \/ Kill \/ Boot \/ RefusedRefresh]_vars

\* Once the user asked to log out, the app comes to rest only signed out,
\* with no tokens, no local data and no cached files left.
LoggedOutMeansWiped ==
  (asked /\ pc \in {"in", "out"}) => (pc = "out" /\ ~tokens /\ ~data /\ ~files)
===============================================================================
