----------------------------- MODULE FaceLabels -----------------------------
(* Jobs that look at faces first and change them later, while the user labels.

   One person's face was saved twice (faces 1 and 2 of one photo, overlapping
   boxes).  label is the person the user gave a face, rejected the people the
   user said it is not, hint the person training suggests for it.

   Clean   api/faces/deduplicate.py deduplicate_faces_of_photos and
           api/faces/turned_faces.py: CleanRead picks the face to delete (a
           labelled one stays, else the older), CleanDelete deletes it in one
           transaction under the rows' locks (people.change_faces_of); with
           CleanAgain the choice is made again from the locked rows.
   Train   api/faces/classify.py classify_face_page: TrainRead takes the faces
           nobody labelled and the rejections, TrainStore writes the
           suggestions (store_predictions) under the rows' locks; with
           TrainAgain a face labelled or deleted meanwhile is left out and a
           person rejected meanwhile is not suggested.
   Label, Reject   api/faces/labels.py relabel_faces with a person, or None:
           "not this person" remembers the suggestion and empties it. *)
EXTENDS Naturals, FiniteSets

CONSTANTS MaxUser, CleanAgain, TrainAgain

Faces == {1, 2}
People == {"anna", "ben"}
None == "none"

VARIABLES alive, label, rejected, hint, clean, victim, train, open, refused, user,
          lost

vars == <<alive, label, rejected, hint, clean, victim, train, open, refused,
          user, lost>>

TypeOK ==
  /\ alive \subseteq Faces
  /\ label \in [Faces -> People \cup {None}]
  /\ rejected \in [Faces -> SUBSET People]
  /\ hint \in [Faces -> People \cup {None}]
  /\ clean \in {"idle", "read", "done"} /\ victim \in {0, 1, 2}
  /\ train \in {"idle", "read", "done"} /\ open \subseteq Faces
  /\ user \in 0..MaxUser /\ lost \in BOOLEAN

Init ==
  /\ alive = Faces
  /\ label = [f \in Faces |-> None]
  /\ rejected = [f \in Faces |-> {}]
  /\ hint = [f \in Faces |-> "anna"]
  /\ clean = "idle" /\ victim = 0
  /\ train = "idle" /\ open = {} /\ refused = [f \in Faces |-> {}]
  /\ user = 0 /\ lost = FALSE

Duplicate == IF alive # Faces THEN 0
             ELSE IF label[2] # None /\ label[1] = None THEN 1 ELSE 2

CleanRead ==
  /\ clean = "idle" /\ clean' = "read" /\ victim' = Duplicate
  /\ UNCHANGED <<alive, label, rejected, hint, train, open, refused, user, lost>>

CleanDelete ==
  /\ clean = "read" /\ clean' = "done"
  /\ LET gone == IF CleanAgain THEN Duplicate ELSE victim IN
     /\ alive' = alive \ {gone}
     /\ lost' = (lost \/ (gone # 0 /\ label[gone] # None
                          /\ label[3 - gone] = None))
  /\ victim' = 0
  /\ UNCHANGED <<label, rejected, hint, train, open, refused, user>>

TrainRead ==
  /\ train = "idle" /\ train' = "read"
  /\ open' = {f \in alive : label[f] = None}
  /\ refused' = rejected
  /\ UNCHANGED <<alive, label, rejected, hint, clean, victim, user, lost>>

Guess(people) == IF "anna" \notin people THEN "anna"
                 ELSE IF "ben" \notin people THEN "ben" ELSE None

Stored(f) ==
  LET guess == Guess(refused[f]) IN
  IF ~TrainAgain THEN guess
  ELSE IF label[f] # None THEN hint[f]
  ELSE IF guess \in rejected[f] THEN None ELSE guess

TrainStore ==
  /\ train = "read" /\ train' = "done"
  /\ hint' = [f \in Faces |-> IF f \in open \cap alive THEN Stored(f) ELSE hint[f]]
  /\ open' = {} /\ refused' = [f \in Faces |-> {}]
  /\ UNCHANGED <<alive, label, rejected, clean, victim, user, lost>>

Label ==
  /\ user < MaxUser /\ user' = user + 1
  /\ \E f \in alive, p \in People :
       /\ label' = [label EXCEPT ![f] = p]
       /\ rejected' = [rejected EXCEPT ![f] = @ \ {p}]
       /\ hint' = [hint EXCEPT ![f] = None]
  /\ UNCHANGED <<alive, clean, victim, train, open, refused, lost>>

Reject ==
  /\ user < MaxUser /\ user' = user + 1
  /\ \E f \in alive :
       /\ {label[f], hint[f]} # {None}
       /\ rejected' = [rejected EXCEPT ![f] = @ \cup ({label[f], hint[f]} \ {None})]
       /\ label' = [label EXCEPT ![f] = None]
       /\ hint' = [hint EXCEPT ![f] = None]
  /\ UNCHANGED <<alive, clean, victim, train, open, refused, lost>>

Next ==
  \/ CleanRead \/ CleanDelete \/ TrainRead \/ TrainStore \/ Label \/ Reject
  \/ (clean = "done" /\ train = "done" /\ UNCHANGED vars)

Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(CleanRead) /\ WF_vars(CleanDelete)
        /\ WF_vars(TrainRead) /\ WF_vars(TrainStore)

LabelledFaceStays == ~lost
RejectedNotSuggested == \A f \in alive : hint[f] \notin rejected[f]
LabelledNotSuggested == \A f \in alive : label[f] # None => hint[f] = None
EventuallyOneFace == <>[](Cardinality(alive) = 1)
=============================================================================
