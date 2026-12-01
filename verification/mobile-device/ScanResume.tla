------------------------------ MODULE ScanResume ------------------------------
(***************************************************************************)
(* One album's camera-roll diff round, read in budgeted device_scan        *)
(* chunks (apps/mobile/src/sync/device/media-sync.ts fullDiff).            *)
(* CameraRollBackup treats a whole scan pass as one step; this model       *)
(* splits it into chunks, with photos that share a creation time and a     *)
(* photo without one (time 0, as many photos without EXIF report on        *)
(* Android), an OS delete during the round, and a kill between chunks.     *)
(*                                                                         *)
(* Each chunk reads the album in ascending creation time, resuming with    *)
(* createdAfter = last - 1, so the photos at `last` are read again. The    *)
(* provider's order within one creation time is fixed (OrderSeq).          *)
(*                                                                         *)
(* Mode "window" (the code before this fix): the chunk's budget counts     *)
(* every photo read; each page unlinks the album's members created in      *)
(* [last, high of the page) that the page did not list, remembering the    *)
(* ids read at `last` (ties); the round ends when the read reaches the end *)
(* and unlinks the members at or after `last` that were not read.          *)
(* Mode "seen" (the code): a photo read in this round is marked seen in    *)
(* local_album_asset.seen_round; a photo already seen is skipped and does  *)
(* not count against the budget; the round ends when the read reaches the *)
(* end, and only then unlinks the members not seen in this round.          *)
(* Mode "seenInMemory": "seen" with the marks kept in memory, so a kill    *)
(* forgets them while `last` survives in app_meta.                         *)
(*                                                                         *)
(* Left out: a photo whose creation date the user moves earlier during a   *)
(* round is not read again and is unlinked, then linked again by the next  *)
(* round.                                                                  *)
(***************************************************************************)
EXTENDS Integers, Sequences, FiniteSets

CONSTANTS Budget, GroupTime, Mode, MaxKills, MaxDeletes

Items == {"u", "a", "b", "c"}
Time == [x \in Items |-> IF x = "u" THEN 0 ELSE GroupTime]
OrderSeq == <<"u", "a", "b", "c">>
None == -1

VARIABLES present, linked, last, ties, seen, done, kills, deletes, read, late

vars == <<present, linked, last, ties, seen, done, kills, deletes, read, late>>

TypeOK ==
  /\ present \subseteq Items
  /\ linked \subseteq Items
  /\ last \in {None} \cup {Time[x] : x \in Items}
  /\ ties \subseteq Items
  /\ seen \subseteq Items
  /\ done \in BOOLEAN
  /\ kills \in 0..MaxKills
  /\ deletes \in 0..MaxDeletes
  /\ read \subseteq Items
  /\ late \subseteq Items

Init ==
  /\ present = Items /\ linked = Items
  /\ last = None /\ ties = {} /\ seen = {}
  /\ done = FALSE /\ kills = 0 /\ deletes = 0
  /\ read = {} /\ late = {}

Min(a, b) == IF a < b THEN a ELSE b
SetOf(s) == {s[i] : i \in 1..Len(s)}
MaxTime(S) == CHOOSE t \in {Time[x] : x \in S} : \A y \in S : Time[y] <= t

Stream == SelectSeq(OrderSeq, LAMBDA x : x \in present /\ (last = None \/ Time[x] >= last))
Fresh == SelectSeq(Stream, LAMBDA x : x \notin seen)
WindowPage == SetOf(SubSeq(Stream, 1, Min(Budget, Len(Stream))))
SeenPage == SetOf(SubSeq(Fresh, 1, Min(Budget, Len(Fresh))))

WindowChunk ==
  LET page == SubSeq(Stream, 1, Min(Budget, Len(Stream)))
      P == SetOf(page)
      high == IF P = {} THEN last ELSE MaxTime(P)
      gone == {x \in linked : (last = None \/ Time[x] >= last) /\ Time[x] < high
                              /\ x \notin P /\ x \notin ties}
      ties2 == {x \in P : Time[x] = high} \cup (IF high = last THEN ties ELSE {})
      atEnd == Len(Stream) <= Budget
      tail == IF atEnd THEN {x \in linked : (high = None \/ Time[x] >= high) /\ x \notin ties2} ELSE {}
  IN /\ linked' = (linked \ gone) \ tail
     /\ ties' = IF atEnd THEN {} ELSE ties2
     /\ last' = IF atEnd THEN None ELSE high
     /\ done' = atEnd
     /\ UNCHANGED seen

SeenChunk ==
  LET fresh == SelectSeq(Stream, LAMBDA x : x \notin seen)
      page == SubSeq(fresh, 1, Min(Budget, Len(fresh)))
      P == SetOf(page)
      seen2 == seen \cup P
      atEnd == Len(fresh) <= Budget
  IN /\ seen' = IF atEnd THEN {} ELSE seen2
     /\ last' = IF atEnd THEN None ELSE IF P = {} THEN last ELSE MaxTime(P)
     /\ linked' = IF atEnd THEN linked \cap seen2 ELSE linked
     /\ done' = atEnd
     /\ UNCHANGED ties

Chunk ==
  /\ ~done
  /\ IF Mode = "window" THEN WindowChunk ELSE SeenChunk
  /\ read' = read \cup (IF Mode = "window" THEN WindowPage ELSE SeenPage)
  /\ UNCHANGED <<present, kills, deletes, late>>

OsDelete(x) ==
  /\ ~done /\ deletes < MaxDeletes /\ x \in present
  /\ present' = present \ {x}
  /\ deletes' = deletes + 1
  /\ late' = IF x \in read THEN late \cup {x} ELSE late
  /\ UNCHANGED <<linked, last, ties, seen, done, kills, read>>

Kill ==
  /\ ~done /\ kills < MaxKills
  /\ kills' = kills + 1
  /\ seen' = IF Mode = "seenInMemory" THEN {} ELSE seen
  /\ UNCHANGED <<present, linked, last, ties, done, deletes, read, late>>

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
