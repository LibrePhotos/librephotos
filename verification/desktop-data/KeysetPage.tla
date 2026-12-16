----------------------------- MODULE KeysetPage -----------------------------
(* The library timeline read in keyset pages while edits change the key the  *)
(* pages are ordered by (a date taken, or a file's size after a rating is   *)
(* written into it).                                                          *)
(* Code (apps/desktop/src/library/api.ts, hooks.ts, src/db/live.ts,          *)
(*       packages/local-db/src/queries/library.ts):                          *)
(*  ReadPage localTimelinePage: the rows after the cursor (key, id), in key  *)
(*           order, one SQL statement; libraryFiles appends them, skipping   *)
(*           an id it already has when Dedupe; an empty page ends the read   *)
(*           and the live store shows the answer                             *)
(*  Write    an edit or a rescan changes created_at or size_bytes of a row;  *)
(*           the change hub then re-runs the live query when Notify          *)
(*  Reload   createLiveStore run(): a new read from the first page; the      *)
(*           answer of an older read is dropped (seq)                        *)
(* A page is one row here: a page of 5,000 is one statement, so it is one    *)
(* step, and one row a page gives the writes the most places to fall.       *)
EXTENDS Naturals, Sequences, FiniteSets
CONSTANTS Rows, MaxKey, MaxWrites, Dedupe, Notify

NoCursor == [k |-> MaxKey + 1, id |-> 0]

VARIABLES key, writes, dirty, pc, cursor, result, shown
vars == <<key, writes, dirty, pc, cursor, result, shown>>

Before(a, b) == key[a] > key[b] \/ (key[a] = key[b] /\ a > b)
First(S) == CHOOSE r \in S : \A o \in S \ {r} : Before(r, o)
After(c) == IF c = NoCursor THEN Rows ELSE {r \in Rows : key[r] < c.k \/ (key[r] = c.k /\ r < c.id)}
Has(s, r) == \E i \in 1..Len(s) : s[i] = r

TypeOK == /\ key \in [Rows -> 0..MaxKey] /\ writes \in 0..MaxWrites /\ dirty \in BOOLEAN
          /\ pc \in {"reading", "done"}
          /\ cursor \in [k : 0..MaxKey + 1, id : Rows \cup {0}]

Init == /\ key \in [Rows -> 0..MaxKey] /\ writes = 0 /\ dirty = FALSE
        /\ pc = "reading" /\ cursor = NoCursor /\ result = <<>> /\ shown = <<>>

ReadPage == /\ pc = "reading"
            /\ LET rest == After(cursor) IN
                 IF rest = {}
                 THEN /\ pc' = "done" /\ shown' = result
                      /\ UNCHANGED <<cursor, result>>
                 ELSE LET r == First(rest) IN
                      /\ cursor' = [k |-> key[r], id |-> r]
                      /\ result' = IF Dedupe /\ Has(result, r) THEN result ELSE Append(result, r)
                      /\ UNCHANGED <<pc, shown>>
            /\ UNCHANGED <<key, writes, dirty>>

Write == /\ writes < MaxWrites
         /\ \E r \in Rows, k \in 0..MaxKey :
              /\ k # key[r]
              /\ key' = [key EXCEPT ![r] = k]
         /\ writes' = writes + 1
         /\ dirty' = (Notify \/ dirty)
         /\ UNCHANGED <<pc, cursor, result, shown>>

Reload == /\ dirty
          /\ dirty' = FALSE /\ pc' = "reading" /\ cursor' = NoCursor /\ result' = <<>>
          /\ UNCHANGED <<key, writes, shown>>

Next == ReadPage \/ Write \/ Reload
Spec == Init /\ [][Next]_vars

NoDuplicates == \A i, j \in 1..Len(shown) : i # j => shown[i] # shown[j]

Quiet == ~dirty /\ pc = "done"
ShowsTheTable == Quiet =>
  /\ Len(shown) = Cardinality(Rows)
  /\ \A r \in Rows : Has(shown, r)
  /\ \A i \in 1..Len(shown) - 1 : Before(shown[i], shown[i + 1])
=============================================================================
