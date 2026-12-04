---- MODULE AccountLocks ----
\* "Deleting an account never deadlocks with a change of what it shares, nor
\*  with the start of a job for everyone."
\* The row locks on PostgreSQL (READ COMMITTED): a transaction takes its locks
\* in its order, waits while another holds a conflicting one, and releases them
\* all at its commit. The modes: "x" FOR UPDATE and DELETE, "n" FOR NO KEY UPDATE
\* and UPDATE, "k" the FOR KEY SHARE of a foreign key, taken at the commit since
\* the constraints are deferred. "k" conflicts with "x" alone.
\* One owner, one recipient and the account "deleted", with ids in any order;
\* the owner's library share and person share with the recipient, and a photo.
\*   owner      accounts/deletion.py prepare_user_deletion (_lock_accounts) and
\*              the delete of the owner: the photo and the person go to
\*              "deleted", the share goes with the cascade, then the account.
\*   recipient  the same for the recipient: the share goes, and its receivers
\*              resend the owner's photos and lock the owner.
\*   switch     views/library_shares.py partial_update -> sync_signals.py
\*              _resend_redacted_photos.
\*   end        the same view's destroy -> _resend_redacted_photos,
\*              sharing/copies.py forget_copies_after_last_share.
\*   create     the same view's create.
\*   people     faces/person_shares.py set_recipients.
\*   report     views/scan_triggers.py ScanFilesView: files reported removed are
\*              detached from the photos, then the job for the others starts
\*              (_lock_starts).
\*   all        jobs/queue.py lock_all_starts.
\* Old: the transactions that take the order they had before accounts/user_locks.py.
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Txns, Old

VARIABLES id, held, step
vars == <<id, held, step>>

Accounts == {"owner", "recipient", "deleted"}

InOrder(names) ==
  LET rank(a) == Cardinality({b \in names : id[b] < id[a]}) + 1
  IN [i \in 1..Cardinality(names) |-> CHOOSE a \in names : rank(a) = i]

Lock(names, mode) ==
  LET order == InOrder(names) IN [i \in 1..Len(order) |-> <<order[i], mode>>]

Work(t) ==
  CASE t = "owner" -> <<<<"photo", "n">>, <<"person", "n">>, <<"share", "x">>,
                        <<"owner", "n">>, <<"owner", "x">>, <<"deleted", "k">>>>
    [] t = "recipient" -> <<<<"share", "x">>, <<"photo", "n">>, <<"owner", "n">>,
                            <<"recipient", "x">>, <<"deleted", "k">>>>
    [] t = "switch" -> <<<<"share", "n">>, <<"photo", "n">>>>
    [] t = "end" -> <<<<"share", "x">>, <<"photo", "n">>, <<"owner", "n">>>>
    [] t = "create" -> <<<<"photo", "n">>, <<"owner", "k">>, <<"recipient", "k">>>>
    [] t = "people" -> <<<<"person", "n">>, <<"recipient", "k">>>>
    [] t = "report" -> <<<<"photo", "n">>, <<"owner", "x">>>>
    [] t = "all" -> <<>>

First(t) ==
  CASE t = "owner" -> Lock({"owner", "deleted"}, "n")
    [] t = "recipient" -> Lock(Accounts, "n")
    [] t \in {"switch", "end", "report"} -> Lock({"owner"}, "n")
    [] t \in {"create", "people"} -> Lock({"owner", "recipient"}, "n")
    [] t = "all" -> Lock(Accounts, "x")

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
