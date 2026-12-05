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
\* A worker loads the photo first ("loaded"; _write_each loads up to 500 at the
\* start) and claims its file later. ReadsInClaim: the value written is read again
\* in the claim (WRITTEN_COLUMNS in claim_file), not the one that was loaded.
\*
\* Once: the field is a turn written into the media file, which is not the same
\* when it is written twice: the turn goes on top of the orientation the file has,
\* and only the database says that it is in the file already (Adopt, kept:
\* _adopt_written_orientation). EndsFirst: the retry of such a field deletes the
\* row before the write (repeatable in photo_writer.py) and puts it back when
\* ExifTool refused (wait_again). Killed in between, the turn stays in
\* LibrePhotos and out of the file: NothingForgotten holds for it only without a
\* kill (WaitingWriteTurn), WrittenOnce also with one (WaitingWriteTurnKilled).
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
\* times: for a task it is logged as before. A turn that landed before a kill is
\* still written twice by a task of it that is delivered again or by the task of
\* a second turn, as before 1.8.0: with Once only retries are killed here, and
\* the configurations with a kill have one edit. The sweep takes 5000 rows and then queues itself for the rest;
\* one photo has no rest.
EXTENDS Naturals, FiniteSets

CONSTANTS Workers, MaxEdits, MaxSwaps, MaxKills, MaxFails, GivesUpAfter,
          Guard, Keeps, Token, AwayIsAFailure, ReadsInClaim, Once, EndsFirst

VARIABLES drive, db, file, stranger, tasks, retry, row, next, failures, at,
          kind, read, value, kept, twice, swaps, kills, fails

vars == <<drive, db, file, stranger, tasks, retry, row, next, failures, at,
          kind, read, value, kept, twice, swaps, kills, fails>>

TypeOK ==
  /\ drive \in {"mine", "stranger", "none"}
  /\ db \in 0..MaxEdits /\ file \in 0..MaxEdits
  /\ stranger \in BOOLEAN /\ retry \in BOOLEAN
  /\ tasks \in 0..(MaxEdits + MaxKills)
  /\ row \in Nat /\ next \in Nat /\ failures \in 0..GivesUpAfter
  /\ at \in [Workers -> {"idle", "loaded", "started", "checked", "away",
                        "landed", "written"}]
  /\ kind \in [Workers -> {"task", "retry"}]
  /\ read \in [Workers -> Nat] /\ value \in [Workers -> 0..MaxEdits]
  /\ kept \in 0..MaxEdits /\ twice \in BOOLEAN

Init ==
  /\ drive = "mine" /\ db = 0 /\ file = 0 /\ stranger = FALSE
  /\ tasks = 0 /\ retry = FALSE /\ row = 0 /\ next = 1 /\ failures = 0
  /\ at = [w \in Workers |-> "idle"] /\ kind = [w \in Workers |-> "task"]
  /\ read = [w \in Workers |-> 0] /\ value = [w \in Workers |-> 0]
  /\ kept = 0 /\ twice = FALSE /\ swaps = 0 /\ kills = 0 /\ fails = 0

Claimed == \E w \in Workers: at[w] \in {"started", "checked", "away", "landed"}

Edit ==
  /\ db < MaxEdits
  /\ db' = db + 1 /\ tasks' = tasks + 1
  /\ UNCHANGED <<drive, file, stranger, retry, row, next, failures, at, kind,
                 read, value, kept, twice, swaps, kills, fails>>

Swap(d) ==
  /\ swaps < MaxSwaps /\ d # drive
  /\ d = "stranger" => \A w \in Workers: at[w] # "checked"
  /\ drive' = d /\ swaps' = swaps + 1
  /\ UNCHANGED <<db, file, stranger, tasks, retry, row, next, failures, at,
                 kind, read, value, kept, twice, kills, fails>>

StartTask(w) ==
  /\ at[w] = "idle" /\ tasks > 0
  /\ tasks' = tasks - 1
  /\ at' = [at EXCEPT ![w] = "loaded"] /\ kind' = [kind EXCEPT ![w] = "task"]
  /\ value' = [value EXCEPT ![w] = db]
  /\ UNCHANGED <<drive, db, file, stranger, retry, row, next, failures, read,
                 kept, twice, swaps, kills, fails>>

StartRetry(w) ==
  /\ at[w] = "idle" /\ retry
  /\ retry' = FALSE
  /\ IF row = 0
     THEN UNCHANGED <<at, kind, read, value, row>>
     ELSE /\ at' = [at EXCEPT ![w] = "loaded"]
          /\ kind' = [kind EXCEPT ![w] = "retry"]
          /\ read' = [read EXCEPT ![w] = row]
          /\ value' = [value EXCEPT ![w] = db]
          /\ row' = IF EndsFirst THEN 0 ELSE row
  /\ UNCHANGED <<drive, db, file, stranger, tasks, next, failures, kept, twice,
                 swaps, kills, fails>>

