-------------------------- MODULE RatingWriteBack --------------------------
(* A rating edit, its write-back jobs on one or more workers, "Restore from
   file", and a rescan of the same file.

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

   Fix = "fenced" (the code), photo_writer._write_rating and
   api.metadata.rating_claim, with no database transaction open across
   ExifTool:
   JobClaim    claim_rating_write: UPDATE ... SET rating_writer = <token>,
               rating_writer_until = now + the lease WHERE the photo is free
               or its claim ended. A job that finds it claimed queues itself
               again for rating_writer_until (enqueue_task_at), so here it
               stays queued until the photo is free.
   JobRenew    renew_rating_write: UPDATE ... SET rating_writer_until = now +
               rating_write_lease WHERE rating_writer = <token>, then a short
               read of the rating and rating_edits. The lease is ExifTool's
               write timeout for the target (writer.write_timeout, after which
               the ExifTool process is killed) plus RATING_WRITE_MARGIN, so a
               live holder's claim cannot end while its write may still land.
               A holder that no longer has the claim stops.
   JobWrite    as above, no lock held.
   JobRecord   UPDATE ... SET rating_edits_written = <read> WHERE rating_edits
               = <read> AND rating_writer = <token>, and file_rating when it
               wrote. When an edit came meanwhile, renew, read and write again,
               at most Tries times (RATING_WRITE_TRIES). When the claim is
               gone (it ended and another job took it), its write may have
               landed after that job's: mark_rating_unwritten bumps
               rating_edits, so the rating counts as not written.
   JobRelease  release_rating_write: clear the claim WHERE rating_writer =
               <token>.
   JobCheck    when a write is still pending, queue a new job.
   JobFail     an ExifTool error: the job releases its claim and ends; the
               pending write is left to the sweep.
   Sweep       jobs.write_pending_ratings, hourly: a job for each photo whose
               write is pending and that nobody holds.
   LeaseExpire a claim of a killed worker ends.
   LiveExpire  with LiveExpiry, the claim of a live holder ends: its host slept
               or its database calls stalled longer than the lease. With
               "fenced" this is only possible outside the ExifTool write
               unless Stall (a host that sleeps during the write, or an
               ExifTool process that outlives its killed worker).
   RestoreStart, RestoreRead, RestoreApply
               with Restores, edits.revert_all ("Restore from file"): with
               "fenced" it claims the photo like a job, reads the file, sets
               the rating and file_rating to the file's, bumps rating_edits
               and, only while it still holds the claim, rating_edits_written
               with it (end_restored_rating); without the claim it leaves the
               write pending and queues one, so the holder or the new job
               writes the restored rating. With "claimed" (the code before
               this round) it sets rating_edits_written = rating_edits only.

   Fix = "claimed" (mutation, the code before this round): a fixed lease that
   is never renewed, a job that finds the photo claimed drops itself, the
   record checks rating_edits only, and the release queues a job when a write
   is pending. Fix = "unclaimed" (mutation): the same writer without the
   claim.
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
               and "fenced" the scan leaves the rating alone while a write is
               pending at its read or at its write, or when the rating was
               edited in between (PhotoMetadata._save_file_rating:
               UPDATE ... WHERE rating_edits = rating_edits_written = <read>).
               Fix = "counters_read_only" (mutation): only the mark at the
               read is checked.
   The file is never changed by another app in this model, so any move of
   photo.rating away from the user's last value is a revert. *)
EXTENDS Naturals

CONSTANTS Ratings, MaxEdits, Fix, CanLose, Workers, KeepsEdits, Tries,
          LiveExpiry, Stall, MaxExpiries, Restores, MaxLost

VARIABLES db, file, fr, last, edited, jobs, jpc, jval, jedits, jtries, claim,
          spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval

vars == <<db, file, fr, last, edited, jobs, jpc, jval, jedits, jtries, claim,
          spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval>>

RestoreId == 100
Fenced == Fix = "fenced"
Claimed == Fix \in {"claimed", "unclaimed", "fenced"}
Marked == Fix \in {"pending", "counters", "counters_read_only", "claimed", "unclaimed", "fenced"}

Init ==
  /\ db = 0 /\ file = 0 /\ fr = 0 /\ last = 0 /\ edited = FALSE /\ jobs = 0
  /\ jpc = [w \in Workers |-> "idle"] /\ jval = [w \in Workers |-> 0] /\ jedits = [w \in Workers |-> 0]
  /\ jtries = [w \in Workers |-> 0] /\ claim = 0
  /\ spc = "idle" /\ sval = 0 /\ edits = 0 /\ pend = FALSE /\ spend = FALSE /\ sedits = 0
  /\ nedits = 0 /\ expiries = 0 /\ lost = 0 /\ rpc = "idle" /\ rval = 0

SetRating(v) ==
  /\ nedits < MaxEdits /\ v # db
  /\ db' = v /\ last' = v /\ edited' = TRUE /\ jobs' = jobs + 1 /\ edits' = edits + 1
  /\ nedits' = nedits + 1 /\ pend' = TRUE
  /\ UNCHANGED <<file, fr, jpc, jval, jedits, jtries, claim, spc, sval, spend, sedits, expiries, lost, rpc, rval>>

JobLoad(w) ==
  /\ ~Claimed /\ jpc[w] = "idle" /\ jobs > 0
  /\ jval' = [jval EXCEPT ![w] = db] /\ jedits' = [jedits EXCEPT ![w] = edits]
  /\ jpc' = [jpc EXCEPT ![w] = "loaded"] /\ jobs' = jobs - 1
  /\ UNCHANGED <<db, file, fr, last, edited, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval>>

JobWrite(w) ==
  /\ jpc[w] = "loaded"
  /\ file' = IF KeepsEdits THEN jval[w] ELSE file
  /\ jpc' = [jpc EXCEPT ![w] = IF Fix = "none" \/ Fix = "edited" THEN "idle" ELSE "written"]
  /\ UNCHANGED <<db, fr, last, edited, jobs, jval, jedits, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval>>

JobRemember(w) ==
  /\ jpc[w] = "written" /\ Fix = "remember"
  /\ fr' = jval[w] /\ jpc' = [jpc EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<db, file, last, edited, jobs, jval, jedits, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval>>

Landed(w) == IF Fix \in {"counters", "counters_read_only"} THEN edits = jedits[w] ELSE db = jval[w]

JobClearPending(w) ==
  /\ jpc[w] = "written" /\ Fix \in {"pending", "counters", "counters_read_only"}
  /\ pend' = IF Landed(w) THEN FALSE ELSE pend
  /\ fr' = IF Landed(w) THEN jval[w] ELSE fr
  /\ jpc' = [jpc EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<db, file, last, edited, jobs, jval, jedits, jtries, claim, spc, sval, edits, spend, sedits, nedits, expiries, lost, rpc, rval>>

JobClaim(w) ==
  /\ Claimed /\ jpc[w] = "idle" /\ jobs > 0
  /\ Fenced => claim = 0
  /\ jobs' = jobs - 1
  /\ IF Fenced
       THEN /\ claim' = w /\ jpc' = [jpc EXCEPT ![w] = "renew"] /\ jtries' = [jtries EXCEPT ![w] = 1]
            /\ UNCHANGED <<jval, jedits>>
       ELSE IF claim = 0 \/ Fix = "unclaimed"
       THEN /\ claim' = w /\ jpc' = [jpc EXCEPT ![w] = "loaded"]
            /\ jval' = [jval EXCEPT ![w] = db] /\ jedits' = [jedits EXCEPT ![w] = edits]
            /\ jtries' = [jtries EXCEPT ![w] = 1]
       ELSE UNCHANGED <<claim, jpc, jval, jedits, jtries>>
  /\ UNCHANGED <<db, file, fr, last, edited, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval>>

JobRenew(w) ==
  /\ Fenced /\ jpc[w] = "renew"
  /\ IF claim = w
       THEN /\ jpc' = [jpc EXCEPT ![w] = "loaded"]
            /\ jval' = [jval EXCEPT ![w] = db] /\ jedits' = [jedits EXCEPT ![w] = edits]
       ELSE /\ jpc' = [jpc EXCEPT ![w] = "release"]
            /\ UNCHANGED <<jval, jedits>>
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval>>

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
  /\ UNCHANGED <<db, file, last, edited, jobs, claim, spc, sval, edits, spend, sedits, nedits, expiries, lost, rpc, rval>>

JobRecordFenced(w) ==
  /\ Fenced /\ jpc[w] = "written"
  /\ CASE claim = w /\ edits = jedits[w] ->
            /\ pend' = FALSE
            /\ fr' = IF KeepsEdits THEN jval[w] ELSE fr
            /\ jpc' = [jpc EXCEPT ![w] = "release"]
            /\ UNCHANGED <<edits, jtries>>
       [] claim # w ->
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
  /\ UNCHANGED <<db, file, last, edited, jobs, jval, jedits, claim, spc, sval, spend, sedits, nedits, expiries, lost, rpc, rval>>

JobRecord(w) == JobRecordClaimed(w) \/ JobRecordFenced(w)

JobRelease(w) ==
  /\ jpc[w] = "release"
  /\ claim' = IF claim = w THEN 0 ELSE claim
  /\ jpc' = [jpc EXCEPT ![w] = IF Fenced THEN "check" ELSE "idle"]
  /\ jobs' = IF ~Fenced /\ pend THEN jobs + 1 ELSE jobs
  /\ UNCHANGED <<db, file, fr, last, edited, jval, jedits, jtries, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval>>

JobCheck(w) ==
  /\ Fenced /\ jpc[w] = "check"
  /\ jobs' = IF pend THEN jobs + 1 ELSE jobs
  /\ jpc' = [jpc EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<db, file, fr, last, edited, jval, jedits, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval>>

Sweep ==
  /\ Fenced /\ pend /\ claim = 0 /\ jobs = 0
  /\ jobs' = 1
  /\ UNCHANGED <<db, file, fr, last, edited, jpc, jval, jedits, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval>>

LeaseExpire(w) ==
  /\ jpc[w] = "dead"
  /\ jpc' = [jpc EXCEPT ![w] = "idle"]
  /\ claim' = IF claim = w THEN 0 ELSE claim
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, jval, jedits, jtries, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval>>

ExpiresWhileAlive ==
  IF Fix = "claimed" \/ Stall THEN {"renew", "loaded", "written", "release"}
  ELSE {"renew", "written", "release"}

LiveExpire(w) ==
  /\ LiveExpiry /\ expiries < MaxExpiries
  /\ claim = w /\ jpc[w] \in ExpiresWhileAlive
  /\ claim' = 0 /\ expiries' = expiries + 1
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, jpc, jval, jedits, jtries, spc, sval, edits, pend, spend, sedits, nedits, lost, rpc, rval>>

MayLose == CanLose /\ (MaxLost = 0 \/ lost < MaxLost)
Lose == lost' = IF MaxLost = 0 THEN lost ELSE lost + 1

JobLost(w) ==
  /\ MayLose /\ Lose
  /\ \/ /\ jpc[w] = "idle" /\ jobs > 0 /\ jobs' = jobs - 1
        /\ UNCHANGED jpc
     \/ /\ jpc[w] \in {"renew", "loaded", "written", "release", "check"}
        /\ jpc' = [jpc EXCEPT ![w] = IF Claimed THEN "dead" ELSE "idle"]
        /\ UNCHANGED jobs
  /\ UNCHANGED <<db, file, fr, last, edited, jval, jedits, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, rpc, rval>>

JobFail(w) ==
  /\ Fenced /\ MayLose /\ Lose
  /\ jpc[w] = "loaded"
  /\ claim' = IF claim = w THEN 0 ELSE claim
  /\ jpc' = [jpc EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, jval, jedits, jtries, spc, sval, edits, pend, spend, sedits, nedits, expiries, rpc, rval>>

RestoreStart ==
  /\ Restores /\ rpc = "idle" /\ nedits < MaxEdits
  /\ IF Fenced /\ claim = 0
       THEN /\ claim' = RestoreId /\ rpc' = "held"
       ELSE /\ rpc' = "unheld" /\ UNCHANGED claim
  /\ nedits' = nedits + 1
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, jpc, jval, jedits, jtries, spc, sval, edits, pend, spend, sedits, expiries, lost, rval>>

RestoreRead ==
  /\ rpc \in {"held", "unheld"}
  /\ rval' = file /\ rpc' = IF rpc = "held" THEN "read_held" ELSE "read_unheld"
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, jpc, jval, jedits, jtries, claim, spc, sval, edits, pend, spend, sedits, nedits, expiries, lost>>

RestoreApply ==
  /\ rpc \in {"read_held", "read_unheld"}
  /\ db' = rval /\ last' = rval /\ fr' = rval /\ rpc' = "idle"
  /\ IF Fenced
       THEN LET ended == rpc = "read_held" /\ claim = RestoreId
            IN /\ edits' = edits + 1 /\ pend' = ~ended
               /\ jobs' = IF ended THEN jobs ELSE jobs + 1
               /\ claim' = IF claim = RestoreId THEN 0 ELSE claim
       ELSE /\ pend' = FALSE /\ UNCHANGED <<edits, jobs, claim>>
  /\ UNCHANGED <<file, edited, jpc, jval, jedits, jtries, spc, sval, spend, sedits, nedits, expiries, lost, rval>>

ScanRead ==
  /\ spc = "idle"
  /\ sval' = file /\ spc' = "read" /\ spend' = pend /\ sedits' = edits
  /\ UNCHANGED <<db, file, fr, last, edited, jobs, jpc, jval, jedits, jtries, claim, edits, pend, nedits, expiries, lost, rpc, rval>>

ScanApply ==
  /\ spc = "read"
  /\ LET skip == \/ (Fix = "edited" /\ edited)
                  \/ (Fix \in {"pending", "counters", "claimed", "unclaimed", "fenced"} /\ (spend \/ pend \/ sedits # edits))
                  \/ (Fix = "counters_read_only" /\ spend)
     IN /\ db' = IF sval # fr /\ ~skip THEN sval ELSE db
        /\ fr' = IF Marked /\ skip THEN fr ELSE sval
  /\ edited' = FALSE /\ spc' = "idle"
  /\ UNCHANGED <<file, last, jobs, jpc, jval, jedits, jtries, claim, sval, edits, pend, spend, sedits, nedits, expiries, lost, rpc, rval>>

Next ==
  \/ \E v \in Ratings : SetRating(v)
  \/ \E w \in Workers : JobLoad(w) \/ JobWrite(w) \/ JobRemember(w) \/ JobClearPending(w)
                        \/ JobClaim(w) \/ JobRenew(w) \/ JobRecord(w) \/ JobRelease(w)
                        \/ JobCheck(w) \/ LeaseExpire(w) \/ LiveExpire(w)
                        \/ JobLost(w) \/ JobFail(w)
  \/ Sweep \/ RestoreStart \/ RestoreRead \/ RestoreApply
  \/ ScanRead \/ ScanApply

Spec == Init /\ [][Next]_vars

Fairness ==
  /\ WF_vars(\E w \in Workers : JobClaim(w))
  /\ \A w \in Workers :
       /\ WF_vars(JobRenew(w)) /\ WF_vars(JobWrite(w)) /\ WF_vars(JobRecord(w))
       /\ WF_vars(JobRelease(w)) /\ WF_vars(JobCheck(w)) /\ WF_vars(LeaseExpire(w))
  /\ WF_vars(Sweep) /\ WF_vars(RestoreRead) /\ WF_vars(RestoreApply)

FairSpec == Spec /\ Fairness

TypeOK ==
  /\ db \in Ratings /\ file \in Ratings /\ fr \in Ratings /\ jobs \in Nat
  /\ claim \in Workers \cup {0, RestoreId}

\* A rescan never takes away the rating the user gave last.
NoRevert == db = last

\* Once nothing is pending, queued or running, the file holds the rating.
FileMatchesWhenSettled ==
  (KeepsEdits /\ ~pend /\ jobs = 0 /\ rpc = "idle" /\ \A w \in Workers : jpc[w] \in {"idle", "dead"})
    => file = db

\* A rating whose write is pending is written in the end.
WriteLands == pend ~> ~pend
=============================================================================
