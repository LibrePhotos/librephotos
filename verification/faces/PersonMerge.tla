---- MODULE PersonMerge ----
\* A person merge (api/faces/merge.py merge_people, one transaction.atomic)
\* racing a face label from another tab (api/views/faces.py
\* SetFacePersonLabel -> api/faces/labels.py relabel_faces, autocommit: the
\* project has no ATOMIC_REQUESTS).
\*
\* Merge S into T.  Faces f1, f2 start labelled S, f3 starts unknown.
\* The label request labels face X as person P (any face, any person),
\* chosen in Init.
\*
\* DB = "pg":     READ COMMITTED; a statement sees committed rows plus its
\*                own transaction's writes; row locks (UPDATE takes
\*                FOR NO KEY UPDATE, DELETE takes FOR UPDATE, an FK check of
\*                an autocommit statement takes FOR KEY SHARE on the parent,
\*                which only conflicts with the DELETE lock).
\* DB = "sqlite": BEGIN IMMEDIATE (settings/_sqlite.py transaction_mode):
\*                the merge holds the one write lock from begin to commit;
\*                readers see the last committed snapshot and never block.
\* Fix = TRUE is the code since 1.8.0 (the lock order of
\* apps/docs/docs/development/contribution/backend/people.md: Person rows in
\* pk order, then Face rows in pk order); Fix = FALSE is the code before it.
EXTENDS Naturals, FiniteSets, Sequences

CONSTANTS DB, Fix

Faces  == {"f1", "f2", "f3"}
People == {"S", "T", "Z"}
None   == "none"
NoW    == "now"          \* "no pending write" (a face)
NoC    == 99             \* "no pending write" (a count)
Init0  == [f \in Faces |-> IF f = "f3" THEN None ELSE "S"]

VARIABLES
  person,     \* committed Face.person
  count,      \* committed Person.face_count
  alive,      \* committed set of existing people
  mPerson,    \* merge's uncommitted Face.person writes
  mCount,     \* merge's uncommitted face_count writes
  mDel,       \* merge has deleted S (uncommitted)
  mUpdLock,   \* person rows the merge holds an UPDATE lock on (pg)
  mFaceLock,  \* face rows the merge holds an UPDATE lock on (pg)
  mLoaded,    \* faces relabel_faces loaded (person = S)
  mRead,      \* the count the merge read, per person
  pcM,
  X, P,       \* what the label request labels, and as whom
  lOld,       \* the person X had when the label request loaded it
  lTodo,      \* people the label request still recounts (_refresh_people)
  lRead,      \* count it read
  pcL,
  mCommitted

vars == <<person, count, alive, mPerson, mCount, mDel, mUpdLock, mFaceLock,
          mLoaded, mRead, pcM, X, P, lOld, lTodo, lRead, pcL, mCommitted>>

Cnt(pmap, p) == Cardinality({f \in Faces : pmap[f] = p})

