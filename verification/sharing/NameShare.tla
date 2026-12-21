---- MODULE NameShare ----
\* "A name is suggested only while its owner shares it; a No and an undone Yes
\*  hold, whatever the owner and the matching do meanwhile." (#632)
\* One face of the recipient; P and Q are named people of the owner, both
\* alike the face, P more.
\*   ReadPeople, Forget, ReadFace, Store : match_shared_names
\*              (apps/backend/api/faces/name_matching.py) on one of two workers;
\*              Forget and Store hold the recipient's NameMatching row. A run takes
\*              its number at its start: "newest" is the run that has the last one,
\*              0 when a change asked after it.
\*   Kill     : the worker dies, the queue hands its task out again.
\*   Shown    : live_suggestions (apps/backend/api/faces/shared_names.py).
\*   EndShare, StartShare : NameShareViewSet, also a group's members and a
\*              hidden person; DeletePerson, Merge : the owner's people.
\*   NewPerson : the owner names somebody (match_after_naming); it asks later
\*              and stops no run.
\*   AcceptRead, AcceptLabel, RejectRead, RejectWrite, Restore :
\*              apps/backend/api/faces/name_answers.py.
\*   Undo, OtherLabel : restore_labels and relabel_faces.
EXTENDS Naturals

CONSTANTS ReadsLive, ChecksRequest, AsksAtEnd, KeepsNamed, LocksPerson,
          CarriesNo, OnlyUnnamed, RestoreAsks, AsksAtDelete, AsksAtNaming,
          CountsRunning, MaxAnswers

People == {"P", "Q"}
None == "none"
Workers == {1, 2}
Idle == [at |-> "idle", covered |-> {}, found |-> None, named |-> FALSE]

VARIABLES share, people, newest, waiting, runs, named, row, nos, accept, reject,
          refused, broken, overwritten, settledBy, stable, answers
vars == <<share, people, newest, waiting, runs, named, row, nos, accept, reject,
          refused, broken, overwritten, settledBy, stable, answers>>

Covered == IF share THEN people ELSE {}
Shown ==
  IF named = "no" /\ row # None /\ row \notin nos /\ (ReadsLive => row \in Covered)
    THEN row ELSE None
BestOf(c) == IF "P" \in c THEN "P" ELSE IF "Q" \in c THEN "Q" ELSE None

Init ==
  /\ share = TRUE /\ people = People /\ newest = 0 /\ waiting = TRUE
  /\ runs = [w \in Workers |-> Idle]
  /\ named = "no" /\ row = None /\ nos = {}
  /\ accept = None /\ reject = None
  /\ refused = {} /\ broken = FALSE /\ overwritten = FALSE
  /\ settledBy = TRUE /\ stable = FALSE /\ answers = 0

Ask == newest' = 0 /\ waiting' = TRUE /\ settledBy' = TRUE

Running == \E w \in Workers : runs[w] # Idle

AskLater ==
  /\ waiting' = (waiting \/ (AsksAtNaming /\ ~(CountsRunning /\ Running)))
  /\ UNCHANGED <<newest, settledBy>>

EndShare ==
  /\ share /\ share' = FALSE /\ stable' = FALSE
  /\ IF AsksAtEnd THEN Ask ELSE UNCHANGED <<newest, waiting, settledBy>>
  /\ UNCHANGED <<people, runs, named, row, nos, accept, reject, refused, broken,
                 overwritten, answers>>

StartShare ==
  /\ ~share /\ share' = TRUE /\ stable' = FALSE /\ Ask
  /\ UNCHANGED <<people, runs, named, row, nos, accept, reject, refused, broken,
                 overwritten, answers>>

DeletePerson(x) ==
  /\ x \in people /\ people' = people \ {x}
  /\ row' = IF row = x THEN None ELSE row
  /\ nos' = nos \ {x} /\ refused' = refused \ {x}
  /\ stable' = FALSE
  /\ IF AsksAtDelete THEN Ask
     ELSE settledBy' = FALSE /\ UNCHANGED <<newest, waiting>>
  /\ UNCHANGED <<share, runs, named, accept, reject, broken, overwritten, answers>>

Referred(x) ==
  accept = x \/ reject = x
  \/ \E w \in Workers : x \in runs[w].covered \/ runs[w].found = x

NewPerson(x) ==
  /\ x \notin people /\ ~Referred(x) /\ people' = people \cup {x} /\ AskLater
  /\ UNCHANGED <<share, runs, named, row, nos, accept, reject, refused, broken,
                 overwritten, stable, answers>>

Merge ==
  /\ people = People /\ people' = {"Q"} /\ Ask
  /\ row' = IF row = "P" THEN "Q" ELSE row
  /\ nos' = IF "P" \in nos /\ CarriesNo THEN {"Q"} ELSE nos \ {"P"}
  /\ refused' = IF "P" \in refused THEN {"Q"} ELSE refused
  /\ stable' = FALSE
  /\ UNCHANGED <<share, runs, named, accept, reject, broken, overwritten, answers>>

Put(w, run) == runs' = [runs EXCEPT ![w] = run]

ReadPeople(w) ==
  /\ runs[w] = Idle /\ waiting /\ waiting' = FALSE /\ newest' = w
  /\ Put(w, [Idle EXCEPT !.at = "people", !.covered = Covered])
  /\ UNCHANGED <<share, people, named, row, nos, accept, reject, refused,
                 broken, overwritten, settledBy, stable, answers>>

Superseded(w) == ChecksRequest /\ newest # w

