---------------------------- MODULE SettingsSync ----------------------------
(* Site settings and what is derived from them in the database.              *)
(* Two saves of the automatic scan at once (two admins, or two quick changes *)
(* in one browser), and servers starting at once:                            *)
(*  Write  : SiteSettingsView.post (apps/backend/api/views/site_settings.py) *)
(*           -> setattr(site_config, "AUTO_SCAN", value), its own commit.    *)
(*  Hold, Read, Apply : sync_scan_schedule                                   *)
(*           (apps/backend/api/directory_watcher/scan_schedule.py) in one    *)
(*           transaction: hold_schedules (a PostgreSQL advisory lock until   *)
(*           the commit; SQLite's BEGIN IMMEDIATE), the setting as committed *)
(*           now, replace_schedule or remove_schedule.                       *)
(*  Starters do the same for a schedule of their own: ensure_schedule        *)
(*           (apps/backend/api/jobs/queue.py) looks whether the function has *)
(*           a schedule and creates one; no constraint forbids a second.     *)
(* Two checks for updates at once (apps/backend/api/updates/check.py):       *)
(*  a check that found a release stores it; a failed one stores its error on *)
(*  top of the release stored before (_keep_result: Hold, Read, Apply).      *)
(* Locked = FALSE is the code before 1.8.0 (every step its own transaction). *)
EXTENDS Naturals
CONSTANTS Savers, Starters, Found, Failed, Locked
None == "none"
Procs == Savers \cup Starters \cup Found \cup Failed
VARIABLES pc, lock, setting, schedule, rows, read, sawRow, release
vars == <<pc, lock, setting, schedule, rows, read, sawRow, release>>

TypeOK == /\ pc \in [Procs -> {"write", "hold", "read", "apply", "done"}]
          /\ lock \in Procs \cup {None}
          /\ setting \in Savers \cup {None} /\ schedule \in Savers \cup {None}
          /\ rows \in 0..3 /\ read \in [Procs -> Savers \cup {None}]
          /\ sawRow \in [Procs -> BOOLEAN] /\ release \in BOOLEAN

Init == /\ pc = [p \in Procs |-> IF p \in Savers THEN "write" ELSE "hold"]
        /\ lock = None /\ setting = None /\ schedule = None /\ rows = 0
        /\ read = [p \in Procs |-> None] /\ sawRow = [p \in Procs |-> FALSE]
        /\ release = FALSE

Go(p, to) == pc' = [pc EXCEPT ![p] = to]

(* Every saver writes a value of its own.                                    *)
Write(p) == /\ pc[p] = "write" /\ setting' = p /\ Go(p, "hold")
            /\ UNCHANGED <<lock, schedule, rows, read, sawRow, release>>
Hold(p) == /\ pc[p] = "hold" /\ (Locked => lock = None)
           /\ lock' = (IF Locked THEN p ELSE lock) /\ Go(p, "read")
           /\ UNCHANGED <<setting, schedule, rows, read, sawRow, release>>
(* The setting, whether the schedule is there, or the release stored before. *)
Read(p) == /\ pc[p] = "read" /\ Go(p, "apply")
           /\ read' = [read EXCEPT ![p] = setting]
           /\ sawRow' = [sawRow EXCEPT ![p] =
                           IF p \in Failed THEN release ELSE rows > 0]
           /\ UNCHANGED <<lock, setting, schedule, rows, release>>
Apply(p) ==
  /\ pc[p] = "apply" /\ Go(p, "done")
  /\ lock' = (IF Locked THEN None ELSE lock)
  /\ schedule' = (IF p \in Savers THEN read[p] ELSE schedule)
  /\ rows' = (IF p \in Starters /\ ~sawRow[p] THEN rows + 1 ELSE rows)
  /\ release' = (IF p \in Found THEN TRUE
                 ELSE IF p \in Failed THEN sawRow[p] ELSE release)
  /\ UNCHANGED <<setting, read, sawRow>>

Next == \E p \in Procs : Write(p) \/ Hold(p) \/ Read(p) \/ Apply(p)
Spec == Init /\ [][Next]_vars /\ \A p \in Procs : WF_vars(Write(p) \/ Hold(p) \/ Read(p) \/ Apply(p))

AllDone(set) == \A p \in set : pc[p] = "done"
(* After the last save, the schedule is the one the setting names.           *)
ScheduleFollowsSetting == AllDone(Savers) => schedule = setting
(* Servers starting at once make one schedule.                               *)
OneSchedule == rows <= 1
(* A failed check never hides a release another check found.                 *)
ReleaseKept == AllDone(Found \cup Failed) /\ Found # {} => release
(* No save, start or check waits for ever.                                   *)
AllEnd == <>AllDone(Procs)
=============================================================================
