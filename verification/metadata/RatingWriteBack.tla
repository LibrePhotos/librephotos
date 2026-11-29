-------------------------- MODULE RatingWriteBack --------------------------
(* A rating edit, its write-back job, and a rescan of the same file.

   SetRating   edits.set_rating: UPDATE photo.rating, queue_rating_write ->
               enqueue_task(write_photo_ratings) (one job per edit).
   JobLoad     jobs._write_each: Photo.objects.filter(id__in=...) (the rating now)
   JobWrite    photo_writer._write_rating -> write_photo_metadata: ExifTool writes
               XMP:Rating. With Fix = "none" (up to 1.7.0) nothing records the
               written value in PhotoMetadata.file_rating (unlike
               _remember_file_keywords / _remember_file_description).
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
               Fix = "counters" (the code since migration 0248): SetRating adds 1
               to Photo.rating_edits (edits); JobLoad also loads it (jedits);
               after its write the job sets rating_edits_written := jedits
               WHERE rating_edits = jedits (photo_writer._remember_file_rating),
               and only then file_rating := the value written, in one
               transaction. A write is pending while the two counters differ
               (pend). The scan reads both counters right before the file
               (extract_exif_data), skips the rating while one is pending, and
               takes the file's rating with UPDATE ... WHERE rating_edits =
               rating_edits_written = <the value it read>
               (PhotoMetadata._save_file_rating).
               Fix = "counters_read_only" (mutation): the scan checks the mark
               at its read only, not at its write.
   The file is never changed by another app in this model, so any move of
   photo.rating away from the user's last value is a revert. *)
EXTENDS Naturals, Sequences

CONSTANTS Ratings, MaxEdits, Fix, CanLose

VARIABLES db, file, fr, last, edited, jobs, jpc, jval, spc, sval, edits, pend, spend, sedits, jedits

vars == <<db, file, fr, last, edited, jobs, jpc, jval, spc, sval, edits, pend, spend, sedits, jedits>>

Init ==
  /\ db = 0 /\ file = 0 /\ fr = 0 /\ last = 0 /\ edited = FALSE
  /\ jobs = 0 /\ jpc = "idle" /\ jval = 0
  /\ spc = "idle" /\ sval = 0 /\ edits = 0 /\ pend = FALSE /\ spend = FALSE /\ sedits = 0 /\ jedits = 0

SetRating(v) ==
  /\ edits < MaxEdits /\ v # db
  /\ db' = v /\ last' = v /\ edited' = TRUE /\ jobs' = jobs + 1 /\ edits' = edits + 1
  /\ pend' = TRUE
  /\ UNCHANGED <<file, fr, jpc, jval, spc, sval, spend, sedits, jedits>>

\* One worker runs the write jobs (more workers only add orders).
JobLoad ==
  /\ jpc = "idle" /\ jobs > 0
  /\ jval' = db /\ jedits' = edits /\ jpc' = "loaded" /\ jobs' = jobs - 1
  /\ UNCHANGED <<db, file, fr, last, edited, spc, sval, edits, pend, spend, sedits>>

JobWrite ==
  /\ jpc = "loaded"
  /\ file' = jval
  /\ jpc' = IF Fix \in {"remember", "pending", "counters", "counters_read_only"} THEN "written" ELSE "idle"
  /\ UNCHANGED <<db, fr, last, edited, jobs, jval, spc, sval, edits, pend, spend, sedits, jedits>>

JobRemember ==
  /\ jpc = "written" /\ Fix = "remember"
  /\ fr' = jval /\ jpc' = "idle"
  /\ UNCHANGED <<db, file, last, edited, jobs, jval, spc, sval, edits, pend, spend, sedits, jedits>>

Landed == IF Fix \in {"counters", "counters_read_only"} THEN edits = jedits ELSE db = jval

JobClearPending ==
  /\ jpc = "written" /\ Fix \in {"pending", "counters", "counters_read_only"}
  /\ pend' = IF Landed THEN FALSE ELSE pend
  /\ fr' = IF Landed THEN jval ELSE fr
  /\ jpc' = "idle"
  /\ UNCHANGED <<db, file, last, edited, jobs, jval, spc, sval, edits, spend, sedits, jedits>>

JobLost ==
  /\ CanLose
  /\ \/ jpc = "idle" /\ jobs > 0 /\ jobs' = jobs - 1 /\ UNCHANGED jpc
     \/ jpc \in {"loaded", "written"} /\ jpc' = "idle" /\ UNCHANGED jobs
  /\ UNCHANGED <<db, file, fr, last, edited, jval, spc, sval, edits, pend, spend, sedits, jedits>>

ScanRead ==
  /\ spc = "idle"
  /\ sval' = file /\ spc' = "read" /\ spend' = pend /\ sedits' = edits
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, jpc, jval, edits, pend, jedits>>

ScanApply ==
  /\ spc = "read"
  /\ LET skip == \/ (Fix = "edited" /\ edited)
                  \/ (Fix \in {"pending", "counters"} /\ (spend \/ pend \/ sedits # edits))
                  \/ (Fix = "counters_read_only" /\ spend)
     IN /\ db' = IF sval # fr /\ ~skip THEN sval ELSE db
        /\ fr' = IF Fix \in {"pending", "counters", "counters_read_only"} /\ skip THEN fr ELSE sval
  /\ edited' = FALSE /\ spc' = "idle"
  /\ UNCHANGED <<file, last, jobs, jpc, jval, sval, edits, pend, spend, sedits, jedits>>

Next ==
  \/ \E v \in Ratings : SetRating(v)
  \/ JobLoad \/ JobWrite \/ JobRemember \/ JobClearPending \/ JobLost \/ ScanRead \/ ScanApply

Spec == Init /\ [][Next]_vars

TypeOK == db \in Ratings /\ file \in Ratings /\ fr \in Ratings /\ jobs \in 0..MaxEdits

\* A rescan never takes away the rating the user gave last.
NoRevert == db = last
=============================================================================