Forget(w) ==
  /\ runs[w].at = "people"
  /\ IF Superseded(w)
       THEN Put(w, Idle) /\ UNCHANGED row
       ELSE /\ row' = IF row \in runs[w].covered THEN row ELSE None
            /\ Put(w, [runs[w] EXCEPT !.at = "forgot"])
  /\ UNCHANGED <<share, people, newest, waiting, named, nos, accept, reject, refused,
                 broken, overwritten, settledBy, stable, answers>>

ReadFace(w) ==
  /\ runs[w].at = "forgot"
  /\ Put(w, [Idle EXCEPT !.at = "face", !.named = named # "no",
             !.found = IF named # "no" THEN None ELSE BestOf(runs[w].covered \ nos)])
  /\ UNCHANGED <<share, people, newest, waiting, named, row, nos, accept, reject,
                 refused, broken, overwritten, settledBy, stable, answers>>

Store(w) ==
  LET run == runs[w]
      gone == run.found # None /\ run.found \notin people
  IN /\ run.at = "face" /\ Put(w, Idle)
     /\ broken' = (broken \/ (gone /\ ~LocksPerson /\ ~Superseded(w)))
     /\ row' = IF Superseded(w) \/ (run.named /\ KeepsNamed) THEN row
               ELSE IF gone THEN None ELSE run.found
     /\ UNCHANGED <<share, people, newest, waiting, named, nos, accept, reject,
                    refused, overwritten, settledBy, stable, answers>>

Kill(w) ==
  /\ runs[w] # Idle /\ waiting' = TRUE /\ Put(w, Idle)
  /\ UNCHANGED <<share, people, newest, named, row, nos, accept, reject, refused,
                 broken, overwritten, settledBy, stable, answers>>

Answer == answers < MaxAnswers /\ answers' = answers + 1

AcceptRead ==
  /\ accept = None /\ Shown # None /\ accept' = Shown /\ Answer
  /\ UNCHANGED <<share, people, newest, waiting, runs, named, row, nos, reject,
                 refused, broken, overwritten, settledBy, stable>>

AcceptLabel ==
  /\ accept # None /\ accept' = None
  /\ IF named = "no" \/ ~OnlyUnnamed
       THEN /\ named' = "yes" /\ stable' = (Shown # None)
            /\ overwritten' = (overwritten \/ named = "other")
       ELSE UNCHANGED <<named, stable, overwritten>>
  /\ UNCHANGED <<share, people, newest, waiting, runs, row, nos, reject, refused,
                 broken, settledBy, answers>>

OtherLabel ==
  /\ named = "no" /\ named' = "other" /\ Answer
  /\ UNCHANGED <<share, people, newest, waiting, runs, row, nos, accept, reject,
                 refused, broken, overwritten, settledBy, stable>>

Undo ==
  /\ named = "yes" /\ named' = "no" /\ settledBy' = FALSE
  /\ UNCHANGED <<share, people, newest, waiting, runs, row, nos, accept, reject,
                 refused, broken, overwritten, stable, answers>>

RejectRead ==
  /\ reject = None /\ Shown # None /\ reject' = Shown /\ Answer
  /\ UNCHANGED <<share, people, newest, waiting, runs, named, row, nos, accept,
                 refused, broken, overwritten, settledBy, stable>>

RejectWrite ==
  /\ reject # None /\ reject' = None
  /\ IF reject \in people
       THEN /\ nos' = nos \cup {reject} /\ refused' = refused \cup {reject}
            /\ settledBy' = FALSE /\ stable' = FALSE /\ UNCHANGED broken
       ELSE /\ broken' = (broken \/ ~LocksPerson)
            /\ UNCHANGED <<nos, refused, settledBy, stable>>
  /\ UNCHANGED <<share, people, newest, waiting, runs, named, row, accept,
                 overwritten, answers>>

Restore(x) ==
  /\ x \in nos /\ x \in Covered /\ Answer
  /\ nos' = nos \ {x} /\ refused' = refused \ {x}
  /\ IF RestoreAsks THEN Ask
     ELSE IF row = x THEN UNCHANGED <<newest, waiting, settledBy>> ELSE Ask
  /\ UNCHANGED <<share, people, runs, named, row, accept, reject, broken,
                 overwritten, stable>>

Next ==
  \/ EndShare \/ StartShare \/ Merge
  \/ \E x \in People : DeletePerson(x) \/ NewPerson(x) \/ Restore(x)
  \/ \E w \in Workers :
       \/ ReadPeople(w) \/ Forget(w) \/ ReadFace(w) \/ Store(w) \/ Kill(w)
  \/ AcceptRead \/ AcceptLabel \/ OtherLabel \/ Undo \/ RejectRead \/ RejectWrite

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ share \in BOOLEAN /\ people \subseteq People /\ nos \subseteq People
  /\ newest \in Workers \cup {0} /\ waiting \in BOOLEAN
  /\ row \in People \cup {None} /\ named \in {"no", "yes", "other"}
  /\ accept \in People \cup {None} /\ reject \in People \cup {None}

OnlySharedIsShown == Shown # None => Shown \in Covered
NoHolds == Shown \notin refused
NothingBreaks == ~broken
NoOtherNameLost == ~overwritten

Settled == ~waiting /\ ~Running
NothingIsLeftBehind == Settled /\ ~share => row = None
MatchesWhatIsShared ==
  Settled /\ settledBy /\ named = "no" => row = BestOf(Covered \ nos)

UndoBringsItBack ==
  [][named = "yes" /\ named' = "no" /\ stable => Shown' # None]_vars
====
