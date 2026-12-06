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
(* stored one; a refusal shows the stored list; Add files the new          *)
(* collection into the list as it is then.                                 *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets, Sequences

CONSTANTS Coll, NewColl, MaxReq, Reorder, LatestOnly, CreateRace, CanFail, Fixed, TimeoutRefetch

VARIABLES checked, server, intent, reqs, latest, snap, creating, failed, dirty, notice, refreshDue, changedSinceTimeout

vars == <<checked, server, intent, reqs, latest, snap, creating, failed, dirty, notice, refreshDue, changedSinceTimeout>>

All == Coll \cup {NewColl}
Status == {"sent", "applied", "refused", "done", "timedout"}
Toggle(s, c) == IF c \in s THEN s \ {c} ELSE s \cup {c}

Init ==
  /\ checked = {} /\ server = {} /\ intent = {}
  /\ reqs = <<>> /\ latest = 0 /\ snap = {} /\ creating = "no"
  /\ failed = FALSE /\ dirty = FALSE
  /\ notice = FALSE /\ refreshDue = FALSE /\ changedSinceTimeout = FALSE

InFlight == {i \in 1..Len(reqs) : reqs[i].st \in {"sent", "applied", "refused"}}

Send(list, before) ==
  /\ Len(reqs) < MaxReq
  /\ reqs' = Append(reqs, [ids |-> list, before |-> before, st |-> "sent"])
  /\ latest' = Len(reqs) + 1

\* AlbumCollectionsModal.tsx:42-47 (save) on a checkbox's onChange.
Tick(c) ==
  /\ Len(reqs) < MaxReq
  /\ checked' = Toggle(checked, c)
  /\ intent' = Toggle(intent, c)
  /\ changedSinceTimeout' = TRUE
  /\ IF Fixed
       THEN /\ dirty' = TRUE /\ UNCHANGED <<reqs, latest>>
       ELSE /\ Send(checked', checked) /\ UNCHANGED dirty
  /\ UNCHANGED <<server, snap, creating, failed, notice, refreshDue>>

\* Fixed only: the one PUT in flight, of the list on screen.
Flush ==
  /\ Fixed /\ dirty /\ InFlight = {}
  /\ Send(checked, checked)
  /\ dirty' = FALSE
  /\ UNCHANGED <<checked, server, intent, snap, creating, failed, notice, refreshDue, changedSinceTimeout>>

\* AlbumCollectionsModal.tsx:49-50: the create request goes out.
CreateStart ==
  /\ CreateRace /\ creating = "no"
  /\ creating' = "running" /\ snap' = checked
  /\ UNCHANGED <<checked, server, intent, reqs, latest, failed, dirty, notice, refreshDue, changedSinceTimeout>>

\* AlbumCollectionsModal.tsx:51: save([...checked, created.id]) with the old `checked`.
CreateDone ==
  /\ creating = "running" /\ Len(reqs) < MaxReq
  /\ creating' = "done"
  /\ LET base == IF Fixed THEN checked ELSE snap
     IN /\ checked' = base \cup {NewColl}
        /\ intent' = intent \cup {NewColl}
        /\ changedSinceTimeout' = TRUE
        /\ IF Fixed
             THEN /\ dirty' = TRUE /\ UNCHANGED <<reqs, latest>>
             ELSE /\ Send(base \cup {NewColl}, base) /\ UNCHANGED dirty
  /\ UNCHANGED <<server, snap, failed, notice, refreshDue>>

Oldest(i) == \A j \in InFlight : reqs[j].st = "sent" => j >= i

Apply(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st = "sent"
  /\ Reorder \/ Oldest(i)
  /\ server' = reqs[i].ids
  /\ reqs' = [reqs EXCEPT ![i].st = "applied"]
  /\ UNCHANGED <<checked, intent, latest, snap, creating, failed, dirty, notice, refreshDue, changedSinceTimeout>>

Refuse(i) ==
  /\ CanFail /\ i \in 1..Len(reqs) /\ reqs[i].st = "sent"
  /\ Reorder \/ Oldest(i)
  /\ reqs' = [reqs EXCEPT ![i].st = "refused"]
  /\ failed' = TRUE
  /\ UNCHANGED <<checked, server, intent, latest, snap, creating, dirty, notice, refreshDue, changedSinceTimeout>>

\* The response arrives: success changes nothing on screen (the dialog keeps its copy);
\* a refusal runs onError -- for the newest mutate() only (LatestOnly).
Answer(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st \in {"applied", "refused"}
  /\ reqs' = [reqs EXCEPT ![i].st = "done"]
  /\ IF reqs[i].st = "refused" /\ (i = latest \/ ~LatestOnly)
       THEN checked' = IF Fixed THEN server ELSE reqs[i].before
       ELSE UNCHANGED checked
  /\ dirty' = IF Fixed /\ reqs[i].st = "refused" THEN FALSE ELSE dirty
  /\ UNCHANGED <<server, intent, latest, snap, creating, failed, notice, refreshDue, changedSinceTimeout>>

Timeout(i) ==
  /\ Fixed /\ i \in 1..Len(reqs) /\ reqs[i].st = "sent"
  /\ reqs' = [reqs EXCEPT ![i].st = "timedout"]
  /\ dirty' = FALSE
  /\ failed' = TRUE
  /\ notice' = IF TimeoutRefetch THEN TRUE ELSE notice
  /\ refreshDue' = IF TimeoutRefetch THEN TRUE ELSE refreshDue
  /\ changedSinceTimeout' = FALSE
  /\ checked' = IF TimeoutRefetch THEN checked ELSE server
  /\ UNCHANGED <<server, intent, latest, snap, creating>>

Refresh ==
  /\ Fixed /\ refreshDue
  /\ refreshDue' = FALSE
  /\ checked' = IF changedSinceTimeout THEN checked ELSE server
  /\ UNCHANGED <<server, intent, reqs, latest, snap, creating, failed, dirty, notice, changedSinceTimeout>>

Next ==
  \/ \E c \in Coll : Tick(c)
  \/ Flush
  \/ CreateStart
  \/ CreateDone
  \/ \E i \in 1..MaxReq : Apply(i)
  \/ \E i \in 1..MaxReq : Refuse(i)
  \/ \E i \in 1..MaxReq : Answer(i)
  \/ \E i \in 1..MaxReq : Timeout(i)
  \/ Refresh

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ checked \subseteq All /\ server \subseteq All /\ intent \subseteq All
  /\ \A i \in 1..Len(reqs) : reqs[i].st \in Status
  /\ creating \in {"no", "running", "done"}

TimedOut == \E i \in 1..Len(reqs) : reqs[i].st = "timedout"

TimeoutNoticed == TimedOut => notice

Idle == InFlight = {} /\ ~dirty /\ ~refreshDue /\ creating # "running"

\* Once nothing is in flight, the dialog shows what the server stores.
ShownIsStored == Idle => checked = server

\* Without a refusal, every tick the user made is stored once nothing is in flight.
TicksKept == (Idle /\ ~failed) => (checked = intent /\ server = intent)
=============================================================================
