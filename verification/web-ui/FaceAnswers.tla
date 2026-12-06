----------------------------- MODULE FaceAnswers -----------------------------
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS ById, CheckLive, OwnGroup, KeepRest, KeyPendingCheck, SkipAnswered, NextLive

Faces == {1, 2, 3}
Order == <<1, 2, 3>>
Person == [f \in Faces |-> IF f = 1 THEN "anna" ELSE IF f = 2 THEN "peter" ELSE "nobody"]
None == 0

VARIABLES list, loaded, shown, seen, sel, pending, gone, log, dropped, focus, taken, all, skip, fetched, badMove

vars == <<list, loaded, shown, seen, sel, pending, gone, log, dropped, focus, taken, all, skip, fetched, badMove>>

ui == <<focus, taken, all, skip, fetched, badMove>>

AnnaFaces == {f \in Faces : Person[f] = "anna"}

Skipped(answered) == IF all = "idle" THEN skip ELSE skip \cup answered

InList(f) == \E i \in 1..Len(list) : list[i] = f
Pos(f) == CHOOSE i \in 1..Len(list) : list[i] = f

Target ==
  IF shown = None THEN None
  ELSE IF ById THEN shown
  ELSE IF shown \in 1..Len(list) THEN list[shown] ELSE None

Live(f) == f /= None /\ InList(f) /\ f \in loaded /\ f \notin pending

Answerable(f) == f /= None /\ (~CheckLive \/ Live(f))

Candidates(t) == {i \in 1..Len(list) : list[i] /= t /\ list[i] \in loaded /\ (NextLive => list[i] \notin pending)}
Least(S) == CHOOSE i \in S : \A j \in S : i <= j
Greatest(S) == CHOOSE i \in S : \A j \in S : i >= j

NextFace(t) ==
  IF ~InList(t) THEN None
  ELSE LET after == {i \in Candidates(t) : i > Pos(t)}
           before == {i \in Candidates(t) : i < Pos(t)}
       IN IF after /= {} THEN list[Least(after)]
          ELSE IF before /= {} THEN list[Greatest(before)]
          ELSE None

Init ==
  /\ list = Order
  /\ loaded \in SUBSET Faces
  /\ sel \in SUBSET loaded
  /\ shown = None /\ seen = None
  /\ pending = {} /\ gone = {} /\ log = {} /\ dropped = {}
  /\ focus = None /\ taken = {} /\ all = "idle" /\ skip = {} /\ fetched = {} /\ badMove = FALSE

Open(f) ==
  /\ shown = None /\ InList(f) /\ f \in loaded
  /\ shown' = IF ById THEN f ELSE Pos(f)
  /\ seen' = f
  /\ UNCHANGED <<list, loaded, sel, pending, gone, log, dropped>>
  /\ UNCHANGED ui

Step ==
  /\ shown /= None /\ Target /= None /\ InList(Target)
  /\ \E j \in {Pos(Target) - 1, Pos(Target) + 1} \cap 1..Len(list) :
       /\ list[j] \in loaded
       /\ shown' = IF ById THEN list[j] ELSE j
       /\ seen' = list[j]
  /\ UNCHANGED <<list, loaded, sel, pending, gone, log, dropped>>
  /\ UNCHANGED ui

Look ==
  /\ shown /= None /\ Target /= None /\ seen /= Target
  /\ seen' = Target
  /\ UNCHANGED <<list, loaded, shown, sel, pending, gone, log, dropped>>
  /\ UNCHANGED ui

Close ==
  /\ shown /= None
  /\ shown' = None /\ seen' = None
  /\ UNCHANGED <<list, loaded, sel, pending, gone, log, dropped>>
  /\ UNCHANGED ui

Load(f) ==
  /\ f \notin loaded
  /\ loaded' = loaded \cup {f}
  /\ UNCHANGED <<list, shown, seen, sel, pending, gone, log, dropped>>
  /\ UNCHANGED ui

Server(f) ==
  /\ f \in pending
  /\ pending' = pending \ {f}
  /\ \E took \in BOOLEAN :
       /\ gone' = IF took THEN gone \cup {f} ELSE gone
       /\ taken' = IF took THEN taken \cup {f} ELSE taken
  /\ UNCHANGED <<list, loaded, shown, seen, sel, log, dropped, focus, all, skip, fetched, badMove>>

Elsewhere(f) ==
  /\ f \notin gone /\ f \notin pending
  /\ gone' = gone \cup {f}
  /\ UNCHANGED <<list, loaded, shown, seen, sel, pending, log, dropped>>
  /\ UNCHANGED ui

Refresh ==
  /\ \E i \in 1..Len(list) : list[i] \in gone
  /\ list' = SelectSeq(list, LAMBDA f : f \notin gone)
  /\ focus' = IF focus \in gone THEN None ELSE focus
  /\ UNCHANGED <<loaded, shown, seen, sel, pending, gone, log, dropped, taken, all, skip, fetched, badMove>>

