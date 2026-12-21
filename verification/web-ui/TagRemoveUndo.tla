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
(* Delete      another tab deletes the tag inside, with its links.         *)
(* Undo        the toast's Undo: one add request per tag, in turn; each    *)
(*             puts its links back, answers 404 for a deleted tag, or      *)
(*             fails; at the end the failed tags are named to the user.    *)
(*                                                                         *)
(* Inside: the request takes the photos off the tags inside too (the       *)
(* code). PutBack: "answer" re-adds the links the answer lists (the        *)
(* code), "picked" adds every picked photo to every tag of the page.       *)
(* OnFailure: "continue" goes on past a failed tag (the code), "stop" ends *)
(* the Undo there; Told: the failed tags are named (the code).             *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets, Sequences

CONSTANTS Photos, MaxElsewhere, Inside, PutBack, OnFailure, Told

VARIABLES links, phase, picked, removed, before, touched, elsewhere, alive, queue, failed, told

vars == <<links, phase, picked, removed, before, touched, elsewhere, alive, queue, failed, told>>

Tags == {"top", "inside"}
Links == Photos \X Tags
Scope == IF Inside THEN Tags ELSE {"top"}

Init ==
  /\ links \in SUBSET Links
  /\ phase = "idle" /\ picked = {} /\ removed = {}
  /\ before = {} /\ touched = {} /\ elsewhere = 0
  /\ alive = Tags /\ queue = <<>> /\ failed = {} /\ told = {}

Remove(s) ==
  /\ phase = "idle" /\ s # {}
  /\ LET gone == {l \in links : l[1] \in s /\ l[2] \in Scope}
     IN /\ links' = links \ gone /\ removed' = gone
  /\ phase' = "removed" /\ picked' = s /\ before' = links /\ touched' = {}
  /\ UNCHANGED <<elsewhere, alive, queue, failed, told>>

Elsewhere(l) ==
  /\ elsewhere < MaxElsewhere /\ elsewhere' = elsewhere + 1 /\ l[2] \in alive
  /\ links' = IF l \in links THEN links \ {l} ELSE links \cup {l}
  /\ touched' = touched \cup {l}
  /\ UNCHANGED <<phase, picked, removed, before, alive, queue, failed, told>>

Delete ==
  /\ elsewhere < MaxElsewhere /\ elsewhere' = elsewhere + 1 /\ "inside" \in alive
  /\ alive' = alive \ {"inside"}
  /\ links' = {l \in links : l[2] # "inside"}
  /\ touched' = touched \cup (Photos \X {"inside"})
  /\ UNCHANGED <<phase, picked, removed, before, queue, failed, told>>

Back(t) == IF PutBack = "answer" THEN {l \in removed : l[2] = t} ELSE picked \X {t}

StartUndo ==
  /\ phase = "removed" /\ phase' = "undoing"
  /\ queue' = <<"top", "inside">>
  /\ UNCHANGED <<links, picked, removed, before, touched, elsewhere, alive, failed, told>>

PutBackOne(ok) ==
  /\ phase = "undoing" /\ queue # <<>>
  /\ LET t == Head(queue)
     IN /\ links' = IF ok /\ t \in alive THEN links \cup Back(t) ELSE links
        /\ failed' = IF ~ok /\ t \in alive THEN failed \cup {t} ELSE failed
        /\ queue' = IF ~ok /\ t \in alive /\ OnFailure = "stop" THEN <<>> ELSE Tail(queue)
  /\ UNCHANGED <<phase, picked, removed, before, touched, elsewhere, alive, told>>

FinishUndo ==
  /\ phase = "undoing" /\ queue = <<>>
  /\ phase' = "undone" /\ told' = IF Told THEN failed ELSE {}
  /\ UNCHANGED <<links, picked, removed, before, touched, elsewhere, alive, queue, failed>>

Next ==
  \/ \E s \in SUBSET Photos : Remove(s)
  \/ \E l \in Links : Elsewhere(l)
  \/ Delete
  \/ StartUndo \/ FinishUndo \/ \E ok \in BOOLEAN : PutBackOne(ok)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ links \subseteq Links /\ removed \subseteq Links /\ alive \subseteq Tags
  /\ phase \in {"idle", "removed", "undoing", "undone"}

GoneFromThePage ==
  phase = "removed" => \A l \in links \ touched : l[1] \notin picked

UndoPutsBack ==
  phase = "undone" => \A l \in Links \ touched : l[2] \notin told => (l \in links <=> l \in before)
=============================================================================
