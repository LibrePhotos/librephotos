---- MODULE PersonLocks ----
\* The lock order of people and faces on PostgreSQL (READ COMMITTED), from
\* apps/docs/docs/development/contribution/backend/people.md: Person rows
\* first, in pk order, then Face rows in pk order.
\*
\* One person A and one face F whose suggestion is A (an earlier training),
\* and up to three transactions:
\*   "T": a training page (apps/backend/api/faces/classify.py
\*        classify_face_page -> store_predictions) predicting A for F;
\*   "D": a person delete (apps/backend/api/models/person.py delete_people,
\*        from PersonViewSet.perform_destroy, delete_clustered_people and the
\*        end of merge_people): Django's collector sets the faces referencing
\*        A to NULL, deletes A's rejection rows, then deletes A;
\*   "L": a label sending F to unknown (apps/backend/api/faces/labels.py
\*        relabel_faces with person None), which records "not A" for F.
\*
\* Row lock modes: "KS" (FOR KEY SHARE, an FK check or an insert referencing
\* A), "NK" (FOR NO KEY UPDATE, lock_for_update), "FU" (FOR UPDATE,
\* lock_for_delete and the DELETE). FU conflicts with every mode, NK with NK
\* and FU, KS only with FU. A deleted A fails an FK check (IntegrityError).
\*
\* Constants (TRUE is the code since 1.8.0):
\*   TrainLocks: store_predictions locks the predicted people (NK), keeps only
\*               the ones still there, then locks the faces; FALSE is the code
\*               before it (bulk_update with the people read before the page).
\*   DeleteLocksFirst: delete_people locks the people FU before the collector
\*               runs; FALSE is a plain delete().
\*   LabelLocksPeople: relabel_faces locks the faces' people (NK) before the
\*               faces and rejects only the people it locked; FALSE locks the
\*               face first and inserts the rejection with only its FK check.
EXTENDS Naturals

CONSTANTS Txs, TrainLocks, DeleteLocksFirst, LabelLocksPeople

VARIABLES alive, ref, rej, pc, pLock, fHolder, seen, wRef, wRej
vars == <<alive, ref, rej, pc, pLock, fHolder, seen, wRef, wRej>>

Modes == {"none", "KS", "NK", "FU"}

Compatible(a, b) ==
  \/ a = "none" \/ b = "none"
  \/ (a = "KS" /\ b \in {"KS", "NK"})
  \/ (a = "NK" /\ b = "KS")

Stronger(a, b) ==
  IF a = "FU" \/ b = "FU" THEN "FU"
  ELSE IF a = "NK" \/ b = "NK" THEN "NK"
  ELSE IF a = "KS" \/ b = "KS" THEN "KS" ELSE "none"

CanP(t, mode) == \A u \in Txs \ {t} : Compatible(pLock[u], mode)
TakeP(t, mode) == pLock' = [pLock EXCEPT ![t] = Stronger(pLock[t], mode)]
CanF(t) == fHolder \in {"nobody", t}

Init ==
  /\ alive = TRUE
  /\ ref = TRUE
  /\ rej = FALSE
  /\ pc = [t \in Txs |-> "start"]
  /\ pLock = [t \in Txs |-> "none"]
  /\ fHolder = "nobody"
  /\ seen = TRUE
  /\ wRef = FALSE
  /\ wRej = FALSE

Release(t) ==
  /\ pLock' = [pLock EXCEPT ![t] = "none"]
  /\ fHolder' = IF fHolder = t THEN "nobody" ELSE fHolder

Fail(t) ==
  /\ pc' = [pc EXCEPT ![t] = "err"]
  /\ Release(t)

\* ---------------- training page ----------------
\* classifiers.predicted_persons(): in_bulk before the page, no lock.
TRead ==
  /\ pc["T"] = "start"
  /\ seen' = alive
  /\ pc' = [pc EXCEPT !["T"] = "lockP"]
  /\ UNCHANGED <<alive, ref, rej, pLock, fHolder, wRef, wRej>>

\* store_predictions: Person ... lock_for_update(); a person gone is left out.
TLockP ==
  /\ pc["T"] = "lockP"
  /\ IF TrainLocks
       THEN /\ CanP("T", "NK")
            /\ TakeP("T", "NK")
            /\ seen' = (seen /\ alive)
       ELSE UNCHANGED <<pLock, seen>>
  /\ pc' = [pc EXCEPT !["T"] = "lockF"]
  /\ UNCHANGED <<alive, ref, rej, fHolder, wRef, wRej>>

\* select_for_update(no_key=True) of the page's faces in pk order.
TLockF ==
  /\ pc["T"] = "lockF"
  /\ CanF("T")
  /\ fHolder' = "T"
  /\ pc' = [pc EXCEPT !["T"] = "write"]
  /\ UNCHANGED <<alive, ref, rej, pLock, seen, wRef, wRej>>

