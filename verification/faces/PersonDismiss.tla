---- MODULE PersonDismiss ----
\* "Not the same person" on a merge suggestion (POST
\* /api/persons/merge-suggestions/dismiss/ -> api/models/different_people.py
\* remember_different: one DifferentPeople row per pair of the user's people,
\* lower id first) racing a merge (api/faces/merge.py merge_people, one
\* transaction.atomic per attempt) of one of the pair's people, and a delete
\* of a third person (api/faces/people.py delete_people) the merged person
\* was kept apart from.
\*
\* Merge A into B; delete C.  A pair is a set of two people, so the row of
\* (A, B) carried over to B is {B}: a self pair.  Some pairs are dismissed
\* before anything runs (D0); the request dismisses Q; both are chosen in
\* Init.
\*
\* DB = "pg":     READ COMMITTED with row locks: FOR NO KEY UPDATE (NK)
\*                conflicts with NK and FOR UPDATE (FU); the FOR KEY SHARE
\*                of a foreign key check only with FU.  Django's foreign keys
\*                are DEFERRABLE INITIALLY DEFERRED: an inserted row is
\*                checked at the commit.
\* DB = "sqlite": BEGIN IMMEDIATE: one writing transaction at a time.
\* Carry        the merge moves the source's dismissals to the target
\*              (move_different_people); FALSE: the rows go with the source
\*              (on_delete=CASCADE).
\* DropSelf     the move leaves out the pair of the source and the target.
\* DismissLocks the request locks both people (lock_for_update, pk order)
\*              in its transaction before the insert, and answers 404 when
\*              one is gone; FALSE: a lookup, then an autocommit insert.
\* PartnerLocks the merge locks the source's partners with the source and
\*              the target (_lock_merged_people); FALSE: only the two.
\* Recheck      after the lock the merge reads the partners again and rolls
\*              back and retries (MERGE_ATTEMPTS) when one is not locked.
EXTENDS Naturals, FiniteSets

CONSTANTS DB, Carry, DropSelf, DismissLocks, PartnerLocks, Recheck

People   == {"A", "B", "C"}
Src      == "A"
Tgt      == "B"
Third    == "C"
Attempts == 3
Pairs    == {{p, q} : p \in People, q \in People} \ {{p} : p \in People}

VARIABLES
  dism,        \* committed dismissal rows
  alive,       \* committed people
  mAdd,        \* rows the merge inserted (uncommitted)
  mRemove,     \* rows the merge deleted (uncommitted)
  mPartners,   \* the source's partners the merge read before its lock
  mHeld,       \* people the merge holds NK on (pg)
  mTry,        \* attempts made
  pcM,
  mCommitted,
  D0,          \* rows before anything runs
  Q,           \* the pair the request dismisses
  dHeld,       \* people the request holds NK on (pg, DismissLocks)
  pcD,
  xFU,         \* the delete holds FU on C (pg)
  pcX

vars == <<dism, alive, mAdd, mRemove, mPartners, mHeld, mTry, pcM,
          mCommitted, D0, Q, dHeld, pcD, xFU, pcX>>

MView == (dism \ mRemove) \cup mAdd
PartnersIn(rows) == UNION {d \ {Src} : d \in {e \in rows : Src \in e}}
MActive == pcM \notin {"idle", "done", "crashed", "gone", "race", "err"}
DOpen == pcD = "insert" /\ DismissLocks
XOpen == pcX = "locked"
\* the people the merge's inserted rows reference
MRefs == UNION mAdd

Init ==
  /\ D0 \in SUBSET Pairs
  /\ dism = D0
  /\ alive = People
  /\ mAdd = {}
  /\ mRemove = {}
  /\ mPartners = {}
  /\ mHeld = {}
  /\ mTry = 0
  /\ pcM = "idle"
  /\ mCommitted = FALSE
  /\ Q \in Pairs
  /\ dHeld = {}
  /\ pcD = "idle"
  /\ xFU = FALSE
  /\ pcX = "idle"

\* ---------------- merge_people ----------------
OUnchanged == UNCHANGED <<D0, Q, dHeld, pcD, xFU, pcX>>

MRollback ==
  /\ mAdd' = {}
  /\ mRemove' = {}
  /\ mHeld' = {}

\* _lock_merged_people: different_partners(source), before any lock.
MRead ==
  /\ pcM = "idle"
  /\ mPartners' = PartnersIn(dism)
  /\ pcM' = "lock"
  /\ UNCHANGED <<dism, alive, mAdd, mRemove, mHeld, mTry, mCommitted>>
  /\ OUnchanged

