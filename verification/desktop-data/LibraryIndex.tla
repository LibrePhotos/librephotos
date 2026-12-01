---------------------------- MODULE LibraryIndex ----------------------------
(* Desktop folder library: the DB rows of one root against the files on disk. *)
(* A row is keyed by its path (uri).  A file has one name on disk; on a       *)
(* case-insensitive volume (Insensitive) a file renamed in case only keeps    *)
(* being found under its old spelling too.  A name is <<file, spelling>>.     *)
(* Code (apps/desktop):                                                       *)
(*  src/library/indexer.ts scan()          walk: knownFolderFiles (in the     *)
(*                                         lane with KnownInLane), walkRoot   *)
(*                                         batches and the gone-sweep, each   *)
(*                                         through syncPaths in the lane      *)
(*  src/library/indexer.ts applyChanges()  renameLocalPaths, then syncPaths   *)
(*                                         of every path of the batch, in the *)
(*                                         lane (Serial); the code before     *)
(*                                         1.8.0 ran each event on its own    *)
(*                                         chain without a re-stat            *)
(*  syncPaths                              fs_stat (stat_many) of the paths   *)
(*                                         right before the write (Restat):   *)
(*                                         present -> upsertWalkedFiles, gone *)
(*                                         -> removeLocalPaths; with RealName *)
(*                                         stat returns the name on disk and  *)
(*                                         a path found under another case is *)
(*                                         renamed to it (renameLocalPaths)   *)
(*  src-tauri/src/platform/watch.rs        Pending::ingest/resolve: debounce, *)
(*                                         resolve against the disk at emit   *)
(*  filelock::replace_file, editors        a temp file renamed over a photo   *)
(* Each await (one Tauri db_batch) is one step.  A lane is a chain of awaits  *)
(* that runs in order; different lanes interleave freely.                     *)
(* Overflow: the watcher drops its pending events.  With Rescan it says so    *)
(* (notify's Rescan flag, a watcher error) and the root is watched and walked *)
(* again, after the walk that is running.  With Silent it says nothing (the   *)
(* Windows backend of notify 8): only a SafetyWalk (every 15 minutes on       *)
(* Windows) catches up, so the rows match the disk only eventually.          *)
(* With Light a safety walk passes the folder time of the last walk (stamp)  *)
(* and skips the folder when it has not changed; with StampFirst the time is *)
(* read before the folder is listed.                                         *)
EXTENDS Naturals, Sequences, FiniteSets
CONSTANTS Paths, Cases, MaxDiskOps, MaxCrashes, Serial, Restat, AllowSave, Walk, Light, StampFirst,
          MaxOverflows, Rescan, KnownInLane, Insensitive, RealName, Silent, SafetyWalks

Names == Paths \X Cases \X Cases
NoStamp == MaxDiskOps + 1
Stamps == 0..NoStamp

VARIABLES disk, db, touched, over, lanes, wpc, known, seen, listed, diskOps, crashes, overflows, rerun, folder,
          stamp, wstamp, light
vars == <<disk, db, touched, over, lanes, wpc, known, seen, listed, diskOps, crashes, overflows, rerun, folder,
          stamp, wstamp, light>>

Kinds == {"up", "rm", "ren", "sync", "sweep"}
Op == [kind : Kinds, p : SUBSET Names, snap : SUBSET Names, stated : BOOLEAN]
WalkPcs == {"known", "stamp", "list", "batched", "done"}

TypeOK == /\ disk \subseteq Names /\ db \subseteq Names
          /\ touched \subseteq Names /\ over \subseteq Names
          /\ lanes \in Seq(Seq(Op))
          /\ stamp \in Stamps /\ wstamp \in Stamps /\ light \in BOOLEAN
          /\ wpc \in WalkPcs /\ known \subseteq Names /\ seen \subseteq Names /\ listed \subseteq Names
          /\ diskOps \in 0..MaxDiskOps /\ crashes \in 0..MaxCrashes
          /\ overflows \in 0..MaxOverflows /\ rerun \in BOOLEAN

OnDisk(f) == \E n \in disk : n[1] = f
NameOf(f) == CHOOSE n \in disk : n[1] = f
First == CHOOSE c \in Cases : TRUE
Other(c) == IF \E d \in Cases \ {c} : TRUE THEN CHOOSE d \in Cases \ {c} : TRUE ELSE c

(* fs_stat of one name: found exactly, or on a case-insensitive volume under *)
(* any spelling.  A name is <<file, folder spelling, file spelling>>.  With *)
(* RealName = "full" stat answers the path as on disk (the OS real path),    *)
(* "last" corrects only the last component, "none" answers the path asked   *)
Found(n) == IF Insensitive THEN OnDisk(n[1]) ELSE n \in disk
Answer(n) == CASE RealName = "full" -> NameOf(n[1])
             []   RealName = "last" -> <<n[1], n[2], NameOf(n[1])[3]>>
             []   OTHER -> n
StatOf(P) == {Answer(n) : n \in {m \in P : Found(m)}}

Mk(k, P) == [kind |-> IF Restat THEN "sync" ELSE k, p |-> P, snap |-> {}, stated |-> FALSE]
(* the end of a walk; with KnownInLane (and Restat) it reads the rows in the *)
(* lane, after every write queued before it, and stats every name the walk   *)
(* saw without a row and every row the walk did not see (reconcile in        *)
(* indexer.ts); before, the gone-sweep used the rows read at the start       *)
Sweep(P) == IF KnownInLane /\ Restat THEN [kind |-> "sweep", p |-> P, snap |-> {}, stated |-> FALSE]
            ELSE Mk("rm", known \ P)
NonEmpty(s) == SelectSeq(s, LAMBDA o : o.p # {})

(* Serial: everything is appended to lane 1; code before: a lane per event *)
Enqueue(ops) == IF ops = <<>> THEN lanes
                ELSE IF Serial
                     THEN IF lanes = <<>> THEN <<ops>> ELSE [lanes EXCEPT ![1] = @ \o ops]
                     ELSE Append(lanes, ops)
WalkLane(ops) == IF ops = <<>> THEN lanes
                 ELSE IF Serial \/ lanes = <<>> THEN Enqueue(ops)
                 ELSE Append(lanes, ops)

Init == /\ disk \in {D \in SUBSET (Paths \X {First} \X {First}) : TRUE} /\ folder = First /\ stamp = NoStamp /\ wstamp = NoStamp /\ light = FALSE
        /\ db \in (IF Walk THEN {disk, {}} ELSE {disk})
        /\ touched = {} /\ over = {} /\ lanes = <<>>
        /\ wpc = (IF Walk THEN "known" ELSE "done") /\ known = {} /\ seen = {} /\ listed = {}
        /\ diskOps = 0 /\ crashes = 0 /\ overflows = 0 /\ rerun = FALSE

DiskStep == diskOps < MaxDiskOps /\ diskOps' = diskOps + 1
            /\ UNCHANGED <<db, lanes, wpc, known, seen, listed, crashes, overflows, rerun, stamp, wstamp, light>>
(* an external app or the user creates / deletes a photo *)
Create(f) == /\ DiskStep /\ ~OnDisk(f)
             /\ disk' = disk \cup {<<f, folder, First>>} /\ touched' = touched \cup {<<f, folder, First>>} /\ UNCHANGED <<over, folder, stamp, wstamp, light>>
Delete(f) == /\ DiskStep /\ OnDisk(f)
             /\ disk' = disk \ {NameOf(f)} /\ touched' = touched \cup {NameOf(f)} /\ UNCHANGED <<over, folder, stamp, wstamp, light>>
(* a rename that changes only the case of the name (a.jpg -> A.jpg) *)
CaseRename(f) == /\ DiskStep /\ OnDisk(f) /\ Other(NameOf(f)[3]) # NameOf(f)[3]
                 /\ LET n == NameOf(f) IN
                    /\ disk' = (disk \ {n}) \cup {<<f, n[2], Other(n[3])>>}
                    /\ touched' = touched \cup {n, <<f, n[2], Other(n[3])>>}
                 /\ UNCHANGED <<over, folder, stamp, wstamp, light>>
(* the folder of every file is renamed in case only (Trip -> trip) *)
FolderCaseRename == /\ DiskStep /\ Other(folder) # folder /\ folder' = Other(folder)
                    /\ disk' = {<<n[1], Other(folder), n[3]>> : n \in disk}
                    /\ touched' = touched \cup disk \cup disk'
                    /\ UNCHANGED <<over, stamp, wstamp, light>>
(* write <f>.tmp, rename it over f *)
AtomicSave(f) == /\ AllowSave /\ DiskStep /\ OnDisk(f)
                 /\ over' = over \cup {NameOf(f)} /\ UNCHANGED <<disk, touched, folder, stamp, wstamp, light>>

(* debounce_loop -> Pending::resolve: the app gets one fs://changed event *)
Emit == /\ touched \cup over # {}
        /\ LET plain == touched \ over
               ren == over \cap disk
               ups == plain \cap disk
               rms == plain \ disk
               ops == IF Restat THEN NonEmpty(<<Mk("sync", touched \cup over)>>)
                      ELSE NonEmpty(<<Mk("rm", rms), Mk("ren", ren), Mk("up", ups)>>)
           IN lanes' = Enqueue(ops)
        /\ touched' = {} /\ over' = {}
        /\ UNCHANGED <<disk, db, wpc, known, seen, listed, diskOps, crashes, overflows, rerun, folder, stamp, wstamp, light>>

Apply(o) == CASE o.kind = "up"   -> db \cup o.p
            []   o.kind = "rm"   -> db \ o.p
            []   o.kind = "ren"  -> db \ o.p
            []   o.kind = "sync" -> (db \ o.p) \cup o.snap

(* Restat: fs_stat of the op's paths (one IPC), then the db_batch *)
Stat(i) == /\ i \in 1..Len(lanes) /\ lanes[i] # <<>>
           /\ Head(lanes[i]).kind \in {"sync", "sweep"} /\ ~Head(lanes[i]).stated
           /\ LET h == Head(lanes[i])
                   P == IF h.kind = "sweep" THEN (h.p \ db) \cup (db \ h.p) ELSE h.p
              IN lanes' = [lanes EXCEPT ![i][1] = [kind |-> "sync", p |-> P, snap |-> StatOf(P), stated |-> TRUE]]
           /\ UNCHANGED <<disk, db, touched, over, wpc, known, seen, listed, diskOps, crashes, overflows, rerun, folder, stamp, wstamp, light>>
Write(i) == /\ i \in 1..Len(lanes) /\ lanes[i] # <<>>
            /\ (Head(lanes[i]).kind \in {"sync", "sweep"} => Head(lanes[i]).stated)
            /\ db' = Apply(Head(lanes[i]))
            /\ lanes' = LET rest == Tail(lanes[i]) IN
                        IF rest = <<>> THEN [j \in 1..(Len(lanes) - 1) |-> IF j < i THEN lanes[j] ELSE lanes[j + 1]]
                        ELSE [lanes EXCEPT ![i] = rest]
            /\ UNCHANGED <<disk, touched, over, wpc, known, seen, listed, diskOps, crashes, overflows, rerun, folder, stamp, wstamp, light>>

(* scan(): knownFolderFiles; with KnownInLane it is read in the lane, after *)
(* every write queued before it                                               *)
WalkKnown == /\ wpc = "known" /\ (KnownInLane => lanes = <<>>) /\ known' = db
             /\ wpc' = IF StampFirst THEN "stamp" ELSE "list"
             /\ UNCHANGED <<disk, db, touched, over, lanes, seen, listed, diskOps, crashes, overflows, rerun, folder, stamp, wstamp, light>>
(* walk_each reads the directory (names as they are on disk); the batch is the *)
(* names not known exactly, applied later through walkRoot's pending chain    *)
WalkList == /\ wpc = "list" /\ seen' = disk /\ listed' = disk \ known
            /\ wpc' = IF StampFirst THEN "batched" ELSE "stamp"
            /\ UNCHANGED <<disk, db, touched, over, lanes, known, diskOps, crashes, overflows, rerun, folder, stamp, wstamp, light>>
(* walk_since reads the folder's mtime (one folder; every disk change of the *)
(* model adds, removes or renames an entry, so the mtime is diskOps).  With  *)
(* StampFirst it is read before the listing, else after it                   *)
WalkStamp == /\ wpc = "stamp" /\ wstamp' = diskOps
             /\ wpc' = IF StampFirst THEN "list" ELSE "batched"
             /\ UNCHANGED <<disk, db, touched, over, lanes, known, seen, listed, diskOps, crashes, overflows, rerun, folder, stamp, light>>
(* await walkRoot(...) resolved: the batch, then the gone-sweep (known \ seen) *)
WalkDone == /\ wpc = "batched"
            /\ LET skipped == light /\ wstamp = stamp
               IN lanes' = IF skipped THEN lanes
                           ELSE WalkLane(NonEmpty(<<Mk("up", listed)>>) \o <<Sweep(seen)>>)
            /\ wpc' = IF rerun THEN "known" ELSE "done"
            /\ rerun' = FALSE /\ stamp' = wstamp /\ light' = FALSE
            /\ UNCHANGED <<disk, db, touched, over, known, seen, listed, diskOps, crashes, overflows, folder, wstamp>>

StartWalk == wpc' = "known" /\ known' = {} /\ seen' = {} /\ listed' = {}

(* the watcher drops the root's pending events *)
Overflow == /\ overflows < MaxOverflows /\ touched \cup over # {}
            /\ overflows' = overflows + 1
            /\ touched' = {} /\ over' = {}
            /\ IF Silent \/ ~Rescan THEN UNCHANGED <<wpc, rerun, known, seen, listed, light>>
               ELSE IF wpc = "done"
                    THEN StartWalk /\ light' = FALSE /\ UNCHANGED rerun
                    ELSE rerun' = TRUE /\ UNCHANGED <<wpc, known, seen, listed, light>>
            /\ UNCHANGED <<disk, db, lanes, diskOps, crashes, folder, stamp, wstamp>>

(* Windows: every 15 minutes the root is watched again and walked *)
SafetyWalk == /\ SafetyWalks /\ wpc = "done" /\ StartWalk /\ light' = (Light /\ stamp # NoStamp)
              /\ UNCHANGED <<disk, db, touched, over, lanes, diskOps, crashes, overflows, rerun, folder, stamp, wstamp>>

(* the app is killed: in-flight lanes, the debouncer and the walk are lost;
   startLibrary scans the root again on the next start *)
Crash == /\ crashes < MaxCrashes /\ crashes' = crashes + 1
         /\ lanes' = <<>> /\ touched' = {} /\ over' = {}
         /\ StartWalk /\ rerun' = FALSE /\ stamp' = NoStamp /\ light' = FALSE
         /\ UNCHANGED <<disk, db, diskOps, overflows, folder, wstamp>>

Lane == \E i \in 1..Len(lanes) : Stat(i) \/ Write(i)
Next == \/ \E f \in Paths : Create(f) \/ Delete(f) \/ AtomicSave(f) \/ (Insensitive /\ CaseRename(f))
        \/ (Insensitive /\ FolderCaseRename)
        \/ Emit \/ Lane
        \/ WalkKnown \/ WalkStamp \/ WalkList \/ WalkDone
        \/ Overflow \/ SafetyWalk
        \/ Crash

Spec == Init /\ [][Next]_vars
FairSpec == Spec /\ WF_vars(Emit) /\ WF_vars(Lane) /\ WF_vars(WalkKnown) /\ WF_vars(WalkStamp) /\ WF_vars(WalkList)
            /\ WF_vars(WalkDone) /\ WF_vars(SafetyWalk)

Quiet == touched = {} /\ over = {} /\ lanes = <<>> /\ wpc = "done" /\ ~rerun
DbMatchesDisk == Quiet => db = disk
CatchesUp == <>[](Quiet => db = disk)
=============================================================================
