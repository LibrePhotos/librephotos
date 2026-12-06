-------------------------- MODULE RatingWriteBack --------------------------
(* A rating edit, its write-back jobs on one or more workers, "Restore from
   file", "Write metadata to files", and a rescan of the same file.

   SetRating   edits.set_rating: UPDATE photo.rating and rating_edits + 1,
               also for a revert of a rating edit in the edit history
               (edits.revert_to), which puts back any rating the scan stored,
               -1 included (Ratings = {0, 2, -1}),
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

   Fix = "fenced" (the code), photo_writer._write_rating and
   api.metadata.rating_claim, with no database transaction open across
   ExifTool, every time taken from the database clock:
   JobClaim    a write_photo_ratings job (an edit, a restore that could not
               end the write, "Write metadata to files"), _write_rating:
               claim_file, UPDATE ... SET file_writer = <token>,
               file_writer_until = Now() + the lease WHERE the photo is free
               or its claim ended, then mark_rating_pending: UPDATE ... SET
               rating_edits = rating_edits + 1 WHERE rating_edits =
               rating_edits_written, so a write that starts while none is
               pending counts as pending. A job that finds the photo claimed
               queues retry_rating_writes for file_writer_until
               (enqueue_task_at, key rating:<photo id>:<claim end>) and marks
               the rating pending the same way first: the holder may be a
               keyword, caption or other writer of the same file, which the
               photo's one file claim (Photo.file_writer, FileClaim) serializes.
               Fix = "fenced_unmarked" (mutation): without the mark.
   JobRetry    retry_rating_writes (the delayed task, the re-queue after a
               release, the sweep): write_pending_rating writes nothing when
               the write is no longer pending, else claims like JobClaim; a
               claimed photo keeps the task waiting (it queues itself again
               under the key rating:<photo id>:<time>, the claim's end but at
               least a second from now, which never collides with its own;
               FileClaim models the keys). Fix = "fenced_retry_collides": an
               earlier key without the claim end, so a running retry's
               re-queue collided with itself and was dropped.
   JobRenew    renew_file: UPDATE ... SET file_writer_until = Now() +
               file_write_lease WHERE file_writer = <token>, then a short
               read of the rating and rating_edits. The lease is ExifTool's
               write timeout for the target (writer.write_timeout, after which
               the ExifTool process is killed) plus FILE_WRITE_MARGIN, so a
               live holder's claim cannot end while its write may still land.
               A holder that no longer has the claim stops.
   JobWrite    as above, no lock held.
   JobRecord   UPDATE ... SET rating_edits_written = <read> WHERE rating_edits
               = <read> AND file_writer = <token>, and file_rating when it
               wrote. When an edit came meanwhile, renew, read and write again,
               at most Tries times (RATING_WRITE_TRIES). When the claim is
               gone (it ended and another job took it), its write may have
               landed after that job's: mark_rating_unwritten bumps
               rating_edits, so the rating counts as not written. Fix =
               "fenced_unfenced_record" (mutation): the record without the
               token (WHERE rating_edits = <read> only) and no
               mark_rating_unwritten.
   JobRelease  release_file: clear the claim WHERE file_writer =
               <token>.
   JobCheck    when a write is still pending, queue retry_rating_writes.
   JobFail     an ExifTool error: the job releases its claim and ends; the
               pending write is left to the sweep.
   Sweep       jobs.write_pending_ratings, hourly: a job for the photos whose
               write is pending and that nobody holds, only when no rating
               write is queued.
   LeaseExpire a claim of a killed worker ends.
   LiveExpire  with LiveExpiry, the claim of a live holder ends: its host slept
               or its database calls stalled longer than the lease. With
               "fenced" this is only possible outside the ExifTool write
               unless Stall (a host that sleeps during the write, the database
               clock jumping, or, off Linux, an ExifTool process that outlives
               its killed worker).
   LibraryWrite, SetRatingOff
               with LibraryWrites, "Write metadata to files" (library_write ->
               FIELD_WRITERS["rating"], a write_photo_ratings-like job), and a
               rating set while write-back is off (set_rating moves
               rating_edits_written with rating_edits while no job holds the
               photo, rating_written_unless_claimed), which is what leaves a
               file behind its rating. When that ends a pending write, a write
               may have landed unrecorded (a killed worker), so file_rating
               becomes NULL (forget_unwritten_file_ratings, NoFr here) and the
               scan keeps a rating the user edited (uedited, a MetadataEdit
               since the last restore). Fix = "fenced_stale_fr" (mutation):
               file_rating stays.
   RestoreStart, RestoreRead, RestoreApply
               with Restores, edits.revert_all ("Restore from file"): with
               "fenced" it claims the photo like a job, reads rating_edits,
               then the file, and in one UPDATE ... WHERE rating_edits = <read>
               (save_restored_rating) sets the rating to the file's, bumps
               rating_edits and, while it holds the claim, rating_edits_written
               with it; file_rating in the same transaction. Without the claim
               the write stays pending and one is queued. When the rating was
               edited meanwhile the UPDATE matches nothing and a write is
               queued: the edit wins. Fix = "fenced_split_restore" (mutation,
               an earlier version of the fix): photo.save() sets the rating,
               end_restored_rating bumps the counters, and metadata.save() sets
               file_rating, three steps (RestoreSave, RestoreEnd, RestoreMeta).
               With "claimed" it sets rating_edits_written = rating_edits only.

   Fix = "claimed" (mutation, an earlier version of the fix): a fixed lease
   that is never renewed, a job that finds the photo claimed drops itself,
   the record checks rating_edits only, and the release queues a job when a
   write is pending. Fix = "unclaimed" (mutation): the same writer without
   the claim.
   JobLost     the write never lands: a worker killed (with a claim it keeps
               the claim until the lease ends), an ExifTool error, or a queue
               failure. MaxLost bounds how many (0: no bound), which the
               liveness configs need.
   ScanRead    a full rescan reads rating_edits and rating_edits_written
               (extract_exif_data), then the file (read_file_values).
   ScanApply   PhotoMetadata._apply_file_rating: when the file's rating differs
               from file_rating the photo takes the file's rating; file_rating
               := the file's rating. Fix = "edited": a rating the user edited
               since the last read wins. With "pending", "counters", "claimed"
               and the "fenced" ones the scan leaves the rating alone while a
               write is pending at its read or at its write, or when the rating
               was edited in between (PhotoMetadata._save_file_rating:
               UPDATE ... WHERE rating_edits = rating_edits_written = <read>).
               Fix = "counters_read_only" (mutation): only the mark at the
               read is checked.
   The file is never changed by another app in this model, so any move of
   photo.rating away from the user's last choice is a revert. A restore is
   that choice from its start until a rating edit comes. *)
