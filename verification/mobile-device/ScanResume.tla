------------------------------ MODULE ScanResume ------------------------------
(***************************************************************************)
(* One album's camera-roll diff round, read in budgeted device_scan        *)
(* chunks (apps/mobile/src/sync/device/media-sync.ts fullDiff).            *)
(* CameraRollBackup treats a whole scan pass as one step; this model       *)
(* splits it into chunks, with photos that share a creation time, photos   *)
(* without one (time 0, as many photos without EXIF report on Android), an *)
(* OS delete during the round, and a kill between chunks.                  *)
(*                                                                         *)
(* The provider reads the album in ascending creation time, in a fixed     *)
(* order within one time (OrderSeq). A chunk resumes either from the       *)
(* stored provider cursor (UseCursor), which is an offset into the album   *)
(* as it is now, as on Android, or from createdAfter = last - 1, which     *)
(* reads the photos at `last` again. With StaleCheck a cursor is used only *)
(* while the album still has the count it had when the cursor was stored   *)
(* (the page's totalCount); otherwise the chunk falls back to the time.    *)
(* On iOS the cursor is a photo's id, and the provider rejects the read    *)
(* when that photo was deleted (CursorException). With RejectFallback that *)
(* too falls back to the time; without, the chunk fails and the job is     *)
(* retried with the same stored cursor.                                    *)
(*                                                                         *)
(* Mode "window" (the code before the seen marks): every read counts       *)
(* against the budget; each page unlinks the album's members created in    *)
(* [last, high of the page) that it did not list, remembering the ids read *)
(* at `last`; the round ends at the end of the read and unlinks the        *)
(* members at or after `last` that were not read.                          *)
(* Mode "seen" (the code): a photo read in this round is marked in         *)
(* local_album_asset.seen_round; a marked photo is skipped and not charged *)
(* to the budget, but at most FreeCap of them are read per chunk           *)
(* (FREE_READS_PER_BUDGET); the round ends at the end of the read, and     *)
(* only then unlinks the members not seen in this round.                   *)
(* Mode "seenInMemory": "seen" with the marks kept in memory, so a kill    *)
(* forgets them while `last` and the cursor survive in app_meta.           *)
(*                                                                         *)
(* Left out: a photo whose creation date the user moves earlier during a   *)
(* round, and an add plus a delete before the cursor between two chunks    *)
(* (the count stays the same).                                             *)
(***************************************************************************)
EXTENDS Integers, Sequences, FiniteSets

CONSTANTS Budget, FreeCap, GroupTime, Mode, UseCursor, StaleCheck, RejectFallback,
          MaxKills, MaxDeletes

Items == {"u1", "u2", "a", "b", "c"}
Time == [x \in Items |-> IF x \in {"u1", "u2"} THEN 0 ELSE GroupTime]
OrderSeq == <<"u1", "u2", "a", "b", "c">>
None == -1

VARIABLES present, linked, last, ties, seen, cursor, cursorPhoto, total, done, kills,
          deletes, read, late

vars == <<present, linked, last, ties, seen, cursor, cursorPhoto, total, done, kills,
          deletes, read, late>>

TypeOK ==
  /\ present \subseteq Items
  /\ linked \subseteq Items
  /\ last \in {None} \cup {Time[x] : x \in Items}
  /\ ties \subseteq Items
  /\ seen \subseteq Items
  /\ cursor \in {None} \cup 0..Len(OrderSeq)
  /\ cursorPhoto \in Items \cup {"none"}
  /\ total \in 0..Len(OrderSeq)
  /\ done \in BOOLEAN
  /\ kills \in 0..MaxKills
  /\ deletes \in 0..MaxDeletes
  /\ read \subseteq Items
  /\ late \subseteq Items

Init ==
  /\ present = Items /\ linked = Items
  /\ last = None /\ ties = {} /\ seen = {}
  /\ cursor = None /\ cursorPhoto = "none" /\ total = 0
  /\ done = FALSE /\ kills = 0 /\ deletes = 0
  /\ read = {} /\ late = {}

Min(a, b) == IF a < b THEN a ELSE b
SetOf(s) == {s[i] : i \in 1..Len(s)}
MaxTime(S) == CHOOSE t \in {Time[x] : x \in S} : \A y \in S : Time[y] <= t

Album == SelectSeq(OrderSeq, LAMBDA x : x \in present)
ByTime == SelectSeq(Album, LAMBDA x : last = None \/ Time[x] >= last)
Rejected == cursorPhoto # "none" /\ cursorPhoto \notin present
CursorOK == UseCursor /\ cursor # None /\ (~StaleCheck \/ total = Len(Album))
Source == IF CursorOK THEN SubSeq(Album, cursor + 1, Len(Album)) ELSE ByTime
StartAt == IF CursorOK THEN cursor ELSE Len(Album) - Len(ByTime)

\* How far one "seen" chunk reads: skipped (marked) photos up to FreeCap,
\* fresh ones up to Budget. Returns the number read, the fresh ones, and
\* whether the read reached the end.
RECURSIVE Walk(_, _, _, _)
Walk(s, i, free, charged) ==
  IF i > Len(s) THEN [n |-> i - 1, fresh |-> {}, end |-> TRUE]
  ELSE IF s[i] \in seen
       THEN IF free = FreeCap THEN [n |-> i - 1, fresh |-> {}, end |-> FALSE]
            ELSE Walk(s, i + 1, free + 1, charged)
       ELSE IF charged = Budget THEN [n |-> i - 1, fresh |-> {}, end |-> FALSE]
            ELSE LET r == Walk(s, i + 1, free, charged + 1)
                 IN [r EXCEPT !.fresh = @ \cup {s[i]}]

WindowPage == SetOf(SubSeq(ByTime, 1, Min(Budget, Len(ByTime))))
SeenWalk == Walk(Source, 1, 0, 0)

WindowChunk ==
  LET P == WindowPage
      high == IF P = {} THEN last ELSE MaxTime(P)
      gone == {x \in linked : (last = None \/ Time[x] >= last) /\ Time[x] < high
                              /\ x \notin P /\ x \notin ties}
      ties2 == {x \in P : Time[x] = high} \cup (IF high = last THEN ties ELSE {})
      atEnd == Len(ByTime) <= Budget
      tail == IF atEnd THEN {x \in linked : (high = None \/ Time[x] >= high) /\ x \notin ties2} ELSE {}
  IN /\ linked' = (linked \ gone) \ tail
     /\ ties' = IF atEnd THEN {} ELSE ties2
     /\ last' = IF atEnd THEN None ELSE high
     /\ done' = atEnd
     /\ read' = read \cup P
     /\ UNCHANGED <<seen, cursor, cursorPhoto, total>>

SeenChunk ==
  LET r == SeenWalk
      readNow == SetOf(SubSeq(Source, 1, r.n))
      seen2 == seen \cup r.fresh
  IN /\ seen' = IF r.end THEN {} ELSE seen2
     /\ last' = IF r.end THEN None ELSE IF readNow = {} THEN last
                ELSE IF last # None /\ last > MaxTime(readNow) THEN last ELSE MaxTime(readNow)
     /\ cursor' = IF r.end \/ ~UseCursor THEN None ELSE StartAt + r.n
     /\ cursorPhoto' = IF r.end \/ ~UseCursor \/ StartAt + r.n = 0 THEN "none" ELSE Album[StartAt + r.n]
     /\ total' = Len(Album)
     /\ linked' = IF r.end THEN linked \cap seen2 ELSE linked
     /\ done' = r.end
     /\ read' = read \cup r.fresh
     /\ UNCHANGED ties

Chunk ==
  /\ ~done
  /\ RejectFallback \/ ~Rejected
  /\ IF Mode = "window" THEN WindowChunk ELSE SeenChunk
  /\ UNCHANGED <<present, kills, deletes, late>>

OsDelete(x) ==
  /\ ~done /\ deletes < MaxDeletes /\ x \in present
  /\ present' = present \ {x}
  /\ deletes' = deletes + 1
  /\ late' = IF x \in read THEN late \cup {x} ELSE late
  /\ UNCHANGED <<linked, last, ties, seen, cursor, cursorPhoto, total, done, kills, read>>

Kill ==
  /\ ~done /\ kills < MaxKills
  /\ kills' = kills + 1
  /\ seen' = IF Mode = "seenInMemory" THEN {} ELSE seen
  /\ UNCHANGED <<present, linked, last, ties, cursor, cursorPhoto, total, done, deletes, read, late>>

Next == Chunk \/ Kill \/ \E x \in Items : OsDelete(x)

Spec == Init /\ [][Next]_vars /\ WF_vars(Chunk)

\* Never unlink a photo that is still in the album.
NoUnlinkPresent == present \subseteq linked

\* The round ends with the album as the provider has it, except a photo
\* deleted after this round had already read it, which the next round
\* unlinks.
DoneExact == done => (linked \ present) \subseteq late

\* Every round ends: device_scan stops re-enqueueing itself.
PassCompletes == <>done
===============================================================================
