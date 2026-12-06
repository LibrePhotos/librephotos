---------------------------- MODULE ErrorRepeat ----------------------------
(* The same error saved by several processes.                                *)
(* api/error_reports/capture.py ErrorReportTransport.capture_envelope hands *)
(* each event to api/error_reports/background.py (sentry_sdk                *)
(* BackgroundWorker, one queue per process, its thread started again in a   *)
(* forked worker); the thread runs store.save_event:                        *)
(*   repeat = ErrorReport.filter(fingerprint, last_seen >= now - 1 day)     *)
(*            .first()                                    (Read)            *)
(*   repeat: UPDATE occurrences = occurrences + 1          (Write)          *)
(*   else:   ErrorReport.create(...) and share_new_report  (Write)          *)
(* in autocommit, no lock. ingest_browser_envelope calls save_event too.    *)
(* Fork: a worker forked while the forking process still has events queued *)
(* (the copied sentry queue is drained again in the child). api/jobs/pool.py *)
(* forks from a forkserver, which rarely has any: a what-if, not code-real.  *)
(* Every event here has the same fingerprint.                               *)
(* AtomicSave = TRUE: the code since 1.8.0, save_event reads and writes in *)
(* one transaction.atomic() under hold_fingerprint (a PostgreSQL advisory   *)
(* lock on the fingerprint; SQLite's BEGIN IMMEDIATE takes the write lock). *)
(* ClearOnFork = TRUE: the code since 1.8.0, background.start_empty_after_  *)
(* fork (os.register_at_fork) gives a forked child a queue of its own.      *)
EXTENDS Naturals
CONSTANTS Parent, Children, MaxErrors, AtomicSave, ClearOnFork
Procs == {Parent} \cup Children
VARIABLES born, queued, pc, seen, rows, occurrences, errors, sent
vars == <<born, queued, pc, seen, rows, occurrences, errors, sent>>

TypeOK == /\ born \in [Procs -> BOOLEAN] /\ queued \in [Procs -> 0..MaxErrors * 3]
          /\ pc \in [Procs -> {"idle", "read", "write"}] /\ seen \in [Procs -> BOOLEAN]
          /\ rows \in 0..10 /\ occurrences \in 0..20 /\ errors \in 0..MaxErrors
          /\ sent \in 0..10

Init == /\ born = [p \in Procs |-> p = Parent] /\ queued = [p \in Procs |-> 0]
        /\ pc = [p \in Procs |-> "idle"] /\ seen = [p \in Procs |-> FALSE]
        /\ rows = 0 /\ occurrences = 0 /\ errors = 0 /\ sent = 0

(* An error in process p: the transport queues one event (rate limit not hit). *)
Error(p) == /\ born[p] /\ errors < MaxErrors
            /\ errors' = errors + 1 /\ queued' = [queued EXCEPT ![p] = @ + 1]
            /\ UNCHANGED <<born, pc, seen, rows, occurrences, sent>>

(* The background thread takes the next event and runs save_event.          *)
Take(p) == /\ born[p] /\ pc[p] = "idle" /\ queued[p] > 0
           /\ queued' = [queued EXCEPT ![p] = @ - 1]
           /\ IF AtomicSave
              THEN /\ IF rows > 0 THEN UNCHANGED <<rows, sent>>
                      ELSE rows' = 1 /\ sent' = sent + 1
                   /\ occurrences' = occurrences + 1 /\ UNCHANGED <<pc, seen>>
              ELSE /\ pc' = [pc EXCEPT ![p] = "read"]
                   /\ UNCHANGED <<seen, rows, occurrences, sent>>
           /\ UNCHANGED <<born, errors>>

Read(p) == /\ pc[p] = "read" /\ seen' = [seen EXCEPT ![p] = rows > 0]
           /\ pc' = [pc EXCEPT ![p] = "write"]
           /\ UNCHANGED <<born, queued, rows, occurrences, errors, sent>>

(* A new report is also shared (share_new_report) when reporting is on.     *)
Write(p) == /\ pc[p] = "write"
            /\ IF seen[p] THEN UNCHANGED <<rows, sent>>
               ELSE rows' = rows + 1 /\ sent' = sent + 1
            /\ occurrences' = occurrences + 1
            /\ pc' = [pc EXCEPT ![p] = "idle"]
            /\ UNCHANGED <<born, queued, seen, errors>>

(* The pool forks a worker: the child's copy of the queue holds whatever the *)
(* parent's thread had not taken yet; BackgroundWorker starts a new thread   *)
(* on it in the child.                                                       *)
Fork(c) == /\ c \in Children /\ ~born[c] /\ born' = [born EXCEPT ![c] = TRUE]
           /\ queued' = [queued EXCEPT ![c] = IF ClearOnFork THEN 0 ELSE queued[Parent]]
           /\ UNCHANGED <<pc, seen, rows, occurrences, errors, sent>>

Next == \E p \in Procs : Error(p) \/ Take(p) \/ Read(p) \/ Write(p) \/ Fork(p)
Spec == Init /\ [][Next]_vars

(* A repeat within the day is counted on the one report, not a new one.     *)
OneReport == rows <= 1
(* Each error is counted once.                                              *)
CountedOnce == occurrences <= errors
=============================================================================