\* lock_for_update() of the source, the target and (PartnerLocks) the
\* partners read, in one pk-ordered statement; a partner gone is skipped,
\* a source or target gone is a PersonGoneError (404).
MLock ==
  /\ pcM = "lock"
  /\ LET want == {Src, Tgt} \cup (IF PartnerLocks THEN mPartners ELSE {})
     IN /\ DB = "pg" => (want \cap dHeld = {} /\ ~(xFU /\ Third \in want))
        /\ DB = "sqlite" => (~DOpen /\ ~XOpen)
        /\ IF {Src, Tgt} \subseteq alive
             THEN /\ mHeld' = want \cap alive
                  /\ pcM' = IF Recheck THEN "check" ELSE "lockDelete"
             ELSE /\ mHeld' = {}
                  /\ pcM' = "gone"
  /\ UNCHANGED <<dism, alive, mAdd, mRemove, mPartners, mTry, mCommitted>>
  /\ OUnchanged

\* different_partners(source) again: a partner that is not locked rolls the
\* attempt back (_PartnersChangedError); after the last one, a 409.
MCheck ==
  /\ pcM = "check"
  /\ IF PartnersIn(dism) \subseteq mHeld
       THEN /\ pcM' = "lockDelete"
            /\ UNCHANGED <<mAdd, mRemove, mHeld, mTry>>
       ELSE /\ MRollback
            /\ mTry' = mTry + 1
            /\ pcM' = IF mTry + 1 < Attempts THEN "idle" ELSE "race"
  /\ UNCHANGED <<dism, alive, mPartners, mCommitted>>
  /\ OUnchanged

\* lock_for_delete() of the source (FU): waits for every transaction
\* holding or referencing it.
MLockDelete ==
  /\ pcM = "lockDelete"
  /\ DB = "pg" => Src \notin dHeld
  /\ pcM' = "move"
  /\ UNCHANGED <<dism, alive, mAdd, mRemove, mPartners, mHeld, mTry, mCommitted>>
  /\ OUnchanged

\* move_different_people: every partner of the source paired with the
\* target, lower id first; a row the target already has is not added twice
\* (ignore_conflicts).
MMove ==
  /\ pcM = "move"
  /\ LET moved == {(d \ {Src}) \cup {Tgt} : d \in {e \in MView : Src \in e}}
         kept  == IF DropSelf THEN {d \in moved : Cardinality(d) = 2} ELSE moved
     IN mAdd' = IF Carry THEN mAdd \cup kept ELSE mAdd
  /\ pcM' = "delete"
  /\ UNCHANGED <<dism, alive, mRemove, mPartners, mHeld, mTry, mCommitted>>
  /\ OUnchanged

\* source.delete(): the collector deletes the rows referencing the source;
\* a row the delete of C deleted and has not committed yet makes it wait.
MDelete ==
  /\ pcM = "delete"
  /\ mRemove' = mRemove \cup {d \in MView : Src \in d}
  /\ pcM' = "commit"
  /\ UNCHANGED <<dism, alive, mAdd, mPartners, mHeld, mTry, mCommitted>>
  /\ OUnchanged

\* The commit checks the deferred foreign keys of the inserted rows: it
\* waits for the delete's FU on C and fails once C is gone (a 500).
MCommit ==
  /\ pcM = "commit"
  /\ DB = "pg" => ~(xFU /\ Third \in MRefs)
  /\ IF MRefs \subseteq alive
       THEN /\ dism' = MView
            /\ alive' = alive \ {Src}
            /\ mCommitted' = TRUE
            /\ pcM' = "done"
       ELSE /\ pcM' = "err"
            /\ UNCHANGED <<dism, alive, mCommitted>>
  /\ MRollback
  /\ UNCHANGED <<mPartners, mTry>>
  /\ OUnchanged

\* PostgreSQL's deadlock detector: the merge's commit waits for the delete's
\* FU on C while the delete waits for a row the merge deleted.  It aborts
\* one of them; here the merge (a 500).
MDeadlock ==
  /\ DB = "pg"
  /\ pcM = "commit"
  /\ xFU /\ Third \in MRefs
  /\ pcX = "locked" /\ \E d \in mRemove : Third \in d
  /\ MRollback
  /\ pcM' = "err"
  /\ UNCHANGED <<dism, alive, mPartners, mTry, mCommitted>>
  /\ OUnchanged

\* The request is killed inside the transaction: everything rolls back.
MCrash ==
  /\ MActive
  /\ MRollback
  /\ pcM' = "crashed"
  /\ UNCHANGED <<dism, alive, mPartners, mTry, mCommitted>>
  /\ OUnchanged