\* bulk_update: a prediction of A takes KS on A for the FK check.
TWrite ==
  /\ pc["T"] = "write"
  /\ IF seen
       THEN /\ CanP("T", "KS")
            /\ IF alive
                 THEN /\ TakeP("T", "KS")
                      /\ wRef' = TRUE
                      /\ pc' = [pc EXCEPT !["T"] = "commit"]
                      /\ UNCHANGED fHolder
                 ELSE /\ Fail("T")
                      /\ UNCHANGED wRef
       ELSE /\ wRef' = FALSE
            /\ pc' = [pc EXCEPT !["T"] = "commit"]
            /\ UNCHANGED <<pLock, fHolder>>
  /\ UNCHANGED <<alive, ref, rej, seen, wRej>>

TCommit ==
  /\ pc["T"] = "commit"
  /\ ref' = wRef
  /\ pc' = [pc EXCEPT !["T"] = "done"]
  /\ Release("T")
  /\ UNCHANGED <<alive, rej, seen, wRef, wRej>>

\* ---------------- person delete ----------------
DLockP ==
  /\ pc["D"] = "start"
  /\ DeleteLocksFirst => (CanP("D", "FU") /\ TakeP("D", "FU"))
  /\ ~DeleteLocksFirst => UNCHANGED pLock
  /\ pc' = [pc EXCEPT !["D"] = "null"]
  /\ UNCHANGED <<alive, ref, rej, fHolder, seen, wRef, wRej>>

\* The collector: UPDATE face SET ... = NULL WHERE ... = A (the face row lock),
\* and the fast delete of A's rejection rows; both see the latest commits.
DNull ==
  /\ pc["D"] = "null"
  /\ CanF("D")
  /\ fHolder' = "D"
  /\ ref' = FALSE
  /\ rej' = FALSE
  /\ pc' = [pc EXCEPT !["D"] = "delete"]
  /\ UNCHANGED <<alive, pLock, seen, wRef, wRej>>

DDelete ==
  /\ pc["D"] = "delete"
  /\ CanP("D", "FU")
  /\ TakeP("D", "FU")
  /\ alive' = FALSE
  /\ pc' = [pc EXCEPT !["D"] = "commit"]
  /\ UNCHANGED <<ref, rej, fHolder, seen, wRef, wRej>>

DCommit ==
  /\ pc["D"] = "commit"
  /\ pc' = [pc EXCEPT !["D"] = "done"]
  /\ Release("D")
  /\ UNCHANGED <<alive, ref, rej, seen, wRef, wRej>>

\* ---------------- label to unknown ----------------
LLockP ==
  /\ pc["L"] = "start"
  /\ IF LabelLocksPeople
       THEN /\ CanP("L", "NK")
            /\ TakeP("L", "NK")
       ELSE UNCHANGED pLock
  /\ pc' = [pc EXCEPT !["L"] = "lockF"]
  /\ UNCHANGED <<alive, ref, rej, fHolder, seen, wRef, wRej>>

LLockF ==
  /\ pc["L"] = "lockF"
  /\ CanF("L")
  /\ fHolder' = "L"
  /\ pc' = [pc EXCEPT !["L"] = "reject"]
  /\ UNCHANGED <<alive, ref, rej, pLock, seen, wRef, wRej>>

\* record_rejections(among=locked): with the lock, only a person still there.
LReject ==
  /\ pc["L"] = "reject"
  /\ IF LabelLocksPeople /\ ~alive
       THEN /\ wRej' = FALSE
            /\ pc' = [pc EXCEPT !["L"] = "commit"]
            /\ UNCHANGED <<pLock, fHolder>>
       ELSE /\ CanP("L", "KS")
            /\ IF alive
                 THEN /\ TakeP("L", "KS")
                      /\ wRej' = TRUE
                      /\ pc' = [pc EXCEPT !["L"] = "commit"]
                      /\ UNCHANGED fHolder
                 ELSE /\ Fail("L")
                      /\ UNCHANGED wRej
  /\ UNCHANGED <<alive, ref, rej, seen, wRef>>

LCommit ==
  /\ pc["L"] = "commit"
  /\ rej' = (rej \/ wRej)
  /\ ref' = FALSE
  /\ pc' = [pc EXCEPT !["L"] = "done"]
  /\ Release("L")
  /\ UNCHANGED <<alive, seen, wRef, wRej>>

Finished == \A t \in Txs : pc[t] \in {"done", "err"}

Next ==
  \/ ("T" \in Txs /\ (TRead \/ TLockP \/ TLockF \/ TWrite \/ TCommit))
  \/ ("D" \in Txs /\ (DLockP \/ DNull \/ DDelete \/ DCommit))
  \/ ("L" \in Txs /\ (LLockP \/ LLockF \/ LReject \/ LCommit))
  \/ (Finished /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ alive \in BOOLEAN /\ ref \in BOOLEAN /\ rej \in BOOLEAN
  /\ pLock \in [Txs -> Modes]
  /\ fHolder \in Txs \cup {"nobody"}

\* No transaction fails on a person deleted under it.
NoForeignKeyError == \A t \in Txs : pc[t] # "err"

\* Nothing committed references a deleted person.
NoDanglingReference == ~alive => (~ref /\ ~rej)
====
