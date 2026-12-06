---------------------------- MODULE RowLockOrder ----------------------------
(* The row locks the transactions around a photo's thumbnails take, one
   transaction each, on PostgreSQL (READ COMMITTED: select_for_update and
   UPDATE take row locks held until the commit).  A transaction takes its
   rows in its order, waiting while another holds one, and releases them all
   at its commit.  Rows: the PhotoEdit row, the Photo row, the File row, the
   Thumbnail row.

   rekey      directory_watcher/file_handlers.py _rekey: _lock_holders
              (lock_edits_and_photos, then the File row), File.rekey (Photo),
              the discards (Thumbnail), forget_edit (PhotoEdit).
   turn       metadata/photo_writer.py _turn.
   publish    thumbnails/render.py publish_thumbnails (and the render
              request of want_thumbnails).
   fold       metadata/photo_writer.py _adopt_written_orientation.
   editor     editing/renditions.py _store -> _show -> regenerate_thumbnails,
              _touch.
   purge      photos/retention.py _delete_locked (removed photos) and
              albums/auto_albums.py _lock_still_missing (Remove missing
              photos): lock_edits_and_photos, then a Photo delete, whose
              cascade deletes the PhotoEdit and the Thumbnail.
   group      directory_watcher/file_handlers.py _photo_for_group.
   remove     photos/files.py remove_photo.
   move       photos/files.py _carry_out and photos/move_sweep.py _record:
              Journal.end takes the Photo row to release the file claim, then
              record_new_paths takes it again (lock_photos) and the File rows.
   trash      photos/outside_library.py _trash_still_outside.
   NewOrder = TRUE: every transaction takes PhotoEdit, Photo, File, Thumbnail
   in that order, the code since 1.8.0; FALSE: the orders before it.
   PurgeEditFirst = FALSE: the purge locks the Photo row alone and leaves the
   PhotoEdit to the cascade.
   MovePhotoFirst = FALSE: record_new_paths by itself, without lock_photos: the
   File rows, then the Photo row. *)
EXTENDS Naturals, Sequences

CONSTANTS NewOrder, PurgeEditFirst, MovePhotoFirst, Txns

Order(t) ==
  IF NewOrder
    THEN CASE t = "rekey" -> <<"edit", "photo", "file", "thumb">>
           [] t = "turn" -> <<"edit", "photo", "thumb">>
           [] t = "publish" -> <<"photo", "thumb">>
           [] t = "fold" -> <<"photo", "thumb">>
           [] t = "editor" -> <<"edit", "photo", "thumb">>
           [] t = "purge" -> IF PurgeEditFirst
                               THEN <<"edit", "photo", "thumb">>
                               ELSE <<"photo", "edit", "thumb">>
           [] t = "group" -> <<"photo", "file">>
           [] t = "remove" -> <<"photo", "file">>
           [] t = "move" -> IF MovePhotoFirst THEN <<"photo", "file">>
                                              ELSE <<"file", "photo">>
           [] t = "trash" -> <<"photo">>
    ELSE CASE t = "rekey" -> <<"photo", "thumb", "edit">>
           [] t = "turn" -> <<"edit", "thumb", "photo">>
           [] t = "publish" -> <<"thumb", "photo">>
           [] t = "fold" -> <<"thumb", "photo">>
           [] t = "editor" -> <<"edit", "thumb", "photo">>
           [] t = "purge" -> <<"thumb", "photo">>

Rows == {"edit", "photo", "file", "thumb"}

VARIABLES holder, step

vars == <<holder, step>>

TypeOK ==
  /\ holder \in [Rows -> Txns \cup {"none"}]
  /\ step \in [Txns -> 0..5]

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
  /\ step' = [step EXCEPT ![t] = 5]

AllCommitted == \A t \in Txns : step[t] = 5

Finished == AllCommitted /\ UNCHANGED vars

Next == (\E t \in Txns : Acquire(t) \/ Commit(t)) \/ Finished

Spec == Init /\ [][Next]_vars
=============================================================================
