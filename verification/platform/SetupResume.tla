---------------------------- MODULE SetupResume -----------------------------
(* The questions of the first-time setup in browser tabs that are reloaded,  *)
(* closed and opened again, until they are answered.                         *)
(*  Open    : a tab loads /login or the app: GET /api/firsttimesetup/ and    *)
(*            GET /api/firsttimesetup/step/ (apps/backend/api/accounts/      *)
(*            first_setup.py pending_setup_step). Without an account it asks *)
(*            the first question, with a pending step the folder, otherwise  *)
(*            the app opens.                                                 *)
(*  ToName, Back : between the first two questions, in the tab only.         *)
(*  SignUp  : POST /api/user/: the first account and begin_setup in one      *)
(*            transaction (SignUp in ../accounts). A later one is refused    *)
(*            with setup_done and the tab shows the sign-in page.            *)
(*  SignIn  : there, then as Open.                                           *)
(*  SaveFolder, StartScan, Finish : "Continue" at the folder                 *)
(*            (apps/frontend/src/components/setup/usePhotoFolder.ts, then    *)
(*            useSetupSteps finish): PATCH the folder, POST the scan, PATCH  *)
(*            next_step null. The tab shows the end once it was answered.    *)
(*  Without : "Continue without a folder", only while none is saved: the     *)
(*            step asks again before it finishes (SetupFolderStep).          *)
(*  Leave   : the button on the end page.                                    *)
(*  Reload  : the tab, the browser or LibrePhotos closes; what the tab       *)
(*            remembered is gone.                                            *)
(* Start = "update": the old wizard of five steps was open while LibrePhotos *)
(* was updated; its stored step is "old" (settings, errors or workers) or    *)
(* library, and the folder may be saved already, but nothing is read yet.    *)
(* Design "server": the code since 1.8.0. "memory": the code before, the     *)
(* step only in the tab. MapOld = FALSE: a step of the old wizard counts as  *)
(* an unknown value, which ends the setup. ScanFirst = FALSE: the setup is   *)
(* finished before the scan is started.                                      *)
(* MaxDetours bounds the reloads and the steps back, so that the person      *)
(* moves on in the end.                                                      *)
(* Left out: who asks (only the first admin gets an answer), the answer to   *)
(* the first question (in the browser, it only changes texts), the moment    *)
(* between the two requests of Without.                                      *)
EXTENDS Naturals
CONSTANTS Tabs, MaxDetours, Start, Design, MapOld, ScanFirst
Screens == {"closed", "goal", "name", "login", "folder", "saved", "started", "end", "app"}
VARIABLES account, stored, folder, scanned, tab, detours
vars == <<account, stored, folder, scanned, tab, detours>>

TypeOK == /\ account \in BOOLEAN /\ folder \in BOOLEAN /\ scanned \in BOOLEAN
          /\ stored \in {"none", "old", "library", "done"}
          /\ detours \in 0..MaxDetours /\ tab \in [Tabs -> Screens]

Init == /\ scanned = FALSE /\ detours = 0
        /\ tab = [t \in Tabs |-> "closed"]
        /\ IF Start = "new"
           THEN account = FALSE /\ stored = "none" /\ folder = FALSE
           ELSE account = TRUE /\ stored \in {"old", "library"} /\ folder \in BOOLEAN

Pending == /\ Design = "server"
           /\ stored = "library" \/ (MapOld /\ stored = "old")
Show(t, screen) == tab' = [tab EXCEPT ![t] = screen]
Entered == IF Pending THEN "folder" ELSE "app"

Open(t) == /\ tab[t] = "closed"
           /\ Show(t, IF account THEN Entered ELSE "goal")
           /\ UNCHANGED <<account, stored, folder, scanned, detours>>
ToName(t) == /\ tab[t] = "goal" /\ Show(t, "name")
             /\ UNCHANGED <<account, stored, folder, scanned, detours>>
Back(t) == /\ tab[t] = "name" /\ detours < MaxDetours /\ detours' = detours + 1
           /\ Show(t, "goal") /\ UNCHANGED <<account, stored, folder, scanned>>
SignUp(t) == /\ tab[t] = "name"
             /\ IF account
                THEN Show(t, "login") /\ UNCHANGED <<account, stored>>
                ELSE Show(t, "folder") /\ account' = TRUE /\ stored' = "library"
             /\ UNCHANGED <<folder, scanned, detours>>
SignIn(t) == /\ tab[t] = "login" /\ Show(t, Entered)
             /\ UNCHANGED <<account, stored, folder, scanned, detours>>
SaveFolder(t) == /\ tab[t] = "folder" /\ folder' = TRUE
                 /\ Show(t, IF ScanFirst THEN "saved" ELSE "started")
                 /\ UNCHANGED <<account, stored, scanned, detours>>
StartScan(t) == /\ tab[t] = "saved" /\ scanned' = TRUE
                /\ Show(t, IF ScanFirst THEN "started" ELSE "end")
                /\ UNCHANGED <<account, stored, folder, detours>>
Finish(t) == /\ tab[t] = "started" /\ stored' = "done"
             /\ Show(t, IF ScanFirst THEN "end" ELSE "saved")
             /\ UNCHANGED <<account, folder, scanned, detours>>
Without(t) == /\ tab[t] = "folder" /\ ~folder /\ stored' = "done"
              /\ Show(t, "end") /\ UNCHANGED <<account, folder, scanned, detours>>
Leave(t) == /\ tab[t] = "end" /\ Show(t, "app")
            /\ UNCHANGED <<account, stored, folder, scanned, detours>>
Reload(t) == /\ tab[t] # "closed" /\ detours < MaxDetours
             /\ detours' = detours + 1 /\ Show(t, "closed")
             /\ UNCHANGED <<account, stored, folder, scanned>>

Forth(t) == \/ Open(t) \/ ToName(t) \/ SignUp(t) \/ SignIn(t) \/ SaveFolder(t)
            \/ StartScan(t) \/ Finish(t) \/ Without(t) \/ Leave(t)
Spec == /\ Init /\ [][\E t \in Tabs : Forth(t) \/ Back(t) \/ Reload(t)]_vars
        /\ \A t \in Tabs : WF_vars(Forth(t))

(* No reload and no update loses the question about the folder: the app and  *)
(* the end only show once it was answered.                                   *)
NotLost == \A t \in Tabs : tab[t] \in {"app", "end"} => stored = "done"
(* It is not answered for good before a folder saved until then is read.     *)
ReadFirst == [][stored' = "done" /\ stored # "done" /\ folder => scanned]_vars
(* One account is made, and once answered the questions never come back.     *)
Rank(step) == CASE step = "none" -> 0 [] step = "old" -> 1
                [] step = "library" -> 2 [] step = "done" -> 3
OnlyForward == [][Rank(stored') >= Rank(stored) /\ (account => account')]_vars
Ends == <>[](stored = "done" /\ \A t \in Tabs : tab[t] = "app")
=============================================================================
