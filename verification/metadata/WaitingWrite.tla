---- MODULE WaitingWrite ----
\* Promise (docs user-guide/library.md, "Photos on an external drive"): an edit
\* is written only into the files of the drive with the photos, never into a
\* file of the same name on another drive, and an edit made while that drive is
\* away is written when it is back.
\*
\* One photo, one field, one file. drive is what is connected under the letter:
\* "mine", "stranger" (another drive with a file of the same name) or "none".
\* db is the number of the last edit, file the edit in the file on my drive.
\* A task is write_photo_fields (api/metadata/jobs.py), queued by each edit; a
\* retry is retry_waiting_writes, queued by the sweep. Both hold the file claim
\* from the check of the drive to the end of the write (write_holding_file).
\* row is the WaitingWrite row: 0 without one, else the token of the edit.
\*
\* Guard: refuse_wrong_drive before the write. Keeps: a refused write leaves a
\* row (write_when_back). Token: the retry deletes only the row it read
\* (end_waiting). AwayIsAFailure: a retry that finds no drive counts like one
\* that ExifTool refuses (count_waiting_failure).
\*
\* Model assumptions: another drive does not take the place of mine between the
\* check and the end of the write; pulling mine out at that moment is modelled
\* (noticing_a_drive_pulled_out). A drive is known by right_drive.py; what it
\* takes for the same drive is in scanning/ScanOtherDrive and DriveSwitch. A
\* write that ExifTool refuses on my drive happens only to retries, MaxFails
\* times: for a task it is logged as before.
EXTENDS Naturals, FiniteSets

CONSTANTS Workers, MaxEdits, MaxSwaps, MaxKills, MaxFails, GivesUpAfter,
          Guard, Keeps, Token, AwayIsAFailure

VARIABLES drive, db, file, stranger, tasks, retry, row, next, failures, at,
          kind, read, value, swaps, kills, fails

vars == <<drive, db, file, stranger, tasks, retry, row, next, failures, at,
          kind, read, value, swaps, kills, fails>>

TypeOK ==
  /\ drive \in {"mine", "stranger", "none"}
  /\ db \in 0..MaxEdits /\ file \in 0..MaxEdits
  /\ stranger \in BOOLEAN /\ retry \in BOOLEAN
  /\ tasks \in 0..(MaxEdits + MaxKills)
  /\ row \in Nat /\ next \in Nat /\ failures \in 0..GivesUpAfter
  /\ at \in [Workers -> {"idle", "started", "checked", "away", "written"}]
  /\ kind \in [Workers -> {"task", "retry"}]
  /\ read \in [Workers -> Nat] /\ value \in [Workers -> 0..MaxEdits]

Init ==
  /\ drive = "mine" /\ db = 0 /\ file = 0 /\ stranger = FALSE
  /\ tasks = 0 /\ retry = FALSE /\ row = 0 /\ next = 1 /\ failures = 0
  /\ at = [w \in Workers |-> "idle"] /\ kind = [w \in Workers |-> "task"]
  /\ read = [w \in Workers |-> 0] /\ value = [w \in Workers |-> 0]
  /\ swaps = 0 /\ kills = 0 /\ fails = 0

Claimed == \E w \in Workers: at[w] \in {"started", "checked", "away"}

Edit ==
  /\ db < MaxEdits
  /\ db' = db + 1 /\ tasks' = tasks + 1
  /\ UNCHANGED <<drive, file, stranger, retry, row, next, failures, at, kind,
                 read, value, swaps, kills, fails>>

Swap(d) ==
  /\ swaps < MaxSwaps /\ d # drive
  /\ d = "stranger" => \A w \in Workers: at[w] # "checked"
  /\ drive' = d /\ swaps' = swaps + 1
  /\ UNCHANGED <<db, file, stranger, tasks, retry, row, next, failures, at,
                 kind, read, value, kills, fails>>

StartTask(w) ==
  /\ at[w] = "idle" /\ tasks > 0 /\ ~Claimed
  /\ tasks' = tasks - 1
  /\ at' = [at EXCEPT ![w] = "started"] /\ kind' = [kind EXCEPT ![w] = "task"]
  /\ UNCHANGED <<drive, db, file, stranger, retry, row, next, failures, read,
                 value, swaps, kills, fails>>

