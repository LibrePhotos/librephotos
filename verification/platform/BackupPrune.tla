---------------------------- MODULE BackupPrune ----------------------------
(* The SQLite backup before migrate, across starts whose migrate fails.      *)
(* deploy/docker/backend/entrypoint.sh prepare_database (retried after 30 s, *)
(* 1, 2, 5 min, then every 5 min) and librephotos/standalone.py             *)
(* prepare_database (each launch) run `backup_database                      *)
(* --if-pending-migrations`, then `migrate`.                                *)
(* api/runtime/db_backup.py backup_database: a copy whenever migrations are  *)
(* pending, then prune_backups(keep) keeps the newest `keep` copies.         *)
(* Django's migrate commits each migration on its own, so one that fails     *)
(* leaves the ones before it applied.                                        *)
(* db: how many of this release's N migrations the database has (0 = the     *)
(* database of the release before, the only state that release can run on). *)
(* backups: the copies in db/backups, oldest first; Old marks copies made    *)
(* by earlier releases.                                                      *)
(* Fix = "skip_resumed": the code since 1.8.0. backup_database finds, with  *)
(* restore_point, a copy whose JSON file says this release and git hash made *)
(* it "before migrating" with every migration still pending among its own,   *)
(* and makes none (the upgrade resumes). Fix = "none": the code before.      *)
EXTENDS Naturals, Sequences
CONSTANTS N, Keep, MaxStarts, Fix
Old == 100
VARIABLES db, backups, phase, starts, madeOne
vars == <<db, backups, phase, starts, madeOne>>

Prune(s) == IF Len(s) <= Keep THEN s ELSE SubSeq(s, Len(s) - Keep + 1, Len(s))
Range(s) == {s[i] : i \in 1..Len(s)}

TypeOK == /\ db \in 0..N
          /\ phase \in {"start", "migrating", "failed", "done"}
          /\ starts \in 0..MaxStarts
          /\ madeOne \in BOOLEAN

Init == /\ db = 0 /\ backups = <<Old, Old>> /\ phase = "start"
        /\ starts = 0 /\ madeOne = FALSE

(* backup_database(only_if_pending=True): pending non-empty, applied > 0.    *)
Backup ==
  /\ phase = "start" /\ db < N
  /\ IF Fix = "skip_resumed" /\ madeOne
     THEN UNCHANGED <<backups, madeOne>>
     ELSE /\ backups' = Prune(Append(backups, db))
          /\ madeOne' = TRUE
  /\ phase' = "migrating" /\ UNCHANGED <<db, starts>>

(* migrate applies the next migration and commits it.                        *)
Apply == /\ phase = "migrating" /\ db < N /\ db' = db + 1
         /\ UNCHANGED <<backups, phase, starts, madeOne>>

(* A migration raises (data it did not expect), or the process is killed:   *)
(* that migration rolls back, the earlier ones stay.                         *)
Fail == /\ phase = "migrating" /\ db < N /\ phase' = "failed"
        /\ UNCHANGED <<db, backups, starts, madeOne>>

Done == /\ phase = "migrating" /\ db = N /\ phase' = "done"
        /\ UNCHANGED <<db, backups, starts, madeOne>>

(* The entrypoint's `until prepare_database` loop, or the user starting the *)
(* standalone app again.                                                     *)
Restart == /\ phase = "failed" /\ starts < MaxStarts
           /\ starts' = starts + 1 /\ phase' = "start"
           /\ UNCHANGED <<db, backups, madeOne>>

Next == Backup \/ Apply \/ Fail \/ Done \/ Restart
Spec == Init /\ [][Next]_vars

(* While the database has some of this release's migrations, a copy of the *)
(* database from before them is still in db/backups.                         *)
RestorePointKept == db > 0 => 0 \in Range(backups)

(* The docs' "Going back": restore the newest copy named after the new       *)
(* release. That copy must be the database from before its migrations.       *)
ThisRelease(s) == {i \in 1..Len(s) : s[i] # Old}
NewestIsPreUpgrade ==
  ThisRelease(backups) # {} =>
    LET newest == CHOOSE i \in ThisRelease(backups) :
                    \A j \in ThisRelease(backups) : j <= i
    IN backups[newest] = 0
=============================================================================
