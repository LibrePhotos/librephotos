----------------------------- MODULE FaceAnswers -----------------------------
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS ById, CheckLive, OwnGroup, KeepRest

Faces == {1, 2, 3}
Order == <<1, 2, 3>>
Person == [f \in Faces |-> IF f = 1 THEN "anna" ELSE IF f = 2 THEN "peter" ELSE "nobody"]
None == 0

VARIABLES list, loaded, shown, seen, sel, pending, gone, log, dropped

vars == <<list, loaded, shown, seen, sel, pending, gone, log, dropped>>

InList(f) == \E i \in 1..Len(list) : list[i] = f
Pos(f) == CHOOSE i \in 1..Len(list) : list[i] = f

Target ==
  IF shown = None THEN None
  ELSE IF ById THEN shown
  ELSE IF shown \in 1..Len(list) THEN list[shown] ELSE None

Live(f) == f /= None /\ InList(f) /\ f \in loaded /\ f \notin pending

Answerable(f) == f /= None /\ (~CheckLive \/ Live(f))

Init ==
  /\ list = Order
  /\ loaded \in SUBSET Faces
  /\ sel \in SUBSET loaded
  /\ shown = None /\ seen = None
  /\ pending = {} /\ gone = {} /\ log = {} /\ dropped = {}

Open(f) ==
  /\ shown = None /\ InList(f) /\ f \in loaded
  /\ shown' = IF ById THEN f ELSE Pos(f)
  /\ seen' = f
  /\ UNCHANGED <<list, loaded, sel, pending, gone, log, dropped>>

Step ==
  /\ shown /= None /\ Target /= None /\ InList(Target)
  /\ \E j \in {Pos(Target) - 1, Pos(Target) + 1} \cap 1..Len(list) :
       /\ list[j] \in loaded
       /\ shown' = IF ById THEN list[j] ELSE j
       /\ seen' = list[j]
  /\ UNCHANGED <<list, loaded, sel, pending, gone, log, dropped>>

Look ==
  /\ shown /= None /\ Target /= None /\ seen /= Target
  /\ seen' = Target
  /\ UNCHANGED <<list, loaded, shown, sel, pending, gone, log, dropped>>

Close ==
  /\ shown /= None
  /\ shown' = None /\ seen' = None
  /\ UNCHANGED <<list, loaded, sel, pending, gone, log, dropped>>

Load(f) ==
  /\ f \notin loaded
  /\ loaded' = loaded \cup {f}
  /\ UNCHANGED <<list, shown, seen, sel, pending, gone, log, dropped>>

Server(f) ==
  /\ f \in pending
  /\ pending' = pending \ {f}
  /\ \E took \in BOOLEAN : gone' = IF took THEN gone \cup {f} ELSE gone
  /\ UNCHANGED <<list, loaded, shown, seen, sel, log, dropped>>

Elsewhere(f) ==
  /\ f \notin gone /\ f \notin pending
  /\ gone' = gone \cup {f}
  /\ UNCHANGED <<list, loaded, shown, seen, sel, pending, log, dropped>>

Refresh ==
  /\ \E i \in 1..Len(list) : list[i] \in gone
  /\ list' = SelectSeq(list, LAMBDA f : f \notin gone)
  /\ UNCHANGED <<loaded, shown, seen, sel, pending, gone, log, dropped>>

BarAnswer(kind) ==
  LET t == Target IN
  /\ shown /= None /\ Answerable(t)
  /\ kind = "confirm" => Person[t] /= "nobody"
  /\ log' = log \cup {[face |-> t, as |-> IF kind = "confirm" THEN Person[t] ELSE "reject",
                       seen |-> seen, live |-> Live(t)]}
  /\ pending' = pending \cup {t}
  /\ sel' = IF KeepRest THEN sel \ {t} ELSE {}
  /\ dropped' = dropped \cup (sel \ (sel' \cup {t}))
  /\ shown' = None /\ seen' = None
  /\ UNCHANGED <<list, loaded, gone>>

ConfirmSelection ==
  LET named == {f \in sel : Person[f] /= "nobody" /\ f \notin pending}
  IN
  /\ named /= {}
  /\ \E first \in named :
       log' = log \cup {[face |-> f, as |-> IF OwnGroup THEN Person[f] ELSE Person[first],
                         seen |-> f, live |-> TRUE] : f \in named}
  /\ pending' = pending \cup named
  /\ sel' = sel \ named
  /\ UNCHANGED <<list, loaded, shown, seen, gone, dropped>>

Next ==
  \/ \E f \in Faces : Open(f) \/ Load(f) \/ Server(f) \/ Elsewhere(f)
  \/ Step \/ Look \/ Close \/ Refresh \/ ConfirmSelection
  \/ \E kind \in {"confirm", "reject"} : BarAnswer(kind)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ sel \subseteq Faces /\ pending \subseteq Faces /\ gone \subseteq Faces /\ dropped \subseteq Faces
  /\ Len(list) <= 3

AnswersWhatIsShown == \A r \in log : r.seen = r.face

AnswersLiveFaces == \A r \in log : r.live

ConfirmsOwnPerson == \A r \in log : r.as \in {"reject", Person[r.face]} /\ r.as /= "nobody"

KeepsRestOfSelection == dropped = {}
=============================================================================
