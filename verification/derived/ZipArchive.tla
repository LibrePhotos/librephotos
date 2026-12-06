---------------------------- MODULE ZipArchive ----------------------------
(* One download archive (photos/zip_downloads.py, views/zip_downloads.py).

   Claim        zip_photos_task: LongRunningJob.claim; a task delivered again
                after a kill gets None (started_at is set) and returns.
   WritePart    the ZipFile is streamed into <name>.zip.part.
   Publish      os.replace(part, final).
   Complete     lrj.complete(): the poll answers SUCCESS.
   Schedule     schedule_once("...delete_zip_file", at=now + 1 day).
   Kill         the worker dies at any point of the task; the task is
                delivered again (Redeliver).
   Download     the web client (useDownloadPhotosMutation) saw SUCCESS and
                fetches the archive (saveMediaFile: the whole body), then
   ClientDelete DELETE /api/delete/zip/<uuid>.
   ScheduledDelete  delete_zip_file, a day after Schedule: no download runs
                then (the client downloads right after SUCCESS).
   SweepPart    _remove_abandoned_partial_zips (at the next archive build):
                a .part untouched for a day.
   Sweep = TRUE: the code since 1.8.0 (_remove_abandoned_zips) -- that sweep also removes finished archives older
   than a day.  SweepSparesDownload = FALSE is the mutation: a sweep that
   removes an archive a download is reading (only the day-old rule keeps
   that from happening: the client downloads at once). *)
EXTENDS Naturals

CONSTANTS MaxDeliveries, Sweep, SweepSparesDownload

VARIABLES pc, deliveries, claimed, part, final, done, scheduled, client

vars == <<pc, deliveries, claimed, part, final, done, scheduled, client>>

TypeOK ==
  /\ pc \in {"queued", "claimed", "written", "published", "completed", "gone"}
  /\ deliveries \in 1..MaxDeliveries
  /\ client \in {"polling", "downloading", "saved", "deleted"}

Init ==
  /\ pc = "queued" /\ deliveries = 1 /\ claimed = FALSE
  /\ part = FALSE /\ final = FALSE /\ done = FALSE /\ scheduled = FALSE
  /\ client = "polling"

Claim ==
  /\ pc = "queued"
  /\ IF claimed THEN pc' = "gone" ELSE pc' = "claimed"
  /\ claimed' = TRUE
  /\ UNCHANGED <<deliveries, part, final, done, scheduled, client>>

WritePart ==
  /\ pc = "claimed" /\ part' = TRUE /\ pc' = "written"
  /\ UNCHANGED <<deliveries, claimed, final, done, scheduled, client>>

Publish ==
  /\ pc = "written" /\ part' = FALSE /\ final' = TRUE /\ pc' = "published"
  /\ UNCHANGED <<deliveries, claimed, done, scheduled, client>>

Complete ==
  /\ pc = "published" /\ done' = TRUE /\ pc' = "completed"
  /\ UNCHANGED <<deliveries, claimed, part, final, scheduled, client>>

Schedule ==
  /\ pc = "completed" /\ scheduled' = TRUE /\ pc' = "gone"
  /\ UNCHANGED <<deliveries, claimed, part, final, done, client>>

Kill ==
  /\ pc \in {"claimed", "written", "published", "completed"}
  /\ deliveries < MaxDeliveries
  /\ pc' = "queued" /\ deliveries' = deliveries + 1
  /\ UNCHANGED <<claimed, part, final, done, scheduled, client>>

Download ==
  /\ client = "polling" /\ done /\ final
  /\ client' = "downloading"
  /\ UNCHANGED <<pc, deliveries, claimed, part, final, done, scheduled>>

Saved ==
  /\ client = "downloading" /\ client' = "saved"
  /\ UNCHANGED <<pc, deliveries, claimed, part, final, done, scheduled>>

ClientDelete ==
  /\ client = "saved" /\ final' = FALSE /\ client' = "deleted"
  /\ UNCHANGED <<pc, deliveries, claimed, part, done, scheduled>>

ScheduledDelete ==
  /\ scheduled /\ client # "downloading"
  /\ final' = FALSE /\ scheduled' = FALSE
  /\ UNCHANGED <<pc, deliveries, claimed, part, done, client>>

SweepFiles ==
  /\ pc = "gone" /\ (SweepSparesDownload => client # "downloading")
  /\ (part \/ (Sweep /\ final))
  /\ part' = FALSE /\ final' = IF Sweep THEN FALSE ELSE final
  /\ UNCHANGED <<pc, deliveries, claimed, done, scheduled, client>>

\* The client stops following a download (cancelPhotoDownloads, a closed tab).
Leave ==
  /\ client = "polling" /\ client' = "deleted"
  /\ UNCHANGED <<pc, deliveries, claimed, part, final, done, scheduled>>

Next == Claim \/ WritePart \/ Publish \/ Complete \/ Schedule \/ Kill
        \/ Download \/ Saved \/ ClientDelete \/ ScheduledDelete \/ SweepFiles \/ Leave

Spec == Init /\ [][Next]_vars /\ WF_vars(Next)
          /\ WF_vars(Claim) /\ WF_vars(WritePart) /\ WF_vars(Publish) /\ WF_vars(Complete)
          /\ WF_vars(Schedule) /\ WF_vars(ScheduledDelete) /\ WF_vars(SweepFiles)
          /\ WF_vars(ClientDelete) /\ WF_vars(Saved)

\* A download that started reads a whole archive: nothing deletes it meanwhile.
NotDeletedWhileDownloading == client = "downloading" => final

\* No archive and no part-file stays on disk for good.
EventuallyNoArchive == <>[](~final /\ ~part)
=============================================================================
