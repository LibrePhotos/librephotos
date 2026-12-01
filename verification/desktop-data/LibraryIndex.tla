---------------------------- MODULE LibraryIndex ----------------------------
(* Desktop folder library: the DB rows of one root against the files on disk. *)
(* Code (apps/desktop):                                                       *)
(*  src/library/indexer.ts scan()          walk: knownFolderFiles, walkRoot   *)
(*                                         batches -> upsertWalkedFiles, then *)
(*                                         removeLocalPaths(known \ seen)     *)
(*  src/library/indexer.ts applyChanges()  one call per fs://changed event,   *)
(*                                         NOT serialized (onFsChanged :273): *)
(*                                         removeLocalPaths, renameLocalPaths,*)
(*                                         upsertWalkedFiles, each awaited    *)
(*  src-tauri/src/platform/watch.rs        Pending::ingest/resolve: debounce, *)
(*                                         resolve against the disk at emit   *)
(*  src-tauri/src/xmp/files.rs, ops.rs     jpegmeta::replace_file: write      *)
(*                                         <photo>.lpview-tmp, rename over    *)
(*  packages/local-db queries/library.ts   renameLocalPaths deletes the `to`  *)
(*                                         row when `from` has none (:225-228)*)
(* Each await (one Tauri db_batch) is one step.  A lane is a chain of awaits  *)
(* that runs in order; different lanes interleave freely.                     *)
(* Fix = TRUE: one lane for walk batches and events, and every write re-stats *)
(* its paths at apply time (sync), so a rename from an unknown source counts  *)
(* as a create.  RestatOnly / SerialOnly turn on half of the fix.             *)
EXTENDS Naturals, Sequences, FiniteSets
CONSTANTS Paths, MaxDiskOps, MaxCrashes, Serial, Restat, AllowSave, Walk

VARIABLES disk, db, touched, over, lanes, wpc, known, seen, listed, diskOps, crashes
vars == <<disk, db, touched, over, lanes, wpc, known, seen, listed, diskOps, crashes>>

Kinds == {"up", "rm", "ren", "sync"}
Op == [kind : Kinds, p : SUBSET Paths, snap : SUBSET Paths, stated : BOOLEAN]
WalkPcs == {"known", "list", "batched", "done"}

TypeOK == /\ disk \subseteq Paths /\ db \subseteq Paths
          /\ touched \subseteq Paths /\ over \subseteq Paths
          /\ lanes \in Seq(Seq(Op))
          /\ wpc \in WalkPcs /\ known \subseteq Paths /\ seen \subseteq Paths /\ listed \subseteq Paths
          /\ diskOps \in 0..MaxDiskOps /\ crashes \in 0..MaxCrashes

Mk(k, P) == [kind |-> IF Restat THEN "sync" ELSE k, p |-> P, snap |-> {}, stated |-> FALSE]
NonEmpty(s) == SelectSeq(s, LAMBDA o : o.p # {})

(* Serial: everything is appended to lane 1; code: a new lane per event *)
Enqueue(ops) == IF ops = <<>> THEN lanes
                ELSE IF Serial
                     THEN IF lanes = <<>> THEN <<ops>> ELSE [lanes EXCEPT ![1] = @ \o ops]
                     ELSE Append(lanes, ops)
WalkLane(ops) == IF ops = <<>> THEN lanes
                 ELSE IF Serial \/ lanes = <<>> THEN Enqueue(ops)
                 ELSE Append(lanes, ops)

Init == /\ disk \in SUBSET Paths
        /\ db \in (IF Walk THEN {disk, {}} ELSE {disk})
        /\ touched = {} /\ over = {} /\ lanes = <<>>
        /\ wpc = (IF Walk THEN "known" ELSE "done") /\ known = {} /\ seen = {} /\ listed = {}
        /\ diskOps = 0 /\ crashes = 0

DiskStep == diskOps < MaxDiskOps /\ diskOps' = diskOps + 1 /\ UNCHANGED <<db, lanes, wpc, known, seen, listed, crashes>>
(* an external app or the user creates / deletes a photo *)
Create(f) == /\ DiskStep /\ f \notin disk
             /\ disk' = disk \cup {f} /\ touched' = touched \cup {f} /\ UNCHANGED over
Delete(f) == /\ DiskStep /\ f \in disk
             /\ disk' = disk \ {f} /\ touched' = touched \cup {f} /\ UNCHANGED over
(* write_jpeg / rotate / exiftool: write <f>.tmp, rename it over f *)
AtomicSave(f) == /\ AllowSave /\ DiskStep /\ f \in disk
                 /\ over' = over \cup {f} /\ UNCHANGED <<disk, touched>>

(* debounce_loop -> Pending::resolve: renames first (touched.remove(to)), then
   touched against the disk; the app gets one fs://changed event *)
Emit == /\ touched \cup over # {}
        /\ LET plain == touched \ over
               ren == over \cap disk
               ups == plain \cap disk
               rms == plain \ disk
               ops == IF Restat THEN NonEmpty(<<Mk("sync", touched \cup over)>>)
                      ELSE NonEmpty(<<Mk("rm", rms), Mk("ren", ren), Mk("up", ups)>>)
           IN lanes' = Enqueue(ops)
        /\ touched' = {} /\ over' = {}
        /\ UNCHANGED <<disk, db, wpc, known, seen, listed, diskOps, crashes>>

Apply(o) == CASE o.kind = "up"   -> db \cup o.p
            []   o.kind = "rm"   -> db \ o.p
            []   o.kind = "ren"  -> db \ o.p
            []   o.kind = "sync" -> (db \ o.p) \cup o.snap

(* Restat: fs_stat of the op's paths (one IPC), then the db_batch *)
Stat(i) == /\ i \in 1..Len(lanes) /\ lanes[i] # <<>>
           /\ Head(lanes[i]).kind = "sync" /\ ~Head(lanes[i]).stated
           /\ LET h == Head(lanes[i])
              IN lanes' = [lanes EXCEPT ![i][1] = [kind |-> h.kind, p |-> h.p, snap |-> h.p \cap disk, stated |-> TRUE]]
           /\ UNCHANGED <<disk, db, touched, over, wpc, known, seen, listed, diskOps, crashes>>
Write(i) == /\ i \in 1..Len(lanes) /\ lanes[i] # <<>>
            /\ (Head(lanes[i]).kind = "sync" => Head(lanes[i]).stated)
            /\ db' = Apply(Head(lanes[i]))
            /\ lanes' = LET rest == Tail(lanes[i]) IN
                        IF rest = <<>> THEN [j \in 1..(Len(lanes) - 1) |-> IF j < i THEN lanes[j] ELSE lanes[j + 1]]
                        ELSE [lanes EXCEPT ![i] = rest]
            /\ UNCHANGED <<disk, touched, over, wpc, known, seen, listed, diskOps, crashes>>

(* scan(): knownFolderFiles *)
WalkKnown == /\ wpc = "known" /\ known' = db /\ wpc' = "list"
             /\ UNCHANGED <<disk, db, touched, over, lanes, seen, listed, diskOps, crashes>>
(* walk_each reads the directory: seen and the batch are fixed here; the batch
   (fresh = not known) is applied later through walkRoot's pending chain *)
WalkList == /\ wpc = "list" /\ seen' = disk /\ listed' = disk \ known
            /\ wpc' = "batched"
            /\ UNCHANGED <<disk, db, touched, over, lanes, known, diskOps, crashes>>
(* await walkRoot(...) resolved: upsertWalkedFiles(batch), then removeLocalPaths(gone) *)
WalkDone == /\ wpc = "batched"
            /\ lanes' = WalkLane(NonEmpty(<<Mk("up", listed), Mk("rm", known \ seen)>>))
            /\ wpc' = "done"
            /\ UNCHANGED <<disk, db, touched, over, known, seen, listed, diskOps, crashes>>

(* the app is killed: in-flight lanes, the debouncer and the walk are lost;
   startLibrary scans the root again on the next start *)
Crash == /\ crashes < MaxCrashes /\ crashes' = crashes + 1
         /\ lanes' = <<>> /\ touched' = {} /\ over' = {}
         /\ wpc' = "known" /\ known' = {} /\ seen' = {} /\ listed' = {}
         /\ UNCHANGED <<disk, db, diskOps>>

Next == \/ \E f \in Paths : Create(f) \/ Delete(f) \/ AtomicSave(f)
        \/ Emit
        \/ \E i \in 1..Len(lanes) : Stat(i) \/ Write(i)
        \/ WalkKnown \/ WalkList \/ WalkDone
        \/ Crash

Spec == Init /\ [][Next]_vars

Quiet == touched = {} /\ over = {} /\ lanes = <<>> /\ wpc = "done"
DbMatchesDisk == Quiet => db = disk
=============================================================================
