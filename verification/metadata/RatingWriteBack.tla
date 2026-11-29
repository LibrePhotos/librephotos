-------------------------- MODULE RatingWriteBack --------------------------
(* A rating edit, its write-back job, and a rescan of the same file.

   SetRating   edits.set_rating: UPDATE photo.rating, queue_rating_write ->
               enqueue_task(write_photo_ratings) (one job per edit).
   JobLoad     jobs._write_each: Photo.objects.filter(id__in=...) (the rating now)
   JobWrite    photo_writer._write_rating -> write_photo_metadata: ExifTool writes
               XMP:Rating. Nothing records the written value in
               PhotoMetadata.file_rating (unlike _remember_file_keywords /
               _remember_file_description for keywords and captions).
   JobRemember only with Fix = "remember": file_rating := the value written.
   JobLost     the write never lands: worker hard-killed, ExifTool error
               (logged and swallowed), queue failure, or "Write edits to files"
               switched off before the next edit.
   ScanRead    a full rescan ("Rescan All", or rescan of chosen photos) reads
               the file (photo_reader.read_file_values).
   ScanApply   PhotoMetadata._apply_file_rating: when the file's rating differs
               from file_rating ("the file changed since the last read") the
               photo takes the file's rating; file_rating := file's rating.
               Fix = "edited": a rating the user edited since the last read wins.
               Fix = "pending": SetRating marks the row write-pending; the job
               clears the mark after its write with one conditional UPDATE
               (WHERE rating = the value it wrote); the scan leaves the rating
               alone while the mark is set at its read or at its write, or when
               the rating was edited between its read and its write.
   The file is never changed by another app in this model, so any move of
   photo.rating away from the user's last value is a revert. *)
EXTENDS Naturals, Sequences

CONSTANTS Ratings, MaxEdits, Fix, CanLose

VARIABLES db, file, fr, last, edited, jobs, jpc, jval, spc, sval, edits, pend, spend, sedits

vars == <<db, file, fr, last, edited, jobs, jpc, jval, spc, sval, edits, pend, spend, sedits>>

Init ==
  /\ db = 0 /\ file = 0 /\ fr = 0 /\ last = 0 /\ edited = FALSE
  /\ jobs = 0 /\ jpc = "idle" /\ jval = 0
  /\ spc = "idle" /\ sval = 0 /\ edits = 0 /\ pend = FALSE /\ spend = FALSE /\ sedits = 0

SetRating(v) ==
  /\ edits < MaxEdits /\ v # db
  /\ db' = v /\ last' = v /\ edited' = TRUE /\ jobs' = jobs + 1 /\ edits' = edits + 1
  /\ pend' = TRUE
  /\ UNCHANGED <<file, fr, jpc, jval, spc, sval, spend, sedits>>

\* One worker runs the write jobs (more workers only add orders).
JobLoad ==
  /\ jpc = "idle" /\ jobs > 0
  /\ jval' = db /\ jpc' = "loaded" /\ jobs' = jobs - 1
  /\ UNCHANGED <<db, file, fr, last, edited, spc, sval, edits, pend, spend, sedits>>

JobWrite ==
  /\ jpc = "loaded"
  /\ file' = jval
  /\ jpc' = IF Fix \in {"remember", "pending"} THEN "written" ELSE "idle"
  /\ UNCHANGED <<db, fr, last, edited, jobs, jval, spc, sval, edits, pend, spend, sedits>>

JobRemember ==
  /\ jpc = "written" /\ Fix = "remember"
  /\ fr' = jval /\ jpc' = "idle"
  /\ UNCHANGED <<db, file, last, edited, jobs, jval, spc, sval, edits, pend, spend, sedits>>

JobClearPending ==
  /\ jpc = "written" /\ Fix = "pending"
  /\ pend' = IF db = jval THEN FALSE ELSE pend
  /\ fr' = IF db = jval THEN jval ELSE fr
  /\ jpc' = "idle"
  /\ UNCHANGED <<db, file, last, edited, jobs, jval, spc, sval, edits, spend, sedits>>

JobLost ==
  /\ CanLose
  /\ \/ jpc = "idle" /\ jobs > 0 /\ jobs' = jobs - 1 /\ UNCHANGED jpc
     \/ jpc \in {"loaded", "written"} /\ jpc' = "idle" /\ UNCHANGED jobs
  /\ UNCHANGED <<db, file, fr, last, edited, jval, spc, sval, edits, pend, spend, sedits>>

ScanRead ==
  /\ spc = "idle"
  /\ sval' = file /\ spc' = "read" /\ spend' = pend /\ sedits' = edits
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, jpc, jval, edits, pend>>

ScanApply ==
  /\ spc = "read"
  /\ LET skip == (Fix = "edited" /\ edited) \/ (Fix = "pending" /\ (spend \/ pend \/ sedits # edits))
     IN /\ db' = IF sval # fr /\ ~skip THEN sval ELSE db
        /\ fr' = IF Fix = "pending" /\ skip THEN fr ELSE sval
  /\ edited' = FALSE /\ spc' = "idle"
  /\ UNCHANGED <<file, last, jobs, jpc, jval, sval, edits, pend, spend, sedits>>

Next ==
  \/ \E v \in Ratings : SetRating(v)
  \/ JobLoad \/ JobWrite \/ JobRemember \/ JobClearPending \/ JobLost \/ ScanRead \/ ScanApply

Spec == Init /\ [][Next]_vars

TypeOK == db \in Ratings /\ file \in Ratings /\ fr \in Ratings /\ jobs \in 0..MaxEdits

\* A rescan never takes away the rating the user gave last.
NoRevert == db = last
=============================================================================