\* ---------------- the dismiss request ----------------
DUnchanged == UNCHANGED <<alive, mAdd, mRemove, mPartners, mHeld, mTry, pcM,
                          mCommitted, D0, Q, xFU, pcX>>

\* DismissLocks: transaction.atomic(), lock_for_update() of both people
\* (NK, pk order, scoped to the user's people); fewer than two is a 404.
\* Without it: the lookup of both people, outside any transaction.
DStart ==
  /\ pcD = "idle"
  /\ DismissLocks => (DB = "pg" => (Q \cap mHeld = {} /\ ~(xFU /\ Third \in Q)))
  /\ DismissLocks => (DB = "sqlite" => (~MActive /\ ~XOpen))
  /\ IF Q \subseteq alive
       THEN /\ pcD' = "insert"
            /\ dHeld' = IF DismissLocks /\ DB = "pg" THEN Q ELSE {}
       ELSE /\ pcD' = "gone"
            /\ dHeld' = {}
  /\ UNCHANGED dism
  /\ DUnchanged

\* The insert (get_or_create of the pair) and the commit.  Without
\* DismissLocks it is an autocommit statement: its foreign key check waits
\* for a FU on either person (pg) or for the write lock (sqlite), and fails
\* on a person deleted since the lookup.
DInsert ==
  /\ pcD = "insert"
  /\ (~DismissLocks /\ DB = "pg") => ~((pcM \in {"move", "delete", "commit"} /\ Src \in Q) \/ (xFU /\ Third \in Q))
  /\ (~DismissLocks /\ DB = "sqlite") => (~MActive /\ ~XOpen)
  /\ IF Q \subseteq alive
       THEN /\ dism' = dism \cup {Q}
            /\ pcD' = "done"
       ELSE /\ pcD' = "err"
            /\ UNCHANGED dism
  /\ dHeld' = {}
  /\ DUnchanged

\* ---------------- delete_people of C ----------------
XUnchanged == UNCHANGED <<mAdd, mRemove, mPartners, mHeld, mTry, pcM,
                          mCommitted, D0, Q, dHeld, pcD>>

\* lock_for_delete() of C (FU): waits for every NK on it.
XLock ==
  /\ pcX = "idle"
  /\ Third \in alive
  /\ DB = "pg" => (Third \notin mHeld /\ Third \notin dHeld)
  /\ DB = "sqlite" => (~MActive /\ ~DOpen)
  /\ xFU' = (DB = "pg")
  /\ pcX' = "locked"
  /\ UNCHANGED <<dism, alive>>
  /\ XUnchanged

\* The collector deletes C's rows (waiting for a row the merge deleted and
\* has not committed), then C, and commits.
XCommit ==
  /\ pcX = "locked"
  /\ DB = "pg" => ~\E d \in mRemove : Third \in d
  /\ dism' = {d \in dism : Third \notin d}
  /\ alive' = alive \ {Third}
  /\ xFU' = FALSE
  /\ pcX' = "done"
  /\ XUnchanged

Next ==
  \/ MRead \/ MLock \/ MCheck \/ MLockDelete \/ MMove \/ MDelete \/ MCommit
  \/ MDeadlock \/ MCrash
  \/ DStart \/ DInsert
  \/ XLock \/ XCommit

Spec == Init /\ [][Next]_vars

\* ---------------- properties ----------------
TypeOK ==
  /\ dism \subseteq SUBSET People
  /\ alive \subseteq People
  /\ pcM \in {"idle", "lock", "check", "lockDelete", "move", "delete",
              "commit", "done", "crashed", "gone", "race", "err"}
  /\ pcD \in {"idle", "insert", "done", "gone", "err"}
  /\ pcX \in {"idle", "locked", "done"}
  /\ mTry \in 0..Attempts

\* A merged person resolves to the target.
Resolve(d) == {IF p = Src /\ mCommitted THEN Tgt ELSE p : p \in d}

\* Every row names two people that exist.
NoDanglingDismissal == \A d \in dism : d \subseteq alive
NoSelfPair == \A d \in dism : Cardinality(d) = 2

\* A dismissal made before, or one the request answered 204 for, holds for
\* the people it names now while both exist, unless a merge made them one.
Dismissed == D0 \cup (IF pcD = "done" THEN {Q} ELSE {})
DismissKept ==
  \A d \in Dismissed :
    (Cardinality(Resolve(d)) = 2 /\ Resolve(d) \subseteq alive) => Resolve(d) \in dism

\* Neither request fails on a person deleted under it (a 500).
NoForeignKeyError == pcD # "err"
NoMergeError == pcM # "err"
====
