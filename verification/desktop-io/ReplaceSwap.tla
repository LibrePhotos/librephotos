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
           no photo but bak: tmp goes and bak is renamed back (rename_retrying);
             with RestoreFails every try can fail, and the error names the
             backup ("aside");
           no photo, no bak, tmp: tmp is renamed to the photo.
           Without Recover the temp file is removed and the error returned.
   Crash   the app is killed at any step.
   NextSave the next save of the file: lock_all puts the newest backup back
           when the file is missing (Restore; the watcher does the same when
           it sees the file go), sweep_stale_temps removes old temp files and
           backups only while the file exists, and a save into a missing
           sidecar starts a new packet ("fresh") without the old content.
   Promises: when the call returns, the file has the content its result names
   (Truthful) and, when it is there, no temp or backup is left
   (NoLeftovers); the file or its backup always exists (NeverLost); the next
   save starts from the file's own content (Kept).                            *)
EXTENDS Naturals

CONSTANTS Backup, Recover, Restore, RestoreFails, Crashes

Names == {"photo", "tmp", "bak", "hidden"}

VARIABLES files, pc, result, crashed

vars == <<files, pc, result, crashed>>

Init ==
  /\ files = [n \in Names |-> CASE n = "photo" -> "old" [] n = "tmp" -> "new" [] OTHER -> "none"]
  /\ pc = "first" /\ result = "none" /\ crashed = FALSE

Has(n) == files[n] # "none"
Move(f, from, to) == [f EXCEPT ![to] = f[from], ![from] = "none"]
Drop(f, S) == [n \in Names |-> IF n \in S THEN "none" ELSE f[n]]
Aside == IF Backup THEN "bak" ELSE "hidden"

First ==
  /\ pc = "first"
  /\ \/ files' = Move(files, "photo", Aside) /\ pc' = "second"
     \/ UNCHANGED files /\ pc' = "failed"
  /\ UNCHANGED <<result, crashed>>

Second ==
  /\ pc = "second"
  /\ \/ files' = Move(files, "tmp", "photo") /\ pc' = "cleanup"
     \/ UNCHANGED files /\ pc' = "failed"
  /\ UNCHANGED <<result, crashed>>

Cleanup ==
  /\ pc = "cleanup"
  /\ files' = Drop(files, {"bak", "hidden"})
  /\ pc' = "done" /\ result' = "ok"
  /\ UNCHANGED crashed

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
            \/ RestoreFails /\ Finish(Drop(files, {"tmp"}), "aside")
     ELSE IF Has("tmp")
       THEN Finish(Move(files, "tmp", "photo"), "ok")
     ELSE Finish(files, "err")
  /\ UNCHANGED crashed

Crash ==
  /\ Crashes /\ ~crashed /\ pc \in {"first", "second", "cleanup", "failed"}
  /\ pc' = "dead" /\ crashed' = TRUE
  /\ UNCHANGED <<files, result>>

Restored == IF Restore /\ ~Has("photo") /\ Has("bak") THEN Move(files, "bak", "photo") ELSE files
Swept(f) == IF f["photo"] # "none" THEN Drop(f, {"tmp", "bak"}) ELSE f
Saved(f) == IF f["photo"] = "none" THEN [f EXCEPT !["photo"] = "fresh"] ELSE f

NextSave ==
  /\ pc \in {"done", "dead"}
  /\ files' = Saved(Swept(Restored))
  /\ pc' = "saved"
  /\ UNCHANGED <<result, crashed>>

Next == First \/ Second \/ Cleanup \/ Settle \/ Crash \/ NextSave

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ files \in [Names -> {"none", "old", "new", "fresh"}]
  /\ pc \in {"first", "second", "cleanup", "failed", "done", "dead", "saved"}
  /\ result \in {"none", "ok", "err", "aside"}

Truthful ==
  pc = "done" =>
    CASE result = "ok" -> files["photo"] = "new"
      [] result = "err" -> files["photo"] = "old"
      [] OTHER -> files["photo"] = "none" /\ files["bak"] = "old"
NoLeftovers == pc = "done" /\ Has("photo") => ~Has("tmp") /\ ~Has("bak") /\ ~Has("hidden")
NeverLost == pc # "saved" => Has("photo") \/ Has("bak")
Kept == pc = "saved" => files["photo"] \in {"old", "new"}
=============================================================================
