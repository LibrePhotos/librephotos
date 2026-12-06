---- MODULE FaceLockOrder ----
\* The lock order of the transactions that change a photo's faces on PostgreSQL
\* (READ COMMITTED), from apps/docs/docs/development/contribution/backend/people.md:
\* the Photo row, then Person rows in pk order, then Face rows in pk order.
\*
\* One photo with two faces. Face 2 is labelled A; A and B are people, and the
\* cover of A is another photo of hers. Each
\* transaction is a list of rows it locks one after the other, and steps that
\* read or write once it has them:
\*   "R": a replaced file's re-key (apps/backend/api/directory_watcher/
\*        file_handlers.py _discard_faces): the Photo FOR UPDATE, the people on
\*        it and its faces (apps/backend/api/faces/people.py
\*        lock_people_and_faces), then it deletes the faces and recounts them;
\*   "D": a clean-up of one photo's faces (people.py change_faces_of, for
\*        Deduplicate Faces and the turned-face repair): the same with the Photo
\*        FOR NO KEY UPDATE, deleting face 2;
\*   "L1", "L2": a label of face 1 (2) as B (apps/backend/api/faces/labels.py
\*        relabel_faces);
\*   "T": a training page with both faces, suggesting A and B
\*        (apps/backend/api/faces/classify.py store_predictions);
\*   "S": a scan storing its faces, both named A by the file
\*        (apps/backend/api/faces/photo_faces.py _save_scan);
\*   "M": B merged into A (apps/backend/api/faces/merge.py merge_people);
\*   "K": the re-key of the photo that is A's cover, like "R";
\*   "P": a finished thumbnail (apps/backend/api/thumbnails/render.py, the
\*        publish) moving the boxes;
\*   "C": a default cover of A, who has none yet (apps/backend/api/models/
\*        person.py recount_people -> _choose_cover) in a transaction holding
\*        A, from the photo, her only one;
\*   "U": a cover the user picks (apps/backend/api/serializers/person.py
\*        PersonSerializer.update).
\*
\* Row lock modes as in PersonLocks.tla. A foreign key of a row is checked when
\* it changes (FOR KEY SHARE on the row it names), and again at every later
\* update of a row that the same transaction has written already, whether the
\* key changes or not (PostgreSQL's RI_FKey_fk_upd_check_required).
\*
\* Constants (TRUE is the code since 1.8.0):
\*   RekeyPeopleFirst: FALSE is the code before it: the re-key deleted the
\*               faces, then took the people to recount them.
\*   GivesBack:  when a label committed between reading the people and getting
\*               the faces, the locks are given back (a savepoint rolled back)
\*               and taken again; FALSE takes the missing person on top.
\*   CoverSkips: a default cover skips a photo somebody has locked; FALSE is
\*               the code before it, whose foreign-key check waits for it.
\*   ChosenPhotoFirst: a picked cover locks its photo before the person; FALSE
\*               is the code before it.
\*   WritesOnce: a scan and a merge write each person in one UPDATE, the count
\*               and the cover together; FALSE is the code before it: one per
\*               face, or one per half of the merge, and the second one checks
\*               the cover photo again. A face that suggested B twice was
\*               written twice too, which checked its photo again.
\*   CoverLater: when every photo a cover could come from is locked, it is
\*               chosen in a transaction of its own after the commit, the photo
\*               before the person; FALSE leaves the person without one.
\*   IndexesLater: a merge adds the search rows its photos do not have after
\*               the commit; FALSE is the code before it: the INSERT in the
\*               merge checks the photo.
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Txs, RekeyPeopleFirst, GivesBack, CoverSkips, ChosenPhotoFirst,
          WritesOnce, CoverLater, IndexesLater

Photo == "photo"
CoverPhoto == "cover"
Persons == {"A", "B"}
PersonOrder == <<"A", "B">>
Faces == {"face1", "face2"}
Rows == {Photo, CoverPhoto} \cup Persons \cup Faces
Modes == {"none", "KS", "NK", "FU"}
Removers == {"R", "D"}

VARIABLES phase, todo, held, label, alive, seen, covered
vars == <<phase, todo, held, label, alive, seen, covered>>

Compatible(a, b) ==
  \/ a = "none" \/ b = "none"
  \/ (a = "KS" /\ b \in {"KS", "NK"})
  \/ (a = "NK" /\ b = "KS")

Stronger(a, b) ==
  IF "FU" \in {a, b} THEN "FU"
  ELSE IF "NK" \in {a, b} THEN "NK"
  ELSE IF "KS" \in {a, b} THEN "KS" ELSE "none"

Free(t, row, mode) == \A u \in Txs \ {t} : Compatible(held[u][row], mode)

PeopleOn == {label[f] : f \in alive} \cap Persons
Lock(rows, mode) == [i \in 1..Len(rows) |-> <<rows[i], mode>>]
In(people) == SelectSeq(PersonOrder, LAMBDA p : p \in people)
BothFaces == <<"face1", "face2">>

Init ==
  /\ phase = [t \in Txs |-> "start"]
  /\ todo = [t \in Txs |-> <<>>]
  /\ held = [t \in Txs |-> [r \in Rows |-> "none"]]
  /\ label = [f \in Faces |-> IF f = "face2" THEN "A" ELSE "nobody"]
  /\ alive = Faces
  /\ seen = [t \in Txs |-> {}]
  /\ covered = FALSE

TakeNext(t) ==
  /\ todo[t] # <<>>
  /\ LET row == Head(todo[t])[1]
         mode == Head(todo[t])[2]
     IN /\ Free(t, row, mode)
        /\ held' = [held EXCEPT ![t][row] = Stronger(held[t][row], mode)]
  /\ todo' = [todo EXCEPT ![t] = Tail(todo[t])]
  /\ UNCHANGED <<phase, label, alive, seen, covered>>

Ready(t, from) == todo[t] = <<>> /\ phase[t] = from
Then(t, to, rows) ==
  /\ phase' = [phase EXCEPT ![t] = to]
  /\ todo' = [todo EXCEPT ![t] = rows]

Commit(t) ==
  /\ Ready(t, "commit")
  /\ IF t = "C" /\ ~covered /\ CoverLater /\ alive # {}
       THEN Then(t, "cover", <<<<Photo, "NK">>, <<"A", "NK">>>>)
       ELSE Then(t, "done", <<>>)
  /\ held' = [held EXCEPT ![t] = [r \in Rows |-> "none"]]
  /\ UNCHANGED <<label, alive, seen, covered>>

\* ---------------- removing faces: R and D ----------------
PeopleFirst(t) == t = "D" \/ RekeyPeopleFirst

RemoveBegin(t) ==
  /\ Ready(t, "start")
  /\ Then(t, "look", <<<<Photo, IF t = "R" THEN "FU" ELSE "NK">>>>)
  /\ UNCHANGED <<held, label, alive, seen, covered>>

RemoveLook(t) ==
  /\ Ready(t, "look")
  /\ seen' = [seen EXCEPT ![t] = PeopleOn]
  /\ IF PeopleFirst(t)
       THEN Then(t, "check", Lock(In(PeopleOn), "NK") \o Lock(BothFaces, "NK"))
       ELSE Then(t, "delete", Lock(BothFaces, "FU"))
  /\ UNCHANGED <<held, label, alive, covered>>

RemoveCheck(t) ==
  /\ Ready(t, "check")
  /\ IF PeopleOn \subseteq seen[t]
       THEN /\ Then(t, "delete", Lock(IF t = "R" THEN BothFaces ELSE <<"face2">>, "FU"))
            /\ UNCHANGED held
       ELSE /\ Then(t, "look", <<>>)
            /\ held' = IF GivesBack
                         THEN [held EXCEPT ![t] =
                                [r \in Rows |-> IF r = Photo THEN held[t][r] ELSE "none"]]
                         ELSE held
  /\ UNCHANGED <<label, alive, seen, covered>>

RemoveDelete(t) ==
  /\ Ready(t, "delete")
  /\ alive' = IF t = "R" THEN {} ELSE alive \ {"face2"}
  /\ Then(t, "commit", Lock(In(seen[t]), "NK"))
  /\ UNCHANGED <<held, label, seen, covered>>

Remove(t) == RemoveBegin(t) \/ RemoveLook(t) \/ RemoveCheck(t) \/ RemoveDelete(t)

\* ---------------- label a face as B: L1 and L2 ----------------
Labelled(t) == IF t = "L1" THEN "face1" ELSE "face2"

LabelBegin(t) ==
  /\ Ready(t, "start")
  /\ Then(t, "write", <<<<"B", "NK">>, <<Labelled(t), "NK">>>>)
  /\ UNCHANGED <<held, label, alive, seen, covered>>

LabelWrite(t) ==
  /\ Ready(t, "write")
  /\ label' = IF Labelled(t) \in alive THEN [label EXCEPT ![Labelled(t)] = "B"] ELSE label
  /\ Then(t, "commit", <<>>)
  /\ UNCHANGED <<held, alive, seen, covered>>

\* ---------------- transactions that only lock ----------------
CoverRows ==
  IF CoverSkips THEN <<<<"A", "NK">>>> ELSE <<<<"A", "NK">>, <<Photo, "KS">>>>

\* What the second UPDATE of A checks again: the photo her cover_photo names.
Rechecked == IF WritesOnce THEN <<>> ELSE <<<<CoverPhoto, "KS">>>>

RowsOf(t) ==
  CASE t = "T" -> Lock(PersonOrder, "NK") \o Lock(BothFaces, "NK")
    [] t = "S" -> <<<<Photo, "NK">>, <<"A", "NK">>>> \o Lock(BothFaces, "NK")
                  \o Rechecked
    [] t = "M" -> Lock(PersonOrder, "NK") \o Lock(BothFaces, "NK") \o Rechecked
                  \o IF WritesOnce /\ IndexesLater THEN <<>> ELSE <<<<Photo, "KS">>>>
    [] t = "K" -> <<<<CoverPhoto, "FU">>, <<"A", "NK">>>>
    [] t = "P" -> <<<<Photo, "FU">>>> \o Lock(BothFaces, "NK")
    [] t = "C" -> CoverRows
    [] t = "U" -> IF ChosenPhotoFirst THEN <<<<Photo, "NK">>, <<"A", "NK">>>>
                  ELSE <<<<"A", "NK">>, <<Photo, "KS">>>>

LockBegin(t) ==
  /\ Ready(t, "start")
  /\ Then(t, IF t = "C" THEN "cover" ELSE "commit", RowsOf(t))
  /\ UNCHANGED <<held, label, alive, seen, covered>>

\* SELECT ... FOR NO KEY UPDATE SKIP LOCKED: the photo, or no cover for now.
CoverWrite(t) ==
  /\ Ready(t, "cover")
  /\ covered' = (alive # {} /\ (CoverSkips => Free(t, Photo, "NK")))
  /\ held' = IF CoverSkips /\ Free(t, Photo, "NK")
               THEN [held EXCEPT ![t][Photo] = "NK"] ELSE held
  /\ Then(t, "commit", <<>>)
  /\ UNCHANGED <<label, alive, seen>>

Step(t) ==
  \/ TakeNext(t)
  \/ Commit(t)
  \/ (t \in Removers /\ Remove(t))
  \/ (t \in {"L1", "L2"} /\ (LabelBegin(t) \/ LabelWrite(t)))
  \/ (t \in {"T", "S", "M", "K", "P", "C", "U"} /\ (LockBegin(t) \/ CoverWrite(t)))

Finished == \A t \in Txs : phase[t] = "done"

Next == (\E t \in Txs : Step(t)) \/ (Finished /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars /\ \A t \in Txs : WF_vars(Step(t))

TypeOK ==
  /\ held \in [Txs -> [Rows -> Modes]]
  /\ label \in [Faces -> Persons \cup {"nobody"}]
  /\ alive \subseteq Faces

\* The people a removal recounts are everyone who had a face on the photo, and
\* nobody else can change their count before it commits.
RecountsEveryone ==
  \A t \in Txs \cap Removers :
    (PeopleFirst(t) /\ phase[t] = "delete")
      => \A p \in PeopleOn : held[t][p] # "none"

\* A person with a face to show has a cover in the end.
HasACover == (Finished /\ "C" \in Txs /\ alive # {}) => covered

EventuallyFinished == <>Finished
====