EXTENDS Integers

CONSTANTS Ratings, MaxEdits, Fix, CanLose, Workers, KeepsEdits, Tries,
          LiveExpiry, Stall, MaxExpiries, Restores, MaxLost, LibraryWrites

VARIABLES db, file, fr, last, edited, jobs, rjobs, jpc, jval, jedits, jtries,
          claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost,
          rpc, rval, redits, rlast, uedited

vars == <<db, file, fr, last, edited, jobs, rjobs, jpc, jval, jedits, jtries,
          claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost,
          rpc, rval, redits, rlast, uedited>>

RestoreId == 100
NoFr == 99
Fenced == Fix \in {"fenced", "fenced_split_restore", "fenced_unmarked", "fenced_stale_fr", "fenced_retry_collides", "fenced_unfenced_record"}
TokenFenced == Fix # "fenced_unfenced_record"
Claimed == Fix = "claimed" \/ Fix = "unclaimed" \/ Fenced
Marked == Fix \in {"pending", "counters", "counters_read_only", "claimed", "unclaimed"} \/ Fenced
SplitRestore == Fix = "fenced_split_restore"

Init ==
  /\ db = 0 /\ file = 0 /\ fr = 0 /\ last = 0 /\ edited = FALSE /\ jobs = 0 /\ rjobs = 0
  /\ jpc = [w \in Workers |-> "idle"] /\ jval = [w \in Workers |-> 0] /\ jedits = [w \in Workers |-> 0]
  /\ jtries = [w \in Workers |-> 0] /\ claim = 0
  /\ spc = "idle" /\ sval = 0 /\ edits = 0 /\ pend = FALSE /\ spend = FALSE /\ sedits = 0
  /\ nedits = 0 /\ expiries = 0 /\ lost = 0 /\ rpc = "idle" /\ rval = 0 /\ redits = 0 /\ rlast = FALSE
  /\ uedited = FALSE

