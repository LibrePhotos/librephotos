------------------------------- MODULE AddedAt -------------------------------
(* The day a file joined the desktop library (local_asset.added_at), which   *)
(* orders Recently added.                                                     *)
(* Disk (the user, while the app runs or is closed):                          *)
(*  Create  a new picture appears at a path                                   *)
(*  Change  the picture at a path is edited, so its size and mtime change    *)
(*  Move    a picture moves to another path, in the same or another folder   *)
(*  Delete  a picture is deleted                                              *)
(* Code (packages/local-db/src/queries/library.ts, library/indexer.ts):      *)
(*  Loose   upsertLooseFile: a file opened in the viewer outside the         *)
(*          library gets a row; with LooseStamps it is stamped as added      *)
(*  Walk    upsertWalkedFiles(now): a walk or the watcher reports the file;  *)
(*          a known row keeps its added_at (COALESCE) when Coalesce; else,   *)
(*          with Inherit, it takes the earliest added_at of another row with *)
(*          the same name, size and mtime; else it gets now                  *)
(*  Rename  renameLocalPaths: the watcher paired the move, the row moves     *)
(*  Remove  removeLocalPaths: the row of a gone path is deleted; with        *)
(*          WalkFirst only once every file on disk has been walked (scan     *)
(*          removes missing rows last, syncPaths upserts before it removes)  *)
(*  Tick    time passes                                                       *)
(* pic is what the code knows of a file: its name, size and mtime. due is a  *)
(* ghost: the time the picture on disk at a path joined the library, kept    *)
(* when it moves, the value Recently added should show.                       *)
EXTENDS Naturals
CONSTANTS Paths, Pics, MaxTime, Coalesce, LooseStamps, Inherit, WalkFirst

VARIABLES disk, due, exists, inLib, rowPic, added, clock
vars == <<disk, due, exists, inLib, rowPic, added, clock>>

NoPic == 0
Times == 0..MaxTime

TypeOK == /\ disk \in [Paths -> Pics \cup {NoPic}] /\ due \in [Paths -> Times]
          /\ exists \in [Paths -> BOOLEAN] /\ inLib \in [Paths -> BOOLEAN]
          /\ rowPic \in [Paths -> Pics \cup {NoPic}] /\ added \in [Paths -> Times]
          /\ clock \in 1..MaxTime

Init == /\ disk = [p \in Paths |-> NoPic] /\ due = [p \in Paths |-> 0]
        /\ exists = [p \in Paths |-> FALSE] /\ inLib = [p \in Paths |-> FALSE]
        /\ rowPic = [p \in Paths |-> NoPic] /\ added = [p \in Paths |-> 0]
        /\ clock = 1

Fresh(x) == \A p \in Paths : disk[p] # x /\ rowPic[p] # x

Row == <<exists, inLib, rowPic, added, clock>>

Create(p, x) == /\ disk[p] = NoPic /\ ~exists[p] /\ Fresh(x)
                /\ disk' = [disk EXCEPT ![p] = x]
                /\ due' = [due EXCEPT ![p] = 0]
                /\ UNCHANGED Row

Change(p, y) == /\ disk[p] # NoPic /\ Fresh(y) /\ (inLib[p] \/ due[p] = 0)
                /\ disk' = [disk EXCEPT ![p] = y]
                /\ UNCHANGED <<due, exists, inLib, rowPic, added, clock>>

Move(p, q) == /\ p # q /\ disk[p] # NoPic /\ disk[q] = NoPic /\ ~exists[q]
              /\ exists[p] => rowPic[p] = disk[p]
              /\ disk' = [disk EXCEPT ![p] = NoPic, ![q] = disk[p]]
              /\ due' = [due EXCEPT ![p] = 0, ![q] = due[p]]
              /\ UNCHANGED Row

Delete(p) == /\ disk[p] # NoPic
             /\ disk' = [disk EXCEPT ![p] = NoPic]
             /\ due' = [due EXCEPT ![p] = 0]
             /\ UNCHANGED Row

Loose(p) == /\ disk[p] # NoPic /\ ~exists[p]
            /\ exists' = [exists EXCEPT ![p] = TRUE]
            /\ rowPic' = [rowPic EXCEPT ![p] = disk[p]]
            /\ added' = [added EXCEPT ![p] = IF LooseStamps THEN clock ELSE 0]
            /\ UNCHANGED <<disk, due, inLib, clock>>

Donors(p) == {o \in Paths : o # p /\ exists[o] /\ rowPic[o] = disk[p] /\ added[o] # 0}
Earliest(S) == CHOOSE t \in {added[o] : o \in S} : \A o \in S : t <= added[o]

Stamp(p) == IF exists[p] /\ Coalesce /\ added[p] # 0 THEN added[p]
            ELSE IF Inherit /\ Donors(p) # {} THEN Earliest(Donors(p)) ELSE clock

Walk(p) == /\ disk[p] # NoPic
           /\ exists' = [exists EXCEPT ![p] = TRUE]
           /\ inLib' = [inLib EXCEPT ![p] = TRUE]
           /\ rowPic' = [rowPic EXCEPT ![p] = disk[p]]
           /\ added' = [added EXCEPT ![p] = Stamp(p)]
           /\ due' = [due EXCEPT ![p] = IF due[p] = 0 THEN clock ELSE due[p]]
           /\ UNCHANGED <<disk, clock>>

Rename(p, q) == /\ p # q /\ exists[p] /\ disk[p] = NoPic /\ disk[q] = rowPic[p] /\ ~exists[q]
                /\ exists' = [exists EXCEPT ![p] = FALSE, ![q] = TRUE]
                /\ inLib' = [inLib EXCEPT ![p] = FALSE, ![q] = inLib[p]]
                /\ rowPic' = [rowPic EXCEPT ![p] = NoPic, ![q] = rowPic[p]]
                /\ added' = [added EXCEPT ![p] = 0, ![q] = added[p]]
                /\ UNCHANGED <<disk, due, clock>>

Walked == \A q \in Paths : disk[q] # NoPic => exists[q] /\ inLib[q] /\ rowPic[q] = disk[q]

Remove(p) == /\ exists[p] /\ disk[p] = NoPic
             /\ WalkFirst => Walked
             /\ exists' = [exists EXCEPT ![p] = FALSE]
             /\ inLib' = [inLib EXCEPT ![p] = FALSE]
             /\ rowPic' = [rowPic EXCEPT ![p] = NoPic]
             /\ added' = [added EXCEPT ![p] = 0]
             /\ UNCHANGED <<disk, due, clock>>

Tick == /\ clock < MaxTime
        /\ clock' = clock + 1
        /\ UNCHANGED <<disk, due, exists, inLib, rowPic, added>>

Next == \/ Tick
        \/ \E p \in Paths : Delete(p) \/ Loose(p) \/ Walk(p) \/ Remove(p)
        \/ \E p \in Paths, x \in Pics : Create(p, x) \/ Change(p, x)
        \/ \E p, q \in Paths : Move(p, q) \/ Rename(p, q)
Spec == Init /\ [][Next]_vars

AddedWhenJoined == \A p \in Paths : inLib[p] /\ disk[p] # NoPic /\ rowPic[p] = disk[p] => added[p] = due[p]
=============================================================================
