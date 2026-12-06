------------------------------- MODULE DraftSeq -------------------------------
(***************************************************************************)
(* useServerDraft (hooks/useServerDraft.ts): clean / editing / saving(seq) *)
(* over a value the server stores, used by the site settings and user      *)
(* settings drafts and the photo list preferences.                         *)
(*                                                                         *)
(* Edit(v)    edit/update: the draft is v (status editing).                *)
(* Commit     commit(): skipped (discard) when no save runs and the draft  *)
(*            equals the server value the hook was given; else            *)
(*            seq = ++lastSeq, status saving, save(next) sent.             *)
(* Apply(r)   the server stores r's value; any order when Reorder.         *)
(* Refuse(r)  the server refuses r.                                        *)
(* Answer(r)  save() resolves: the mutation put the answer in the cache    *)
(*            (setQueryData / an awaited invalidate) and dispatch          *)
(*            settled(seq): ignored unless seq is the state's (SeqGuard).  *)
(* Refetch    the invalidation each answer starts reads the server again.  *)
(*                                                                         *)
(* OneInFlight: commit() chains save() behind the one before it (a FIFO    *)
(* queue), so a request reaches the server only once every earlier one    *)
(* has answered, whatever order the transport would deliver them in.       *)
(*                                                                         *)
(* DiffPatch: the request carries only what differs from a base: the      *)
(* cache when commit() ran (the code before 1.8.0: save(next, server)), or *)
(* with DiffAtSend the value the client last knew stored when the request *)
(* is sent (useServerDraft's `known`, the last answered save or fetch). A *)
(* request with nothing to carry leaves the server as it is.              *)
(***************************************************************************)
EXTENDS Naturals, Sequences

CONSTANTS Vals, MaxReq, Reorder, SeqGuard, OneInFlight, DiffPatch, DiffAtSend, TimeoutRefetch

VARIABLES status, draft, stSeq, reqs, server, cache, refetchDue, failed, lastCommitted, known, notice

vars == <<status, draft, stSeq, reqs, server, cache, refetchDue, failed, lastCommitted, known, notice>>

Init ==
  /\ status = "clean" /\ draft = 0 /\ stSeq = 0 /\ reqs = <<>>
  /\ server = 0 /\ cache = 0 /\ refetchDue = FALSE /\ failed = FALSE /\ lastCommitted = 0
  /\ known = 0 /\ notice = FALSE

InFlight == {i \in 1..Len(reqs) : reqs[i].st \in {"sent", "took", "refused"}}
Shown == IF status = "clean" THEN cache ELSE draft

Edit(v) ==
  /\ status' = "editing" /\ draft' = v
  /\ UNCHANGED <<stSeq, reqs, server, cache, refetchDue, failed, lastCommitted, known, notice>>

Commit ==
  /\ status # "clean" /\ Len(reqs) < MaxReq
  /\ IF InFlight = {} /\ draft = cache
       THEN /\ status' = "clean" /\ UNCHANGED <<stSeq, reqs, lastCommitted>>
       ELSE /\ reqs' = Append(reqs, [val |-> draft, base |-> cache, st |-> "sent", resp |-> 0])
            /\ stSeq' = Len(reqs) + 1 /\ status' = "saving" /\ lastCommitted' = draft
  /\ UNCHANGED <<draft, server, cache, refetchDue, failed, known, notice>>

Oldest(i) == \A j \in InFlight : reqs[j].st = "sent" => j >= i

Released(i) ==
  ~OneInFlight \/ \A j \in 1..(i - 1) : reqs[j].st \in {"done", "timedout"}

Empty(i) == DiffPatch /\ reqs[i].val = (IF DiffAtSend THEN known ELSE reqs[i].base)

Apply(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st = "sent" /\ (Reorder \/ Oldest(i)) /\ Released(i)
  /\ server' = IF Empty(i) THEN server ELSE reqs[i].val
  /\ reqs' = [reqs EXCEPT ![i].st = "took", ![i].resp = IF Empty(i) THEN server ELSE reqs[i].val]
  /\ UNCHANGED <<status, draft, stSeq, cache, refetchDue, failed, lastCommitted, known, notice>>

Refuse(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st = "sent" /\ (Reorder \/ Oldest(i)) /\ Released(i)
  /\ reqs' = [reqs EXCEPT ![i].st = "refused"]
  /\ failed' = TRUE
  /\ UNCHANGED <<status, draft, stSeq, server, cache, refetchDue, lastCommitted, known, notice>>

Answer(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st \in {"took", "refused"}
  /\ reqs' = [reqs EXCEPT ![i].st = "done"]
  /\ cache' = IF reqs[i].st = "took" THEN reqs[i].resp ELSE cache
  /\ known' = IF reqs[i].st = "took" THEN reqs[i].resp ELSE known
  /\ refetchDue' = TRUE
  /\ IF status = "saving" /\ (stSeq = i \/ ~SeqGuard)
       THEN status' = "clean"
       ELSE UNCHANGED status
  /\ UNCHANGED <<draft, stSeq, server, failed, lastCommitted, notice>>


Timeout(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st = "sent"
  /\ reqs' = [reqs EXCEPT ![i].st = "timedout"]
  /\ failed' = TRUE
  /\ notice' = IF TimeoutRefetch THEN TRUE ELSE notice
  /\ refetchDue' = IF TimeoutRefetch THEN TRUE ELSE refetchDue
  /\ IF status = "saving" /\ (stSeq = i \/ ~SeqGuard)
       THEN status' = "clean"
       ELSE UNCHANGED status
  /\ UNCHANGED <<draft, stSeq, server, cache, lastCommitted, known>>

Refetch ==
  /\ refetchDue
  /\ cache' = server /\ known' = server /\ refetchDue' = FALSE
  /\ UNCHANGED <<status, draft, stSeq, reqs, server, failed, lastCommitted, notice>>

Next ==
  \/ \E v \in Vals : Edit(v)
  \/ Commit \/ Refetch
  \/ \E i \in 1..MaxReq : Apply(i)
  \/ \E i \in 1..MaxReq : Refuse(i)
  \/ \E i \in 1..MaxReq : Answer(i)
  \/ \E i \in 1..MaxReq : Timeout(i)

Spec == Init /\ [][Next]_vars

TypeOK == status \in {"clean", "editing", "saving"} /\ draft \in Vals \cup {0}

TimedOut == \E i \in 1..Len(reqs) : reqs[i].st = "timedout"

TimeoutNoticed == TimedOut => notice

\* "Only the newest save settles it": the draft stays on screen while the newest save runs.
NewestSettles == (stSeq \in InFlight) => status # "clean"

\* Once everything has answered and been read again, the value shown is the stored one.
CacheMatchesServer == (InFlight = {} /\ ~refetchDue /\ status = "clean") => Shown = server

\* The newest committed value is the one the server keeps.
LastDraftWins == (InFlight = {} /\ status = "clean" /\ ~failed /\ Len(reqs) > 0) => server = lastCommitted
=============================================================================
