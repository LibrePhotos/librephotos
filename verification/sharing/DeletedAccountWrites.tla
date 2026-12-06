---- MODULE DeletedAccountWrites ----
\* "A request of an account that is being deleted gets a 4xx, never a 500, and
\*  the delete of the account works the first time."
\* PostgreSQL row locks on the account's row, READ COMMITTED. "n" is FOR NO KEY
\* UPDATE, "x" the DELETE, "k" the FOR KEY SHARE of the writer's foreign key,
\* taken at its commit since the constraints are deferred.
\*   deleter  views/user.py DeleteUserViewSet.perform_destroy ->
\*            accounts/deletion.py delete_account: the accounts are locked
\*            (LockBeforeCollect), Django's collector lists the rows the account
\*            owns, prepare_user_deletion locks the accounts, the account row is
\*            deleted, and the commit checks the foreign keys: a row of the
\*            account it did not list fails it, and the view runs it once more.
\*   writer   a request that adds a row the account owns: views/stacks.py
\*            CreateManualStackView, faces/people.py person_named (naming a
\*            face, a drawn face), faces/classify.py create_all_clusters. With
\*            WriterLocks it locks the account first and answers 401 when the
\*            account is gone.
EXTENDS Naturals

CONSTANTS WriterLocks, LockBeforeCollect

VARIABLES account, dlock, wlock, dpc, wpc, collected, row, answer, failures
vars == <<account, dlock, wlock, dpc, wpc, collected, row, answer, failures>>

Conflict(a, b) == {a, b} \notin {{"k"}, {"k", "n"}}

FreeFor(other, mode) == other = "none" \/ ~Conflict(other, mode)

Stronger(have, want) == IF have = "x" \/ want = "none" THEN have
                        ELSE IF have = "n" /\ want = "k" THEN "n" ELSE want

TypeOK ==
  /\ account \in {"there", "gone"}
  /\ dlock \in {"none", "n", "x"}
  /\ wlock \in {"none", "n", "k"}
  /\ dpc \in {"start", "lock", "collect", "prepare", "delete", "commit", "done"}
  /\ wpc \in {"start", "lock", "insert", "commit", "done"}
  /\ collected \in BOOLEAN
  /\ row \in {"none", "pending", "committed", "handed"}
  /\ answer \in {"none", "201", "401", "500"}
  /\ failures \in 0..2

Init ==
  /\ account = "there"
  /\ dlock = "none" /\ wlock = "none"
  /\ dpc = "start" /\ wpc = "start"
  /\ collected = FALSE
  /\ row = "none"
  /\ answer = "none"
  /\ failures = 0

DStart ==
  /\ dpc = "start"
  /\ dpc' = IF LockBeforeCollect THEN "lock" ELSE "collect"
  /\ UNCHANGED <<account, dlock, wlock, wpc, collected, row, answer, failures>>

DLock(from, to) ==
  /\ dpc = from
  /\ FreeFor(wlock, "n")
  /\ dlock' = Stronger(dlock, "n")
  /\ dpc' = to
  /\ UNCHANGED <<account, wlock, wpc, collected, row, answer, failures>>

DCollect ==
  /\ dpc = "collect"
  /\ collected' = (row = "committed")
  /\ dpc' = "prepare"
  /\ UNCHANGED <<account, dlock, wlock, wpc, row, answer, failures>>

DDelete ==
  /\ dpc = "delete"
  /\ FreeFor(wlock, "x")
  /\ dlock' = "x"
  /\ dpc' = "commit"
  /\ UNCHANGED <<account, wlock, wpc, collected, row, answer, failures>>

DCommit ==
  /\ dpc = "commit"
  /\ dlock' = "none"
  /\ IF row = "committed" /\ ~collected
       THEN /\ failures' = failures + 1
            /\ dpc' = IF failures = 0 THEN "start" ELSE "done"
            /\ UNCHANGED <<account, row>>
       ELSE /\ account' = "gone"
            /\ row' = IF row = "committed" THEN "handed" ELSE row
            /\ dpc' = "done"
            /\ UNCHANGED failures
  /\ UNCHANGED <<wlock, wpc, collected, answer>>

WStart ==
  /\ wpc = "start"
  /\ wpc' = IF WriterLocks THEN "lock" ELSE "insert"
  /\ UNCHANGED <<account, dlock, wlock, dpc, collected, row, answer, failures>>

WLock ==
  /\ wpc = "lock"
  /\ FreeFor(dlock, "n")
  /\ IF account = "gone"
       THEN /\ answer' = "401"
            /\ wpc' = "done"
            /\ UNCHANGED wlock
       ELSE /\ wlock' = "n"
            /\ wpc' = "insert"
            /\ UNCHANGED answer
  /\ UNCHANGED <<account, dlock, dpc, collected, row, failures>>

WInsert ==
  /\ wpc = "insert"
  /\ row' = "pending"
  /\ wpc' = "commit"
  /\ UNCHANGED <<account, dlock, wlock, dpc, collected, answer, failures>>

WCommit ==
  /\ wpc = "commit"
  /\ FreeFor(dlock, "k")
  /\ IF account = "gone"
       THEN /\ answer' = "500"
            /\ row' = "none"
       ELSE /\ answer' = "201"
            /\ row' = "committed"
  /\ wlock' = "none"
  /\ wpc' = "done"
  /\ UNCHANGED <<account, dlock, dpc, collected, failures>>

Finished == dpc = "done" /\ wpc = "done" /\ UNCHANGED vars

Next ==
  \/ DStart \/ DLock("lock", "collect") \/ DCollect \/ DLock("prepare", "delete")
  \/ DDelete \/ DCommit
  \/ WStart \/ WLock \/ WInsert \/ WCommit
  \/ Finished

Spec == Init /\ [][Next]_vars

NoServerError == answer # "500"

DeletedTheFirstTime == failures = 0

NoRowOfAGoneAccount == account = "gone" => row # "committed"
====
