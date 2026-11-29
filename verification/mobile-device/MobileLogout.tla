----------------------------- MODULE MobileLogout -----------------------------
(***************************************************************************)
(* The steps of a mobile logout, with the app killed between any two of    *)
(* them, steps and marker writes that fail, and what the next start makes  *)
(* of it.                                                                  *)
(*                                                                         *)
(* Durable (the code): ProfileScreen -> stores/auth.ts logOut ->            *)
(* features/auth/session.ts endSession -> sync/account.ts leaveAccount:    *)
(* mark the logout pending, stop the drain and wait for it, tell the       *)
(* server (best effort: offline, a 5xx or a timeout only shows a notice),  *)
(* clear the tokens, delete the thumbnail files and the image caches,      *)
(* wipeLocalData (which drops app_meta.logout_pending with the data), then *)
(* settle: clear the keychain marker when nothing is left, else mark both  *)
(* again. At the next start (DatabaseGate: enterStoredAccount) a marker    *)
(* tells the server (best effort) and finishes the logout; otherwise       *)
(* stored tokens sign the app in. A refused refresh (onAuthError ->        *)
(* endedByServer) finishes a marked logout too. wipeAndRebuild after a     *)
(* failed migration keeps app_meta.logout_pending, so it is not a step.    *)
(*                                                                         *)
(* KeyMarker (the code): a second copy of the marker in the keychain       *)
(* (logoutFlag in lib/tokenStorage.ts, holding the refresh token it marks), *)
(* written before the database one, the wipe keeps app_meta.logout_pending *)
(* in its batch when an earlier step failed, a failed step marks both      *)
(* again, and a keychain marker that cannot be deleted leaves the logout   *)
(* unfinished. Without it (the third version of this fix) only app_meta is *)
(* marked, a failed write is ignored, and a failed step re-marks only      *)
(* after a successful wipe.                                                *)
(* EndSessionFirst (the code): the tokens are cleared right after the      *)
(* keychain marker and before app_meta.logout_pending, whose write may     *)
(* wait behind the drain in the database queue.                            *)
(* WipeFirstWhenUnmarked (the code): when neither marker could be written, *)
(* stop the drain and wipe before telling the server.                      *)
(* NoticeFromMarker (the code): "the app tries again when it starts" only  *)
(* while a marker exists; otherwise the notice says the data was left.     *)
(* CatchFailures (the code): finishLogout tries every step; a failed one    *)
(* leaves its leftovers, logOut sets the signed-out status in a finally,   *)
(* and a failed start-up check signs out (dataNotChecked). A clearTokens   *)
(* that leaves a token behind is read back and counts as failed.           *)
(* GateCatches (the code): DatabaseGate shows an error with Retry when      *)
(* openDb or runMigrations throws, instead of its spinner.                  *)
(* ~Durable (the first version of the fix): useLogoutMutation's onSuccess, *)
(* so nothing happens when the server cannot be told; then stop, clear the *)
(* tokens, wipe, delete the files; no marker.                              *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Durable, CatchFailures, GateCatches, KeyMarker, EndSessionFirst, WipeFirstWhenUnmarked,
          NoticeFromMarker, MaxCrashes, MaxFailures, MaxMarkFailures, MaxKeyFailures

VARIABLES pc, order, asked, marker, keyMarker, tokens, data, files, blacklisted, notice,
          crashes, failures, markFailures, keyFailures

vars == <<pc, order, asked, marker, keyMarker, tokens, data, files, blacklisted, notice,
          crashes, failures, markFailures, keyFailures>>

Steps == {"in", "clear0", "mark", "stop", "tell", "clear", "files", "wipe", "settle", "out", "boot",
          "check", "failed", "stuck"}

TypeOK ==
  /\ pc \in Steps
  /\ order \in {"tellFirst", "wipeFirst", "boot"}
  /\ {asked, marker, keyMarker, tokens, data, files, blacklisted} \subseteq BOOLEAN
  /\ notice \in {"none", "retry", "left"}
  /\ crashes \in 0..MaxCrashes
  /\ failures \in 0..MaxFailures
  /\ markFailures \in 0..MaxMarkFailures
  /\ keyFailures \in 0..MaxKeyFailures

Init ==
  /\ pc = "in" /\ order = "tellFirst" /\ asked = FALSE /\ marker = FALSE /\ keyMarker = FALSE
  /\ tokens = TRUE /\ data = TRUE /\ files = TRUE /\ blacklisted = FALSE /\ notice = "none"
  /\ crashes = 0 /\ failures = 0 /\ markFailures = 0 /\ keyFailures = 0

After(step) ==
  IF ~Durable
  THEN CASE step = "tell" -> "stop" [] step = "stop" -> "clear" [] step = "clear" -> "wipe"
         [] step = "wipe" -> "files" [] OTHER -> "out"
  ELSE IF step = "clear0" THEN "mark"
  ELSE IF order = "wipeFirst"
  THEN CASE step = "clear" -> "stop" [] step = "stop" -> "files" [] step = "files" -> "wipe"
         [] step = "wipe" -> "settle" [] step = "settle" -> "tell" [] OTHER -> "out"
  ELSE IF order = "boot"
  THEN CASE step = "tell" -> "clear" [] step = "clear" -> "files" [] step = "files" -> "wipe"
         [] step = "wipe" -> "settle" [] OTHER -> "out"
  ELSE CASE step = "stop" -> "tell" [] step = "tell" -> "clear" [] step = "clear" -> "files"
         [] step = "files" -> "wipe" [] step = "wipe" -> "settle" [] OTHER -> "out"

Misses(ok) == IF ok THEN 0 ELSE 1

Left == tokens \/ data \/ files

\* The user taps Log out: the keychain marker is written (it may be refused).
AskLogout(keyOk) ==
  /\ pc = "in"
  /\ KeyMarker \/ keyOk
  /\ keyFailures + Misses(keyOk) <= MaxKeyFailures
  /\ keyFailures' = keyFailures + Misses(keyOk)
  /\ asked' = TRUE /\ notice' = "none"
  /\ IF Durable
     THEN /\ keyMarker' = (KeyMarker /\ keyOk)
          /\ pc' = IF EndSessionFirst THEN "clear0" ELSE "mark"
          /\ UNCHANGED order
     ELSE pc' = "tell" /\ order' = "tellFirst" /\ UNCHANGED keyMarker
  /\ UNCHANGED <<marker, tokens, data, files, blacklisted, crashes, failures, markFailures>>

\* EndSessionFirst: clearTokens right after the keychain marker.
ClearEarly ==
  /\ pc = "clear0" /\ tokens' = FALSE /\ pc' = After("clear0")
  /\ UNCHANGED <<order, asked, marker, keyMarker, data, files, blacklisted, notice, crashes, failures, markFailures, keyFailures>>

\* markLogoutPending: app_meta.logout_pending (it may be refused).
Mark(dbOk) ==
  /\ pc = "mark"
  /\ markFailures + Misses(dbOk) <= MaxMarkFailures
  /\ markFailures' = markFailures + Misses(dbOk)
  /\ LET unmarked == WipeFirstWhenUnmarked /\ ~dbOk /\ ~keyMarker
     IN /\ marker' = dbOk
        /\ order' = IF unmarked THEN "wipeFirst" ELSE "tellFirst"
        /\ pc' = IF unmarked THEN "clear" ELSE "stop"
  /\ UNCHANGED <<asked, keyMarker, tokens, data, files, blacklisted, notice, crashes, failures, keyFailures>>

\* stopSync(): cancel the drain and wait for it.
Stop ==
  /\ pc = "stop" /\ pc' = After("stop")
  /\ UNCHANGED <<order, asked, marker, keyMarker, tokens, data, files, blacklisted, notice, crashes, failures, markFailures, keyFailures>>

\* POST /auth/token/blacklist/ with the refresh token read before the logout,
\* or at a start the one the keychain marker holds; ok = the server answered.
Tell(ok) ==
  /\ pc = "tell"
  /\ blacklisted' = (blacklisted \/ ok)
  /\ pc' = IF Durable \/ ok THEN After("tell") ELSE "in"
  /\ UNCHANGED <<order, asked, marker, keyMarker, tokens, data, files, notice, crashes, failures, markFailures, keyFailures>>

Clear ==
  /\ pc = "clear" /\ tokens' = FALSE /\ pc' = After("clear")
  /\ UNCHANGED <<order, asked, marker, keyMarker, data, files, blacklisted, notice, crashes, failures, markFailures, keyFailures>>

Files ==
  /\ pc = "files" /\ files' = FALSE /\ pc' = After("files")
  /\ UNCHANGED <<order, asked, marker, keyMarker, tokens, data, blacklisted, notice, crashes, failures, markFailures, keyFailures>>

\* wipeLocalData: one batch, app_meta with it. With KeyMarker the batch writes
\* app_meta.logout_pending again when an earlier step left something behind
\* (keepLogoutPending); without it the marker goes with the data.
Wipe ==
  /\ pc = "wipe" /\ data' = FALSE /\ marker' = (KeyMarker /\ (tokens \/ files)) /\ pc' = After("wipe")
  /\ UNCHANGED <<order, asked, keyMarker, tokens, files, blacklisted, notice, crashes, failures, markFailures, keyFailures>>

\* finishLogout's end: nothing left deletes the keychain marker (a failed delete
\* keeps it and the logout unfinished); something left marks both again (each
\* write may fail), and the notice says whether the next start retries.
Settle(dbOk, keyOk) ==
  /\ pc = "settle"
  /\ KeyMarker \/ keyOk
  /\ markFailures + Misses(dbOk) <= MaxMarkFailures
  /\ keyFailures + Misses(keyOk) <= MaxKeyFailures
  /\ markFailures' = markFailures + Misses(dbOk)
  /\ keyFailures' = keyFailures + Misses(keyOk)
  /\ IF Left
     THEN /\ keyMarker' = (keyMarker \/ (KeyMarker /\ keyOk))
          /\ marker' = (marker \/ (dbOk /\ (KeyMarker \/ ~data)))
     ELSE /\ keyMarker' = (keyMarker /\ ~keyOk)
          /\ UNCHANGED marker
  /\ notice' = IF ~Left /\ ~keyMarker' THEN "none"
               ELSE IF ~NoticeFromMarker \/ marker' \/ keyMarker' THEN "retry" ELSE "left"
  /\ pc' = After("settle")
  /\ UNCHANGED <<order, asked, tokens, data, files, blacklisted, crashes, failures>>

\* A step throws (the keychain is locked, the file system is busy, the
\* database is closed). With CatchFailures it is skipped and its leftovers stay.
Fail ==
  /\ pc \in {"clear0", "clear", "files", "wipe"} /\ failures < MaxFailures
  /\ failures' = failures + 1
  /\ pc' = IF CatchFailures THEN After(pc) ELSE "stuck"
  /\ UNCHANGED <<order, asked, marker, keyMarker, tokens, data, files, blacklisted, notice, crashes, markFailures, keyFailures>>

Kill ==
  /\ pc \in {"clear0", "mark", "stop", "tell", "clear", "files", "wipe", "settle", "boot", "check"}
  /\ crashes < MaxCrashes
  /\ pc' = "boot" /\ crashes' = crashes + 1
  /\ UNCHANGED <<order, asked, marker, keyMarker, tokens, data, files, blacklisted, notice, failures, markFailures, keyFailures>>

\* The app is closed and opened again later, or Retry on DatabaseGate's error.
Relaunch ==
  /\ pc \in {"out", "stuck", "failed"}
  /\ pc' = "boot"
  /\ UNCHANGED <<order, asked, marker, keyMarker, tokens, data, files, blacklisted, notice, crashes, failures, markFailures, keyFailures>>

\* DatabaseGate: openDb and runMigrations (the rebuild after a failed migration
\* included); ok = they did not throw.
Boot(ok) ==
  /\ pc = "boot"
  /\ failures + Misses(ok) <= MaxFailures
  /\ failures' = failures + Misses(ok)
  /\ notice' = "none"
  /\ pc' = IF ok THEN "check" ELSE IF GateCatches THEN "failed" ELSE "stuck"
  /\ UNCHANGED <<order, asked, marker, keyMarker, tokens, data, files, blacklisted, crashes, markFailures, keyFailures>>

\* resumeStoredSession: a marker in app_meta or the keychain tells the server
\* and finishes the logout; ok = the check did not throw.
Check(ok) ==
  /\ pc = "check"
  /\ failures + Misses(ok) <= MaxFailures
  /\ failures' = failures + Misses(ok)
  /\ IF ~ok
     THEN pc' = (IF CatchFailures THEN "out" ELSE "stuck") /\ UNCHANGED order
     ELSE IF Durable /\ (marker \/ keyMarker)
     THEN pc' = "tell" /\ order' = "boot"
     ELSE pc' = (IF tokens THEN "in" ELSE "out") /\ UNCHANGED order
  /\ UNCHANGED <<asked, marker, keyMarker, tokens, data, files, blacklisted, notice, crashes, markFailures, keyFailures>>

\* The stored refresh token is refused: onAuthError -> onLoggedOut -> endedByServer.
RefusedRefresh ==
  /\ pc = "in" /\ tokens /\ blacklisted
  /\ IF Durable /\ (marker \/ keyMarker)
       THEN pc' = "clear" /\ order' = "boot" /\ UNCHANGED tokens
       ELSE pc' = "out" /\ tokens' = FALSE /\ UNCHANGED order
  /\ UNCHANGED <<asked, marker, keyMarker, data, files, blacklisted, notice, crashes, failures, markFailures, keyFailures>>

Next ==
  \/ \E keyOk \in BOOLEAN : AskLogout(keyOk)
  \/ \E dbOk, keyOk \in BOOLEAN : Settle(dbOk, keyOk)
  \/ \E ok \in BOOLEAN : Mark(ok) \/ Tell(ok) \/ Boot(ok) \/ Check(ok)
  \/ ClearEarly \/ Stop \/ Clear \/ Files \/ Wipe \/ Fail \/ Kill \/ Relaunch \/ RefusedRefresh

Spec == Init /\ [][Next]_vars

FairSpec ==
  /\ Spec
  /\ WF_vars(ClearEarly) /\ WF_vars(\E ok \in BOOLEAN : Mark(ok))
  /\ WF_vars(Stop) /\ WF_vars(\E ok \in BOOLEAN : Tell(ok)) /\ WF_vars(Clear) /\ WF_vars(Files)
  /\ WF_vars(Wipe) /\ WF_vars(\E dbOk, keyOk \in BOOLEAN : Settle(dbOk, keyOk))
  /\ WF_vars(\E ok \in BOOLEAN : Boot(ok)) /\ WF_vars(\E ok \in BOOLEAN : Check(ok)) /\ WF_vars(Relaunch)

\* The app never hangs: a start or a logout always reaches a screen.
NeverStuck == pc # "stuck"

\* Once the user asked to log out, the app is never signed in again.
NeverSignedBackIn == asked => pc # "in"

\* Once the user asked to log out, the app comes to rest only signed out, and
\* whatever is still left behind (a failed step) is marked for the next start.
LoggedOutMeansWiped ==
  (asked /\ pc \in {"in", "out"}) => (pc = "out" /\ (marker \/ keyMarker \/ ~Left))

\* The notice promises a retry at the next start only while a marker exists.
HonestNotice == notice = "retry" => (marker \/ keyMarker)

\* A marked logout is finished: the tokens, the data and the files go.
MarkerFinishes == (marker \/ keyMarker) ~> ~Left
===============================================================================
