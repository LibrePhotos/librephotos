---- MODULE CopiesForget ----
\* "An owner's copies go when their last share is deleted, by the API or by a
\* cascade" (apps/backend/api/sharing/copies.py). Owner O shares their
\* library with two recipients (shares s1, s2) and has copies on disk.
\*   Del(d)    : LibraryShareViewSet.destroy -> share.delete(), inside
\*               Django's delete transaction.
\*   Check(d)  : post_delete -> forget_copies_after_last_share: with Fixed it
\*               first locks the owner's User row (select_for_update(no_key=
\*               True)), then remaining = LibraryShare...exists(), same
\*               transaction.
\*   Commit(d) : the delete commits. With Fixed, the forget was queued in the
\*               same transaction (enqueue_task_at(forget_owner_copies)), so
\*               it survives a kill; before, on_commit called it.
\*   Forget(d) : forget_owner_copies: shutil.rmtree(<copies>/<O>).
\*   Kill(d)   : the web process dies after the commit, before on_commit ran.
\* A recipient's copy request c (UnifiedMediaAccessView -> _library_grant ->
\* _library_copy_response -> ensure_copy) checks the share, then writes:
\*   Access    : library_grant + _may_access see the share.
\*   Write     : os.makedirs + _make + os.replace.
\*   Recheck   : with Fixed and RecheckAfterWrite, ensure_copy looks for a
\*               share of the owner again after os.replace and removes the
\*               copy when there is none.
\* Db = "pg": READ COMMITTED; without the row lock Check sees committed rows
\*   and its own delete, not the other request's uncommitted delete (write
\*   skew). Db = "sqlite": BEGIN IMMEDIATE: Del, Check and Commit are one step.
\* Fixed = TRUE is the code; FALSE the code before this fix.
EXTENDS Naturals

CONSTANTS Db, WithCopy, Fixed, WithKill, RecheckAfterWrite

D == {"d1", "d2"}
ShareOf == [d \in D |-> IF d = "d1" THEN "s1" ELSE "s2"]

VARIABLES shares, copies, pc, sawNone, cpc, pending
vars == <<shares, copies, pc, sawNone, cpc, pending>>

Init ==
  /\ shares = {"s1", "s2"}
  /\ copies = TRUE
  /\ pc = [d \in D |-> "idle"]
  /\ sawNone = [d \in D |-> FALSE]
  /\ cpc = IF WithCopy THEN "idle" ELSE "done"
  /\ pending = {}

Serial == Db = "sqlite" \/ Fixed

\* Rows other transactions have deleted but not committed are still visible.
Uncommitted == {ShareOf[d] : d \in {e \in D : pc[e] = "deleted"}}

Del(d) ==
  /\ pc[d] = "idle"
  /\ IF Serial
       THEN /\ \A e \in D : pc[e] # "deleted"
            /\ shares' = shares \ {ShareOf[d]}
            /\ IF shares' = {} THEN pending' = pending \cup {d} ELSE UNCHANGED pending
            /\ pc' = [pc EXCEPT ![d] = "committed"]
       ELSE /\ pc' = [pc EXCEPT ![d] = "deleted"] /\ UNCHANGED <<shares, pending>>
  /\ UNCHANGED <<copies, sawNone, cpc>>

Check(d) ==
  /\ pc[d] = "deleted"
  /\ sawNone' = [sawNone EXCEPT ![d] = (shares \ {ShareOf[d]}) = {}]
  /\ pc' = [pc EXCEPT ![d] = "checked"]
  /\ UNCHANGED <<shares, copies, cpc, pending>>

Commit(d) ==
  /\ pc[d] = "checked"
  /\ shares' = shares \ {ShareOf[d]}
  /\ pending' = IF sawNone[d] THEN pending \cup {d} ELSE pending
  /\ pc' = [pc EXCEPT ![d] = "committed"]
  /\ UNCHANGED <<copies, sawNone, cpc>>

Forget(d) ==
  /\ d \in pending
  /\ copies' = FALSE
  /\ pending' = pending \ {d}
  /\ pc' = [pc EXCEPT ![d] = "done"]
  /\ UNCHANGED <<shares, sawNone, cpc>>

Done(d) ==
  /\ pc[d] = "committed" /\ d \notin pending
  /\ pc' = [pc EXCEPT ![d] = "done"]
  /\ UNCHANGED <<shares, copies, sawNone, cpc, pending>>

\* Killed after the commit: on_commit callbacks die with the process. A
\* durable job (Fixed) survives it and runs later.
Kill(d) ==
  /\ WithKill /\ ~Fixed
  /\ d \in pending
  /\ pending' = pending \ {d}
  /\ pc' = [pc EXCEPT ![d] = "done"]
  /\ UNCHANGED <<shares, copies, sawNone, cpc>>

Access ==
  /\ cpc = "idle"
  /\ cpc' = IF "s1" \in shares THEN "allowed" ELSE "done"
  /\ UNCHANGED <<shares, copies, pc, sawNone, pending>>

Write ==
  /\ cpc = "allowed"
  /\ copies' = TRUE
  /\ cpc' = IF Fixed /\ RecheckAfterWrite THEN "recheck" ELSE "done"
  /\ UNCHANGED <<shares, pc, sawNone, pending>>

Recheck ==
  /\ cpc = "recheck"
  /\ copies' = IF shares = {} THEN FALSE ELSE copies
  /\ cpc' = "done"
  /\ UNCHANGED <<shares, pc, sawNone, pending>>

Next ==
  \/ Access \/ Write \/ Recheck
  \/ \E d \in D : Del(d) \/ Check(d) \/ Commit(d) \/ Forget(d) \/ Done(d) \/ Kill(d)

Spec == Init /\ [][Next]_vars

TypeOK == pc \in [D -> {"idle", "deleted", "checked", "committed", "done"}]

Quiet == (\A d \in D : pc[d] = "done") /\ cpc = "done" /\ pending = {}

\* Once every share is gone and nothing is in flight, no copy is left.
NoCopyWithoutShare == (Quiet /\ shares = {}) => ~copies
====
