-------------------------- MODULE PreferenceMirror --------------------------
(* The desktop's look and slideshow preferences (apps/desktop/src/db/        *)
(* preferences.ts): the app database (app_meta "desktop_preferences") keeps  *)
(* them, and localStorage mirrors them so the first paint has them.          *)
(* Each copy carries the time it was chosen (at).                            *)
(* Code:                                                                     *)
(*  Start     module load: createPreferenceStore reads the mirror            *)
(*  Connect   main.tsx connectPreferences: backend set, edits remembered     *)
(*  Read      connect(): await target.read() (getMeta)                       *)
(*  ReadFails getMeta throws: connect() returns, nothing is saved or         *)
(*            published, and later changes still go to the database         *)
(*  Apply     connect() after the read: skip if edits changed; an older or   *)
(*            missing database copy is overwritten by save(current), any     *)
(*            other that differs is published (memory + mirror)              *)
(*  UserSet   set(): at = max(now, current.at + 1), mirror written, and a    *)
(*            database write queued once connected                           *)
(*  WriteLand the serialized writes chain (setMeta) lands one write          *)
(*  Crash     the app is killed: queued writes are lost                      *)
(*  Reset     while the app is down the WebView2 profile is reset, or the    *)
(*            data moves to the MSIX build (only the database moves)         *)
(* UseStamps = FALSE (the database always wins) and UseDatabase = FALSE      *)
(* (localStorage only, the first version of #3438) are mutations.            *)
EXTENDS Naturals, Sequences
CONSTANTS Values, MaxSets, MaxCrashes, MaxResets, UseStamps, UseDatabase

VARIABLES up, mem, mirror, db, queue, conn, seen, readVal, edits, clock, last, lost, crashes, resets
vars == <<up, mem, mirror, db, queue, conn, seen, readVal, edits, clock, last, lost, crashes, resets>>

Default == [val |-> 0, at |-> 0]
Rec == [val : Values \cup {0}, at : 0..MaxSets]

TypeOK == /\ up \in BOOLEAN /\ mem \in Rec /\ mirror \in Rec /\ db \in Rec
          /\ Len(queue) <= MaxSets /\ \A i \in 1..Len(queue) : queue[i] \in Rec
          /\ conn \in {"none", "reading", "applying", "done", "failed"}
          /\ seen \in 0..MaxSets /\ readVal \in Rec /\ edits \in 0..MaxSets
          /\ clock \in 0..MaxSets /\ last \in Values \cup {0} /\ lost \in BOOLEAN
          /\ crashes \in 0..MaxCrashes /\ resets \in 0..MaxResets

Init == /\ up = TRUE /\ mem = Default /\ mirror = Default /\ db = Default /\ queue = <<>>
        /\ conn = "none" /\ seen = 0 /\ readVal = Default /\ edits = 0
        /\ clock = 0 /\ last = 0 /\ lost = FALSE /\ crashes = 0 /\ resets = 0

Start == /\ ~up /\ up' = TRUE /\ mem' = mirror /\ conn' = "none" /\ edits' = 0
         /\ UNCHANGED <<mirror, db, queue, seen, readVal, clock, last, lost, crashes, resets>>

Connect == /\ up /\ conn = "none" /\ conn' = "reading" /\ seen' = edits
           /\ UNCHANGED <<up, mem, mirror, db, queue, readVal, edits, clock, last, lost, crashes, resets>>

Read == /\ up /\ conn = "reading" /\ conn' = "applying" /\ readVal' = db
        /\ UNCHANGED <<up, mem, mirror, db, queue, seen, edits, clock, last, lost, crashes, resets>>

ReadFails == /\ up /\ conn = "reading" /\ conn' = "failed"
             /\ UNCHANGED <<up, mem, mirror, db, queue, seen, readVal, edits, clock, last, lost, crashes, resets>>

Adopt(r) == mem' = r /\ mirror' = r /\ UNCHANGED queue
Overwrite == queue' = Append(queue, mem) /\ UNCHANGED <<mem, mirror>>
Keep == UNCHANGED <<mem, mirror, queue>>

Apply == /\ up /\ conn = "applying" /\ conn' = "done"
         /\ IF edits # seen THEN Keep
            ELSE IF ~UseDatabase THEN (IF readVal # mem THEN Overwrite ELSE Keep)
            ELSE IF ~UseStamps THEN (IF readVal.at > 0 /\ readVal # mem THEN Adopt(readVal) ELSE IF readVal # mem THEN Overwrite ELSE Keep)
            ELSE IF readVal.at < mem.at THEN Overwrite
            ELSE IF readVal # mem THEN Adopt(readVal)
            ELSE Keep
         /\ UNCHANGED <<up, db, seen, readVal, edits, clock, last, lost, crashes, resets>>

UserSet(v) == /\ up /\ clock < MaxSets
              /\ LET r == [val |-> v, at |-> clock + 1] IN
                 /\ mem' = r /\ mirror' = r
                 /\ queue' = IF conn = "none" THEN queue ELSE Append(queue, r)
              /\ clock' = clock + 1 /\ edits' = edits + 1 /\ last' = v /\ lost' = FALSE
              /\ UNCHANGED <<up, db, conn, seen, readVal, crashes, resets>>

WriteLand == /\ up /\ queue # <<>> /\ db' = Head(queue) /\ queue' = Tail(queue)
             /\ UNCHANGED <<up, mem, mirror, conn, seen, readVal, edits, clock, last, lost, crashes, resets>>

Crash == /\ up /\ crashes < MaxCrashes /\ up' = FALSE /\ queue' = <<>> /\ crashes' = crashes + 1
         /\ UNCHANGED <<mem, mirror, db, conn, seen, readVal, edits, clock, last, lost, resets>>

Reset == /\ ~up /\ resets < MaxResets /\ mirror' = Default /\ resets' = resets + 1
         /\ lost' = (lost \/ mirror.at > db.at)
         /\ UNCHANGED <<up, mem, db, queue, conn, seen, readVal, edits, clock, last, crashes>>

Next == Start \/ Connect \/ Read \/ ReadFails \/ Apply \/ WriteLand \/ Crash \/ Reset \/ \E v \in Values : UserSet(v)
Spec == Init /\ [][Next]_vars

Quiet == up /\ conn = "done" /\ queue = <<>>
CopiesAgree == Quiet => (db = mem /\ mirror = mem)
KeepsLastChoice == Quiet => (mem.val = last \/ lost)
=============================================================================
