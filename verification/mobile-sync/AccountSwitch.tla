---------------------------- MODULE AccountSwitch ----------------------------
(* Logout of user A and login of user B on one phone, against the sync drain. *)
(* Code: apps/mobile/src/stores/auth.ts onLoggedOut (only sets state),        *)
(* apps/mobile/src/features/profile/ProfileScreen.tsx logout (clearTokens,     *)
(* onLoggedOut), packages/local-db/src/reset.ts wipeLocalData (no caller in   *)
(* apps/mobile), apps/mobile/src/sync/orchestrator.ts startRun/drain (keeps   *)
(* running across logout), apps/mobile/src/sync/remote/delta.ts               *)
(* pullEntityStep (throwIfAborted only before the fetch; page.apply runs after*)
(* a cancel), apps/mobile/src/sync/outbox/replay.ts drainOutbox (sends with   *)
(* whatever token the api client holds now).                                  *)
(* ResetMode "none": the code before the fix. "wipe": wipeLocalData at      *)
(* logout. "safe": the code, sync/account.ts leaveAccount and enterAccount:  *)
(* cancel the drain, wait for it to settle, then wipe; login waits for it.   *)
(* ApplyGuard: pullEntityStep checks the abort signal before page.apply.     *)
EXTENDS Naturals
CONSTANTS ResetMode, ApplyGuard
VARIABLES user, mirror, ob, inFlight, wpc, snap, cancel, sentWrong, logins
vars == <<user, mirror, ob, inFlight, wpc, snap, cancel, sentWrong, logins>>
Users == {"A", "B"}
TypeOK == /\ user \in Users \cup {"none"} /\ mirror \subseteq Users /\ ob \subseteq Users
          /\ inFlight \in BOOLEAN /\ wpc \in {"idle", "outbox", "fetch", "apply"}
          /\ snap \in Users \cup {"none"} /\ cancel \in BOOLEAN /\ sentWrong \in BOOLEAN
          /\ logins \in 0..1
Init == /\ user = "A" /\ mirror = {"A"} /\ ob = {"A"} /\ inFlight = FALSE /\ wpc = "idle"
        /\ snap = "none" /\ cancel = FALSE /\ sentWrong = FALSE /\ logins = 0
Wipe == mirror' = {} /\ ob' = {}
(* ProfileScreen logout: clearTokens().then(onLoggedOut) *)
Logout == /\ user # "none" /\ ~cancel /\ user' = "none"
          /\ CASE ResetMode = "wipe" -> Wipe /\ UNCHANGED cancel
               [] ResetMode = "safe" -> cancel' = TRUE /\ UNCHANGED <<mirror, ob>>
               [] OTHER -> UNCHANGED <<mirror, ob, cancel>>
          /\ UNCHANGED <<inFlight, wpc, snap, sentWrong, logins>>
(* fix only: wipe once the cancelled drain has settled *)
SettledWipe == /\ cancel /\ ~inFlight /\ Wipe /\ cancel' = FALSE
               /\ UNCHANGED <<user, inFlight, wpc, snap, sentWrong, logins>>
(* LoginScreen -> onLoggedIn *)
Login == /\ user = "none" /\ ~cancel /\ logins < 1 /\ user' = "B" /\ logins' = logins + 1
         /\ UNCHANGED <<mirror, ob, inFlight, wpc, snap, cancel, sentWrong>>
(* SeedOnLogin / triggers / repair -> runSync -> startRun. A run whose     *)
(* check passed before the cancel may still start during it (repair): it  *)
(* registers inFlight at once, so SettledWipe waits for it.               *)
Trigger == /\ (user # "none" \/ cancel) /\ ~inFlight /\ inFlight' = TRUE /\ wpc' = "outbox"
           /\ UNCHANGED <<user, mirror, ob, snap, cancel, sentWrong, logins>>
(* the worker stops between jobs once cancelled (releaseJob) *)
Stop == /\ inFlight /\ cancel /\ wpc \in {"outbox", "fetch"} /\ inFlight' = FALSE /\ wpc' = "idle"
        /\ UNCHANGED <<user, mirror, ob, snap, cancel, sentWrong, logins>>
(* drainOutbox: one row, sent with the token the client holds now *)
Replay == /\ wpc = "outbox" /\ ~cancel
          /\ IF ob = {} \/ user = "none"
             THEN wpc' = "fetch" /\ UNCHANGED <<ob, sentWrong>>
             ELSE \E o \in ob : /\ ob' = ob \ {o} /\ sentWrong' = (sentWrong \/ o # user)
                                /\ UNCHANGED wpc
          /\ UNCHANGED <<user, mirror, inFlight, snap, cancel, logins>>
(* pullEntityStep: fetchPage with the current token (401 when signed out) *)
Fetch == /\ wpc = "fetch" /\ ~cancel
         /\ IF user = "none" THEN wpc' = "idle" /\ inFlight' = FALSE /\ UNCHANGED snap
            ELSE snap' = user /\ wpc' = "apply" /\ UNCHANGED inFlight
         /\ UNCHANGED <<user, mirror, ob, cancel, sentWrong, logins>>
(* page.apply: with ApplyGuard a page fetched before the cancel is dropped *)
Apply == /\ wpc = "apply"
         /\ mirror' = IF ApplyGuard /\ cancel THEN mirror ELSE mirror \cup {snap}
         /\ snap' = "none" /\ wpc' = "idle" /\ inFlight' = FALSE
         /\ UNCHANGED <<user, ob, cancel, sentWrong, logins>>
(* a mutation by whoever is signed in *)
Edit == /\ user # "none" /\ ob' = ob \cup {user}
        /\ UNCHANGED <<user, mirror, inFlight, wpc, snap, cancel, sentWrong, logins>>
Next == Logout \/ SettledWipe \/ Login \/ Trigger \/ Stop \/ Replay \/ Fetch \/ Apply \/ Edit
Spec == Init /\ [][Next]_vars
NoForeignRows == user \in Users => mirror \subseteq {user}
NoCrossReplay == ~sentWrong
=============================================================================
