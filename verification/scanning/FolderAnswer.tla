---------------------------- MODULE FolderAnswer ----------------------------
(* What the empty timeline says about the photo folder, when the folder is   *)
(* on a drive that may stop answering (a network drive that is off): a look  *)
(* into it then ends after minutes, or never.                                *)
(*  Poll   : the page asks GET /api/library/preparation/ every few seconds.  *)
(*           problem_without_waiting (apps/backend/api/photos/               *)
(*           folder_answer.py) looks in a thread, unless one looks already,  *)
(*           and answers with what it knows after a second.                  *)
(*  Found  : the thread ends with the folder.                                *)
(*  Failed : the thread ends with an error of the system.                    *)
(*  Age    : the thread has looked for NOT_ANSWERING_AFTER seconds.          *)
(*  Change : the drive goes off or comes back, at most Changes times.        *)
(* Design "code". "waits": the request looks itself and answers after it,    *)
(* the code before. "forgets": while a look goes on, the last one's answer   *)
(* is not used. "crowd": every request starts a look.                        *)
(* Left out: several pages; they share the thread and what is known.         *)
EXTENDS Naturals
CONSTANTS Design, Changes
VARIABLES drive, looks, old, known, shown, changed
vars == <<drive, looks, old, known, shown, changed>>
Limit == 2
TypeOK == /\ drive \in {"on", "off"} /\ looks \in 0..Limit /\ old \in BOOLEAN
          /\ known \in {"fine", "gone"} /\ shown \in {"fine", "gone"}
          /\ changed \in 0..Changes
Init == /\ drive \in {"on", "off"} /\ looks = 0 /\ old = FALSE
        /\ known = "fine" /\ shown = "fine" /\ changed = 0

Says == IF old THEN "gone" ELSE IF Design = "forgets" THEN "fine" ELSE known
Poll == /\ Design = "waits" => looks = 0
        /\ looks' = IF looks = 0 \/ (Design = "crowd" /\ looks < Limit)
                    THEN looks + 1 ELSE looks
        /\ shown' = IF Design = "waits" THEN shown ELSE Says
        /\ known' = IF old THEN "gone" ELSE known
        /\ UNCHANGED <<drive, old, changed>>
End(answer) == /\ looks > 0 /\ looks' = looks - 1 /\ old' = FALSE
               /\ known' = answer
               /\ shown' = IF Design = "waits" THEN answer ELSE shown
               /\ UNCHANGED <<drive, changed>>
Found == drive = "on" /\ End("fine")
Failed == drive = "off" /\ End("gone")
Age == /\ looks > 0 /\ ~old /\ old' = TRUE
       /\ UNCHANGED <<drive, looks, known, shown, changed>>
Change == /\ changed < Changes /\ changed' = changed + 1
          /\ drive' = IF drive = "on" THEN "off" ELSE "on"
          /\ UNCHANGED <<looks, old, known, shown>>

Next == Poll \/ Found \/ Failed \/ Age \/ Change
Spec == Init /\ [][Next]_vars /\ WF_vars(Poll) /\ WF_vars(Found) /\ WF_vars(Age)

(* However often the page asks, one thread looks.                            *)
OneLook == looks <= 1
(* A drive that stays off is reported, and the page does not change its mind.*)
Told == <>[](drive = "off") => <>[](shown = "gone")
=============================================================================
