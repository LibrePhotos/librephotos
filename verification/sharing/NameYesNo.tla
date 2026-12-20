---- MODULE NameYesNo ----
\* "A No to a suggested name survives a Yes on the same card, in either order,
\*  and the recipient's next training." (#632)
\* One shared name, faces 1, 2 and 3 of the recipient on its card; 1 and 2 are
\* the same face in a burst. A Yes puts faces on one of the recipient's own
\* people, g or k.
\*   YesRead, YesWrite : accept_name; the write holds the recipient's
\*              NameMatching row, the people and the faces.
\*   NoRead, NoWrite   : reject_name, the same locks. Restore : restore_name.
\*              All in apps/backend/api/faces/name_answers.py.
\*   ByHand, Undo      : relabel_faces, restore_labels (api/faces/labels.py).
\*   MergeOwn, DeleteOwn : the recipient's own people (api/faces/merge.py with
\*              move_shared_name and move_rejections).
\* "accepted" are the NameAcceptance rows, "barred" the rejected_persons of a
\* face, "nos" the NameRejection rows; "gave" is where a Yes went in truth,
\* whatever the rows say. CouldSuggest is what a training
\* (api/faces/classify.py) may suggest of the people a Yes went to.
EXTENDS Naturals

CONSTANTS YesBars, NoBars, TwinsAsked, AsksUnderLock, MergeCarries, RestoreFrees,
          NamedToo

Faces == {1, 2, 3}
Own == {"g", "k"}
None == "none"
Twins == {1, 2}
With(f) == IF f \in Twins THEN Twins ELSE {f}

VARIABLES own, named, nos, accepted, barred, yes, no, byYes, gave
vars == <<own, named, nos, accepted, barred, yes, no, byYes, gave>>

NoYes == [face |-> 0, to |-> None, nos |-> {}]
Unnamed == {f \in Faces : named[f] = None}

Init ==
  /\ own = Own /\ named = [f \in Faces |-> None] /\ nos = {}
  /\ accepted = {} /\ barred = {} /\ yes = NoYes /\ no = 0 /\ byYes = {}
  /\ gave = {}

YesRead(f, p) ==
  /\ yes = NoYes /\ f \in Unnamed \ nos /\ p \in own
  /\ yes' = [face |-> f, to |-> p, nos |-> nos]
  /\ UNCHANGED <<own, named, nos, accepted, barred, no, byYes, gave>>

Bars(refused) ==
  {f \in refused : named[f] = None \/ (NamedToo /\ named[f] # yes.to)}

YesWrite ==
  LET refused == IF AsksUnderLock THEN nos ELSE yes.nos
      asked == IF TwinsAsked THEN With(yes.face) \ refused
               ELSE With(yes.face) \ (refused \cap {yes.face})
      faces == asked \cap Unnamed
  IN /\ yes # NoYes /\ yes' = NoYes
     /\ IF yes.to \notin own \/ faces = {}
          THEN UNCHANGED <<named, accepted, barred, byYes, gave>>
          ELSE /\ named' = [f \in Faces |-> IF f \in faces THEN yes.to ELSE named[f]]
               /\ byYes' = byYes \cup faces
               /\ accepted' = accepted \cup {yes.to} /\ gave' = gave \cup {yes.to}
               /\ barred' = (barred \ (faces \X {yes.to}))
                    \cup (IF YesBars THEN Bars(refused \ faces) \X {yes.to}
                          ELSE {})
     /\ UNCHANGED <<own, nos, no>>

NoRead(f) ==
  /\ no = 0 /\ f \in Unnamed \ nos /\ no' = f
  /\ UNCHANGED <<own, named, nos, accepted, barred, yes, byYes, gave>>

NoWrite ==
  /\ no # 0 /\ no' = 0
  /\ IF no \in Unnamed
       THEN /\ nos' = nos \cup {no}
            /\ barred' = barred \cup (IF NoBars THEN {no} \X accepted ELSE {})
       ELSE UNCHANGED <<nos, barred>>
  /\ UNCHANGED <<own, named, accepted, yes, byYes, gave>>

Restore(f) ==
  /\ f \in nos /\ nos' = nos \ {f}
  /\ barred' = IF RestoreFrees THEN barred \ ({f} \X accepted) ELSE barred
  /\ UNCHANGED <<own, named, accepted, yes, no, byYes, gave>>

ByHand(f, p) ==
  /\ f \in Unnamed /\ p \in own
  /\ named' = [named EXCEPT ![f] = p] /\ barred' = barred \ {<<f, p>>}
  /\ UNCHANGED <<own, nos, accepted, yes, no, byYes, gave>>

Undo(f) ==
  /\ f \in byYes /\ named[f] # None
  /\ named' = [named EXCEPT ![f] = None] /\ byYes' = byYes \ {f}
  /\ UNCHANGED <<own, nos, accepted, barred, yes, no, gave>>

MergeOwn ==
  /\ own = Own /\ own' = {"k"}
  /\ named' = [f \in Faces |-> IF named[f] = "g" THEN "k" ELSE named[f]]
  /\ gave' = IF "g" \in gave THEN {"k"} ELSE gave
  /\ accepted' = IF "g" \in accepted /\ MergeCarries THEN {"k"} ELSE accepted \ {"g"}
  /\ barred' = {b \in barred : b[2] = "k"}
       \cup {<<f, "k">> : f \in {x \in Faces : <<x, "g">> \in barred /\ named[x] # "k"}}
  /\ UNCHANGED <<nos, yes, no, byYes>>

DeleteOwn(p) ==
  /\ p \in own /\ own' = own \ {p}
  /\ named' = [f \in Faces |-> IF named[f] = p THEN None ELSE named[f]]
  /\ byYes' = {f \in byYes : named[f] # p}
  /\ accepted' = accepted \ {p} /\ gave' = gave \ {p}
  /\ barred' = {b \in barred : b[2] # p}
  /\ UNCHANGED <<nos, yes, no>>

Next ==
  \/ \E f \in Faces, p \in Own : YesRead(f, p) \/ ByHand(f, p)
  \/ \E f \in Faces : NoRead(f) \/ Restore(f) \/ Undo(f)
  \/ YesWrite \/ NoWrite \/ MergeOwn
  \/ \E p \in Own : DeleteOwn(p)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ own \subseteq Own /\ nos \subseteq Faces /\ accepted \subseteq own
  /\ barred \subseteq Faces \X own /\ byYes \subseteq Faces /\ no \in 0..3

CouldSuggest(f) ==
  IF named[f] = None THEN {p \in gave : <<f, p>> \notin barred} ELSE {}

NoSurvivesYes == \A f \in nos : CouldSuggest(f) = {}
NobodyNamedAgainstNo == [][\A f \in nos : named[f] = None /\ named'[f] # None => f \notin byYes']_vars
TakingBackFrees == [][\A f \in nos \ nos' : named'[f] = None => CouldSuggest(f)' = gave']_vars
====
