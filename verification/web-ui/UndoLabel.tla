------------------------------ MODULE UndoLabel ------------------------------
(***************************************************************************)
(* The Undo of labelling faces as a person, or of "Not this person",       *)
(* against labels given since: in this tab, another one, the mobile app.   *)
(*                                                                         *)
(* Label(fs, p) POST /api/labelfaces: the faces fs get p; the answer holds *)
(*              the people they had (previous).                            *)
(* Elsewhere(f) someone labels a face while the toast is up.               *)
(* Click(i)     the toast's Undo: POST /api/restore-face-labels/ with      *)
(*              previous and, with Checked, the person the labelling gave  *)
(*              (labelled_as).                                             *)
(* Restore(i)   restore_labels (faces/labels.py), under the faces' row     *)
(*              locks: with Checked only the faces that still have that    *)
(*              person go back; the toast says how many did not.           *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Faces, People, NoOne, MaxLabel, MaxElsewhere, Checked

VARIABLES person, labels, others, overwrote

vars == <<person, labels, others, overwrote>>

Labels == People \cup {NoOne}

Init == person = [f \in Faces |-> NoOne] /\ labels = <<>> /\ others = 0 /\ overwrote = {}

Label(fs, p) ==
  /\ Len(labels) < MaxLabel /\ fs # {}
  /\ labels' = Append(labels, [faces |-> fs, gave |-> p, before |-> person, st |-> "shown", kept |-> {}])
  /\ person' = [f \in Faces |-> IF f \in fs THEN p ELSE person[f]]
  /\ UNCHANGED <<others, overwrote>>

Elsewhere(f, p) ==
  /\ others < MaxElsewhere /\ person[f] # p
  /\ person' = [person EXCEPT ![f] = p] /\ others' = others + 1
  /\ UNCHANGED <<labels, overwrote>>

Click(i) ==
  /\ i \in 1..Len(labels) /\ labels[i].st = "shown"
  /\ labels' = [labels EXCEPT ![i].st = "clicked"]
  /\ UNCHANGED <<person, others, overwrote>>

Restore(i) ==
  /\ i \in 1..Len(labels) /\ labels[i].st = "clicked"
  /\ LET l == labels[i]
         relabelled == {f \in l.faces : person[f] # l.gave}
         back == IF Checked THEN l.faces \ relabelled ELSE l.faces
     IN /\ person' = [f \in Faces |-> IF f \in back THEN l.before[f] ELSE person[f]]
        /\ overwrote' = overwrote \cup (back \cap relabelled)
        /\ labels' = [labels EXCEPT ![i].st = "answered", ![i].kept = l.faces \ back]
  /\ UNCHANGED others

Next ==
  \/ \E fs \in SUBSET Faces, p \in Labels : Label(fs, p)
  \/ \E f \in Faces, p \in Labels : Elsewhere(f, p)
  \/ \E i \in 1..MaxLabel : Click(i) \/ Restore(i)

Spec == Init /\ [][Next]_vars /\ WF_vars(\E i \in 1..MaxLabel : Restore(i))

TypeOK == person \in [Faces -> Labels] /\ others \in 0..MaxElsewhere

\* An Undo takes back the label its labelling gave, never another one given since.
NewerLabelKept == overwrote = {}

\* Every clicked Undo answers: the faces went back, or the toast says which stayed.
ClickAnswers ==
  \A i \in 1..MaxLabel :
    (i <= Len(labels) /\ labels[i].st = "clicked") ~> (i <= Len(labels) /\ labels[i].st = "answered")
=============================================================================
