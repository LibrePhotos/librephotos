---------------------------- MODULE RowLockOrder ----------------------------
(* The row locks the transactions around a photo's thumbnails take, one
   transaction each, on PostgreSQL (READ COMMITTED: select_for_update and
   UPDATE take row locks held until the commit).  A transaction takes its
   rows in its order, waiting while another holds one, and releases them all
   at its commit.  Rows: the PhotoEdit row, the Photo row, the Thumbnail row.

   rekey      directory_watcher/file_handlers.py rekey_replaced_file:
              _lock_photos_for_rekey, File.rekey (Photo), the discards
              (Thumbnail), forget_edit (PhotoEdit).
   turn       metadata/photo_writer.py _turn.
   publish    thumbnails/render.py publish_static_thumbnails (and the render
              request of want_thumbnails).
   fold       metadata/photo_writer.py _adopt_written_orientation.
   editor     editing/renditions.py _store -> _show -> regenerate_thumbnails,
              _touch.
   purge      photos/retention.py cleanup_deleted_photos: a Photo delete,
              whose cascade deletes the Thumbnail first.
   NewOrder = TRUE: every transaction takes PhotoEdit, Photo, Thumbnail in
   that order, the code since 1.8.0; FALSE: the orders before it. *)
EXTENDS Naturals, Sequences

CONSTANTS NewOrder, Txns

Order(t) ==
  IF NewOrder
    THEN CASE t = "rekey" -> <<"edit", "photo", "thumb">>
           [] t = "turn" -> <<"edit", "photo", "thumb">>
           [] t = "publish" -> <<"photo", "thumb">>
           [] t = "fold" -> <<"photo", "thumb">>
           [] t = "editor" -> <<"edit", "photo", "thumb">>
           [] t = "purge" -> <<"photo", "thumb">>
    ELSE CASE t = "rekey" -> <<"photo", "thumb", "edit">>
           [] t = "turn" -> <<"edit", "thumb", "photo">>
           [] t = "publish" -> <<"thumb", "photo">>
           [] t = "fold" -> <<"thumb", "photo">>
           [] t = "editor" -> <<"edit", "thumb", "photo">>
           [] t = "purge" -> <<"thumb", "photo">>

Rows == {"edit", "photo", "thumb"}

VARIABLES holder, step

vars == <<holder, step>>

TypeOK ==
  /\ holder \in [Rows -> Txns \cup {"none"}]
  /\ step \in [Txns -> 0..4]

Init ==
  /\ holder = [r \in Rows |-> "none"]
  /\ step = [t \in Txns |-> 0]

Acquire(t) ==
  /\ step[t] < Len(Order(t))
  /\ LET row == Order(t)[step[t] + 1]
     IN /\ holder[row] \in {"none", t}
        /\ holder' = [holder EXCEPT ![row] = t]
  /\ step' = [step EXCEPT ![t] = @ + 1]

Commit(t) ==
  /\ step[t] = Len(Order(t))
  /\ holder' = [r \in Rows |-> IF holder[r] = t THEN "none" ELSE holder[r]]
  /\ step' = [step EXCEPT ![t] = 4]

AllCommitted == \A t \in Txns : step[t] = 4

Finished == AllCommitted /\ UNCHANGED vars

Next == (\E t \in Txns : Acquire(t) \/ Commit(t)) \/ Finished

Spec == Init /\ [][Next]_vars
=============================================================================
