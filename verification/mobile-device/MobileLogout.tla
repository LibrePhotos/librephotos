----------------------------- MODULE MobileLogout -----------------------------
(***************************************************************************)
(* The steps of a mobile logout, with the app killed between any two of    *)
(* them, steps that fail, and what the next start makes of it.             *)
(*                                                                         *)
(* Durable (the code): ProfileScreen -> stores/auth.ts logOut ->            *)
(* features/auth/session.ts endSession -> sync/account.ts leaveAccount:    *)
(* mark logout_pending in app_meta, stop the drain and wait for it, tell   *)
(* the server (best effort: offline, a 5xx or a timeout only shows a        *)
(* notice), clear the tokens, delete the thumbnail files and the image     *)
(* caches, then wipeLocalData, which drops the marker with the data. At    *)
(* the next start (DatabaseGate, the background task: enterStoredAccount)  *)
(* a pending marker finishes the logout; otherwise stored tokens sign the  *)
(* app in. A refused refresh (onAuthError -> endedByServer) finishes a      *)
(* pending logout too. wipeAndRebuild after a failed migration keeps the   *)
(* marker, so it is not a step here.                                        *)
(*                                                                         *)
(* CatchFailures (the code): finishLogout tries every step; a failed one    *)
(* leaves its leftovers and the marker, logOut sets the signed-out status  *)
(* in a finally, and DatabaseGate reaches ready whatever the start-up      *)
(* check does. Without it a failing step throws, and at a start the app    *)
(* stays on its spinner.                                                    *)
(*                                                                         *)
(* ~Durable (the first version of the fix): useLogoutMutation's onSuccess, *)
(* so nothing happens when the server cannot be told; then stop, clear the *)
(* tokens, wipe, delete the files; no marker, so a start with tokens signs *)
(* in and one without keeps the data.                                       *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Durable, CatchFailures, MaxCrashes, MaxFailures

VARIABLES pc, asked, marker, tokens, data, files, blacklisted, crashes, failures

vars == <<pc, asked, marker, tokens, data, files, blacklisted, crashes, failures>>

Steps == {"in", "stop", "tell", "clear", "files", "wipe", "out", "boot", "stuck"}

TypeOK ==
  /\ pc \in Steps
  /\ {asked, marker, tokens, data, files, blacklisted} \subseteq BOOLEAN
  /\ crashes \in 0..MaxCrashes
  /\ failures \in 0..MaxFailures

Init ==
  /\ pc = "in" /\ asked = FALSE /\ marker = FALSE
  /\ tokens = TRUE /\ data = TRUE /\ files = TRUE /\ blacklisted = FALSE
  /\ crashes = 0 /\ failures = 0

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
  /\ UNCHANGED <<tokens, data, files, blacklisted, crashes, failures>>

\* stopSync(): cancel the drain and wait for it.
Stop ==
  /\ pc = "stop" /\ pc' = After("stop")
  /\ UNCHANGED <<asked, marker, tokens, data, files, blacklisted, crashes, failures>>

\* POST /auth/token/blacklist/; ok = the server answered.
Tell(ok) ==
  /\ pc = "tell"
  /\ blacklisted' = (blacklisted \/ ok)
  /\ pc' = IF Durable \/ ok THEN After("tell") ELSE "in"
  /\ UNCHANGED <<asked, marker, tokens, data, files, crashes, failures>>

Clear ==
  /\ pc = "clear" /\ tokens' = FALSE /\ pc' = After("clear")
  /\ UNCHANGED <<asked, marker, data, files, blacklisted, crashes, failures>>

Files ==
  /\ pc = "files" /\ files' = FALSE /\ pc' = After("files")
  /\ UNCHANGED <<asked, marker, tokens, data, blacklisted, crashes, failures>>

\* wipeLocalData: one batch, app_meta with it; finishLogout marks the logout
\* pending again when an earlier step left something behind.
Wipe ==
  /\ pc = "wipe" /\ data' = FALSE
  /\ marker' = (Durable /\ (tokens \/ files))
  /\ pc' = After("wipe")
  /\ UNCHANGED <<asked, tokens, files, blacklisted, crashes>>
  /\ UNCHANGED failures

\* A step throws (the keychain is locked, the file system is busy, the
\* database is closed). With CatchFailures it is skipped and its leftovers stay.
Fail ==
  /\ pc \in {"clear", "files", "wipe"} /\ failures < MaxFailures
  /\ failures' = failures + 1
  /\ pc' = IF CatchFailures THEN After(pc) ELSE "stuck"
  /\ UNCHANGED <<asked, marker, tokens, data, files, blacklisted, crashes>>

Kill ==
  /\ pc \notin {"in", "out", "boot", "stuck"} /\ crashes < MaxCrashes
  /\ pc' = "boot" /\ crashes' = crashes + 1
  /\ UNCHANGED <<asked, marker, tokens, data, files, blacklisted, failures>>

\* The app is opened again later.
Relaunch ==
  /\ pc \in {"out", "stuck"} /\ crashes < MaxCrashes
  /\ pc' = "boot" /\ crashes' = crashes + 1
  /\ UNCHANGED <<asked, marker, tokens, data, files, blacklisted, failures>>

\* The next start: bootstrap, DatabaseGate -> resumeStoredSession.
Boot ==
  /\ pc = "boot"
  /\ pc' = IF Durable /\ marker THEN "clear" ELSE IF tokens THEN "in" ELSE "out"
  /\ UNCHANGED <<asked, marker, tokens, data, files, blacklisted, crashes, failures>>

\* The stored refresh token is refused: onAuthError -> onLoggedOut.
RefusedRefresh ==
  /\ pc = "in" /\ tokens /\ blacklisted
  /\ IF Durable /\ marker
       THEN pc' = "clear" /\ UNCHANGED tokens
       ELSE pc' = "out" /\ tokens' = FALSE
  /\ UNCHANGED <<asked, marker, data, files, blacklisted, crashes, failures>>

Spec == Init /\ [][AskLogout \/ Stop \/ (\E ok \in BOOLEAN : Tell(ok)) \/ Clear \/ Files \/ Wipe
                   \/ Fail \/ Kill \/ Relaunch \/ Boot \/ RefusedRefresh]_vars

\* The app never hangs: a start or a logout always reaches a screen.
NeverStuck == pc # "stuck"

\* Once the user asked to log out, the app comes to rest only signed out, and
\* whatever is still left behind (a failed step) is marked for the next start.
LoggedOutMeansWiped ==
  (asked /\ pc \in {"in", "out"}) => (pc = "out" /\ (marker \/ (~tokens /\ ~data /\ ~files)))
===============================================================================
