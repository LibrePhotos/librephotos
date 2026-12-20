---- MODULE NameYesNo ----
\* "A No to a suggested name survives a Yes on the same card, in either order,
\*  and the recipient's next training; and an undone Yes leaves no trace."
\* (#632) One shared name, faces 1, 2 and 3 of the recipient on its card; 1 and
\* 2 are the same face in a burst. A Yes puts faces on one of the recipient's
\* own people, g or k.
\*   YesRead, YesWrite : accept_name; the write holds the recipient's
\*              NameMatching row, the people and the faces.
\*   NoRead, NoWrite   : reject_name. Restore : restore_name.
\*              All in apps/backend/api/faces/name_answers.py.
\*   ByHand, Undo      : relabel_faces, restore_labels (api/faces/labels.py).
\*   NotThisPerson     : the user's own "not this person" on face 1.
\*   MergeOwn, DeleteOwn : the recipient's own people (api/faces/merge.py with
\*              move_shared_name and move_rejections).
\* "answered" are the NameAcceptance rows, one per face, "nos" the NameRejection
\* rows, "mine" the rejected_persons. Barred is refused_by_name
\* (api/faces/accepted_names.py): worked out when it is read, never written.
\* CouldSuggest is what a training (api/faces/classify.py) may suggest.
\* "byYes" and "meant" are what the user did in truth, whatever the rows say.
EXTENDS Naturals

CONSTANTS OnlyStillNamed, TwinsAsked, AsksUnderLock, MergeCarries,
          RestoreKeepsOwn

Faces == {1, 2, 3}
Own == {"g", "k"}
None == "none"
Twins == {1, 2}
With(f) == IF f \in Twins THEN Twins ELSE {f}

VARIABLES own, named, nos, answered, mine, yes, no, byYes, meant
vars == <<own, named, nos, answered, mine, yes, no, byYes, meant>>

NoYes == [face |-> 0, to |-> None, nos |-> {}]
Unnamed == {f \in Faces : named[f] = None}
Nobody == [f \in Faces |-> None]

Accepted ==
  {p \in own : \E f \in Faces :
     answered[f] = p /\ (OnlyStillNamed => named[f] = p)}
Barred(f) == (IF f \in nos THEN Accepted ELSE {}) \cup (IF f = 1 THEN mine ELSE {})
CouldSuggest(f) == own \ Barred(f)

Init ==
  /\ own = Own /\ named = Nobody /\ nos = {} /\ answered = Nobody
  /\ mine = {} /\ yes = NoYes /\ no = 0 /\ byYes = {} /\ meant = {}

YesRead(f, p) ==
  /\ yes = NoYes /\ f \in Unnamed \ nos /\ p \in own
  /\ yes' = [face |-> f, to |-> p, nos |-> nos]
  /\ UNCHANGED <<own, named, nos, answered, mine, no, byYes, meant>>

YesWrite ==
  LET refused == IF AsksUnderLock THEN nos ELSE yes.nos
      asked == IF TwinsAsked THEN With(yes.face) \ refused
               ELSE With(yes.face) \ (refused \cap {yes.face})
      faces == asked \cap Unnamed
      Give(old) == [f \in Faces |-> IF f \in faces THEN yes.to ELSE old[f]]
  IN /\ yes # NoYes /\ yes' = NoYes
     /\ IF yes.to \notin own \/ faces = {}
          THEN UNCHANGED <<named, answered, mine, byYes, meant>>
          ELSE /\ named' = Give(named) /\ answered' = Give(answered)
               /\ byYes' = byYes \cup faces
               /\ mine' = IF 1 \in faces THEN mine \ {yes.to} ELSE mine
               /\ meant' = IF 1 \in faces THEN meant \ {yes.to} ELSE meant
     /\ UNCHANGED <<own, nos, no>>

NoRead(f) ==
  /\ no = 0 /\ f \in Unnamed \ nos /\ no' = f
  /\ UNCHANGED <<own, named, nos, answered, mine, yes, byYes, meant>>

