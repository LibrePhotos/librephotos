----------------------------- MODULE LiveQuery -----------------------------
(* A mounted live query (apps/desktop/src/db/live.ts) against commits from    *)
(* other writers (indexer, UI), through the Rust change hub and the JS hub.   *)
(* Code:                                                                      *)
(*  Commit    LocalDb::exec/batch: commit, then settle() -> hub.notify while  *)
(*            the connection mutex is still held (localdb/mod.rs:316-360)     *)
(*  HubEmit   changes.rs run(): one db://changed per 40 ms window; any notify *)
(*            that arrives later starts the next window (changes.rs:302-321)  *)
(*  JsRecv    database.ts onDbChanged -> createChangeHub listener: dirty, arm *)
(*  Flush     change-hub.ts flush(): dirty reset BEFORE listeners (:142-145)  *)
(*            -> live.ts run(): seq + 1, loadRef.current() (a db_exec IPC)    *)
(*  LoadExec  the read runs on a spawn_blocking thread: reads of several      *)
(*            loads may run in either order (std Mutex is not FIFO)           *)
(*  LoadDone  result: setValue only if mine === seq.current (live.ts:175-179) *)
(* SeqCheck / ResetFirst = FALSE are the mutations.                           *)
EXTENDS Naturals, FiniteSets
CONSTANTS MaxCommits, MaxLoads, SeqCheck, ResetFirst

VARIABLES dbv, chan, inflight, dirty, flushing, seq, loads, shown, nloads
vars == <<dbv, chan, inflight, dirty, flushing, seq, loads, shown, nloads>>

None == MaxCommits + 1
Load == [id : 1..MaxLoads, val : 0..None]

TypeOK == /\ dbv \in 0..MaxCommits /\ chan \in BOOLEAN /\ inflight \in BOOLEAN
          /\ dirty \in BOOLEAN /\ flushing \in BOOLEAN /\ seq \in 0..MaxLoads
          /\ loads \subseteq Load /\ shown \in 0..None /\ nloads \in 0..MaxLoads

Init == /\ dbv = 0 /\ chan = FALSE /\ inflight = FALSE /\ dirty = FALSE /\ flushing = FALSE
        /\ seq = 1 /\ loads = {[id |-> 1, val |-> None]} /\ shown = None /\ nloads = 1

Commit == /\ dbv < MaxCommits /\ dbv' = dbv + 1 /\ chan' = TRUE
          /\ UNCHANGED <<inflight, dirty, flushing, seq, loads, shown, nloads>>
HubEmit == /\ chan /\ chan' = FALSE /\ inflight' = TRUE
           /\ UNCHANGED <<dbv, dirty, flushing, seq, loads, shown, nloads>>
JsRecv == /\ inflight /\ inflight' = FALSE /\ dirty' = TRUE
          /\ UNCHANGED <<dbv, chan, flushing, seq, loads, shown, nloads>>
(* flush(): snapshot and reset (ResetFirst), then call each watcher *)
FlushStart == /\ dirty /\ ~flushing /\ nloads < MaxLoads /\ flushing' = TRUE
              /\ dirty' = IF ResetFirst THEN FALSE ELSE dirty
              /\ seq' = seq + 1 /\ nloads' = nloads + 1
              /\ loads' = loads \cup {[id |-> seq + 1, val |-> None]}
              /\ UNCHANGED <<dbv, chan, inflight, shown>>
FlushEnd == /\ flushing /\ flushing' = FALSE
            /\ dirty' = IF ResetFirst THEN dirty ELSE FALSE
            /\ UNCHANGED <<dbv, chan, inflight, seq, loads, shown, nloads>>
LoadExec(l) == /\ l \in loads /\ l.val = None
               /\ loads' = (loads \ {l}) \cup {[l EXCEPT !.val = dbv]}
               /\ UNCHANGED <<dbv, chan, inflight, dirty, flushing, seq, shown, nloads>>
LoadDone(l) == /\ l \in loads /\ l.val # None
               /\ loads' = loads \ {l}
               /\ shown' = IF ~SeqCheck \/ l.id = seq THEN l.val ELSE shown
               /\ UNCHANGED <<dbv, chan, inflight, dirty, flushing, seq, nloads>>

Next == Commit \/ HubEmit \/ JsRecv \/ FlushStart \/ FlushEnd
        \/ \E l \in loads : LoadExec(l) \/ LoadDone(l)
Spec == Init /\ [][Next]_vars

Quiet == ~chan /\ ~inflight /\ ~dirty /\ ~flushing /\ loads = {}
SeesLastCommit == Quiet => shown = dbv
=============================================================================
