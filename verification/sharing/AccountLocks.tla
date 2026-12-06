---- MODULE AccountLocks ----
\* "Deleting an account never deadlocks with a change of what it shares, with a
\*  change of its people and faces, nor with the start of a job for everyone."
\* The row locks on PostgreSQL (READ COMMITTED): a transaction takes its locks
\* in its order, waits while another holds a conflicting one, and releases them
\* all at its commit. The modes: "x" FOR UPDATE and DELETE, "n" FOR NO KEY UPDATE
\* and UPDATE, "k" the FOR KEY SHARE of a foreign key, taken at the commit since
\* the constraints are deferred. "k" conflicts with "x" alone.
\* One owner, one recipient and the account "deleted", with ids in any order;
\* the owner's library share, a photo with a face, two people ("anna" has the
\* lower id) and the share of anna with the recipient ("invited").
\*   owner      accounts/deletion.py delete_accounts and prepare_user_deletion
\*              (_lock_accounts: the accounts deleted in GoingMode, the others
\*              FOR NO KEY UPDATE, in the order of their ids), then
\*              _lock_library: the photos, the clustering lock and the people;
\*              then the faces of the unknown cluster, and the delete of the
\*              owner: the photo goes to "deleted", the people to nobody,
\*              the share goes with the cascade, then the account.
\*   recipient  the same for the recipient: the share goes, and its receivers
\*              resend the owner's photos and lock the owner.
\*   switch     views/library_shares.py partial_update -> sync_signals.py
\*              _resend_redacted_photos.
\*   end        the same view's destroy -> _resend_redacted_photos,
\*              sharing/copies.py forget_copies_after_last_share.
\*   create     the same view's create.
\*   people     faces/person_shares.py set_recipients, anna's first share or
\*              a later one: her photos, then anna, then the rows of her share.
\*   remove     faces/people.py delete_people with both people, or the part of
\*              faces/merge.py merge_people that deletes one: the people, their
\*              faces, then the rows of the share.
\*   rekey      directory_watcher/file_handlers.py: a replaced file, with the
\*              photo, its people and its faces.
\*   cluster    faces/classify.py create_all_clusters: the account
\*              (lock_account, ClusterMode), the clustering lock, the people,
\*              the faces, and the owner of the new rows at the commit.
\*   report     views/scan_triggers.py ScanFilesView: files reported removed are
\*              detached from the photos, then the job for the others starts
\*              (_lock_starts).
\*   all        jobs/queue.py lock_all_starts (StartMode, as _lock_starts in report).
\* Old: the transactions that take the order they had before accounts/user_locks.py.
\* Late: those that lock the rows of the library as they had before _lock_library
\* and the row lock of the person in set_recipients: the deletion writes the
\* people as they lie in the table, and set_recipients writes anna last.
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Txns, Old, Late, GoingMode, StartMode, ClusterMode

VARIABLES id, held, step
vars == <<id, held, step>>

Accounts == {"owner", "recipient", "deleted"}

InOrder(names) ==
  LET rank(a) == Cardinality({b \in names : id[b] < id[a]}) + 1
  IN [i \in 1..Cardinality(names) |-> CHOOSE a \in names : rank(a) = i]

Lock(names, mode) ==
  LET order == InOrder(names) IN [i \in 1..Len(order) |-> <<order[i], mode>>]

LockGoing(names, going) ==
  LET order == InOrder(names)
  IN [i \in 1..Len(order) |-> <<order[i], IF order[i] \in going THEN GoingMode ELSE "n">>]

Library ==
  <<<<"photo", "n">>, <<"clustering", "x">>, <<"anna", "n">>, <<"ben", "n">>,
    <<"face", "n">>>>

Work(t) ==
  CASE t = "owner" ->
         (IF t \in Late
            THEN <<<<"clustering", "x">>, <<"photo", "n">>, <<"ben", "n">>, <<"anna", "n">>>>
            ELSE Library)
         \o <<<<"share", "x">>, <<"owner", "n">>, <<"owner", "x">>, <<"deleted", "k">>>>
    [] t = "recipient" -> <<<<"share", "x">>, <<"photo", "n">>, <<"owner", "n">>,
                            <<"recipient", "x">>, <<"deleted", "k">>>>
    [] t = "switch" -> <<<<"share", "n">>, <<"photo", "n">>>>
    [] t = "end" -> <<<<"share", "x">>, <<"photo", "n">>, <<"owner", "n">>>>
    [] t = "create" -> <<<<"photo", "n">>, <<"owner", "k">>, <<"recipient", "k">>>>
    [] t = "people" ->
         (IF t \in Late THEN <<<<"invited", "x">>, <<"anna", "n">>>>
                        ELSE <<<<"photo", "n">>, <<"anna", "n">>, <<"invited", "x">>>>)
         \o <<<<"photo", "k">>, <<"recipient", "k">>>>
    [] t = "remove" -> <<<<"anna", "x">>, <<"ben", "x">>, <<"face", "n">>,
                         <<"invited", "x">>, <<"owner", "k">>>>
    [] t = "rekey" -> <<<<"photo", "x">>, <<"anna", "n">>, <<"ben", "n">>, <<"face", "x">>>>
    [] t = "cluster" -> <<<<"clustering", "x">>, <<"anna", "n">>, <<"ben", "n">>,
                          <<"face", "n">>, <<"owner", "k">>>>
    [] t = "report" -> <<<<"photo", "n">>, <<"owner", StartMode>>>>
    [] t = "all" -> <<>>

First(t) ==
  CASE t = "owner" -> LockGoing({"owner", "deleted"}, {"owner"})
    [] t = "recipient" -> LockGoing(Accounts, {"recipient"})
    [] t \in {"switch", "end", "report"} -> Lock({"owner"}, "n")
    [] t = "cluster" -> Lock({"owner"}, ClusterMode)
    [] t \in {"create", "people"} -> Lock({"owner", "recipient"}, "n")
    [] t = "all" -> Lock(Accounts, StartMode)
    [] OTHER -> <<>>

Before(t) == IF t = "people" THEN <<<<"owner", "n">>>> ELSE <<>>

Order(t) == (IF t \in Old THEN Before(t) ELSE First(t)) \o Work(t)

Conflict(a, b) == {a, b} \notin {{"k"}, {"k", "n"}}

Free(t, row, mode) ==
  \A h \in held : h[2] = row /\ h[1] # t => ~Conflict(h[3], mode)

Done == 99

Init ==
  /\ id \in {f \in [Accounts -> 1..3] : \A a, b \in Accounts : a # b => f[a] # f[b]}
  /\ held = {}
  /\ step = [t \in Txns |-> 0]

Acquire(t) ==
  /\ step[t] < Len(Order(t))
  /\ LET lock == Order(t)[step[t] + 1]
     IN /\ Free(t, lock[1], lock[2])
        /\ held' = held \cup {<<t, lock[1], lock[2]>>}
  /\ step' = [step EXCEPT ![t] = @ + 1]
  /\ UNCHANGED id

Commit(t) ==
  /\ step[t] = Len(Order(t))
  /\ held' = {h \in held : h[1] # t}
  /\ step' = [step EXCEPT ![t] = Done]
  /\ UNCHANGED id

Finished == (\A t \in Txns : step[t] = Done) /\ UNCHANGED vars

Next == (\E t \in Txns : Acquire(t) \/ Commit(t)) \/ Finished

Spec == Init /\ [][Next]_vars
====
