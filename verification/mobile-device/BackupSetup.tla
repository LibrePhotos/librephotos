------------------------------ MODULE BackupSetup ------------------------------
(***************************************************************************)
(* The first setup of the backup on the Backup tab (features/backup/       *)
(* BackupScreen.tsx), with the uploader running whenever it may.           *)
(*                                                                         *)
(* Two albums: "lib" (All photos) and "priv", a user album. Photo "p" is   *)
(* in priv (and so in the library), "c" only in the library. The user      *)
(* wants lib backed up and priv excluded, and works through a plan: first *)
(* priv, then lib, then the backup switch, then done.                      *)
(*                                                                         *)
(*   Choose   the user's next tap. Cycle: a tap moves an album Off ->      *)
(*            Backed up -> Excluded, so excluding priv takes two taps;     *)
(*            without, the tap sets the state the user wants.              *)
(*            AutoEnable: choosing Backed up turns the backup on.          *)
(*   Enable   the "Back up my photos" switch, the last step of the plan.   *)
(*   Upload   the uploader sends a photo that the selection allows while   *)
(*            the backup is on (enqueueBackups and processItem).           *)
(*                                                                         *)
(* AlreadyOn: the backup is on and nothing is selected yet; the user only  *)
(* wants to exclude priv.                                                  *)
(***************************************************************************)
EXTENDS Integers, Sequences

CONSTANTS Cycle, AutoEnable, AlreadyOn

Off == 0
On == 1
Excl == 2

Wanted == [a \in {"priv", "lib"} |-> IF a = "priv" THEN Excl ELSE On]
Plan == IF AlreadyOn THEN <<"priv">> ELSE <<"priv", "lib", "enable">>

VARIABLES sel, enabled, step, uploaded

vars == <<sel, enabled, step, uploaded>>

TypeOK ==
  /\ sel \in [{"priv", "lib"} -> {Off, On, Excl}]
  /\ enabled \in BOOLEAN
  /\ step \in 1..(Len(Plan) + 1)
  /\ uploaded \subseteq {"p", "c"}

Init ==
  /\ sel = [a \in {"priv", "lib"} |-> Off]
  /\ enabled = AlreadyOn /\ step = 1 /\ uploaded = {}

Choosing == step <= Len(Plan)

NextState(a) == IF Cycle THEN (sel[a] + 1) % 3 ELSE Wanted[a]

Choose ==
  /\ Choosing /\ Plan[step] # "enable"
  /\ LET a == Plan[step]
         s == NextState(a)
     IN /\ sel' = [sel EXCEPT ![a] = s]
        /\ enabled' = (enabled \/ (AutoEnable /\ s = On))
        /\ step' = IF s = Wanted[a] THEN step + 1 ELSE step
  /\ UNCHANGED uploaded

Enable ==
  /\ Choosing /\ Plan[step] = "enable"
  /\ enabled' = TRUE /\ step' = step + 1
  /\ UNCHANGED <<sel, uploaded>>

Allowed(x) ==
  LET inSelected == sel["lib"] = On \/ (x = "p" /\ sel["priv"] = On)
      inExcluded == x = "p" /\ sel["priv"] = Excl
  IN inSelected /\ ~inExcluded

Upload(x) ==
  /\ enabled /\ x \notin uploaded /\ Allowed(x)
  /\ uploaded' = uploaded \cup {x}
  /\ UNCHANGED <<sel, enabled, step>>

Next == Choose \/ Enable \/ \E x \in {"p", "c"} : Upload(x)

Spec == Init /\ [][Next]_vars /\ WF_vars(Choose) /\ WF_vars(Enable)
        /\ \A x \in {"p", "c"} : WF_vars(Upload(x))

\* A photo of the album the user excludes is never sent.
NeverUploadsExcluded == "p" \notin uploaded

\* Nothing is sent before the user has finished choosing.
NothingWhileChoosing == Choosing => uploaded = {}

\* Once the setup is done, the library is backed up.
SetupBacksUp == <>(uploaded = {"c"})
===============================================================================
