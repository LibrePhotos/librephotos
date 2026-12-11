---------------------------- MODULE ReplaceSwap ----------------------------
(* One rewrite of a photo or sidecar on Windows: filelock.rs swap_in, after
   the temp file holds the new content and the stamp check passed, then the
   next save of that file.
   ReplaceFileW(photo, tmp, bak) is two renames inside the OS:
     First   the photo is moved aside: to <photo>.<pid>-<n>.lpview-bak with
             Backup, else to a name of the OS's own that the app never learns.
     Second  the temp file is renamed to the photo's name.
   Either rename can fail (ERROR_UNABLE_TO_REMOVE_REPLACED, ..._MOVE_REPLACEMENT,
   ..._MOVE_REPLACEMENT_2); success removes the backup (Cleanup).
   Settle  with Recover, settle_failed_replace looks at which names exist:
           photo and tmp: nothing moved, a plain rename finishes the save
             (or fails and the temp file goes);
           photo, tmp and bak: tmp and bak go;
           photo without tmp: the swap happened, bak goes;
           no photo but bak: bak is renamed back (rename_retrying), then tmp
             goes; with RestoreFails every try can fail, the error names the
             backup ("aside") and tmp stays as the mark of a cut-off swap;
           no photo, no bak, tmp: tmp is renamed to the photo.
           Without Recover the temp file is removed and the error returned.
   Crash   the app is killed at any step. A crash after Second leaves the
           file and a stale backup; a failed backup removal after a success
           (remove_temp ignores it) leaves the same state.
   Delete  the user deletes or moves the file while no save runs.
   NextSave the next save of the file: lock_all_for_write puts a backup back
           when the file is missing (Restore) and, with Paired, only when the
           temp file of the same <pid>-<n> is there too, which only a swap cut
           off between its two renames leaves (the watcher's restore_orphans
           takes that lock only for a rename of the file to its own backup
           name). When the put-back rename fails (RestoreFails) the save stops
           with an error naming the backup (Abort). While the file exists,
           tidy removes every backup and old temp files. A save into a missing
           sidecar starts a new packet ("fresh") without the old content.
   Promises: when the call returns, the file has the content its result names
   (Truthful) and, when it is there, no temp or backup is left
   (NoLeftovers); the file or its backup always exists (NeverLost); the next
   save starts from the file's own content (Kept); a file the user deleted
   is not brought back (DeletedStaysDeleted).                                 *)
EXTENDS Naturals

CONSTANTS Backup, Recover, Restore, RestoreFails, Crashes, Paired, Abort, Deletes

Names == {"photo", "tmp", "bak", "hidden"}

VARIABLES files, pc, result, crashed, deleted

vars == <<files, pc, result, crashed, deleted>>

Init ==
  /\ files = [n \in Names |-> CASE n = "photo" -> "old" [] n = "tmp" -> "new" [] OTHER -> "none"]
  /\ pc = "first" /\ result = "none" /\ crashed = FALSE /\ deleted = FALSE

Has(n) == files[n] # "none"
Move(f, from, to) == [f EXCEPT ![to] = f[from], ![from] = "none"]
Drop(f, S) == [n \in Names |-> IF n \in S THEN "none" ELSE f[n]]
Aside == IF Backup THEN "bak" ELSE "hidden"

First ==
  /\ pc = "first"
  /\ \/ files' = Move(files, "photo", Aside) /\ pc' = "second"
     \/ UNCHANGED files /\ pc' = "failed"
  /\ UNCHANGED <<result, crashed, deleted>>

Second ==
  /\ pc = "second"
  /\ \/ files' = Move(files, "tmp", "photo") /\ pc' = "cleanup"
     \/ UNCHANGED files /\ pc' = "failed"
  /\ UNCHANGED <<result, crashed, deleted>>

Cleanup ==
  /\ pc = "cleanup"
  /\ files' = Drop(files, {"bak", "hidden"})
  /\ pc' = "done" /\ result' = "ok"
  /\ UNCHANGED <<crashed, deleted>>

Finish(f, r) == files' = f /\ result' = r /\ pc' = "done"

Settle ==
  /\ pc = "failed"
  /\ IF ~Recover
       THEN Finish(Drop(files, {"tmp"}), "err")
     ELSE IF Has("photo") /\ Has("tmp") /\ ~Has("bak")
       THEN \/ Finish(Move(files, "tmp", "photo"), "ok")
            \/ Finish(Drop(files, {"tmp"}), "err")
     ELSE IF Has("photo") /\ Has("tmp")
       THEN Finish(Drop(files, {"tmp", "bak"}), "err")
     ELSE IF Has("photo")
       THEN Finish(Drop(files, {"bak"}), "ok")
     ELSE IF Has("bak")
       THEN \/ Finish(Drop(Move(files, "bak", "photo"), {"tmp"}), "err")
            \/ RestoreFails /\ Finish(files, "aside")
     ELSE IF Has("tmp")
       THEN Finish(Move(files, "tmp", "photo"), "ok")
     ELSE Finish(files, "err")
  /\ UNCHANGED <<crashed, deleted>>

Crash ==
  /\ Crashes /\ ~crashed /\ pc \in {"first", "second", "cleanup", "failed"}
  /\ pc' = "dead" /\ crashed' = TRUE
  /\ UNCHANGED <<files, result, deleted>>

Delete ==
  /\ Deletes /\ ~deleted /\ pc \in {"done", "dead"} /\ Has("photo")
  /\ files' = Drop(files, {"photo"}) /\ deleted' = TRUE
  /\ UNCHANGED <<pc, result, crashed>>

PutBack == Restore /\ ~Has("photo") /\ Has("bak") /\ (Has("tmp") \/ ~Paired)
Swept(f) == IF f["photo"] # "none" THEN Drop(f, {"tmp", "bak"}) ELSE f
Saved(f) == IF f["photo"] = "none" THEN [f EXCEPT !["photo"] = "fresh"] ELSE f
Save(f) == files' = Saved(Swept(f)) /\ pc' = "saved"

NextSave ==
  /\ pc \in {"done", "dead"}
  /\ IF PutBack
       THEN \/ Save(Drop(Move(files, "bak", "photo"), {"tmp"}))
            \/ RestoreFails /\ Abort /\ UNCHANGED files /\ pc' = "aborted"
            \/ RestoreFails /\ ~Abort /\ Save(files)
       ELSE Save(files)
  /\ UNCHANGED <<result, crashed, deleted>>

Next == First \/ Second \/ Cleanup \/ Settle \/ Crash \/ Delete \/ NextSave

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ files \in [Names -> {"none", "old", "new", "fresh"}]
  /\ pc \in {"first", "second", "cleanup", "failed", "done", "dead", "saved", "aborted"}
  /\ result \in {"none", "ok", "err", "aside"}
  /\ deleted \in BOOLEAN

Truthful ==
  pc = "done" /\ ~deleted =>
    CASE result = "ok" -> files["photo"] = "new"
      [] result = "err" -> files["photo"] = "old"
      [] OTHER -> files["photo"] = "none" /\ files["bak"] = "old"
NoLeftovers == pc = "done" /\ Has("photo") => ~Has("tmp") /\ ~Has("bak") /\ ~Has("hidden")
NeverLost == pc # "saved" /\ ~deleted => Has("photo") \/ Has("bak")
Kept == pc = "saved" /\ ~deleted => files["photo"] \in {"old", "new"}
DeletedStaysDeleted == deleted => files["photo"] \in {"none", "fresh"}
=============================================================================
