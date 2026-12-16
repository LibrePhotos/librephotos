---- MODULE PersonLocks ----
\* The lock order of people and faces on PostgreSQL (READ COMMITTED), from
\* apps/docs/docs/development/contribution/backend/people.md: Person rows
\* first, in pk order, then Face rows in pk order.
\*
\* One person A and two faces: the suggested face (SuggestedFace) is
\* suggested as A (classification or cluster person, an earlier training) and
\* is in a cluster person U's suggestions; the other is labelled A (person) and
\* is in one of the user's clusters. Up to three transactions:
\*   "T": a training page (apps/backend/api/faces/classify.py
\*        classify_face_page -> store_predictions) of TrainPage faces (face 1,
\*        or faces 1 and 2), predicting TrainTarget for each ("A", or "Z",
\*        another person);
\*   "D": a person delete (apps/backend/api/faces/people.py delete_people,
\*        from PersonViewSet.perform_destroy and delete_clustered_people):
\*        Django's collector sets the faces referencing A to NULL (the person
\*        column first, so face 2 before face 1), deletes A's rejection rows,
\*        then deletes A;
\*   "L": a label sending face 1 to unknown (apps/backend/api/faces/labels.py
\*        relabel_faces with person None), which records "not A" for it;
\*   "M": a merge of A into another person (apps/backend/api/faces/merge.py
\*        merge_people): relabel_faces moves the labelled face, then the
\*        suggestion UPDATE moves the suggested face, then A is deleted;
\*   "C": a cluster rebuild (apps/backend/api/faces/classify.py
\*        create_all_clusters): delete_clustered_people deletes U (its
\*        collector sets the suggested face's cluster_person to NULL), then
\*        delete_clusters (the collector sets the labelled face's cluster to
\*        NULL), then write_clusters, which reads the planned face (face 3,
\*        clustered by the plan but no longer recognised, say on a photo hidden
\*        since) and files it under U when it has no person;
\*   "P": a label of the planned face as another person, Z
\*        (relabel_faces), which also clears its cluster suggestion.
\*
\* Row lock modes: "KS" (FOR KEY SHARE, an FK check or an insert referencing
\* A), "NK" (FOR NO KEY UPDATE, lock_for_update), "FU" (FOR UPDATE,
\* lock_for_delete and the DELETE). FU conflicts with every mode, NK with NK
\* and FU, KS only with FU. A deleted A fails an FK check (IntegrityError).
\* A face row lock (FOR NO KEY UPDATE or an UPDATE) is exclusive here.
\*
\* Constants (TRUE is the code since 1.8.0):
\*   TrainLocks: store_predictions locks the predicted people (NK), keeps only
\*               the ones still there, then locks the faces in pk order; FALSE
\*               is the code before it (bulk_update with the people read before
\*               the page).
\*   DeleteLocksFirst: delete_people locks the people FU, then every face
\*               referencing them in pk order (lock_faces_of), before the
\*               collector runs; FALSE is a plain delete().
\*   LabelLocksPeople: relabel_faces locks the faces' people (NK) before the
\*               faces and rejects only the people it locked; FALSE locks the
\*               face first and inserts the rejection with only its FK check.
\*   MergeLocksFaces: merge_people locks every face referencing the source in
\*               pk order (lock_faces_of) before any UPDATE; FALSE is the first
\*               version of the 1.8.0 fix, where relabel_faces locked only the
\*               labelled faces and the suggestion UPDATE took the suggested
\*               face later.
\*   ClusterLocksFaces: lock_rebuilt_rows locks U (FOR UPDATE), then every face
\*               in the user's clusters, recognised, or referencing U, in pk
\*               order, before delete_clustered_people; FALSE is the code
\*               before it, which took the suggested face in
\*               delete_clustered_people and the labelled face in
\*               delete_clusters.
\*   ClusterLocksPlanned: lock_rebuilt_rows also locks every face ID of the
\*               plan; FALSE is the code before it, where write_clusters read
\*               the planned face without a lock and wrote it by its ID later.
EXTENDS Naturals, FiniteSets

CONSTANTS Txs, TrainLocks, DeleteLocksFirst, LabelLocksPeople, MergeLocksFaces,
          TrainTarget, TrainPage, ClusterLocksFaces, SuggestedFace,
          ClusterLocksPlanned

Faces == {1, 2, 3}
Planned == 3
Suggested == SuggestedFace
Labelled == 3 - SuggestedFace
Refs0 == {<<Suggested, "cluster">>, <<Labelled, "person">>}

VARIABLES alive, refs, rej, pc, pLock, fHolder, seen, wRej,
          plannedPerson, plannedSuggested, cRead
vars == <<alive, refs, rej, pc, pLock, fHolder, seen, wRej,
          plannedPerson, plannedSuggested, cRead>>
planned == <<plannedPerson, plannedSuggested, cRead>>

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
CanF(t, f) == fHolder[f] \in {"nobody", t}
TakeF(t, f) == fHolder' = [fHolder EXCEPT ![f] = t]

Init ==
  /\ alive = TRUE
  /\ refs = Refs0
  /\ rej = FALSE
  /\ pc = [t \in Txs |-> "start"]
  /\ pLock = [t \in Txs |-> "none"]
  /\ fHolder = [f \in Faces |-> "nobody"]
  /\ seen = TRUE
  /\ wRej = FALSE
  /\ plannedPerson = "none"
  /\ plannedSuggested = FALSE
  /\ cRead = "none"

Release(t) ==
  /\ pLock' = [pLock EXCEPT ![t] = "none"]
  /\ fHolder' = [f \in Faces |-> IF fHolder[f] = t THEN "nobody" ELSE fHolder[f]]

Fail(t) ==
  /\ pc' = [pc EXCEPT ![t] = "err"]
  /\ Release(t)

Go(t, from, to) == pc[t] = from /\ pc' = [pc EXCEPT ![t] = to]

LockFace(t, f, from, to) ==
  /\ Go(t, from, to)
  /\ CanF(t, f)
  /\ TakeF(t, f)
  /\ UNCHANGED <<planned, alive, refs, rej, pLock, seen, wRej>>

\* ---------------- training page ----------------
\* classifiers.predicted_persons(): in_bulk before the page, no lock.
TRead ==
  /\ Go("T", "start", "lockP")
  /\ seen' = (TrainTarget = "A" /\ alive)
  /\ UNCHANGED <<planned, alive, refs, rej, pLock, fHolder, wRej>>

\* store_predictions: Person ... lock_for_update(); a person gone is left out.
TLockP ==
  /\ Go("T", "lockP", "lockF1")
  /\ IF TrainLocks /\ seen
       THEN /\ CanP("T", "NK")
            /\ TakeP("T", "NK")
            /\ seen' = alive
       ELSE UNCHANGED <<planned, pLock, seen>>
  /\ UNCHANGED <<planned, alive, refs, rej, fHolder, wRej>>

TLockF1 == LockFace("T", 1, "lockF1", IF TrainPage = 2 THEN "lockF2" ELSE "write")
TLockF2 == LockFace("T", 2, "lockF2", "write")

\* bulk_update: a prediction of A takes KS on A for the FK check; the
\* prediction replaces the faces' cluster suggestion.
TWrite ==
  /\ pc["T"] = "write"
  /\ IF seen
       THEN /\ CanP("T", "KS")
            /\ IF alive
                 THEN /\ TakeP("T", "KS")
                      /\ pc' = [pc EXCEPT !["T"] = "commit"]
                      /\ UNCHANGED fHolder
                 ELSE Fail("T")
       ELSE /\ pc' = [pc EXCEPT !["T"] = "commit"]
            /\ UNCHANGED <<planned, pLock, fHolder>>
  /\ UNCHANGED <<planned, alive, refs, rej, seen, wRej>>

TCommit ==
  /\ Go("T", "commit", "done")
  /\ LET page == {<<f, "cluster">> : f \in 1..TrainPage}
     IN refs' = IF seen THEN refs \cup page ELSE refs \ page
  /\ Release("T")
  /\ UNCHANGED <<planned, alive, rej, seen, wRej>>

\* ---------------- person delete ----------------
DFirst == IF DeleteLocksFirst THEN 1 ELSE Labelled
DSecond == IF DeleteLocksFirst THEN 2 ELSE Suggested

DLockP ==
  /\ Go("D", "start", "nullA")
  /\ IF DeleteLocksFirst THEN CanP("D", "FU") /\ TakeP("D", "FU")
     ELSE UNCHANGED pLock
  /\ UNCHANGED <<planned, alive, refs, rej, fHolder, seen, wRej>>

DNullA == LockFace("D", DFirst, "nullA", "nullB")

\* The rest of the collector: the faces set to NULL and the fast delete of A's
\* rejection rows; both see the latest commits.
DNullB ==
  /\ Go("D", "nullB", "delete")
  /\ CanF("D", DSecond)
  /\ TakeF("D", DSecond)
  /\ refs' = {}
  /\ rej' = FALSE
  /\ UNCHANGED <<planned, alive, pLock, seen, wRej>>

DDelete ==
  /\ Go("D", "delete", "commit")
  /\ CanP("D", "FU")
  /\ TakeP("D", "FU")
  /\ alive' = FALSE
  /\ UNCHANGED <<planned, refs, rej, fHolder, seen, wRej>>

DCommit ==
  /\ Go("D", "commit", "done")
  /\ Release("D")
  /\ UNCHANGED <<planned, alive, refs, rej, seen, wRej>>

\* ---------------- label to unknown ----------------
LLockP ==
  /\ Go("L", "start", "lockF")
  /\ IF LabelLocksPeople THEN CanP("L", "NK") /\ TakeP("L", "NK")
     ELSE UNCHANGED pLock
  /\ UNCHANGED <<planned, alive, refs, rej, fHolder, seen, wRej>>

LLockF == LockFace("L", Suggested, "lockF", "reject")

\* record_rejections(among=locked): with the lock, only a person still there.
LReject ==
  /\ pc["L"] = "reject"
  /\ IF LabelLocksPeople /\ ~alive
       THEN /\ wRej' = FALSE
            /\ pc' = [pc EXCEPT !["L"] = "commit"]
            /\ UNCHANGED <<planned, pLock, fHolder>>
       ELSE /\ CanP("L", "KS")
            /\ IF alive
                 THEN /\ TakeP("L", "KS")
                      /\ wRej' = TRUE
                      /\ pc' = [pc EXCEPT !["L"] = "commit"]
                      /\ UNCHANGED fHolder
                 ELSE /\ Fail("L")
                      /\ UNCHANGED wRej
  /\ UNCHANGED <<planned, alive, refs, rej, seen>>

LCommit ==
  /\ Go("L", "commit", "done")
  /\ rej' = (rej \/ wRej)
  /\ refs' = {r \in refs : r[1] # Suggested}
  /\ Release("L")
  /\ UNCHANGED <<planned, alive, seen, wRej>>

\* ---------------- merge of A ----------------
MLockP ==
  /\ Go("M", "start", IF MergeLocksFaces THEN "lockF1" ELSE "relabel")
  /\ CanP("M", "NK")
  /\ TakeP("M", "NK")
  /\ UNCHANGED <<planned, alive, refs, rej, fHolder, seen, wRej>>

\* lock_faces_of([source]): every face referencing A, in pk order.
MLockF1 == LockFace("M", 1, "lockF1", "lockF2")
MLockF2 == LockFace("M", 2, "lockF2", "relabel")

\* relabel_faces of the faces labelled A (face 2), then the suggestion
\* UPDATE of the faces suggested as A (face 1).
MoveFace(f, from, to) ==
  /\ Go("M", from, to)
  /\ CanF("M", f)
  /\ TakeF("M", f)
  /\ refs' = {r \in refs : r[1] # f}
  /\ UNCHANGED <<planned, alive, rej, pLock, seen, wRej>>

MRelabel == MoveFace(Labelled, "relabel", "suggest")
MSuggest == MoveFace(Suggested, "suggest", "upgrade")

\* lock_for_delete of A, then source.delete().
MUpgrade ==
  /\ Go("M", "upgrade", "commit")
  /\ CanP("M", "FU")
  /\ TakeP("M", "FU")
  /\ alive' = FALSE
  /\ rej' = FALSE
  /\ UNCHANGED <<planned, refs, fHolder, seen, wRej>>

MCommit ==
  /\ Go("M", "commit", "done")
  /\ Release("M")
  /\ UNCHANGED <<planned, alive, refs, rej, seen, wRej>>

\* ---------------- cluster rebuild ----------------
\* lock_rebuilt_rows: U FOR UPDATE (unlabel and store_predictions also lock U,
\* in the same person-before-face order, which is safe), then the faces.
CLockF1 == LockFace("C", 1, "start", "lockF2")
CLockF2 == LockFace("C", 2, "lockF2",
                   IF ClusterLocksPlanned THEN "lockF3" ELSE "deletePeople")
CLockF3 == LockFace("C", Planned, "lockF3", "deletePeople")
CStart == IF ClusterLocksFaces THEN CLockF1 ELSE
            /\ Go("C", "start", "deletePeople")
            /\ UNCHANGED <<planned, alive, refs, rej, pLock, fHolder, seen, wRej>>

\* delete_clustered_people: the collector sets the suggested face's
\* cluster_person (U) to NULL; delete_clusters: the labelled face's cluster.
CDeletePeople == LockFace("C", Suggested, "deletePeople", "deleteClusters")
CDeleteClusters == LockFace("C", Labelled, "deleteClusters", "readPlanned")

\* write_clusters: faces_to_file reads the planned face's person, then
\* _file_faces UPDATEs it by ID.
CReadPlanned ==
  /\ Go("C", "readPlanned", "filePlanned")
  /\ cRead' = plannedPerson
  /\ UNCHANGED <<alive, refs, rej, pLock, fHolder, seen, wRej,
                 plannedPerson, plannedSuggested>>
CFilePlanned == LockFace("C", Planned, "filePlanned", "commit")

CCommit ==
  /\ Go("C", "commit", "done")
  /\ plannedSuggested' = (plannedSuggested \/ cRead = "none")
  /\ Release("C")
  /\ UNCHANGED <<alive, refs, rej, seen, wRej, plannedPerson, cRead>>

\* ---------------- label of the planned face ----------------
PLockF == LockFace("P", Planned, "start", "commit")

PCommit ==
  /\ Go("P", "commit", "done")
  /\ plannedPerson' = "Z"
  /\ plannedSuggested' = FALSE
  /\ Release("P")
  /\ UNCHANGED <<alive, refs, rej, seen, wRej, cRead>>

Finished == \A t \in Txs : pc[t] \in {"done", "err"}

Next ==
  \/ ("T" \in Txs /\ (TRead \/ TLockP \/ TLockF1 \/ TLockF2 \/ TWrite \/ TCommit))
  \/ ("D" \in Txs /\ (DLockP \/ DNullA \/ DNullB \/ DDelete \/ DCommit))
  \/ ("L" \in Txs /\ (LLockP \/ LLockF \/ LReject \/ LCommit))
  \/ ("M" \in Txs /\ (MLockP \/ MLockF1 \/ MLockF2 \/ MRelabel \/ MSuggest
                      \/ MUpgrade \/ MCommit))
  \/ ("C" \in Txs /\ (CStart \/ CLockF2 \/ CLockF3 \/ CDeletePeople
                      \/ CDeleteClusters \/ CReadPlanned \/ CFilePlanned
                      \/ CCommit))
  \/ ("P" \in Txs /\ (PLockF \/ PCommit))
  \/ (Finished /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ alive \in BOOLEAN /\ rej \in BOOLEAN
  /\ refs \subseteq (Faces \X {"person", "cluster"})
  /\ pLock \in [Txs -> Modes]
  /\ fHolder \in [Faces -> Txs \cup {"nobody"}]
  /\ plannedPerson \in {"none", "Z"} /\ plannedSuggested \in BOOLEAN

\* No transaction fails on a person deleted under it.
NoForeignKeyError == \A t \in Txs : pc[t] # "err"

\* Nothing committed references a deleted person.
NoDanglingReference == ~alive => (refs = {} /\ ~rej)

\* A labelled face carries no cluster suggestion.
NoSuggestionOnLabelled == plannedPerson = "Z" => ~plannedSuggested
====
