------------------------- MODULE PhoneNameAnswers -------------------------
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Guard, KnowLeftover, ReadAtSend

Faces == {1, 2, 3}
None == "none"
People == {"old", "made", "oma"}
NoQuestion == [open |-> FALSE, faces |-> {}, existing |-> None]
NoOutcome == [kind |-> None, faces |-> {}, person |-> None, at |-> 0]

VARIABLES old, made, oma, label, known, named, left, reqs, question, outcome, told, lost

vars == <<old, made, oma, label, known, named, left, reqs, question, outcome, told, lost>>

server == <<old, made, oma, label>>

HasFaces(p) == \E f \in Faces : label[f] = p
Pending == UNION {reqs[i].faces : i \in 1..Len(reqs)}
Open == {f \in Faces : label[f] = None /\ f \notin Pending}
Chosen == IF named = <<>> THEN None ELSE named[Len(named)].person
Leftover == IF left /\ KnowLeftover THEN "made" ELSE None
Earlier == IF Chosen /= None THEN Chosen ELSE Leftover
Idle == Guard => reqs = <<>>

Without(i) == SubSeq(reqs, 1, i - 1) \o SubSeq(reqs, i + 1, Len(reqs))

Request(kind, F, pid, name, makes) ==
  [kind |-> kind, faces |-> F, pid |-> pid, name |-> name, makes |-> makes,
   seen |-> Earlier, phase |-> "waiting", answer |-> None]

Init ==
  /\ old \in BOOLEAN
  /\ made = FALSE /\ oma = FALSE
  /\ label = [f \in Faces |-> None]
  /\ known \in IF old THEN {None, "old"} ELSE {None}
  /\ named = <<>> /\ left = FALSE /\ reqs = <<>> /\ question = NoQuestion
  /\ outcome = NoOutcome /\ told = FALSE /\ lost = FALSE

ClickYes(F) ==
  /\ Idle /\ ~question.open /\ F /= {} /\ F \subseteq Open /\ Len(reqs) < 2
  /\ LET asks == known /= None /\ Chosen = None /\ known /= Leftover IN
       IF asks
       THEN question' = [open |-> TRUE, faces |-> F, existing |-> known] /\ UNCHANGED reqs
       ELSE /\ reqs' = Append(reqs, Request("yes", F, None, None, Chosen = None))
            /\ UNCHANGED question
  /\ UNCHANGED <<server, known, named, left, outcome, told, lost>>

ClickNo(F) ==
  /\ Idle /\ ~question.open /\ F /= {} /\ F \subseteq Open /\ Len(reqs) < 2
  /\ reqs' = Append(reqs, Request("no", F, None, None, FALSE))
  /\ UNCHANGED <<server, known, named, left, question, outcome, told, lost>>

ClickRename(F) ==
  /\ Idle /\ ~question.open /\ F /= {} /\ F \subseteq Open
  /\ question' = [open |-> TRUE, faces |-> F, existing |-> None]
  /\ UNCHANGED <<server, known, named, left, reqs, outcome, told, lost>>

SamePerson ==
  /\ question.open /\ question.existing /= None /\ Len(reqs) < 2
  /\ question.faces \subseteq Open
  /\ reqs' = Append(reqs, Request("yes", question.faces, question.existing, None, FALSE))
  /\ told' = (told \/ question.existing = "old")
  /\ question' = NoQuestion
  /\ UNCHANGED <<server, known, named, left, outcome, lost>>

SomeoneElse ==
  /\ question.open /\ question.existing /= None
  /\ question' = [question EXCEPT !.existing = None]
  /\ UNCHANGED <<server, known, named, left, reqs, outcome, told, lost>>

NameNew ==
  /\ question.open /\ question.existing = None /\ Len(reqs) < 2
  /\ question.faces \subseteq Open
  /\ reqs' = Append(reqs, Request("yes", question.faces, None, "oma", FALSE))
  /\ question' = NoQuestion
  /\ UNCHANGED <<server, known, named, left, outcome, told, lost>>

PickOwn ==
  /\ question.open /\ question.existing = None /\ old /\ Len(reqs) < 2
  /\ question.faces \subseteq Open
  /\ reqs' = Append(reqs, Request("yes", question.faces, "old", None, FALSE))
  /\ told' = TRUE
  /\ question' = NoQuestion
  /\ UNCHANGED <<server, known, named, left, outcome, lost>>

