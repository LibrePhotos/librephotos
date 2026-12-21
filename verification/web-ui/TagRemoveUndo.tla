------------------------------ MODULE TagRemoveUndo ------------------------------
(***************************************************************************)
(* Remove from tag on a tag's page (tags/useRemoveFromTag.ts,              *)
(* useRemoveFromTagMutation in useTagPhotosMutations.ts) and its Undo,     *)
(* while the same photos are tagged elsewhere. The page of tag "top"       *)
(* shows the photos of "top" and of "inside", the tag inside it.           *)
(*                                                                         *)
(* Remove(s)   the user removes the picked photos s from the tag: one      *)
(*             request; the answer lists the links that were taken off.    *)
(* Elsewhere(l) another tab, the phone or a scan adds or takes off link l. *)
(* Undo        the toast's Undo: one add request per tag.                  *)
(*                                                                         *)
(* Inside: the request takes the photos off the tags inside too (the       *)
(* code). PutBack: "answer" re-adds the links the answer lists (the        *)
(* code), "picked" adds every picked photo to every tag of the page.       *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, MaxElsewhere, Inside, PutBack

VARIABLES links, phase, picked, removed, before, touched, elsewhere

vars == <<links, phase, picked, removed, before, touched, elsewhere>>

Tags == {"top", "inside"}
Links == Photos \X Tags
Scope == IF Inside THEN Tags ELSE {"top"}

Init ==
  /\ links \in SUBSET Links
  /\ phase = "idle" /\ picked = {} /\ removed = {}
  /\ before = {} /\ touched = {} /\ elsewhere = 0

Remove(s) ==
  /\ phase = "idle" /\ s # {}
  /\ LET gone == {l \in links : l[1] \in s /\ l[2] \in Scope}
     IN /\ links' = links \ gone /\ removed' = gone
  /\ phase' = "removed" /\ picked' = s /\ before' = links /\ touched' = {}
  /\ UNCHANGED elsewhere

Elsewhere(l) ==
  /\ elsewhere < MaxElsewhere /\ elsewhere' = elsewhere + 1
  /\ links' = IF l \in links THEN links \ {l} ELSE links \cup {l}
  /\ touched' = touched \cup {l}
  /\ UNCHANGED <<phase, picked, removed, before>>

Undo ==
  /\ phase = "removed"
  /\ links' = links \cup (IF PutBack = "answer" THEN removed ELSE picked \X Tags)
  /\ phase' = "undone"
  /\ UNCHANGED <<picked, removed, before, touched, elsewhere>>

Next ==
  \/ \E s \in SUBSET Photos : Remove(s)
  \/ \E l \in Links : Elsewhere(l)
  \/ Undo

Spec == Init /\ [][Next]_vars

TypeOK == links \subseteq Links /\ removed \subseteq Links /\ phase \in {"idle", "removed", "undone"}

GoneFromThePage ==
  phase = "removed" => \A l \in links \ touched : l[1] \notin picked

UndoPutsBack ==
  phase = "undone" => \A l \in Links \ touched : (l \in links <=> l \in before)
=============================================================================