SetRating(v) ==
  /\ nedits < MaxEdits /\ v # db
  /\ db' = v /\ last' = v /\ edited' = TRUE /\ jobs' = jobs + 1 /\ edits' = edits + 1
  /\ nedits' = nedits + 1 /\ pend' = TRUE /\ rlast' = FALSE /\ uedited' = TRUE
  /\ UNCHANGED <<file, fr, rjobs, jpc, jval, jedits, jtries, claim, spc, sval, spend, sedits, expiries, lost, rpc, rval, redits>>

SetRatingOff(v) ==
  /\ LibraryWrites /\ nedits < MaxEdits /\ v # db
  /\ db' = v /\ last' = v /\ edited' = TRUE /\ edits' = edits + 1
  /\ nedits' = nedits + 1 /\ pend' = (claim # 0) /\ rlast' = FALSE /\ uedited' = TRUE
  /\ fr' = IF pend /\ claim = 0 /\ Fix # "fenced_stale_fr" THEN NoFr ELSE fr
  /\ UNCHANGED <<file, jobs, rjobs, jpc, jval, jedits, jtries, claim, spc, sval, spend, sedits, expiries, lost, rpc, rval, redits>>

LibraryWrite ==
  /\ LibraryWrites /\ nedits < MaxEdits
  /\ jobs' = jobs + 1 /\ nedits' = nedits + 1
  /\ UNCHANGED <<db, file, fr, last, edited, rjobs, jpc, jval, jedits, jtries, claim, spc, sval, edits, pend, spend, sedits, expiries, lost, rpc, rval, redits, rlast, uedited>>

JobLoad(w) ==
  /\ ~Claimed /\ jpc[w] = "idle" /\ jobs > 0
  /\ jval' = [jval EXCEPT ![w] = db] /\ jedits' = [jedits EXCEPT ![w] = edits]
  /\ jpc' = [jpc EXCEPT ![w] = "loaded"] /\ jobs' = jobs - 1
  /\ UNCHANGED <<db, file, fr, last, edited, rjobs, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval, redits, rlast, uedited>>

JobWrite(w) ==
  /\ jpc[w] = "loaded"
  /\ file' = IF KeepsEdits THEN jval[w] ELSE file
  /\ jpc' = [jpc EXCEPT ![w] = IF Fix = "none" \/ Fix = "edited" THEN "idle" ELSE "written"]
  /\ UNCHANGED <<db, fr, last, edited, jobs, rjobs, jval, jedits, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval, redits, rlast, uedited>>

JobRemember(w) ==
  /\ jpc[w] = "written" /\ Fix = "remember"
  /\ fr' = jval[w] /\ jpc' = [jpc EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<db, file, last, edited, jobs, rjobs, jval, jedits, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval, redits, rlast, uedited>>

Landed(w) == IF Fix \in {"counters", "counters_read_only"} THEN edits = jedits[w] ELSE db = jval[w]

JobClearPending(w) ==
  /\ jpc[w] = "written" /\ Fix \in {"pending", "counters", "counters_read_only"}
  /\ pend' = IF Landed(w) THEN FALSE ELSE pend
  /\ fr' = IF Landed(w) THEN jval[w] ELSE fr
  /\ jpc' = [jpc EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<db, file, last, edited, jobs, rjobs, jval, jedits, jtries, claim, spc, sval, edits, spend, sedits, nedits, expiries, lost, rpc, rval, redits, rlast, uedited>>

JobClaim(w) ==
  /\ Claimed /\ jpc[w] = "idle" /\ jobs > 0
  /\ jobs' = jobs - 1
  /\ IF Fenced
       THEN /\ UNCHANGED <<jval, jedits>>
            /\ IF claim = 0
                 THEN /\ claim' = w /\ jpc' = [jpc EXCEPT ![w] = "renew"] /\ jtries' = [jtries EXCEPT ![w] = 1]
                      /\ IF Fix = "fenced_unmarked" \/ pend
                           THEN UNCHANGED <<edits, pend>>
                           ELSE /\ edits' = edits + 1 /\ pend' = TRUE
                      /\ UNCHANGED rjobs
                 ELSE /\ rjobs' = rjobs + 1
                      /\ UNCHANGED <<claim, jpc, jtries>>
                      /\ IF Fix = "fenced_unmarked" \/ pend
                           THEN UNCHANGED <<edits, pend>>
                           ELSE /\ edits' = edits + 1 /\ pend' = TRUE
       ELSE /\ UNCHANGED <<edits, pend, rjobs>>
            /\ IF claim = 0 \/ Fix = "unclaimed"
                 THEN /\ claim' = w /\ jpc' = [jpc EXCEPT ![w] = "loaded"]
                      /\ jval' = [jval EXCEPT ![w] = db] /\ jedits' = [jedits EXCEPT ![w] = edits]
                      /\ jtries' = [jtries EXCEPT ![w] = 1]
                 ELSE UNCHANGED <<claim, jpc, jval, jedits, jtries>>
  /\ UNCHANGED <<db, file, fr, last, edited, spc, sval, spend, sedits, nedits, expiries, lost, rpc, rval, redits, rlast, uedited>>

JobRetry(w) ==
  /\ Fenced /\ jpc[w] = "idle" /\ rjobs > 0
  /\ ~pend \/ claim = 0 \/ Fix = "fenced_retry_collides"
  /\ rjobs' = rjobs - 1
  /\ IF ~pend \/ claim # 0
       THEN UNCHANGED <<claim, jpc, jtries>>
       ELSE /\ claim' = w /\ jpc' = [jpc EXCEPT ![w] = "renew"] /\ jtries' = [jtries EXCEPT ![w] = 1]
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, jval, jedits, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval, redits, rlast, uedited>>

JobRenew(w) ==
  /\ Fenced /\ jpc[w] = "renew"
  /\ IF claim = w
       THEN /\ jpc' = [jpc EXCEPT ![w] = "loaded"]
            /\ jval' = [jval EXCEPT ![w] = db] /\ jedits' = [jedits EXCEPT ![w] = edits]
       ELSE /\ jpc' = [jpc EXCEPT ![w] = "release"]
            /\ UNCHANGED <<jval, jedits>>
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, rjobs, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval, redits, rlast, uedited>>

JobRecordClaimed(w) ==
  /\ Fix \in {"claimed", "unclaimed"} /\ jpc[w] = "written"
  /\ IF edits = jedits[w]
       THEN /\ pend' = FALSE
            /\ fr' = IF KeepsEdits THEN jval[w] ELSE fr
            /\ jpc' = [jpc EXCEPT ![w] = "release"]
            /\ UNCHANGED <<jval, jedits, jtries>>
       ELSE /\ UNCHANGED <<pend, fr>>
            /\ IF jtries[w] < Tries
                  THEN /\ jpc' = [jpc EXCEPT ![w] = "loaded"]
                       /\ jval' = [jval EXCEPT ![w] = db] /\ jedits' = [jedits EXCEPT ![w] = edits]
                       /\ jtries' = [jtries EXCEPT ![w] = jtries[w] + 1]
                  ELSE /\ jpc' = [jpc EXCEPT ![w] = "release"]
                       /\ UNCHANGED <<jval, jedits, jtries>>
  /\ UNCHANGED <<db, file, last, edited, jobs, rjobs, claim, spc, sval, edits, spend, sedits, nedits, expiries, lost, rpc, rval, redits, rlast, uedited>>

JobRecordFenced(w) ==
  /\ Fenced /\ jpc[w] = "written"
  /\ CASE (claim = w \/ ~TokenFenced) /\ edits = jedits[w] ->
            /\ pend' = FALSE
            /\ fr' = IF KeepsEdits THEN jval[w] ELSE fr
            /\ jpc' = [jpc EXCEPT ![w] = "release"]
            /\ UNCHANGED <<edits, jtries>>
       [] claim # w /\ TokenFenced ->
            /\ edits' = edits + 1 /\ pend' = TRUE
            /\ jpc' = [jpc EXCEPT ![w] = "release"]
            /\ UNCHANGED <<fr, jtries>>
       [] OTHER ->
            /\ UNCHANGED <<pend, fr, edits>>
            /\ IF jtries[w] < Tries
                  THEN /\ jpc' = [jpc EXCEPT ![w] = "renew"]
                       /\ jtries' = [jtries EXCEPT ![w] = jtries[w] + 1]
                  ELSE /\ jpc' = [jpc EXCEPT ![w] = "release"]
                       /\ UNCHANGED jtries
  /\ UNCHANGED <<db, file, last, edited, jobs, rjobs, jval, jedits, claim, spc, sval, spend, sedits, nedits, expiries, lost, rpc, rval, redits, rlast, uedited>>

JobRecord(w) == JobRecordClaimed(w) \/ JobRecordFenced(w)

JobRelease(w) ==
  /\ jpc[w] = "release"
  /\ claim' = IF claim = w THEN 0 ELSE claim
  /\ jpc' = [jpc EXCEPT ![w] = IF Fenced THEN "check" ELSE "idle"]
  /\ jobs' = IF ~Fenced /\ pend THEN jobs + 1 ELSE jobs
  /\ UNCHANGED <<db, file, fr, last, edited, rjobs, jval, jedits, jtries, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval, redits, rlast, uedited>>

JobCheck(w) ==
  /\ Fenced /\ jpc[w] = "check"
  /\ rjobs' = IF pend THEN rjobs + 1 ELSE rjobs
  /\ jpc' = [jpc EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, jval, jedits, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval, redits, rlast, uedited>>

Sweep ==
  /\ Fenced /\ pend /\ claim = 0 /\ jobs = 0 /\ rjobs = 0
  /\ rjobs' = 1
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, jpc, jval, jedits, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval, redits, rlast, uedited>>

LeaseExpire(w) ==
  /\ jpc[w] = "dead"
  /\ jpc' = [jpc EXCEPT ![w] = "idle"]
  /\ claim' = IF claim = w THEN 0 ELSE claim
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, rjobs, jval, jedits, jtries, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval, redits, rlast, uedited>>

ExpiresWhileAlive ==
  IF Fix = "claimed" \/ Stall THEN {"renew", "loaded", "written", "release"}
  ELSE {"renew", "written", "release"}

LiveExpire(w) ==
  /\ LiveExpiry /\ expiries < MaxExpiries
  /\ claim = w /\ jpc[w] \in ExpiresWhileAlive
  /\ claim' = 0 /\ expiries' = expiries + 1
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, rjobs, jpc, jval, jedits, jtries, spc, sval, edits, pend, spend, sedits, nedits, lost, rpc, rval, redits, rlast, uedited>>

MayLose == CanLose /\ (MaxLost = 0 \/ lost < MaxLost)
Lose == lost' = IF MaxLost = 0 THEN lost ELSE lost + 1

JobLost(w) ==
  /\ MayLose /\ Lose
  /\ \/ /\ jpc[w] = "idle" /\ jobs > 0 /\ jobs' = jobs - 1
        /\ UNCHANGED <<jpc, rjobs>>
     \/ /\ jpc[w] = "idle" /\ rjobs > 0 /\ rjobs' = rjobs - 1
        /\ UNCHANGED <<jpc, jobs>>
     \/ /\ jpc[w] \in {"renew", "loaded", "written", "release", "check"}
        /\ jpc' = [jpc EXCEPT ![w] = IF Claimed THEN "dead" ELSE "idle"]
        /\ UNCHANGED <<jobs, rjobs>>
  /\ UNCHANGED <<db, file, fr, last, edited, jval, jedits, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, rpc, rval, redits, rlast, uedited>>

JobFail(w) ==
  /\ Fenced /\ MayLose /\ Lose
  /\ jpc[w] = "loaded"
  /\ claim' = IF claim = w THEN 0 ELSE claim
  /\ jpc' = [jpc EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, rjobs, jval, jedits, jtries, spc, sval, edits, pend, spend, sedits, nedits, expiries, rpc, rval, redits, rlast, uedited>>

RestoreStart ==
  /\ Restores /\ rpc = "idle" /\ nedits < MaxEdits
  /\ IF Fenced /\ claim = 0
       THEN /\ claim' = RestoreId /\ rpc' = "held"
       ELSE /\ rpc' = "unheld" /\ UNCHANGED claim
  /\ nedits' = nedits + 1 /\ redits' = edits /\ rlast' = TRUE
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, rjobs, jpc, jval, jedits, jtries, spc, sval, edits, pend, spend, sedits, expiries, lost, rval, uedited>>

RestoreRead ==
  /\ rpc \in {"held", "unheld"}
  /\ rval' = file /\ rpc' = IF rpc = "held" THEN "read_held" ELSE "read_unheld"
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, rjobs, jpc, jval, jedits, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, redits, rlast, uedited>>

Holding == rpc \in {"read_held", "saved_held"} /\ claim = RestoreId

RestoreApply ==
  /\ rpc \in {"read_held", "read_unheld"} /\ ~SplitRestore
  /\ rpc' = "idle"
  /\ claim' = IF claim = RestoreId THEN 0 ELSE claim
  /\ IF Fenced
       THEN IF edits = redits
              THEN /\ db' = rval /\ fr' = rval /\ edits' = edits + 1 /\ pend' = ~Holding
                   /\ last' = IF rlast THEN rval ELSE last
                   /\ jobs' = IF Holding THEN jobs ELSE jobs + 1
                   /\ uedited' = FALSE
              ELSE /\ jobs' = jobs + 1
                   /\ UNCHANGED <<db, fr, edits, pend, last, uedited>>
       ELSE /\ db' = rval /\ fr' = rval /\ pend' = FALSE /\ uedited' = FALSE
            /\ last' = IF rlast THEN rval ELSE last
            /\ UNCHANGED <<edits, jobs>>
  /\ UNCHANGED <<file, edited, rjobs, jpc, jval, jedits, jtries, spc, sval, spend, sedits, nedits, expiries, lost, rval, redits, rlast>>

RestoreSave ==
  /\ SplitRestore /\ rpc \in {"read_held", "read_unheld"}
  /\ db' = rval /\ uedited' = FALSE /\ last' = IF rlast THEN rval ELSE last
  /\ rpc' = IF rpc = "read_held" THEN "saved_held" ELSE "saved_unheld"
  /\ UNCHANGED <<file, fr, edited, jobs, rjobs, jpc, jval, jedits, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rval, redits, rlast>>

RestoreEnd ==
  /\ rpc \in {"saved_held", "saved_unheld"}
  /\ edits' = edits + 1 /\ pend' = ~Holding
  /\ jobs' = IF Holding THEN jobs ELSE jobs + 1
  /\ rpc' = "ended"
  /\ UNCHANGED <<db, file, fr, last, edited, rjobs, jpc, jval, jedits, jtries, claim, spc, sval, spend, sedits, nedits, expiries, lost, rval, redits, rlast, uedited>>

RestoreMeta ==
  /\ rpc = "ended"
  /\ fr' = rval /\ rpc' = "idle"
  /\ claim' = IF claim = RestoreId THEN 0 ELSE claim
  /\ UNCHANGED <<db, file, last, edited, jobs, rjobs, jpc, jval, jedits, jtries, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rval, redits, rlast, uedited>>

ScanRead ==
  /\ spc = "idle"
  /\ sval' = file /\ spc' = "read" /\ spend' = pend /\ sedits' = edits
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, rjobs, jpc, jval, jedits, jtries, claim, edits, pend, nedits, expiries, lost, rpc, rval, redits, rlast, uedited>>

ScanApply ==
  /\ spc = "read"
  /\ LET skip == \/ (Fix = "edited" /\ edited)
                  \/ ((Fix \in {"pending", "counters", "claimed", "unclaimed"} \/ Fenced) /\ (spend \/ pend \/ sedits # edits))
                  \/ (Fix = "counters_read_only" /\ spend)
        kept == fr = NoFr /\ uedited
     IN /\ db' = IF sval # fr /\ ~skip /\ ~kept THEN sval ELSE db
        /\ fr' = IF Marked /\ skip THEN fr ELSE sval
  /\ edited' = FALSE /\ spc' = "idle"
  /\ UNCHANGED <<file, last, jobs, rjobs, jpc, jval, jedits, jtries, claim, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval, redits, rlast, uedited>>

Next ==
  \/ \E v \in Ratings : SetRating(v) \/ SetRatingOff(v)
  \/ LibraryWrite
  \/ \E w \in Workers : JobLoad(w) \/ JobWrite(w) \/ JobRemember(w) \/ JobClearPending(w)
                        \/ JobClaim(w) \/ JobRetry(w) \/ JobRenew(w) \/ JobRecord(w)
                        \/ JobRelease(w) \/ JobCheck(w) \/ LeaseExpire(w) \/ LiveExpire(w)
                        \/ JobLost(w) \/ JobFail(w)
  \/ Sweep \/ RestoreStart \/ RestoreRead \/ RestoreApply
  \/ RestoreSave \/ RestoreEnd \/ RestoreMeta
  \/ ScanRead \/ ScanApply

Spec == Init /\ [][Next]_vars

Fairness ==
  /\ WF_vars(\E w \in Workers : JobClaim(w))
  /\ WF_vars(\E w \in Workers : JobRetry(w))
  /\ \A w \in Workers :
       /\ WF_vars(JobRenew(w)) /\ WF_vars(JobWrite(w)) /\ WF_vars(JobRecord(w))
       /\ WF_vars(JobRelease(w)) /\ WF_vars(JobCheck(w)) /\ WF_vars(LeaseExpire(w))
  /\ WF_vars(Sweep) /\ WF_vars(RestoreRead) /\ WF_vars(RestoreApply)
  /\ WF_vars(RestoreSave) /\ WF_vars(RestoreEnd) /\ WF_vars(RestoreMeta)

FairSpec == Spec /\ Fairness

TypeOK ==
  /\ db \in Ratings /\ file \in Ratings /\ fr \in Ratings \cup {NoFr} /\ jobs \in Nat /\ rjobs \in Nat
  /\ claim \in Workers \cup {0, RestoreId}

\* A rescan never takes away the rating the user gave last.
NoRevert == db = last

\* Once nothing is pending, queued or running, the file holds the rating.
FileMatchesWhenSettled ==
  (KeepsEdits /\ ~pend /\ jobs = 0 /\ rjobs = 0 /\ rpc = "idle" /\ \A w \in Workers : jpc[w] \in {"idle", "dead"})
    => file = db

\* A rating whose write is pending is written in the end.
WriteLands == pend ~> ~pend
=============================================================================
