---------------------------- MODULE BackupPrune ----------------------------
(* The SQLite backup before migrate, across starts whose migrate fails,     *)
(* restores of a backup and the old release running on it again.           *)
(* deploy/docker/backend/entrypoint.sh prepare_database (retried after 30 s, *)
(* 1, 2, 5 min, then every 5 min) and librephotos/standalone.py             *)
(* prepare_database (each launch) run `backup_database                      *)
(* --if-pending-migrations`, then `migrate`.                                *)
(* api/runtime/db_backup.py backup_database: a copy whenever migrations are  *)
(* pending, then prune_backups(keep) keeps the newest `keep` copies.         *)
(* Django's migrate commits each migration on its own, so one that fails     *)
(* leaves the ones before it applied.                                        *)
(* db.mig: how many of this release's N migrations the database has (0 = the *)
(* schema of the release before, the only one that release runs on; with    *)
(* more, its migrate stops on librephotos.E002). db.gen: the data, which     *)
(* changes only while the release before runs on it.                        *)
(* backups: the copies in db/backups, oldest first. A copy records the db    *)
(* it holds and whether this release made it "before migrating" (ours); the  *)
(* JSON file lists the migrations pending then, the ones above its mig.     *)
(* Fix = "strict": the code since 1.8.0, restore_point reuses a copy of ours *)
(* only when the migrations pending now are a strict subset of its list, so  *)
(* this release's migrate has applied some since. Fix = "subset": the first *)
(* draft of the fix, any copy of ours whose list holds the pending ones.     *)
(* Fix = "none": the code before 1.8.0, a copy on every start.               *)
EXTENDS Naturals, Sequences
CONSTANTS N, Keep, MaxStarts, MaxGen, Fix
Old == [mig |-> 0, gen |-> 0, ours |-> FALSE]
VARIABLES db, backups, phase, starts
vars == <<db, backups, phase, starts>>

Prune(s) == IF Len(s) <= Keep THEN s ELSE SubSeq(s, Len(s) - Keep + 1, Len(s))
Idx(s) == 1..Len(s)

TypeOK == /\ db.mig \in 0..N /\ db.gen \in 1..MaxGen
          /\ phase \in {"start", "migrating", "failed", "done", "old"}
          /\ starts \in 0..MaxStarts

Init == /\ db = [mig |-> 0, gen |-> 1] /\ backups = <<Old, Old>>
        /\ phase = "start" /\ starts = 0

Reusable(b) ==
  /\ b.ours
  /\ CASE Fix = "strict" -> b.mig < db.mig
       [] Fix = "subset" -> b.mig <= db.mig
       [] OTHER -> FALSE

(* backup_database(only_if_pending=True): pending non-empty, applied > 0.    *)
Backup ==
  /\ phase = "start" /\ db.mig < N
  /\ IF \E i \in Idx(backups) : Reusable(backups[i])
     THEN UNCHANGED backups
     ELSE backups' = Prune(Append(backups,
                        [mig |-> db.mig, gen |-> db.gen, ours |-> TRUE]))
  /\ phase' = "migrating" /\ UNCHANGED <<db, starts>>

(* migrate applies the next migration and commits it.                        *)
Apply == /\ phase = "migrating" /\ db.mig < N
         /\ db' = [db EXCEPT !.mig = @ + 1]
         /\ UNCHANGED <<backups, phase, starts>>

(* A migration raises (data it did not expect), or the process is killed:   *)
(* that migration rolls back, the earlier ones stay.                         *)
Fail == /\ phase = "migrating" /\ db.mig < N /\ phase' = "failed"
        /\ UNCHANGED <<db, backups, starts>>

Done == /\ phase = "migrating" /\ db.mig = N /\ phase' = "done"
        /\ UNCHANGED <<db, backups, starts>>

(* The entrypoint's `until prepare_database` loop, or the user starting the *)
(* app again.                                                                *)
Restart == /\ phase = "failed" /\ starts < MaxStarts
           /\ starts' = starts + 1 /\ phase' = "start"
           /\ UNCHANGED <<db, backups>>

(* The docs' "Going back": the user copies a backup from before the update  *)
(* over the database and starts the release before.                          *)
Restore == /\ phase \in {"failed", "done"} /\ starts < MaxStarts
           /\ \E i \in Idx(backups) :
                /\ backups[i].ours /\ backups[i].mig = 0
                /\ db' = [mig |-> 0, gen |-> backups[i].gen]
           /\ phase' = "old" /\ starts' = starts + 1
           /\ UNCHANGED backups

(* The release before runs for a while, changing the data, until the user   *)
(* tries the update again.                                                   *)
RunOld == /\ phase = "old" /\ db.mig = 0
          /\ db' = [db EXCEPT !.gen = IF @ < MaxGen THEN @ + 1 ELSE @]
          /\ phase' = "start" /\ UNCHANGED <<backups, starts>>

Next == Backup \/ Apply \/ Fail \/ Done \/ Restart \/ Restore \/ RunOld
Spec == Init /\ [][Next]_vars

PreUpdateCopy ==
  \E i \in Idx(backups) :
    backups[i].ours /\ backups[i].mig = 0 /\ backups[i].gen = db.gen

(* migrate never runs without a copy of the data it is about to change.     *)
BackedUpBeforeMigrate == phase = "migrating" => PreUpdateCopy

(* While the database holds some of this release's migrations, the copy of *)
(* its data from before them is still in db/backups.                         *)
RestorePointKept == db.mig > 0 => PreUpdateCopy

(* The docs' "Going back": restore the newest copy named after the new       *)
(* release. While an update is under way, that copy is the current data     *)
(* from before its migrations.                                               *)
Ours(s) == {i \in Idx(s) : s[i].ours}
NewestIsPreUpgrade ==
  (Ours(backups) # {} /\ (db.mig > 0 \/ phase = "migrating")) =>
    LET newest == CHOOSE i \in Ours(backups) : \A j \in Ours(backups) : j <= i
    IN backups[newest].mig = 0 /\ backups[newest].gen = db.gen
=============================================================================
