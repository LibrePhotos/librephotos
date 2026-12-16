------------------------ MODULE ThumbnailPublishBusy ------------------------
(***************************************************************************)
(* publish_thumbnails (thumbnails/render.py) moves a photo's staged        *)
(* thumbnails over the published ones, file by file, while another         *)
(* program may hold one of them open: the web server sending it, a virus   *)
(* scanner, the search indexer. On Windows a replace onto (or from) a      *)
(* file held open without delete sharing fails with WinError 5 or 32.      *)
(*                                                                         *)
(* Open, Close   the other program opens one thumbnail and lets it go.     *)
(*               It keeps it open for at most Hold of the publisher's      *)
(*               waits, and opens one at most Opens times.                 *)
(* Replace       _replace_all -> _replace_when_free: os.replace of the     *)
(*               next file; refused while the file is held, then a sleep   *)
(*               and another try, up to Retries tries after the first.     *)
(*               Out of tries: ThumbnailFileBusyError, roll back.          *)
(* Restore       _restore -> _replace_when_free: the backup of each file   *)
(*               already replaced goes back, with the same retries.        *)
(*                                                                         *)
(* Retries = 0 is the code up to 1.8.0: the first refusal failed it.       *)
(* Rollback = FALSE drops the restore of the files already replaced.       *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Files, Retries, Hold, Opens, Rollback

VARIABLES final, pc, next, replaced, tries, held, heldFor, opens

vars == <<final, pc, next, replaced, tries, held, heldFor, opens>>

Nobody == 0

TypeOK ==
  /\ final \in [1..Files -> {"old", "new"}]
  /\ pc \in {"publishing", "restoring", "published", "failed", "mixed"}
  /\ next \in 1..(Files + 1)
  /\ replaced \subseteq 1..Files
  /\ tries \in 0..Retries
  /\ held \in 0..Files
  /\ heldFor \in 0..Hold
  /\ opens \in 0..Opens

Init ==
  /\ final = [f \in 1..Files |-> "old"]
  /\ pc = "publishing"
  /\ next = 1
  /\ replaced = {}
  /\ tries = 0
  /\ held = Nobody
  /\ heldFor = 0
  /\ opens = 0

Open(f) ==
  /\ pc \in {"publishing", "restoring"}
  /\ held = Nobody
  /\ opens < Opens
  /\ held' = f
  /\ heldFor' = 0
  /\ opens' = opens + 1
  /\ UNCHANGED <<final, pc, next, replaced, tries>>

Close ==
  /\ held # Nobody
  /\ held' = Nobody
  /\ heldFor' = 0
  /\ UNCHANGED <<final, pc, next, replaced, tries, opens>>

Wait ==
  /\ tries' = tries + 1
  /\ IF heldFor + 1 >= Hold
       THEN held' = Nobody /\ heldFor' = 0
       ELSE held' = held /\ heldFor' = heldFor + 1

Replace ==
  /\ pc = "publishing"
  /\ IF held = next
       THEN IF tries < Retries
              THEN Wait /\ UNCHANGED <<final, pc, next, replaced, opens>>
              ELSE /\ pc' = IF Rollback THEN "restoring" ELSE "failed"
                   /\ tries' = 0
                   /\ UNCHANGED <<final, next, replaced, held, heldFor, opens>>
       ELSE /\ final' = [final EXCEPT ![next] = "new"]
            /\ replaced' = replaced \cup {next}
            /\ next' = next + 1
            /\ tries' = 0
            /\ pc' = IF next = Files THEN "published" ELSE "publishing"
            /\ UNCHANGED <<held, heldFor, opens>>

Restore ==
  /\ pc = "restoring"
  /\ IF replaced = {}
       THEN /\ pc' = "failed"
            /\ UNCHANGED <<final, next, replaced, tries, held, heldFor, opens>>
       ELSE LET f == CHOOSE g \in replaced : TRUE IN
            IF held = f
              THEN IF tries < Retries
                     THEN Wait /\ UNCHANGED <<final, pc, next, replaced, opens>>
                     ELSE /\ pc' = "mixed"
                          /\ UNCHANGED <<final, next, replaced, tries, held, heldFor, opens>>
              ELSE /\ final' = [final EXCEPT ![f] = "old"]
                   /\ replaced' = replaced \ {f}
                   /\ tries' = 0
                   /\ UNCHANGED <<pc, next, held, heldFor, opens>>

Publisher == Replace \/ Restore

Next ==
  \/ Publisher
  \/ \E f \in 1..Files : Open(f)
  \/ Close

Spec == Init /\ [][Next]_vars /\ WF_vars(Publisher)

AllOrNothing ==
  pc \in {"published", "failed"} =>
    \/ \A f \in 1..Files : final[f] = "new"
    \/ \A f \in 1..Files : final[f] = "old"

Ends == <>(pc \in {"published", "failed", "mixed"})

PublishedThroughAShortHold == <>(pc = "published")
=============================================================================
