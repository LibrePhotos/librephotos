-------------------------- MODULE RatingWriteBack --------------------------
(* A rating edit, its write-back jobs on one or more workers, and a rescan of
   the same file.

   SetRating   edits.set_rating: UPDATE photo.rating and rating_edits + 1,
               queue_rating_write -> enqueue_task(write_photo_ratings), one job
               per edit. Any free worker runs a job (PARALLEL_WORKERS > 1).
   JobLoad     jobs._write_each: Photo.objects.filter(id__in=...) loads the
               rating and rating_edits when the job starts.
   JobWrite    photo_writer._write_rating -> write_photo_metadata: ExifTool
               writes XMP:Rating; with KeepsEdits = FALSE (a Nextcloud local
               copy, keeps_edits) the write is skipped and the file stays.
               With Fix = "none" (up to 1.7.0) nothing records the written
               value in PhotoMetadata.file_rating.
   JobRemember only with Fix = "remember": file_rating := the value written.
   JobClearPending
               Fix = "pending": one conditional UPDATE clears a write-pending
               mark WHERE rating = the value written. Fix = "counters" (the
               first fix): rating_edits_written := the loaded rating_edits WHERE
               rating_edits is still that value, then file_rating := the value
               written, also when the write was skipped.
   JobRun      Fix = "locked" (the code): _write_rating takes the row with
               select_for_update in transaction.atomic(), reads the rating and
               rating_edits again, writes, sets rating_edits_written and, only
               when the write happened, file_rating, then commits. A rating
               edit waits for the commit, so the steps are one.
   JobLost     the write never lands: a worker killed before writing or after
               writing and before recording it, an ExifTool error (logged and
               swallowed), a queue failure, or "Write edits to files" switched
               off. With Fix = "locked" a kill after the write rolls the
               transaction back: the file holds the rating, nothing records it.
   ScanRead    a full rescan reads rating_edits and rating_edits_written
               (extract_exif_data), then the file (read_file_values).
   ScanApply   PhotoMetadata._apply_file_rating: when the file's rating differs
               from file_rating the photo takes the file's rating; file_rating
               := the file's rating. Fix = "edited": a rating the user edited
               since the last read wins. With "pending", "counters" and
               "locked" the scan leaves the rating alone while a write is
               pending at its read or at its write, or when the rating was
               edited in between (PhotoMetadata._save_file_rating:
               UPDATE ... WHERE rating_edits = rating_edits_written = <read>).
               Fix = "counters_read_only" (mutation): only the mark at the
               read is checked.
   The file is never changed by another app in this model, so any move of
   photo.rating away from the user's last value is a revert. *)
EXTENDS Naturals

CONSTANTS Ratings, MaxEdits, Fix, CanLose, Workers, KeepsEdits

VARIABLES db, file, fr, last, edited, jobs, jpc, jval, jedits, spc, sval, edits, pend, spend, sedits

vars == <<db, file, fr, last, edited, jobs, jpc, jval, jedits, spc, sval, edits, pend, spend, sedits>>

Unlocked == Fix # "locked"
Marked == Fix \in {"pending", "counters", "counters_read_only", "locked"}

Init ==
  /\ db = 0 /\ file = 0 /\ fr = 0 /\ last = 0 /\ edited = FALSE /\ jobs = 0
  /\ jpc = [w \in Workers |-> "idle"] /\ jval = [w \in Workers |-> 0] /\ jedits = [w \in Workers |-> 0]
  /\ spc = "idle" /\ sval = 0 /\ edits = 0 /\ pend = FALSE /\ spend = FALSE /\ sedits = 0

SetRating(v) ==
  /\ edits < MaxEdits /\ v # db
  /\ db' = v /\ last' = v /\ edited' = TRUE /\ jobs' = jobs + 1 /\ edits' = edits + 1
  /\ pend' = TRUE
  /\ UNCHANGED <<file, fr, jpc, jval, jedits, spc, sval, spend, sedits>>

JobLoad(w) ==
  /\ Unlocked /\ jpc[w] = "idle" /\ jobs > 0
  /\ jval' = [jval EXCEPT ![w] = db] /\ jedits' = [jedits EXCEPT ![w] = edits]
  /\ jpc' = [jpc EXCEPT ![w] = "loaded"] /\ jobs' = jobs - 1
  /\ UNCHANGED <<db, file, fr, last, edited, spc, sval, edits, pend, spend, sedits>>

JobWrite(w) ==
  /\ jpc[w] = "loaded"
  /\ file' = IF KeepsEdits THEN jval[w] ELSE file
  /\ jpc' = [jpc EXCEPT ![w] = IF Fix = "none" \/ Fix = "edited" THEN "idle" ELSE "written"]
  /\ UNCHANGED <<db, fr, last, edited, jobs, jval, jedits, spc, sval, edits, pend, spend, sedits>>

JobRemember(w) ==
  /\ jpc[w] = "written" /\ Fix = "remember"
  /\ fr' = jval[w] /\ jpc' = [jpc EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<db, file, last, edited, jobs, jval, jedits, spc, sval, edits, pend, spend, sedits>>

Landed(w) == IF Fix \in {"counters", "counters_read_only"} THEN edits = jedits[w] ELSE db = jval[w]

JobClearPending(w) ==
  /\ jpc[w] = "written" /\ Fix \in {"pending", "counters", "counters_read_only"}
  /\ pend' = IF Landed(w) THEN FALSE ELSE pend
  /\ fr' = IF Landed(w) THEN jval[w] ELSE fr
  /\ jpc' = [jpc EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<db, file, last, edited, jobs, jval, jedits, spc, sval, edits, spend, sedits>>

JobRun(w) ==
  /\ Fix = "locked" /\ jpc[w] = "idle" /\ jobs > 0
  /\ file' = IF KeepsEdits THEN db ELSE file
  /\ fr' = IF KeepsEdits THEN db ELSE fr
  /\ pend' = FALSE /\ jobs' = jobs - 1
  /\ UNCHANGED <<db, last, edited, jpc, jval, jedits, spc, sval, edits, spend, sedits>>

JobLost(w) ==
  /\ CanLose
  /\ \/ /\ jpc[w] = "idle" /\ jobs > 0 /\ jobs' = jobs - 1
        /\ file' = IF Fix = "locked" /\ KeepsEdits THEN db ELSE file
        /\ UNCHANGED jpc
     \/ /\ jpc[w] \in {"loaded", "written"} /\ jpc' = [jpc EXCEPT ![w] = "idle"]
        /\ UNCHANGED <<jobs, file>>
  /\ UNCHANGED <<db, fr, last, edited, jval, jedits, spc, sval, edits, pend, spend, sedits>>

ScanRead ==
  /\ spc = "idle"
  /\ sval' = file /\ spc' = "read" /\ spend' = pend /\ sedits' = edits
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, jpc, jval, jedits, edits, pend>>

ScanApply ==
  /\ spc = "read"
  /\ LET skip == \/ (Fix = "edited" /\ edited)
                  \/ (Fix \in {"pending", "counters", "locked"} /\ (spend \/ pend \/ sedits # edits))
                  \/ (Fix = "counters_read_only" /\ spend)
     IN /\ db' = IF sval # fr /\ ~skip THEN sval ELSE db
        /\ fr' = IF Marked /\ skip THEN fr ELSE sval
  /\ edited' = FALSE /\ spc' = "idle"
  /\ UNCHANGED <<file, last, jobs, jpc, jval, jedits, sval, edits, pend, spend, sedits>>

Next ==
  \/ \E v \in Ratings : SetRating(v)
  \/ \E w \in Workers : JobLoad(w) \/ JobWrite(w) \/ JobRemember(w) \/ JobClearPending(w)
                        \/ JobRun(w) \/ JobLost(w)
  \/ ScanRead \/ ScanApply

Spec == Init /\ [][Next]_vars

TypeOK == db \in Ratings /\ file \in Ratings /\ fr \in Ratings /\ jobs \in 0..MaxEdits

\* A rescan never takes away the rating the user gave last.
NoRevert == db = last
=============================================================================