BarAnswer(kind) ==
  LET t == Target IN
  /\ shown /= None /\ Answerable(t)
  /\ kind = "confirm" => Person[t] /= "nobody"
  /\ log' = log \cup {[face |-> t, as |-> IF kind = "confirm" THEN Person[t] ELSE "reject",
                       seen |-> seen, live |-> Live(t)]}
  /\ pending' = pending \cup {t}
  /\ sel' = IF KeepRest THEN sel \ {t} ELSE {}
  /\ dropped' = dropped \cup (sel \ (sel' \cup {t}))
  /\ LET next == NextFace(t) IN
       /\ shown' = IF next = None THEN None ELSE IF ById THEN next ELSE Pos(next)
       /\ seen' = next
       /\ badMove' = (badMove \/ (next /= None /\ (next = t \/ next \notin loaded \/ next \in pending')))
  /\ skip' = Skipped({t})
  /\ UNCHANGED <<list, loaded, gone, focus, taken, all, fetched>>

ConfirmSelection ==
  LET named == {f \in sel : Person[f] /= "nobody" /\ f \notin pending}
  IN
  /\ named /= {}
  /\ \E first \in named :
       log' = log \cup {[face |-> f, as |-> IF OwnGroup THEN Person[f] ELSE Person[first],
                         seen |-> f, live |-> TRUE] : f \in named}
  /\ pending' = pending \cup named
  /\ sel' = sel \ named
  /\ skip' = Skipped(named)
  /\ UNCHANGED <<list, loaded, shown, seen, gone, dropped, focus, taken, all, fetched, badMove>>

Focus(f) ==
  /\ shown = None /\ InList(f) /\ f \in loaded
  /\ focus' = f
  /\ UNCHANGED <<list, loaded, shown, seen, sel, pending, gone, log, dropped, taken, all, skip, fetched, badMove>>

KeyAnswer(kind) ==
  LET t == focus IN
  /\ shown = None /\ t /= None /\ InList(t) /\ t \in loaded
  /\ KeyPendingCheck => t \notin pending
  /\ kind = "confirm" => Person[t] /= "nobody"
  /\ log' = log \cup {[face |-> t, as |-> IF kind = "confirm" THEN Person[t] ELSE "reject",
                       seen |-> t, live |-> Live(t)]}
  /\ pending' = pending \cup {t}
  /\ sel' = sel \ {t}
  /\ skip' = Skipped({t})
  /\ UNCHANGED <<list, loaded, shown, seen, gone, dropped, focus, taken, all, fetched, badMove>>

ConfirmAllClick ==
  /\ all = "idle"
  /\ all' = "loading"
  /\ skip' = pending
  /\ UNCHANGED <<list, loaded, shown, seen, sel, pending, gone, log, dropped, focus, taken, fetched, badMove>>

ConfirmAllLoad ==
  /\ all = "loading"
  /\ all' = "loaded"
  /\ fetched' = AnnaFaces \ gone
  /\ UNCHANGED <<list, loaded, shown, seen, sel, pending, gone, log, dropped, focus, taken, skip, badMove>>

ConfirmAllSend ==
  LET sends == (fetched \ pending) \ (IF SkipAnswered THEN skip ELSE {}) IN
  /\ all = "loaded"
  /\ log' = log \cup {[face |-> f, as |-> "anna", seen |-> f, live |-> f \notin pending /\ f \notin taken] : f \in sends}
  /\ pending' = pending \cup sends
  /\ all' = "idle" /\ skip' = {} /\ fetched' = {}
  /\ UNCHANGED <<list, loaded, shown, seen, sel, gone, dropped, focus, taken, badMove>>

Next ==
  \/ \E f \in Faces : Open(f) \/ Load(f) \/ Server(f) \/ Elsewhere(f) \/ Focus(f)
  \/ Step \/ Look \/ Close \/ Refresh \/ ConfirmSelection
  \/ ConfirmAllClick \/ ConfirmAllLoad \/ ConfirmAllSend
  \/ \E kind \in {"confirm", "reject"} : BarAnswer(kind) \/ KeyAnswer(kind)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ sel \subseteq Faces /\ pending \subseteq Faces /\ gone \subseteq Faces /\ dropped \subseteq Faces
  /\ focus \in Faces \cup {None} /\ taken \subseteq gone /\ all \in {"idle", "loading", "loaded"}
  /\ skip \subseteq Faces /\ fetched \subseteq AnnaFaces
  /\ Len(list) <= 3
  /\ badMove \in BOOLEAN

AnswersWhatIsShown == \A r \in log : r.seen = r.face

AnswersLiveFaces == \A r \in log : r.live

ConfirmsOwnPerson == \A r \in log : r.as \in {"reject", Person[r.face]} /\ r.as /= "nobody"

KeepsRestOfSelection == dropped = {}

MovesToLiveFace == ~badMove
=============================================================================
