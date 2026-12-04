---------------------------- MODULE SetupResume -----------------------------
(* The first-time setup in browser tabs that are reloaded, closed and opened *)
(* again, until it is finished or skipped.                                   *)
(*  Open    : a tab loads /login or the app: usePendingSetup reads           *)
(*            GET /api/firsttimesetup/step/ (apps/backend/api/accounts/      *)
(*            first_setup.py pending_setup_step); the wizard starts at that  *)
(*            step, or the app opens when there is none.                     *)
(*  Next    : goTo (apps/frontend/src/components/setup/useSetupSteps.ts):    *)
(*            PATCH next_step, advance_setup under hold_signups; the tab     *)
(*            follows, or opens the app when the answer is null.             *)
(*  Back    : a click on an earlier step, in the tab only.                   *)
(*  Finish  : the last step, or the folder step without a folder: PATCH null.*)
(*  Reload  : the tab, the browser or LibrePhotos closes; what the tab       *)
(*            remembered is gone.                                            *)
(* Design "server": the code since 1.8.0. "memory": the code before, the     *)
(* step only in the tab, so a tab opened once the account exists shows the   *)
(* app. Forward = FALSE: advance_setup stores whatever step it is sent.      *)
(* MaxDetours bounds the reloads and the steps back, so that the user moves  *)
(* on in the end.                                                            *)
(* Left out: who asks (only the first admin gets an answer) and the account  *)
(* step, which the server ends in the sign-up's own transaction (SignUp).    *)
EXTENDS Naturals
CONSTANTS Tabs, MaxDetours, Design, Forward
Steps == 1..4
Folder == 3
Done == 5
App == 6
Closed == 0
VARIABLES step, tab, detours
vars == <<step, tab, detours>>

TypeOK == /\ step \in Steps \cup {Done} /\ detours \in 0..MaxDetours
          /\ tab \in [Tabs -> Steps \cup {Closed, App}]

Init == /\ step = 1 /\ detours = 0
        /\ \E t \in Tabs : tab = [each \in Tabs |-> IF each = t THEN 1 ELSE Closed]

Shown == IF step = Done \/ Design = "memory" THEN App ELSE step
Open(t) == /\ tab[t] = Closed /\ tab' = [tab EXCEPT ![t] = Shown]
           /\ UNCHANGED <<step, detours>>

Stored(to) == IF ~Forward THEN to
              ELSE IF step = Done \/ to <= step THEN step ELSE to
Next(t) == /\ tab[t] \in 1..3
           /\ step' = Stored(tab[t] + 1)
           /\ tab' = [tab EXCEPT ![t] = IF step' = Done THEN App ELSE tab[t] + 1]
           /\ UNCHANGED detours
Back(t) == /\ tab[t] \in 2..4 /\ detours < MaxDetours /\ detours' = detours + 1
           /\ tab' = [tab EXCEPT ![t] = tab[t] - 1] /\ UNCHANGED step
Finish(t) == /\ tab[t] \in {Folder, 4} /\ step' = Done
             /\ tab' = [tab EXCEPT ![t] = App] /\ UNCHANGED detours
Reload(t) == /\ tab[t] # Closed /\ detours < MaxDetours
             /\ detours' = detours + 1 /\ tab' = [tab EXCEPT ![t] = Closed]
             /\ UNCHANGED step

Step(t) == Open(t) \/ Next(t) \/ Back(t) \/ Finish(t) \/ Reload(t)
Spec == /\ Init /\ [][\E t \in Tabs : Step(t)]_vars
        /\ \A t \in Tabs : WF_vars(Open(t)) /\ SF_vars(Finish(t)) /\ SF_vars(Next(t))

(* No reload loses the setup: the app only opens once it is finished.        *)
NotLost == \A t \in Tabs : tab[t] = App => step = Done
(* It goes on where it was and never starts over, and once finished it stays *)
(* finished.                                                                 *)
OnlyForward == [][step' >= step]_vars
Ends == <>[](step = Done)
=============================================================================
