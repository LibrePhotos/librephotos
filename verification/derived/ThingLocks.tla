----------------------------- MODULE ThingLocks -----------------------------
(* The row locks around the things' albums on PostgreSQL, where several photos
   share an album (models/album_thing.py set_photo_album_things).  p1 and p2
   are photos of one user, in the albums x and y.

   things2, things1  Find things, an upload's follow-ups or the embedding job
            for p2, p1: the Photo row FOR NO KEY UPDATE
            (still_the_loaded_picture, _store_embedding), then the album rows
            for their counts.
   rekey1, rekey2    a scan's re-key of p1, p2 to a new picture: the Photo row
            FOR UPDATE, then discard_generated_content with the album rows.
   trash1   photos/outside_library.py _trash: the Photo rows, then the album
            rows (TrashMode: the mode of its Photo locks).
   covers   after its counts a writer gives an album with fewer than four
            covers more of its photos (_fill_covers): an INSERT that takes the
            Photo row of the other photo and the album row FOR KEY SHARE.
            CoversAfter = TRUE (the code): in on_commit, with nothing held.
            FALSE (before 1.8.0 in the re-key and the embedding job): in the
            same transaction.
   Sorted   the album rows are taken in primary key order by everyone (the
            code); FALSE: each in its own order.

   Modes: "U" FOR UPDATE, "N" FOR NO KEY UPDATE (also an UPDATE), "K" FOR KEY
   SHARE (what a foreign key check takes).  U conflicts with every mode, N with
   U and N, K with U only. *)
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Txns, CoversAfter, Sorted, TrashMode

Rows == {"p1", "p2", "x", "y"}

Own(t) == IF t \in {"things1", "rekey1", "trash1"} THEN "p1" ELSE "p2"
Other(t) == IF Own(t) = "p1" THEN "p2" ELSE "p1"
PhotoMode(t) == CASE t \in {"rekey1", "rekey2"} -> "U"
                  [] t = "trash1" -> TrashMode
                  [] OTHER -> "N"

Albums(t) == IF Sorted \/ Own(t) = "p1"
             THEN << <<"x", "N">>, <<"y", "N">> >>
             ELSE << <<"y", "N">>, <<"x", "N">> >>
Covers(t) == IF t = "trash1" THEN << >>
             ELSE << <<Other(t), "K">>, <<"x", "K">> >>
Commit == << <<"commit", "">> >>

Steps(t) ==
  << <<Own(t), PhotoMode(t)>> >> \o Albums(t)
    \o (IF CoversAfter THEN Commit \o Covers(t) ELSE Covers(t)) \o Commit

VARIABLES at, held

vars == <<at, held>>

TypeOK == /\ at \in [Txns -> 1..8]
          /\ held \in [Txns -> SUBSET (Rows \X {"U", "N", "K"})]

Init == at = [t \in Txns |-> 1] /\ held = [t \in Txns |-> {}]

Conflict(a, b) == \/ a = "U" \/ b = "U"
                  \/ (a = "N" /\ b = "N")

Free(t, row, mode) ==
  \A u \in Txns \ {t} : \A h \in held[u] : h[1] = row => ~Conflict(h[2], mode)

Step(t) ==
  /\ at[t] <= Len(Steps(t))
  /\ LET s == Steps(t)[at[t]]
     IN IF s[1] = "commit"
        THEN held' = [held EXCEPT ![t] = {}]
        ELSE /\ Free(t, s[1], s[2])
             /\ held' = [held EXCEPT ![t] = @ \cup {s}]
  /\ at' = [at EXCEPT ![t] = @ + 1]

AllDone == \A t \in Txns : at[t] = Len(Steps(t)) + 1

Next == (\E t \in Txns : Step(t)) \/ (AllDone /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars /\ \A t \in Txns : WF_vars(Step(t))

EveryoneCommits == <>AllDone
=============================================================================