Cancel ==
  /\ question.open
  /\ question' = NoQuestion
  /\ UNCHANGED <<server, known, named, left, reqs, outcome, told, lost>>

Send(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].phase = "waiting"
  /\ LET r == reqs[i]
         person == IF r.pid /= None \/ r.name /= None \/ r.kind = "no" THEN r.pid
                   ELSE IF ReadAtSend THEN Earlier ELSE r.seen
     IN reqs' = [reqs EXCEPT ![i].phase = "sent", ![i].pid = person]
  /\ UNCHANGED <<server, known, named, left, question, outcome, told, lost>>

Named(F, person) == label' = [f \in Faces |-> IF f \in F /\ label[f] = None THEN person ELSE label[f]]

Serve(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].phase = "sent"
  /\ LET r == reqs[i]
         taken == IF r.name = "oma" THEN IF HasFaces("oma") THEN "oma" ELSE None
                  ELSE IF old THEN "old" ELSE IF HasFaces("made") THEN "made" ELSE None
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
  /\ UNCHANGED <<old, known, named, left, question, outcome, told, lost>>

Answer(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].phase \in {"served", "taken"}
  /\ LET r == reqs[i] IN
       /\ named' = IF r.kind = "yes" /\ r.phase = "served"
                   THEN Append(named, [faces |-> r.faces, person |-> r.answer, makes |-> r.makes /\ r.pid \in {None, Leftover}])
                   ELSE named
       /\ outcome' = IF r.phase = "served"
                     THEN [kind |-> r.kind, faces |-> r.faces, person |-> r.answer, at |-> Len(named) + 1]
                     ELSE outcome
       /\ question' = IF r.phase = "taken" /\ ~question.open
                      THEN [open |-> TRUE, faces |-> r.faces, existing |-> r.answer]
                      ELSE question
  /\ reqs' = Without(i)
  /\ UNCHANGED <<server, known, left, told, lost>>

Fail(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].phase \in {"sent", "served"}
  /\ lost' = (lost \/ reqs[i].phase = "served")
  /\ reqs' = Without(i)
  /\ UNCHANGED <<server, known, named, left, question, outcome, told>>

Undo ==
  /\ outcome.kind /= None /\ Idle /\ ~question.open
  /\ label' = [f \in Faces |-> IF f \in outcome.faces /\ label[f] = outcome.person THEN None ELSE label[f]]
  /\ IF outcome.kind = "yes" /\ outcome.at = Len(named)
     THEN /\ named' = SubSeq(named, 1, Len(named) - 1)
          /\ left' = (left \/ named[Len(named)].makes)
     ELSE UNCHANGED <<named, left>>
  /\ outcome' = NoOutcome
  /\ UNCHANGED <<old, made, oma, known, reqs, question, told, lost>>

Refresh ==
  /\ known' = IF old THEN "old" ELSE IF HasFaces("made") THEN "made" ELSE None
  /\ UNCHANGED <<server, named, left, reqs, question, outcome, told, lost>>

Next ==
  \/ \E F \in SUBSET Faces : ClickYes(F) \/ ClickNo(F) \/ ClickRename(F)
  \/ SamePerson \/ SomeoneElse \/ NameNew \/ PickOwn \/ Cancel \/ Refresh \/ Undo
  \/ \E i \in 1..2 : Send(i) \/ Serve(i) \/ Answer(i) \/ Fail(i)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ known \in {None, "old", "made"} /\ Len(named) <= 3 /\ left \in BOOLEAN
  /\ label \in [Faces -> People \cup {None, "no"}]
  /\ question.faces \subseteq Faces /\ Len(reqs) <= 2

NamesOldOnlyWhenTold == \A f \in Faces : label[f] = "old" => told

AsksOnlyAboutOthers == question.open /\ question.existing = "made" => lost

OneAnswerAtATime == Guard => Len(reqs) <= 1

UndoTakesBackItsFaces ==
  outcome.kind /= None => \A f \in outcome.faces : label[f] \in {outcome.person, None}

NameStands == Chosen /= None => HasFaces(Chosen) \/ lost
=============================================================================
