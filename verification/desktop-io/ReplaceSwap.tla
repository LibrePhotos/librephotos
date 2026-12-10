---------------------------- MODULE ReplaceSwap ----------------------------
(* One rewrite of a photo on Windows: filelock.rs swap_in, after the temp file
   holds the new content and the stamp check passed.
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
           no photo but bak: bak is renamed back, tmp goes, the save fails;
           no photo, no bak, tmp: tmp is renamed to the photo.
           Without Recover the temp file is removed and the error returned.
   Crash   the app is killed at any step; the next write of the file
           (sweep_stale_temps) removes old temp files, and old backups only
           while the photo exists (any old backup with SweepAny).
   Promises: when the call returns, the photo has the content the result
   names (Truthful) and no temp or backup file is left (NoLeftovers); after a
   crash the photo is at its name or its backup (NeverLost).                  *)
EXTENDS Naturals

CONSTANTS Backup, Recover, SweepAny, Crashes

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
       THEN Finish(Drop(Move(files, "bak", "photo"), {"tmp"}), "err")
     ELSE IF Has("tmp")
       THEN Finish(Move(files, "tmp", "photo"), "ok")
     ELSE Finish(files, "err")
  /\ UNCHANGED crashed

Crash ==
  /\ Crashes /\ ~crashed /\ pc \in {"first", "second", "cleanup", "failed"}
  /\ pc' = "dead" /\ crashed' = TRUE
  /\ UNCHANGED <<files, result>>

Sweep ==
  /\ pc = "dead"
  /\ files' = Drop(files, {"tmp"} \cup (IF Has("photo") \/ SweepAny THEN {"bak"} ELSE {}))
  /\ pc' = "swept"
  /\ UNCHANGED <<result, crashed>>

Next == First \/ Second \/ Cleanup \/ Settle \/ Crash \/ Sweep

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ files \in [Names -> {"none", "old", "new"}]
  /\ pc \in {"first", "second", "cleanup", "failed", "done", "dead", "swept"}
  /\ result \in {"none", "ok", "err"}

Truthful == pc = "done" => files["photo"] = IF result = "ok" THEN "new" ELSE "old"
NoLeftovers == pc = "done" => ~Has("tmp") /\ ~Has("bak") /\ ~Has("hidden")
NeverLost == Has("photo") \/ Has("bak")
=============================================================================