\* What a merge statement sees: committed plus its own writes.
MView == [f \in Faces |-> IF mPerson[f] # NoW THEN mPerson[f] ELSE person[f]]

MActive == pcM \notin {"idle", "done", "crashed"}
\* SQLite: an autocommit write needs the write lock, held by an open merge.
WriteFree == DB = "sqlite" => ~MActive

Init ==
  /\ person = Init0
  /\ count = [p \in People |-> Cnt(Init0, p)]
  /\ alive = People
  /\ mPerson = [f \in Faces |-> NoW]
  /\ mCount = [p \in People |-> NoC]
  /\ mDel = FALSE
  /\ mUpdLock = {}
  /\ mFaceLock = {}
  /\ mLoaded = {}
  /\ mRead = [p \in People |-> 0]
  /\ pcM = "idle"
  /\ X \in Faces
  /\ P \in People
  /\ lOld = None
  /\ lTodo = <<>>
  /\ lRead = 0
  /\ pcL = "idle"
  /\ mCommitted = FALSE

\* ---------------- merge_people (one transaction) ----------------
MUnchangedL == UNCHANGED <<X, P, lOld, lTodo, lRead, pcL>>

\* transaction.atomic() entered; SQLite BEGIN IMMEDIATE waits for no writer
\* (autocommit writes are single steps, so the lock is free here).
\* Fix: Person.objects.filter(pk__in=[source, target]).lock_for_update()
\* first (FOR NO KEY UPDATE in pk order), held to the commit.
MBegin ==
  /\ pcM = "idle"
  /\ pcM' = "load"
  /\ mUpdLock' = IF Fix THEN {"S", "T"} ELSE {}
  /\ UNCHANGED <<person, count, alive, mPerson, mCount, mDel,
                 mFaceLock, mLoaded, mRead, mCommitted>>
  /\ MUnchangedL

\* relabel_faces: loaded = list(faces.owned_by(user).filter(person=source))
MLoad ==
  /\ pcM = "load"
  /\ mLoaded' = {f \in Faces : MView[f] = "S"}
  /\ pcM' = "update"
  /\ UNCHANGED <<person, count, alive, mPerson, mCount, mDel, mUpdLock,
                 mFaceLock, mRead, mCommitted>>
  /\ MUnchangedL

\* Face.objects.bulk_update(loaded, ["person", ...]): by pk, unconditional.
\* Fix: relabel_faces locks the faces of the source (select_for_update in pk
\* order, so pg re-checks person = source on the latest committed row) and
\* updates the ones it locked.
MUpdate ==
  /\ pcM = "update"
  /\ LET moved == IF Fix THEN {f \in mLoaded : MView[f] = "S"} ELSE mLoaded
     IN /\ mPerson' = [f \in Faces |-> IF f \in moved THEN "T" ELSE mPerson[f]]
        /\ mFaceLock' = mFaceLock \cup moved
  /\ pcM' = IF Fix THEN "delete" ELSE "countS"
  /\ UNCHANGED <<person, count, alive, mCount, mDel, mUpdLock, mLoaded,
                 mRead, mCommitted>>
  /\ MUnchangedL

\* Without Fix, relabel_faces refreshes both people here: COUNT then save().
\* With Fix the merge counts T once, at its end (MRecountT).
MCount(p, next) ==
  /\ mRead' = [mRead EXCEPT ![p] = Cnt(MView, p)]
  /\ pcM' = next
  /\ UNCHANGED <<person, count, alive, mPerson, mCount, mDel, mUpdLock,
                 mFaceLock, mLoaded, mCommitted>>
  /\ MUnchangedL

MSave(p, next) ==
  /\ mCount' = [mCount EXCEPT ![p] = mRead[p]]
  /\ mUpdLock' = mUpdLock \cup {p}
  /\ pcM' = next
  /\ UNCHANGED <<person, count, alive, mPerson, mDel, mFaceLock, mLoaded,
                 mRead, mCommitted>>
  /\ MUnchangedL

MCountS == pcM = "countS" /\ MCount("S", "saveS")
MSaveS  == pcM = "saveS"  /\ MSave("S", "countT")
MCountT == pcM = "countT" /\ MCount("T", "saveT")
MSaveT  == pcM = "saveT"  /\ MSave("T", "delete")

\* source.delete(): Django's collector runs the SET_NULL UPDATE on the faces
\* it sees with person = S, then deletes the row (FOR UPDATE lock).
\* Fix: the source lock becomes FOR UPDATE (lock_for_delete), which waits
\* for every statement still referencing it, and a second relabel_faces moves
\* the faces that got the source meanwhile to T before the delete.
MDelete ==
  /\ pcM = "delete"
  /\ LET v == MView
         tgt == IF Fix THEN "T" ELSE None
     IN /\ mPerson' = [f \in Faces |-> IF v[f] = "S" THEN tgt ELSE mPerson[f]]
        /\ mFaceLock' = mFaceLock \cup {f \in Faces : v[f] = "S"}
  /\ mDel' = TRUE
  /\ pcM' = IF Fix THEN "recountT" ELSE "commit"
  /\ UNCHANGED <<person, count, alive, mCount, mUpdLock, mLoaded, mRead,
                 mCommitted>>
  /\ MUnchangedL

MReleaseAll ==
  /\ mPerson' = [f \in Faces |-> NoW]
  /\ mCount' = [p \in People |-> NoC]
  /\ mDel' = FALSE
  /\ mUpdLock' = {}
  /\ mFaceLock' = {}

MCommit ==
  /\ pcM = "commit"
  /\ person' = MView
  /\ count' = [p \in People |-> IF mCount[p] # NoC THEN mCount[p] ELSE count[p]]
  /\ alive' = alive \ {"S"}
  /\ MReleaseAll
  /\ mCommitted' = TRUE
  /\ pcM' = "done"
  /\ UNCHANGED <<mLoaded, mRead>>
  /\ MUnchangedL

\* Fix: recount_people counts and saves T once, after both relabel_faces,
\* inside the transaction and under the T lock held since MBegin.
MRecountT ==
  /\ pcM = "recountT"
  /\ mCount' = [mCount EXCEPT !["T"] = Cnt(MView, "T")]
  /\ pcM' = "commit"
  /\ UNCHANGED <<person, count, alive, mPerson, mDel, mUpdLock, mFaceLock,
                 mLoaded, mRead, mCommitted>>
  /\ MUnchangedL

\* The web process is killed (or the request errors) inside the transaction:
\* the connection drops and everything rolls back.
MCrash ==
  /\ MActive
  /\ MReleaseAll
  /\ pcM' = "crashed"
  /\ UNCHANGED <<person, count, alive, mLoaded, mRead, mCommitted>>
  /\ MUnchangedL

\* ---------------- SetFacePersonLabel (autocommit) ----------------
LUnchangedM == UNCHANGED <<mPerson, mCount, mDel, mUpdLock, mFaceLock,
                           mLoaded, mRead, pcM, mCommitted>>

\* get_or_create_person(P) found P (a person that is gone would be a new
\* person of that name, which is not this race), then relabel_faces loads
\* the face: previous person = lOld.
LLoad ==
  /\ pcL = "idle"
  /\ P \in alive
  /\ lOld' = person[X]
  /\ pcL' = "update"
  /\ UNCHANGED <<person, count, alive, X, P, lTodo, lRead>>
  /\ LUnchangedM

\* Fix: one transaction locks P (lock_for_update; a person gone meanwhile is
\* a PersonGoneError, after which the view names a new person), then X
\* (select_for_update), then updates it, so the previous person is the one
\* overwritten and P waits for a merge holding it.
\* Face.objects.bulk_update([X], ["person", ...]): blocks on the merge's row
\* lock of X (pg) or on the merge's write lock (sqlite); the FK check on P
\* blocks on the merge's delete lock and fails once P is deleted.
LUpdate ==
  /\ pcL = "update"
  /\ WriteFree
  /\ DB = "pg" => X \notin mFaceLock
  /\ DB = "pg" => ~(mDel /\ P = "S")
  /\ (Fix /\ DB = "pg") => P \notin mUpdLock
  /\ LET prev == IF Fix THEN person[X] ELSE lOld
     IN IF P \in alive
          THEN /\ person' = [person EXCEPT ![X] = P]
               /\ lTodo' = SelectSeq(<<prev, P>>, LAMBDA q : q # None)
               /\ pcL' = IF Fix THEN "recount" ELSE "count"
          ELSE /\ pcL' = "errU"          \* IntegrityError, a 500
               /\ UNCHANGED <<person, lTodo>>
  /\ UNCHANGED <<count, alive, X, P, lOld, lRead>>
  /\ LUnchangedM

\* _refresh_people: the count and the save of each person.
\* Person.objects.filter(id__in=...) skips a person deleted meanwhile.
LCount ==
  /\ pcL = "count"
  /\ IF Head(lTodo) \in alive
       THEN /\ lRead' = Cnt(person, Head(lTodo))
            /\ pcL' = "save"
            /\ lTodo' = lTodo
       ELSE /\ lRead' = lRead
            /\ lTodo' = Tail(lTodo)
            /\ pcL' = IF Tail(lTodo) = <<>> THEN "done" ELSE "count"
  /\ UNCHANGED <<person, count, alive, X, P, lOld>>
  /\ LUnchangedM

\* self.save(update_fields=["face_count", ...]); a person deleted since makes
\* the save fail ("did not affect any rows").
LSave ==
  /\ pcL = "save"
  /\ WriteFree
  /\ DB = "pg" => Head(lTodo) \notin mUpdLock
  /\ DB = "pg" => ~(mDel /\ Head(lTodo) = "S")
  /\ IF Head(lTodo) \in alive
       THEN /\ count' = [count EXCEPT ![Head(lTodo)] = lRead]
            /\ lTodo' = Tail(lTodo)
            /\ pcL' = IF Tail(lTodo) = <<>> THEN "done" ELSE "count"
       ELSE /\ pcL' = "err"
            /\ UNCHANGED <<count, lTodo>>
  /\ UNCHANGED <<person, alive, X, P, lOld, lRead>>
  /\ LUnchangedM

\* Fix: _refresh_people after the commit: per person, lock_for_update, then
\* count and save in one transaction, so it waits for a merge holding the
\* person and counts what it committed.
LRecount ==
  /\ pcL = "recount"
  /\ WriteFree
  /\ DB = "pg" => Head(lTodo) \notin mUpdLock
  /\ DB = "pg" => ~(mDel /\ Head(lTodo) = "S")
  /\ count' = IF Head(lTodo) \in alive
                THEN [count EXCEPT ![Head(lTodo)] = Cnt(person, Head(lTodo))]
                ELSE count
  /\ lTodo' = Tail(lTodo)
  /\ pcL' = IF Tail(lTodo) = <<>> THEN "done" ELSE "recount"
  /\ UNCHANGED <<person, alive, X, P, lOld, lRead>>
  /\ LUnchangedM

\* The label request's process is killed between two autocommit statements.
LCrash ==
  /\ pcL \in {"count", "save", "recount"}
  /\ pcL' = "crashed"
  /\ UNCHANGED <<person, count, alive, X, P, lOld, lTodo, lRead>>
  /\ LUnchangedM

Next ==
  \/ MBegin \/ MLoad \/ MUpdate \/ MCountS \/ MSaveS \/ MCountT \/ MSaveT
  \/ MDelete \/ MCommit \/ MRecountT \/ MCrash
  \/ LLoad \/ LUpdate \/ LCount \/ LSave \/ LRecount \/ LCrash

Spec == Init /\ [][Next]_vars

\* ---------------- properties ----------------
TypeOK ==
  /\ person \in [Faces -> People \cup {None}]
  /\ pcM \in {"idle", "load", "update", "countS", "saveS", "countT", "saveT",
              "delete", "commit", "recountT", "done", "crashed"}
  /\ pcL \in {"idle", "update", "count", "save", "recount", "done", "err",
              "errU", "crashed"}

Quiet == pcM \in {"done", "crashed", "idle"} /\ pcL \in {"done", "err", "errU", "idle"}
LWrote == pcL \in {"count", "save", "recount", "done", "err", "crashed"}

\* Merged person ids resolve to the target.
Resolve(p) == IF p = "S" /\ mCommitted THEN "T" ELSE p

\* Every person's face_count matches its faces once nobody is writing.
CountsRight ==
  Quiet => \A p \in alive : count[p] = Cnt(person, p)

\* A label the request reported as saved holds (a merge moves it along).
LabelKept ==
  (Quiet /\ pcL = "done") => person[X] = Resolve(P)

\* A committed merge leaves every face of S that nobody relabelled on T.
NoFaceLost ==
  (Quiet /\ mCommitted) =>
    \A f \in Faces : (Init0[f] = "S" /\ ~(f = X /\ LWrote)) => person[f] = "T"

\* The same, only when the label request answered 200.
CountsRightWhenOk == (Quiet /\ pcL \in {"done", "idle"}) => \A p \in alive : count[p] = Cnt(person, p)
====