StartRetry(w) ==
  /\ at[w] = "idle" /\ retry /\ ~Claimed
  /\ retry' = FALSE
  /\ IF row = 0
     THEN UNCHANGED <<at, kind, read>>
     ELSE /\ at' = [at EXCEPT ![w] = "started"]
          /\ kind' = [kind EXCEPT ![w] = "retry"]
          /\ read' = [read EXCEPT ![w] = row]
  /\ UNCHANGED <<drive, db, file, stranger, tasks, row, next, failures, value,
                 swaps, kills, fails>>

Check(w) ==
  /\ at[w] = "started"
  /\ at' = [at EXCEPT ![w] = IF Guard /\ drive # "mine" THEN "away" ELSE "checked"]
  /\ value' = [value EXCEPT ![w] = db]
  /\ UNCHANGED <<drive, db, file, stranger, tasks, retry, row, next, failures,
                 kind, read, swaps, kills, fails>>

Write(w) ==
  /\ at[w] = "checked"
  /\ CASE drive = "mine" ->
            /\ file' = value[w] /\ UNCHANGED stranger
            /\ at' = [at EXCEPT ![w] = "written"]
       [] drive = "stranger" ->
            /\ stranger' = TRUE /\ UNCHANGED file
            /\ at' = [at EXCEPT ![w] = "written"]
       [] OTHER ->
            /\ UNCHANGED <<file, stranger>>
            /\ at' = [at EXCEPT ![w] = "away"]
  /\ UNCHANGED <<drive, db, tasks, retry, row, next, failures, kind, read,
                 value, swaps, kills, fails>>

Failed ==
  IF failures + 1 >= GivesUpAfter
  THEN row' = 0 /\ failures' = 0
  ELSE failures' = failures + 1 /\ UNCHANGED row

Refused(w) ==
  /\ at[w] = "checked" /\ kind[w] = "retry" /\ drive = "mine" /\ fails < MaxFails
  /\ fails' = fails + 1
  /\ IF row = read[w] THEN Failed ELSE UNCHANGED <<row, failures>>
  /\ at' = [at EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<drive, db, file, stranger, tasks, retry, next, kind, read,
                 value, swaps, kills>>

Away(w) ==
  /\ at[w] = "away"
  /\ IF AwayIsAFailure /\ kind[w] = "retry"
     THEN /\ IF row = read[w] THEN Failed ELSE UNCHANGED <<row, failures>>
          /\ UNCHANGED next
     ELSE IF Keeps
          THEN row' = next /\ next' = next + 1 /\ failures' = 0
          ELSE UNCHANGED <<row, next, failures>>
  /\ at' = [at EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<drive, db, file, stranger, tasks, retry, kind, read, value,
                 swaps, kills, fails>>

End(w) ==
  /\ at[w] = "written"
  /\ IF kind[w] = "retry" /\ (~Token \/ row = read[w])
     THEN row' = 0 /\ failures' = 0
     ELSE UNCHANGED <<row, failures>>
  /\ at' = [at EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<drive, db, file, stranger, tasks, retry, next, kind, read,
                 value, swaps, kills, fails>>

Kill(w) ==
  /\ kills < MaxKills /\ at[w] # "idle"
  /\ kills' = kills + 1 /\ at' = [at EXCEPT ![w] = "idle"]
  /\ IF kind[w] = "task"
     THEN tasks' = tasks + 1 /\ UNCHANGED retry
     ELSE retry' = TRUE /\ UNCHANGED tasks
  /\ UNCHANGED <<drive, db, file, stranger, row, next, failures, kind, read,
                 value, swaps, fails>>

Sweep ==
  /\ row # 0 /\ ~retry /\ (drive = "mine" \/ AwayIsAFailure)
  /\ \A w \in Workers: at[w] # "idle" => kind[w] = "task"
  /\ retry' = TRUE
  /\ UNCHANGED <<drive, db, file, stranger, tasks, row, next, failures, at,
                 kind, read, value, swaps, kills, fails>>

Step(w) ==
  \/ StartTask(w) \/ StartRetry(w) \/ Check(w) \/ Write(w) \/ Away(w) \/ End(w)

Next ==
  \/ Edit \/ Sweep
  \/ \E d \in {"mine", "stranger", "none"}: Swap(d)
  \/ \E w \in Workers: Step(w) \/ Refused(w) \/ Kill(w)

Spec ==
  /\ Init /\ [][Next]_vars
  /\ WF_vars(Sweep) /\ \A w \in Workers: WF_vars(Step(w))

StrangerUntouched == ~stranger

NothingForgotten ==
  (tasks = 0 /\ ~retry /\ row = 0 /\ \A w \in Workers: at[w] = "idle") => file = db

WrittenWhenBack == <>[](drive = "mine") => <>[](file = db)
====
