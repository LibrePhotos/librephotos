---- MODULE NameCard ----
\* "Answering one face of a suggested name never removes the question for the
\*  others." (#632)
\* One shared name and its card, three faces of the recipient that look like
\* it, and two of the recipient's own people, g and k.
\*   RunPeople, RunStore : match_shared_names (apps/backend/api/faces/
\*              name_matching.py). It reads the recipient's people and then, in
\*              _names, leaves the name out when one of them looks like it. The
\*              answers (NameAcceptance) are read before the people.
\*   Stopped    : the first Yes to a person and a merge ask for matching, which
\*              stops the run under way (request_name_matching).
\*   Yes, No    : accept_name and reject_name (api/faces/name_answers.py).
\*   ByHand, Undo : relabel_faces, restore_labels (api/faces/labels.py).
\*   MergeOwn, DeleteOwn : the recipient's own people.
\* "answered" are the NameAcceptance rows, one per face; one counts while the
\* face has that person. run.hand is who looked like the name by hand alone
\* when the run read the people, and got no first Yes since.
\* Which answers hold against each other is NameYesNo, which run may write is
\* NameShare.
EXTENDS Naturals

CONSTANTS SparesAccepted, ReadsYesFirst, YesStops, MergeStops

Faces == {1, 2, 3}
Own == {"g", "k"}
None == "none"
NoRun == [on |-> FALSE, like |-> {}, yes |-> {}, hand |-> {}]

VARIABLES own, named, nos, answered, card, run
vars == <<own, named, nos, answered, card, run>>

Unnamed == {f \in Faces : named[f] = None}
Shown == (card \cap Unnamed) \ nos
LooksLikeIt == {p \in own : \E f \in Faces : named[f] = p}
Accepted == {p \in own : \E f \in Faces : answered[f] = p /\ named[f] = p}

Init ==
  /\ own = Own /\ named = [f \in Faces |-> None] /\ nos = {}
  /\ answered = [f \in Faces |-> None] /\ card = Faces
  /\ run = NoRun

RunPeople ==
  /\ ~run.on
  /\ run' = [on |-> TRUE, like |-> LooksLikeIt,
             yes |-> IF ReadsYesFirst THEN Accepted ELSE {},
             hand |-> LooksLikeIt \ Accepted]
  /\ UNCHANGED <<own, named, nos, answered, card>>

RunStore ==
  LET yes == IF ReadsYesFirst THEN run.yes ELSE Accepted
      known == run.like \ (IF SparesAccepted THEN yes ELSE {})
  IN /\ run.on /\ run' = NoRun
     /\ card' = (card \ Unnamed) \cup (IF known = {} THEN Unnamed \ nos ELSE {})
     /\ UNCHANGED <<own, named, nos, answered>>

Stopped(stops, p) ==
  run' = IF stops THEN NoRun ELSE [run EXCEPT !.hand = @ \ {p}]

Yes(f, p) ==
  /\ f \in Shown /\ p \in own
  /\ named' = [named EXCEPT ![f] = p] /\ answered' = [answered EXCEPT ![f] = p]
  /\ Stopped(YesStops /\ p \notin Accepted, IF p \in Accepted THEN None ELSE p)
  /\ UNCHANGED <<own, nos, card>>

No(f) ==
  /\ f \in Shown /\ nos' = nos \cup {f}
  /\ UNCHANGED <<own, named, answered, card, run>>

ByHand(f, p) ==
  /\ f \in Unnamed /\ p \in own /\ named' = [named EXCEPT ![f] = p]
  /\ UNCHANGED <<own, nos, answered, card, run>>

Undo(f) ==
  /\ named[f] # None /\ named' = [named EXCEPT ![f] = None]
  /\ UNCHANGED <<own, nos, answered, card, run>>

MergeOwn ==
  LET Moved(old) == [f \in Faces |-> IF old[f] = "g" THEN "k" ELSE old[f]]
  IN /\ own = Own /\ own' = {"k"} /\ named' = Moved(named)
     /\ answered' = Moved(answered)
     /\ Stopped(MergeStops, IF "g" \in Accepted THEN "k" ELSE None)
     /\ UNCHANGED <<nos, card>>

DeleteOwn(p) ==
  LET Without(old) == [f \in Faces |-> IF old[f] = p THEN None ELSE old[f]]
  IN /\ p \in own /\ own' = own \ {p} /\ named' = Without(named)
     /\ answered' = Without(answered) /\ UNCHANGED <<nos, card, run>>

Next ==
  \/ RunPeople \/ RunStore \/ MergeOwn
  \/ \E f \in Faces : No(f) \/ Undo(f) \/ \E p \in Own : Yes(f, p) \/ ByHand(f, p)
  \/ \E p \in Own : DeleteOwn(p)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ own \subseteq Own /\ nos \subseteq Faces /\ \A f \in Faces : answered[f] \in own \cup {None}
  /\ card \subseteq Faces /\ run.like \subseteq Own /\ run.yes \subseteq Own

OnlyByHand == (LooksLikeIt \ Accepted) \cup run.hand

TheOthersStay ==
  [][\A f \in Shown :
       f \in Shown' \/ f \in nos' \/ named'[f] # None \/ OnlyByHand # {}]_vars

ByHandHides ==
  [][RunStore /\ ReadsYesFirst /\ run.like \ run.yes # {} => Shown' = {}]_vars
====
