---- MODULE NaturePack ----
EXTENDS Naturals

CONSTANTS MaxToggles, MaxRemoves, MaxStarts, MaxWrites, GuardOnDisk, CancelOnRemove

VARIABLES enabled, onDisk, rows, job, cancelled, remover, removed, afterRemove, stray,
          toggles, removes, starts, writes

vars == <<enabled, onDisk, rows, job, cancelled, remover, removed, afterRemove, stray,
          toggles, removes, starts, writes>>

TypeOK ==
  /\ enabled \in BOOLEAN /\ onDisk \in BOOLEAN /\ rows \in BOOLEAN
  /\ job \in {"idle", "running", "fetched"} /\ cancelled \in BOOLEAN
  /\ remover \in {"idle", "files"} /\ removed \in BOOLEAN /\ afterRemove \in BOOLEAN
  /\ stray \in Nat /\ toggles \in Nat /\ removes \in Nat /\ starts \in Nat /\ writes \in Nat

TagUsesNature == rows /\ (GuardOnDisk => onDisk)

Init ==
  /\ enabled = FALSE /\ onDisk = FALSE /\ rows = FALSE
  /\ job = "idle" /\ cancelled = FALSE
  /\ remover = "idle" /\ removed = FALSE /\ afterRemove = FALSE /\ stray = 0
  /\ toggles = 0 /\ removes = 0 /\ starts = 0 /\ writes = 0

Enable ==
  /\ toggles < MaxToggles
  /\ enabled' = TRUE /\ removed' = FALSE /\ afterRemove' = FALSE /\ stray' = 0
  /\ toggles' = toggles + 1
  /\ UNCHANGED <<onDisk, rows, job, cancelled, remover, removes, starts, writes>>

Disable ==
  /\ toggles < MaxToggles /\ enabled
  /\ enabled' = FALSE /\ toggles' = toggles + 1
  /\ UNCHANGED <<onDisk, rows, job, cancelled, remover, removed, afterRemove, stray, removes, starts, writes>>

Download ==
  /\ enabled /\ ~onDisk
  /\ onDisk' = TRUE
  /\ UNCHANGED <<enabled, rows, job, cancelled, remover, removed, afterRemove, stray, toggles, removes, starts, writes>>

Start ==
  /\ enabled /\ onDisk /\ job = "idle" /\ starts < MaxStarts
  /\ job' = "running" /\ cancelled' = FALSE /\ starts' = starts + 1
  /\ UNCHANGED <<enabled, onDisk, rows, remover, removed, afterRemove, stray, toggles, removes, writes>>

Fetch ==
  /\ job = "running" /\ writes < MaxWrites
  /\ job' = "fetched"
  /\ UNCHANGED <<enabled, onDisk, rows, cancelled, remover, removed, afterRemove, stray, toggles, removes, starts, writes>>

Write ==
  /\ job = "fetched"
  /\ rows' = TRUE /\ writes' = writes + 1
  /\ stray' = IF afterRemove THEN stray + 1 ELSE stray
  /\ job' = IF cancelled THEN "idle" ELSE "running"
  /\ UNCHANGED <<enabled, onDisk, cancelled, remover, removed, afterRemove, toggles, removes, starts>>

Finish ==
  /\ job = "running"
  /\ job' = "idle"
  /\ UNCHANGED <<enabled, onDisk, rows, cancelled, remover, removed, afterRemove, stray, toggles, removes, starts, writes>>

RemoveDb ==
  /\ remover = "idle" /\ removes < MaxRemoves
  /\ enabled' = FALSE /\ rows' = FALSE /\ afterRemove' = TRUE
  /\ cancelled' = IF CancelOnRemove /\ job # "idle" THEN TRUE ELSE cancelled
  /\ remover' = "files" /\ removes' = removes + 1
  /\ UNCHANGED <<onDisk, job, removed, stray, toggles, starts, writes>>

RemoveFiles ==
  /\ remover = "files"
  /\ onDisk' = FALSE /\ removed' = afterRemove /\ remover' = "idle"
  /\ UNCHANGED <<enabled, rows, job, cancelled, afterRemove, stray, toggles, removes, starts, writes>>

Next ==
  Enable \/ Disable \/ Download \/ Start \/ Fetch \/ Write \/ Finish \/ RemoveDb \/ RemoveFiles

Spec == Init /\ [][Next]_vars

NoNatureAfterRemove == removed => ~TagUsesNature

AtMostOneStrayBatch == stray <= 1

====
