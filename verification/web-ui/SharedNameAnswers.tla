------------------------- MODULE SharedNameAnswers -------------------------
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS InLine, Ask, ReadAtSend, WaitForLine, Lose

Faces == {1, 2, 3}
None == "none"
People == {"old", "made", "oma"}
NoQuestion == [open |-> FALSE, faces |-> {}, existing |-> None]

VARIABLES old, made, oma, label, known, chosen, reqs, question, told, lost

vars == <<old, made, oma, label, known, chosen, reqs, question, told, lost>>

server == <<old, made, oma, label>>

Pending == UNION {reqs[i].faces : i \in 1..Len(reqs)}
Open == {f \in Faces : label[f] = None /\ f \notin Pending}
Underway == \E i \in 1..Len(reqs) : reqs[i].kind = "yes"

Without(i) == SubSeq(reqs, 1, i - 1) \o SubSeq(reqs, i + 1, Len(reqs))

Request(kind, F, pid, name) ==
  [kind |-> kind, faces |-> F, pid |-> pid, name |-> name,
   seen |-> IF kind = "yes" /\ name = None THEN chosen ELSE None, phase |-> "waiting", answer |-> None]

Asked(F, existing) ==
  IF question.open
  THEN [question EXCEPT !.faces = @ \cup F]
  ELSE [open |-> TRUE, faces |-> F, existing |-> existing]

Init ==
  /\ old \in BOOLEAN
  /\ made = FALSE /\ oma = FALSE
  /\ label = [f \in Faces |-> None]
  /\ known \in IF old THEN {None, "old"} ELSE {None}
  /\ chosen = None /\ reqs = <<>> /\ question = NoQuestion /\ told = FALSE /\ lost = FALSE

ClickYes(F) ==
  /\ ~question.open /\ F /= {} /\ F \subseteq Open
  /\ LET asks == known /= None /\ chosen = None /\ ~(WaitForLine /\ Underway) IN
       IF asks /\ Ask
       THEN question' = Asked(F, known) /\ UNCHANGED reqs
       ELSE /\ reqs' = Append(reqs, Request("yes", F, IF asks THEN known ELSE None, None))
            /\ UNCHANGED question
  /\ UNCHANGED <<server, known, chosen, told, lost>>

ClickNo(F) ==
  /\ ~question.open /\ F /= {} /\ F \subseteq Open
  /\ reqs' = Append(reqs, Request("no", F, None, None))
  /\ UNCHANGED <<server, known, chosen, question, told, lost>>

ClickName(F) ==
  /\ ~question.open /\ F /= {} /\ F \subseteq Open
  /\ question' = Asked(F, None)
  /\ UNCHANGED <<server, known, chosen, reqs, told, lost>>

SamePerson ==
  /\ question.open /\ question.existing /= None
  /\ reqs' = Append(reqs, Request("yes", question.faces, question.existing, None))
  /\ told' = (told \/ question.existing = "old")
  /\ question' = NoQuestion
  /\ UNCHANGED <<server, known, chosen, lost>>

SomeoneElse ==
  /\ question.open
  /\ reqs' = Append(reqs, Request("yes", question.faces, None, "oma"))
  /\ question' = NoQuestion
  /\ UNCHANGED <<server, known, chosen, told, lost>>

Cancel ==
  /\ question.open
  /\ question' = NoQuestion
  /\ UNCHANGED <<server, known, chosen, reqs, told, lost>>

Send(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].phase = "waiting"
  /\ InLine => i = 1
  /\ LET r == reqs[i]
         person == IF r.pid /= None THEN r.pid
                   ELSE IF r.name /= None \/ r.kind = "no" THEN None
                   ELSE IF ReadAtSend THEN chosen ELSE r.seen
     IN reqs' = [reqs EXCEPT ![i].phase = "sent", ![i].pid = person]
  /\ UNCHANGED <<server, known, chosen, question, told, lost>>

Named(F, person) == label' = [f \in Faces |-> IF f \in F /\ label[f] = None THEN person ELSE label[f]]

Serve(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].phase = "sent"
  /\ LET r == reqs[i]
         taken == IF r.name = "oma" THEN IF oma THEN "oma" ELSE None
                  ELSE IF old THEN "old" ELSE IF made THEN "made" ELSE None
         given == IF r.pid /= None THEN r.pid ELSE IF r.name /= None THEN r.name ELSE "made"
     IN IF r.kind = "no"
        THEN /\ Named(r.faces, "no")
             /\ reqs' = [reqs EXCEPT ![i].phase = "served", ![i].answer = "no"]
             /\ UNCHANGED <<made, oma>>
        ELSE IF r.pid = None /\ taken /= None
        THEN /\ reqs' = [reqs EXCEPT ![i].phase = "taken", ![i].answer = taken]
             /\ UNCHANGED <<label, made, oma>>
        ELSE /\ Named(r.faces, given)
             /\ made' = (made \/ given = "made")
             /\ oma' = (oma \/ given = "oma")
             /\ reqs' = [reqs EXCEPT ![i].phase = "served", ![i].answer = given]
  /\ UNCHANGED <<old, known, chosen, question, told, lost>>

Answer(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].phase \in {"served", "taken"}
  /\ LET r == reqs[i] IN
       /\ chosen' = IF r.kind = "yes" /\ r.phase = "served" THEN r.answer ELSE chosen
       /\ question' = IF r.phase = "taken" THEN Asked(r.faces, r.answer) ELSE question
  /\ reqs' = Without(i)
  /\ UNCHANGED <<server, known, told, lost>>

Fail(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].phase \in {"sent", "served"}
  /\ reqs[i].phase = "served" => Lose
  /\ lost' = (lost \/ reqs[i].phase = "served")
  /\ reqs' = Without(i)
  /\ UNCHANGED <<server, known, chosen, question, told>>

Refresh ==
  /\ known' = IF old THEN "old" ELSE IF made THEN "made" ELSE None
  /\ UNCHANGED <<server, chosen, reqs, question, told, lost>>

Next ==
  \/ \E F \in SUBSET Faces : ClickYes(F) \/ ClickNo(F) \/ ClickName(F)
  \/ SamePerson \/ SomeoneElse \/ Cancel \/ Refresh
  \/ \E i \in 1..3 : Send(i) \/ Serve(i) \/ Answer(i) \/ Fail(i)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ known \in {None, "old", "made"} /\ chosen \in People \cup {None}
  /\ label \in [Faces -> People \cup {None, "no"}]
  /\ question.faces \subseteq Faces /\ Len(reqs) <= 3

NamesOldOnlyWhenTold == \A f \in Faces : label[f] = "old" => told

AsksOnlyAboutOthers == question.existing = "made" => lost

OneAnswerPerFace == \A i, j \in 1..Len(reqs) : i /= j => reqs[i].faces \cap reqs[j].faces = {}

AsksAboutOpenFaces == question.open => \A f \in question.faces : label[f] = None /\ f \notin Pending
=============================================================================
