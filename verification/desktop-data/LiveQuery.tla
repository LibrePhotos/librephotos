----------------------------- MODULE LiveQuery -----------------------------
(* A mounted live query (apps/desktop/src/db/live.ts) against commits from    *)
(* other writers (indexer, UI), through the Rust change hub and the JS hub.   *)
(* Code:                                                                      *)
(*  Commit    LocalDb::exec/batch: commit, then settle() -> hub.notify while  *)
(*            the connection mutex is still held (localdb/mod.rs:316-360)     *)
(*  HubEmit   changes.rs run(): one db://changed per 40 ms window; any notify *)
(*            that arrives later starts the next window (changes.rs:302-321). *)
(*            Before the JS listener is registered the event is lost          *)
(*  Listen    executor.ts onDbChanged: listen() resolved; with ResyncOnListen *)
(*            it reports "something changed" once, which wakes every watcher  *)
(*  JsRecv    database.ts onDbChanged -> createChangeHub listener: dirty, arm *)
(*  Flush     change-hub.ts flush(): dirty reset BEFORE listeners (:142-145)  *)
(*            -> live.ts run(): seq + 1, loadRef.current() (a db_exec IPC)    *)
(*  LoadExec  the read runs on a spawn_blocking thread: reads of several      *)
(*            loads may run in either order (std Mutex is not FIFO)           *)
(*  LoadDone  result: setValue only if mine === seq.current (live.ts); the    *)
(*            per-key cache keeps it only if no later-started read is cached  *)
(*            (CacheOrder)                                                    *)
(* SeqCheck / ResetFirst / CacheOrder / ResyncOnListen = FALSE are mutations. *)
EXTENDS Naturals, FiniteSets
CONSTANTS MaxCommits, MaxLoads, SeqCheck, ResetFirst, CacheOrder, ResyncOnListen

VARIABLES dbv, chan, inflight, dirty, flushing, seq, loads, shown, nloads, cached, cachedId, listening
vars == <<dbv, chan, inflight, dirty, flushing, seq, loads, shown, nloads, cached, cachedId, listening>>

None == MaxCommits + 1
Load == [id : 1..MaxLoads, val : 0..None]

TypeOK == /\ dbv \in 0..MaxCommits /\ chan \in BOOLEAN /\ inflight \in BOOLEAN
          /\ dirty \in BOOLEAN /\ flushing \in BOOLEAN /\ seq \in 0..MaxLoads
          /\ loads \subseteq Load /\ shown \in 0..None /\ nloads \in 0..MaxLoads
          /\ cached \in 0..None /\ cachedId \in 0..MaxLoads /\ listening \in BOOLEAN

Init == /\ dbv = 0 /\ chan = FALSE /\ inflight = FALSE /\ dirty = FALSE /\ flushing = FALSE
        /\ seq = 1 /\ loads = {[id |-> 1, val |-> None]} /\ shown = None /\ nloads = 1
        /\ cached = None /\ cachedId = 0 /\ listening = FALSE

Commit == /\ dbv < MaxCommits /\ dbv' = dbv + 1 /\ chan' = TRUE
          /\ UNCHANGED <<inflight, dirty, flushing, seq, loads, shown, nloads, cached, cachedId, listening>>
HubEmit == /\ chan /\ chan' = FALSE /\ inflight' = listening
           /\ UNCHANGED <<dbv, dirty, flushing, seq, loads, shown, nloads, cached, cachedId, listening>>
Listen == /\ ~listening /\ listening' = TRUE
          /\ dirty' = (dirty \/ ResyncOnListen)
          /\ UNCHANGED <<dbv, chan, inflight, flushing, seq, loads, shown, nloads, cached, cachedId>>
JsRecv == /\ inflight /\ inflight' = FALSE /\ dirty' = TRUE
          /\ UNCHANGED <<dbv, chan, flushing, seq, loads, shown, nloads, cached, cachedId, listening>>
FlushStart == /\ dirty /\ ~flushing /\ nloads < MaxLoads /\ flushing' = TRUE
              /\ dirty' = IF ResetFirst THEN FALSE ELSE dirty
              /\ seq' = seq + 1 /\ nloads' = nloads + 1
              /\ loads' = loads \cup {[id |-> seq + 1, val |-> None]}
              /\ UNCHANGED <<dbv, chan, inflight, shown, cached, cachedId, listening>>
FlushEnd == /\ flushing /\ flushing' = FALSE
            /\ dirty' = IF ResetFirst THEN dirty ELSE FALSE
            /\ UNCHANGED <<dbv, chan, inflight, seq, loads, shown, nloads, cached, cachedId, listening>>
LoadExec(l) == /\ l \in loads /\ l.val = None
               /\ loads' = (loads \ {l}) \cup {[l EXCEPT !.val = dbv]}
               /\ UNCHANGED <<dbv, chan, inflight, dirty, flushing, seq, shown, nloads, cached, cachedId, listening>>
LoadDone(l) == /\ l \in loads /\ l.val # None
               /\ loads' = loads \ {l}
               /\ shown' = IF ~SeqCheck \/ l.id = seq THEN l.val ELSE shown
               /\ IF ~CacheOrder \/ l.id > cachedId
                  THEN cached' = l.val /\ cachedId' = l.id
                  ELSE UNCHANGED <<cached, cachedId>>
               /\ UNCHANGED <<dbv, chan, inflight, dirty, flushing, seq, nloads, listening>>

Next == Commit \/ HubEmit \/ Listen \/ JsRecv \/ FlushStart \/ FlushEnd
        \/ \E l \in loads : LoadExec(l) \/ LoadDone(l)
Spec == Init /\ [][Next]_vars

Quiet == listening /\ ~chan /\ ~inflight /\ ~dirty /\ ~flushing /\ loads = {}
SeesLastCommit == Quiet => shown = dbv
CacheHoldsLastCommit == Quiet => cached = dbv
=============================================================================
