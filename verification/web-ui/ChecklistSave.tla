---------------------------- MODULE ChecklistSave ----------------------------
(***************************************************************************)
(* The "saved on every tick" checklists: AlbumCollectionsModal.tsx:39-52  *)
(* (an album's collections) and PersonGroupsModal.tsx (a person's groups,  *)
(* same code).                                                             *)
(*                                                                         *)
(* Tick(c)        save(toggled(checked, c)): setChecked(next) and          *)
(*                setCollections.mutate({collectionIds: next},             *)
(*                {onError: () => setChecked(before)}) -- a PUT of the     *)
(*                whole list (useAlbumCollections.ts:63-70).               *)
(* CreateStart    createAndFile: `await createCollection.mutateAsync`;     *)
(*                the closure keeps the `checked` of its render (snap).    *)
(* CreateDone     save([...snap, created.id]).                             *)
(* Apply(r)       the server stores r's list. Two PUTs travel on their own *)
(*                connections and ASGI workers: any order (Reorder).       *)
(* Refuse(r)      the server refuses r (or the network drops it).          *)
(* Answer(r)      r's response reaches the tab. React Query runs the       *)
(*                onError passed to mutate() only for the newest mutate()  *)
(*                of the hook (MutationObserver#notify): LatestOnly.       *)
(*                                                                         *)
(* `intent` is what the user asked for: their ticks, and the new          *)
(* collection on top of what was ticked when Add finished.                 *)
(*                                                                         *)
(* Fixed (useChecklistSave.ts, the code since 1.8.0): one PUT at a time,  *)
(* of the dialog's newest list, sent again while it differs from the last *)
(* stored one (`stored`); a refusal shows the stored list; Add files the  *)
(* new collection into the list as it is then.                             *)
(*                                                                         *)
(* Timeout(r)     Fixed with CanTimeout: r has not answered after 30 s    *)
(*                (settleWithin). The dialog shows the stored list and,    *)
(*                with TimeoutRead, reads the server next (readDue). r is  *)
(*                not aborted: the server can still take it, and its late  *)
(*                answer asks for another read (LateRead).                 *)
(* Lose(r)        the answer of a timed-out PUT the server handled before  *)
(*                the timeout never arrives.                               *)
(* ReadStart      `next()` with a read due and nothing out: the read goes  *)
(*                out in the same queue as the PUTs, so no PUT the dialog  *)
(*                waits for is out while it runs.                          *)
(* ReadServe      the server answers the read with the list it stores.     *)
(* ReadAnswer     the answer reaches the dialog: `stored` is that list; it *)
(*                shows on screen unless a tick came while the read ran    *)
(*                (ReadGuard) or one not yet sent was on screen when it    *)
(*                went out (UnsentGuard). A newer list is then sent.       *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets, Sequences

CONSTANTS Coll, NewColl, MaxReq, Reorder, LatestOnly, CreateRace, CanFail, Fixed, CanTimeout, TimeoutRead, LateRead, ReadGuard, UnsentGuard

VARIABLES checked, server, intent, reqs, latest, snap, creating, failed, stored, ticked, readDue, read, reads

vars == <<checked, server, intent, reqs, latest, snap, creating, failed, stored, ticked, readDue, read, reads>>

All == Coll \cup {NewColl}
Status == {"sent", "applied", "refused", "done"}
Toggle(s, c) == IF c \in s THEN s \ {c} ELSE s \cup {c}
NoRead == [st |-> "none", ids |-> {}, unsent |-> FALSE]

Init ==
  /\ checked = {} /\ server = {} /\ intent = {}
  /\ reqs = <<>> /\ latest = 0 /\ snap = {} /\ creating = "no"
  /\ failed = FALSE /\ stored = {} /\ ticked = FALSE /\ readDue = FALSE /\ read = NoRead /\ reads = 0

\* A PUT the dialog still waits for: sent and neither answered nor timed out.
InFlight == {i \in 1..Len(reqs) : reqs[i].st # "done" /\ ~reqs[i].to}

\* Fixed: `busy`, a PUT or a read is out.
Busy == InFlight # {} \/ read.st # "none"

\* `next()` runs in the same task as the change, answer or read that makes it due: nothing happens
\* in between.
SendDue == Fixed /\ ~Busy /\ ~readDue /\ checked # stored
ReadDue == Fixed /\ ~Busy /\ readDue

Send(list, before) ==
  /\ Len(reqs) < MaxReq
  /\ reqs' = Append(reqs, [ids |-> list, before |-> before, st |-> "sent", to |-> FALSE, late |-> FALSE])
  /\ latest' = Len(reqs) + 1

Unchanged == <<stored, readDue, read, reads>>

\* AlbumCollectionsModal.tsx:42-47 (save) on a checkbox's onChange; useChecklistSave `change`.
Tick(c) ==
  /\ Len(reqs) < MaxReq
  /\ checked' = Toggle(checked, c)
  /\ intent' = Toggle(intent, c)
  /\ ticked' = TRUE
  /\ IF Fixed
       THEN UNCHANGED <<reqs, latest>>
       ELSE Send(checked', checked)
  /\ UNCHANGED <<server, snap, creating, failed>>
  /\ UNCHANGED Unchanged

\* Fixed only: `send`, the one PUT out, of the list on screen when it differs from `stored`.
Flush ==
  /\ SendDue
  /\ Send(checked, checked)
  /\ UNCHANGED <<checked, server, intent, snap, creating, failed, ticked>>
  /\ UNCHANGED Unchanged

\* AlbumCollectionsModal.tsx:49-50: the create request goes out.
CreateStart ==
  /\ CreateRace /\ creating = "no"
  /\ creating' = "running" /\ snap' = checked
  /\ UNCHANGED <<checked, server, intent, reqs, latest, failed, ticked>>
  /\ UNCHANGED Unchanged

\* AlbumCollectionsModal.tsx:51: save([...checked, created.id]) with the old `checked`.
CreateDone ==
  /\ creating = "running" /\ Len(reqs) < MaxReq
  /\ creating' = "done"
  /\ LET base == IF Fixed THEN checked ELSE snap
     IN /\ checked' = base \cup {NewColl}
        /\ intent' = intent \cup {NewColl}
        /\ ticked' = TRUE
        /\ IF Fixed
             THEN UNCHANGED <<reqs, latest>>
             ELSE Send(base \cup {NewColl}, base)
  /\ UNCHANGED <<server, snap, failed>>
  /\ UNCHANGED Unchanged

Oldest(i) == \A j \in InFlight : reqs[j].st = "sent" => j >= i

Apply(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st = "sent"
  /\ Reorder \/ Oldest(i) \/ reqs[i].to
  /\ server' = reqs[i].ids
  /\ reqs' = [reqs EXCEPT ![i].st = "applied", ![i].late = reqs[i].to]
  /\ UNCHANGED <<checked, intent, latest, snap, creating, failed, ticked>>
  /\ UNCHANGED Unchanged

Refuse(i) ==
  /\ CanFail /\ i \in 1..Len(reqs) /\ reqs[i].st = "sent"
  /\ Reorder \/ Oldest(i) \/ reqs[i].to
  /\ reqs' = [reqs EXCEPT ![i].st = "refused", ![i].late = reqs[i].to]
  /\ failed' = TRUE
  /\ UNCHANGED <<checked, server, intent, latest, snap, creating, ticked>>
  /\ UNCHANGED Unchanged

\* The response arrives: success changes nothing on screen (the dialog keeps its copy, and Fixed
\* records it as stored); a refusal runs onError -- for the newest mutate() only (LatestOnly).
Answer(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st \in {"applied", "refused"} /\ ~reqs[i].to
  /\ reqs' = [reqs EXCEPT ![i].st = "done"]
  /\ IF reqs[i].st = "refused" /\ (i = latest \/ ~LatestOnly)
       THEN checked' = IF Fixed THEN stored ELSE reqs[i].before
       ELSE UNCHANGED checked
  /\ stored' = IF Fixed /\ reqs[i].st = "applied" THEN reqs[i].ids ELSE stored
  /\ UNCHANGED <<server, intent, latest, snap, creating, failed, ticked, readDue, read, reads>>

\* The dialog shows the stored list again, and what it shows is what the user now has in mind.
Timeout(i) ==
  /\ Fixed /\ CanTimeout /\ i \in InFlight
  /\ reqs' = [reqs EXCEPT ![i].to = TRUE]
  /\ checked' = stored
  /\ intent' = stored
  /\ readDue' = (TimeoutRead \/ readDue)
  /\ UNCHANGED <<server, latest, snap, creating, failed, stored, ticked, read, reads>>

\* The late answer of a timed-out PUT: `answer.then(...)` asks for a read.
LateAnswer(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].to /\ reqs[i].st \in {"applied", "refused"}
  /\ reqs' = [reqs EXCEPT ![i].st = "done"]
  /\ readDue' = (LateRead \/ readDue)
  /\ UNCHANGED <<checked, server, intent, latest, snap, creating, failed, stored, ticked, read, reads>>

Lose(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].to /\ reqs[i].st \in {"applied", "refused"} /\ ~reqs[i].late
  /\ reqs' = [reqs EXCEPT ![i].st = "done"]
  /\ UNCHANGED <<checked, server, intent, latest, snap, creating, failed, stored, ticked, readDue, read, reads>>

ReadStart ==
  /\ ReadDue /\ reads < 2 * MaxReq
  /\ readDue' = FALSE
  /\ read' = [st |-> "asked", ids |-> {}, unsent |-> checked # stored]
  /\ ticked' = FALSE
  /\ reads' = reads + 1
  /\ UNCHANGED <<checked, server, intent, reqs, latest, snap, creating, failed, stored>>

ReadServe ==
  /\ read.st = "asked"
  /\ read' = [read EXCEPT !.st = "served", !.ids = server]
  /\ UNCHANGED <<checked, server, intent, reqs, latest, snap, creating, failed, stored, ticked, readDue, reads>>

ReadAnswer ==
  /\ read.st = "served"
  /\ read' = NoRead
  /\ stored' = read.ids
  /\ IF ReadGuard /\ (ticked \/ (UnsentGuard /\ read.unsent))
       THEN UNCHANGED <<checked, intent>>
       ELSE checked' = read.ids /\ intent' = IF ticked \/ read.unsent THEN intent ELSE read.ids
  /\ UNCHANGED <<server, reqs, latest, snap, creating, failed, ticked, readDue, reads>>

Next ==
  \/ Flush
  \/ ReadStart
  \/ /\ ~SendDue /\ ~ReadDue
     /\ \/ \E c \in Coll : Tick(c)
        \/ CreateStart
        \/ CreateDone
        \/ \E i \in 1..MaxReq : Apply(i) \/ Refuse(i) \/ Answer(i) \/ Timeout(i) \/ LateAnswer(i) \/ Lose(i)
        \/ ReadServe
        \/ ReadAnswer

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ checked \subseteq All /\ server \subseteq All /\ intent \subseteq All /\ stored \subseteq All
  /\ \A i \in 1..Len(reqs) : reqs[i].st \in Status
  /\ creating \in {"no", "running", "done"}
  /\ read.st \in {"none", "asked", "served"}
  \* The bound on reads never cuts a read short: each PUT asks for at most two.
  /\ ~(ReadDue /\ reads >= 2 * MaxReq)

\* Nothing out or due: no PUT waited for, no timed-out PUT the server took and not yet answered,
\* no read out or due, no list waiting to be sent, no create running.
Idle ==
  /\ \A i \in 1..Len(reqs) : reqs[i].st = "done" \/ (reqs[i].to /\ reqs[i].st = "sent")
  /\ read.st = "none" /\ ~readDue
  /\ ~SendDue
  /\ creating # "running"

\* Once nothing is in flight, the dialog shows what the server stores.
ShownIsStored == Idle => checked = server

\* Without a refusal, what the user ticked is stored once nothing is in flight; after a timeout
\* that is what the dialog showed then, plus the ticks since.
TicksKept == (Idle /\ ~failed) => (checked = intent /\ server = intent)
=============================================================================
