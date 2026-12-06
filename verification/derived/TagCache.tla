------------------------------ MODULE TagCache ------------------------------
(***************************************************************************)
(* The tag embeddings the tags service keeps on disk                       *)
(* (service/tags/openclip/openclip.py): an array, and beside it the hash   *)
(* of the tag list it was made for. The admin edits custom_tags.txt, the   *)
(* service restarts, and a build can be killed between its steps.          *)
(*                                                                         *)
(* Edit(l)     the tag list becomes l; the lists here have equally many    *)
(*             tags, so only the hash tells their arrays apart.            *)
(* Start       the service starts: it takes the array if the hash is the   *)
(*             one of the list, and otherwise removes it and builds.       *)
(* Forget      with ForgetFirst the old hash is removed before the new     *)
(*             array is there.                                             *)
(* SaveArray, SaveHash  the build publishes the two files.                 *)
(* Kill        the service is killed.                                      *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Lists, MaxEdits, ForgetFirst

VARIABLES list, array, hash, service, building, edits

vars == <<list, array, hash, service, building, edits>>

None == 0

Init ==
  /\ list \in Lists /\ array = None /\ hash = None
  /\ service = "down" /\ building = None /\ edits = 0

Edit(l) ==
  /\ edits < MaxEdits /\ l # list
  /\ list' = l /\ edits' = edits + 1
  /\ UNCHANGED <<array, hash, service, building>>

Start ==
  /\ service = "down" /\ building' = list
  /\ IF array # None /\ hash = list
       THEN service' = "up" /\ UNCHANGED array
       ELSE service' = "built" /\ array' = None
  /\ UNCHANGED <<list, hash, edits>>

Forget ==
  /\ service = "built"
  /\ service' = "save" /\ hash' = IF ForgetFirst THEN None ELSE hash
  /\ UNCHANGED <<list, array, building, edits>>

SaveArray ==
  /\ service = "save"
  /\ service' = "hash" /\ array' = building
  /\ UNCHANGED <<list, hash, building, edits>>

SaveHash ==
  /\ service = "hash"
  /\ service' = "up" /\ hash' = building
  /\ UNCHANGED <<list, array, building, edits>>

Kill ==
  /\ service # "down" /\ service' = "down" /\ building' = None
  /\ UNCHANGED <<list, array, hash, edits>>

Next == Start \/ Forget \/ SaveArray \/ SaveHash \/ Kill \/ \E l \in Lists : Edit(l)

Spec == Init /\ [][Next]_vars

TypeOK == list \in Lists /\ array \in Lists \cup {None} /\ hash \in Lists \cup {None}

EmbeddingsOfItsList == service = "up" => array = building
=============================================================================
