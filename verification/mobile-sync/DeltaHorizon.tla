----------------------------- MODULE DeltaHorizon -----------------------------
(* One entity's keyset pull, one remote_delta job per page, against the       *)
(* server's 410 rule. Code: apps/mobile/src/sync/jobs/handlers.ts remote_delta *)
(* (chains page+1 when !step.done and carries `reseeded` in the payload),      *)
(* apps/mobile/src/sync/remote/delta.ts pullEntityStep (410 -> clearEntity,   *)
(* done=false; a 410 with allowReseed false fails the job),                    *)
(* apps/mobile/src/sync/remote/applier.ts applyPage (rows and cursor in one   *)
(* runBatch), apps/backend/api/views/sync.py read_cursor (410 when the         *)
(* cursor's anchor is older than the deletion log). Items are in keyset       *)
(* order; the first OldCount were last modified before the 90-day horizon.    *)
(* ServerRule "item": the server before 1.8.0 compared the horizon with the   *)
(* cursor item's last_modified. "issued": 1.8.0, with the anchor of the pass  *)
(* the cursor was issued in.                                                   *)
(* ReseedOnce: the handler allows one reseed per pass; a second 410 fails the *)
(* job and the pass ends with status "error" until the next trigger.          *)
(* AtomicApply FALSE is the mutation: cursor written before the rows.         *)
EXTENDS Naturals
CONSTANTS N, OldCount, PageSize, ServerRule, AtomicApply, MaxKills, AllowOffline, ReseedOnce
VARIABLES cursor, applied, status, job, pc, stale, wentOffline, kills, reseeds
vars == <<cursor, applied, status, job, pc, stale, wentOffline, kills, reseeds>>
TypeOK == /\ cursor \in 0..N /\ applied \subseteq 1..N
          /\ status \in {"idle", "running", "done", "error"} /\ job \in BOOLEAN
          /\ pc \in {"idle", "fetch", "rows"} /\ stale \in BOOLEAN /\ wentOffline \in BOOLEAN /\ kills \in 0..MaxKills
          /\ reseeds \in 0..2
Init == /\ cursor = 0 /\ applied = {} /\ status = "idle" /\ job = TRUE
        /\ pc = "idle" /\ stale = FALSE /\ wentOffline = FALSE /\ kills = 0 /\ reseeds = 0
Min(a, b) == IF a < b THEN a ELSE b
Expired == cursor > 0 /\ IF ServerRule = "item" THEN cursor <= OldCount ELSE stale
(* claimNextJob + getSyncState + upsertSyncState(running) *)
Claim == /\ job /\ pc = "idle" /\ job' = FALSE /\ pc' = "fetch" /\ status' = "running"
         /\ UNCHANGED <<cursor, applied, stale, wentOffline, kills, reseeds>>
(* fetchPage -> 410 with allowReseed: clearEntity + upsertSyncState; the job chains page+1 *)
Gone == /\ pc = "fetch" /\ Expired /\ ~(ReseedOnce /\ reseeds > 0)
        /\ cursor' = 0 /\ applied' = {} /\ stale' = FALSE
        /\ job' = TRUE /\ pc' = "idle" /\ reseeds' = Min(reseeds + 1, 2)
        /\ UNCHANGED <<status, wentOffline, kills>>
(* fetchPage -> 410 without allowReseed: status error, the job fails *)
GoneAgain == /\ pc = "fetch" /\ Expired /\ ReseedOnce /\ reseeds > 0
             /\ status' = "error" /\ pc' = "idle"
             /\ UNCHANGED <<cursor, applied, job, stale, wentOffline, kills, reseeds>>
(* fetchPage -> 200, page.apply in one runBatch, upsertSyncState(done|running); *)
(* a page shorter than PageSize has next_cursor null and ends the pass         *)
Page == /\ pc = "fetch" /\ ~Expired
        /\ LET hi == Min(cursor + PageSize, N)
               short == hi - cursor < PageSize IN
           IF AtomicApply
           THEN /\ applied' = applied \cup (cursor + 1)..hi /\ cursor' = hi
                /\ pc' = "idle"
                /\ IF short THEN status' = "done" /\ UNCHANGED job
                            ELSE job' = TRUE /\ UNCHANGED status
           ELSE /\ cursor' = hi /\ pc' = "rows" /\ UNCHANGED <<applied, job, status>>
        /\ UNCHANGED <<stale, wentOffline, kills, reseeds>>
Rows == /\ pc = "rows" /\ applied' = applied \cup 1..cursor /\ job' = TRUE /\ pc' = "idle"
        /\ UNCHANGED <<cursor, status, stale, wentOffline, kills, reseeds>>
(* the app is killed mid-job; reclaimStaleJobs puts the row back *)
Kill == /\ pc # "idle" /\ kills < MaxKills /\ kills' = kills + 1 /\ pc' = "idle" /\ job' = TRUE
        /\ UNCHANGED <<cursor, applied, status, stale, wentOffline, reseeds>>
(* the phone stays offline past the horizon once *)
Offline == /\ AllowOffline /\ ~wentOffline /\ wentOffline' = TRUE /\ stale' = TRUE
           /\ UNCHANGED <<cursor, applied, status, job, pc, kills, reseeds>>
(* the next sync trigger re-enqueues remote_delta page 0, a new pass *)
Trigger == /\ ~job /\ pc = "idle" /\ status \in {"done", "error"} /\ job' = TRUE /\ reseeds' = 0
           /\ UNCHANGED <<cursor, applied, status, pc, stale, wentOffline, kills>>
Work == Claim \/ Gone \/ GoneAgain \/ Page \/ Rows
Next == Work \/ Kill \/ Offline \/ Trigger
Spec == Init /\ [][Next]_vars /\ WF_vars(Work)
CursorWithPage == \A i \in 1..cursor : i \in applied
AtMostOneReseedPerPass == reseeds <= 1
CaughtUp == <>(status = "done" /\ applied = 1..N)
=============================================================================
