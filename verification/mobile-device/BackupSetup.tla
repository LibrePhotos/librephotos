------------------------------ MODULE BackupSetup ------------------------------
(***************************************************************************)
(* The first setup of the backup on the Backup tab (features/backup/       *)
(* BackupScreen.tsx), with the scan listing albums and the uploader        *)
(* running whenever it may.                                                *)
(*                                                                         *)
(* Two albums: "lib" (All photos) and "priv", a user album. Photo "p" is   *)
(* in priv (and so in the library), "c" only in the library. The user      *)
(* wants lib backed up and priv excluded, and taps in any order, but only  *)
(* albums the Backup tab lists.                                            *)
(*                                                                         *)
(*   List     the scan reaches priv and gives it a row. ListEarly: every   *)
(*            album gets its row when the pass starts (listAlbums in       *)
(*            sync/device/media-sync.ts), so priv is listed from the start *)
(*   Choose   a tap on a listed album. Cycle: a tap moves Off -> Backed up *)
(*            -> Excluded; without, it sets the choice the user wants.     *)
(*            AutoEnable: choosing Backed up turns the backup on           *)
(*   Enable   the backup switch, once All photos is backed up and every    *)
(*            listed album has the user's choice; the dialog before        *)
(*            backing up every album shows the listed albums only          *)
(*   Upload   the uploader sends a photo that the choices allow while the  *)
(*            backup is on (enqueueBackups, processItem and the question   *)
(*            to the phone whether an excluded album holds it)             *)
(*                                                                         *)
(* AlreadyOn: the backup is on before the user starts; the user excludes   *)
(* priv before backing up All photos.                                      *)
(***************************************************************************)
EXTENDS Integers

CONSTANTS Cycle, AutoEnable, AlreadyOn, ListEarly

Off == 0
On == 1
Excl == 2
Albums == {"priv", "lib"}

Wanted == [a \in Albums |-> IF a = "priv" THEN Excl ELSE On]

VARIABLES sel, enabled, confirmed, listed, uploaded

vars == <<sel, enabled, confirmed, listed, uploaded>>

TypeOK ==
  /\ sel \in [Albums -> {Off, On, Excl}]
  /\ enabled \in BOOLEAN
  /\ confirmed \in BOOLEAN
  /\ listed \subseteq Albums
  /\ uploaded \subseteq {"p", "c"}

Init ==
  /\ sel = [a \in Albums |-> Off]
  /\ enabled = AlreadyOn
  /\ confirmed = AlreadyOn
  /\ listed = IF ListEarly THEN Albums ELSE {"lib"}
  /\ uploaded = {}

List ==
  /\ listed # Albums
  /\ listed' = Albums
  /\ UNCHANGED <<sel, enabled, confirmed, uploaded>>

NextState(a) == IF Cycle THEN (sel[a] + 1) % 3 ELSE Wanted[a]

Choose(a) ==
  /\ a \in listed
  /\ sel[a] # Wanted[a]
  /\ (AlreadyOn /\ a = "lib") => sel["priv"] = Excl
  /\ LET s == NextState(a)
     IN /\ sel' = [sel EXCEPT ![a] = s]
        /\ enabled' = (enabled \/ (AutoEnable /\ s = On))
  /\ UNCHANGED <<confirmed, listed, uploaded>>

Enable ==
  /\ ~enabled
  /\ sel["lib"] = On
  /\ \A a \in listed : sel[a] = Wanted[a]
  /\ enabled' = TRUE
  /\ confirmed' = TRUE
  /\ UNCHANGED <<sel, listed, uploaded>>

Allowed(x) ==
  LET inSelected == sel["lib"] = On \/ (x = "p" /\ sel["priv"] = On)
      inExcluded == x = "p" /\ sel["priv"] = Excl
  IN inSelected /\ ~inExcluded

Upload(x) ==
  /\ enabled /\ x \notin uploaded /\ Allowed(x)
  /\ uploaded' = uploaded \cup {x}
  /\ UNCHANGED <<sel, enabled, confirmed, listed>>

Next == List \/ Enable \/ \E a \in Albums : Choose(a) \/ \E x \in {"p", "c"} : Upload(x)

Spec == Init /\ [][Next]_vars /\ WF_vars(List) /\ WF_vars(Enable)
        /\ \A a \in Albums : WF_vars(Choose(a))
        /\ \A x \in {"p", "c"} : WF_vars(Upload(x))

\* A photo of the album the user excludes is never sent.
NeverUploadsExcluded == "p" \notin uploaded

\* Nothing is sent before the user turned the backup on.
NothingWhileChoosing == uploaded # {} => confirmed

\* The library is backed up in the end.
SetupBacksUp == <>("c" \in uploaded)
===============================================================================