Claim(w) ==
  /\ at[w] = "loaded" /\ ~Claimed
  /\ at' = [at EXCEPT ![w] = "started"]
  /\ value' = IF ReadsInClaim THEN [value EXCEPT ![w] = db] ELSE value
  /\ UNCHANGED <<drive, db, file, stranger, tasks, retry, row, next, failures,
                 kind, read, kept, twice, swaps, kills, fails>>

Check(w) ==
  /\ at[w] = "started"
  /\ at' = [at EXCEPT ![w] = IF Guard /\ drive # "mine" THEN "away" ELSE "checked"]
  /\ UNCHANGED <<drive, db, file, stranger, tasks, retry, row, next, failures,
                 kind, read, value, kept, twice, swaps, kills, fails>>

Write(w) ==
  /\ at[w] = "checked"
  /\ CASE drive = "mine" ->
            /\ file' = value[w] /\ UNCHANGED stranger
            /\ twice' = (twice \/ (Once /\ file = value[w] /\ kept # value[w]))
            /\ at' = [at EXCEPT ![w] = IF Once THEN "landed" ELSE "written"]
       [] drive = "stranger" ->
            /\ stranger' = TRUE /\ UNCHANGED <<file, twice>>
            /\ at' = [at EXCEPT ![w] = "written"]
       [] OTHER ->
            /\ UNCHANGED <<file, stranger, twice>>
            /\ at' = [at EXCEPT ![w] = "away"]
  /\ UNCHANGED <<drive, db, tasks, retry, row, next, failures, kind, read,
                 value, kept, swaps, kills, fails>>

Adopt(w) ==
  /\ at[w] = "landed"
  /\ kept' = value[w] /\ at' = [at EXCEPT ![w] = "written"]
  /\ UNCHANGED <<drive, db, file, stranger, tasks, retry, row, next, failures,
                 kind, read, value, twice, swaps, kills, fails>>

Failed(token) ==
  IF failures + 1 >= GivesUpAfter
  THEN row' = 0 /\ failures' = 0
  ELSE failures' = failures + 1 /\ row' = token

Stands(w) == row = read[w] \/ (EndsFirst /\ row = 0)

Refused(w) ==
  /\ at[w] = "checked" /\ kind[w] = "retry" /\ drive = "mine" /\ fails < MaxFails
  /\ fails' = fails + 1
  /\ IF Stands(w) THEN Failed(read[w]) ELSE UNCHANGED <<row, failures>>
  /\ at' = [at EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<drive, db, file, stranger, tasks, retry, next, kind, read,
                 value, kept, twice, swaps, kills>>

Away(w) ==
  /\ at[w] = "away"
  /\ IF AwayIsAFailure /\ kind[w] = "retry"
     THEN /\ IF Stands(w) THEN Failed(read[w]) ELSE UNCHANGED <<row, failures>>
          /\ UNCHANGED next
     ELSE IF Keeps
          THEN row' = next /\ next' = next + 1 /\ failures' = 0
          ELSE UNCHANGED <<row, next, failures>>
  /\ at' = [at EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<drive, db, file, stranger, tasks, retry, kind, read, value,
                 kept, twice, swaps, kills, fails>>

End(w) ==
  /\ at[w] = "written"
  /\ IF kind[w] = "retry" /\ ~EndsFirst /\ (~Token \/ row = read[w])
     THEN row' = 0 /\ failures' = 0
     ELSE UNCHANGED <<row, failures>>
  /\ at' = [at EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<drive, db, file, stranger, tasks, retry, next, kind, read,
                 value, kept, twice, swaps, kills, fails>>

Kill(w) ==
  /\ kills < MaxKills /\ at[w] # "idle" /\ (Once => kind[w] = "retry")
  /\ kills' = kills + 1 /\ at' = [at EXCEPT ![w] = "idle"]
  /\ IF kind[w] = "task"
     THEN tasks' = tasks + 1 /\ UNCHANGED retry
     ELSE retry' = TRUE /\ UNCHANGED tasks
  /\ UNCHANGED <<drive, db, file, stranger, row, next, failures, kind, read,
                 value, kept, twice, swaps, fails>>

Sweep ==
  /\ row # 0 /\ ~retry /\ (drive = "mine" \/ AwayIsAFailure)
  /\ \A w \in Workers: at[w] # "idle" => kind[w] = "task"
  /\ retry' = TRUE
  /\ UNCHANGED <<drive, db, file, stranger, tasks, row, next, failures, at,
                 kind, read, value, kept, twice, swaps, kills, fails>>

Step(w) ==
  \/ StartTask(w) \/ StartRetry(w) \/ Claim(w) \/ Check(w) \/ Write(w)
  \/ Adopt(w) \/ Away(w) \/ End(w)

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

WrittenOnce == ~twice

WrittenWhenBack == <>[](drive = "mine") => <>[](file = db)
====