NoWrite ==
  /\ no # 0 /\ no' = 0 /\ nos' = IF no \in Unnamed THEN nos \cup {no} ELSE nos
  /\ UNCHANGED <<own, named, answered, mine, yes, byYes, meant>>

Restore(f) ==
  /\ f \in nos /\ nos' = nos \ {f}
  /\ mine' = IF f = 1 /\ ~RestoreKeepsOwn THEN mine \ Accepted ELSE mine
  /\ UNCHANGED <<own, named, answered, yes, no, byYes, meant>>

ByHand(f, p) ==
  /\ f \in Unnamed /\ p \in own /\ named' = [named EXCEPT ![f] = p]
  /\ mine' = IF f = 1 THEN mine \ {p} ELSE mine
  /\ meant' = IF f = 1 THEN meant \ {p} ELSE meant
  /\ byYes' = IF answered[f] = p THEN byYes \cup {f} ELSE byYes
  /\ UNCHANGED <<own, nos, answered, yes, no>>

NotThisPerson(p) ==
  /\ 1 \in Unnamed /\ p \in own /\ mine' = mine \cup {p} /\ meant' = meant \cup {p}
  /\ UNCHANGED <<own, named, nos, answered, yes, no, byYes>>

Undo(f) ==
  /\ named[f] # None /\ named' = [named EXCEPT ![f] = None]
  /\ byYes' = byYes \ {f}
  /\ UNCHANGED <<own, nos, answered, mine, yes, no, meant>>

MergeOwn ==
  LET Moved(old) == [f \in Faces |-> IF old[f] = "g" THEN "k" ELSE old[f]]
      Carried(set) == IF "g" \in set /\ Moved(named)[1] # "k"
                        THEN {"k"} ELSE set \ {"g"}
  IN /\ own = Own /\ own' = {"k"} /\ named' = Moved(named)
     /\ answered' = IF MergeCarries THEN Moved(answered)
                    ELSE [f \in Faces |-> IF answered[f] = "g" THEN None
                                          ELSE answered[f]]
     /\ byYes' = byYes \cup {f \in Faces : /\ named[f] # None
                                           /\ Moved(answered)[f] = Moved(named)[f]}
     /\ mine' = Carried(mine) /\ meant' = Carried(meant)
     /\ UNCHANGED <<nos, yes, no>>

DeleteOwn(p) ==
  LET Without(old) == [f \in Faces |-> IF old[f] = p THEN None ELSE old[f]]
  IN /\ p \in own /\ own' = own \ {p} /\ named' = Without(named)
     /\ answered' = Without(answered) /\ byYes' = {f \in byYes : named[f] # p}
     /\ mine' = mine \ {p} /\ meant' = meant \ {p}
     /\ UNCHANGED <<nos, yes, no>>

Next ==
  \/ \E f \in Faces, p \in Own : YesRead(f, p) \/ ByHand(f, p)
  \/ \E f \in Faces : NoRead(f) \/ Restore(f) \/ Undo(f)
  \/ YesWrite \/ NoWrite \/ MergeOwn
  \/ \E p \in Own : DeleteOwn(p) \/ NotThisPerson(p)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ own \subseteq Own /\ nos \subseteq Faces /\ mine \subseteq own
  /\ byYes \subseteq Faces /\ no \in 0..3
  /\ \A f \in Faces : named[f] \in own \cup {None} /\ answered[f] \in own \cup {None}

ByAYes(p) == \E f \in byYes : named[f] = p
NoSurvivesYes ==
  \A f \in nos \cap Unnamed, p \in own : ByAYes(p) => p \notin CouldSuggest(f)
UndoLeavesNoTrace ==
  \A f \in Unnamed, p \in own :
    ~ByAYes(p) /\ ~(f = 1 /\ p \in meant) => p \in CouldSuggest(f)
OwnRefusalStays == 1 \in Unnamed => meant \cap CouldSuggest(1) = {}
NobodyNamedAgainstNo ==
  [][YesWrite => \A f \in nos : named'[f] = named[f]]_vars
====
