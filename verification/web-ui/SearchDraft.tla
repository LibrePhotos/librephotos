----------------------------- MODULE SearchDraft -----------------------------
(***************************************************************************)
(* The text of the header's search field                                   *)
(* (components/search/useSearchDraft.ts) next to the search term of the    *)
(* page the router shows.                                                  *)
(*                                                                         *)
(* Every navigation puts an entry in the browser's history at once and is  *)
(* rendered later (Arrive). One the field starts itself carries a number,  *)
(* its turn, in the entry's state, and the field waits for it (awaited).   *)
(*                                                                         *)
(* Type(v)    a character: the text is v.                                  *)
(* Submit     Enter: a page with the text as its term. The term the page   *)
(*            has already takes the entry's place, so Back needs no second *)
(*            press.                                                       *)
(* Clear      the cross: the field is empty, and a search page is left.    *)
(* Pick       a suggestion with a page of its own: the field is empty.     *)
(* Foreign(v) a link or the palette opens a page with the term v (0: a     *)
(*            page that is no search, or only filters).                    *)
(* Step(d)    the browser's Back and Forward.                              *)
(* Arrive     the router renders the entry it is on: draftReducer's        *)
(*            "arrive". A term that changed replaces the text, unless the  *)
(*            field started the navigation.                                *)
(* Reload     the tab is loaded again.                                     *)
(*                                                                         *)
(* OwnRule: "awaited" (the code) an entry is the field's own only when it  *)
(* is the one the field waits for; "newer" when its turn is newer than the *)
(* last one seen; "marked" whenever it has a turn, also when Back returns  *)
(* to it; "none" never.                                                    *)
(***************************************************************************)
EXTENDS Naturals, Sequences

CONSTANTS Terms, MaxEntries, MaxTurns, OwnRule

VARIABLES hist, pos, due, text, term, turn, awaited, issued, typed, settled

vars == <<hist, pos, due, text, term, turn, awaited, issued, typed, settled>>

NoPromise == 99
Texts == Terms \cup {0}

Init ==
  /\ hist = <<[term |-> 0, turn |-> 0]>> /\ pos = 1 /\ due = FALSE
  /\ text = 0 /\ term = 0 /\ turn = 0 /\ awaited = 0 /\ issued = 0
  /\ typed = NoPromise /\ settled = TRUE

Open(entry) ==
  /\ pos < MaxEntries
  /\ hist' = Append(SubSeq(hist, 1, pos), entry) /\ pos' = pos + 1 /\ due' = TRUE

Replace(entry) ==
  /\ hist' = [hist EXCEPT ![pos] = entry] /\ due' = TRUE
  /\ UNCHANGED pos

OpenOwn(v) ==
  /\ issued < MaxTurns
  /\ issued' = issued + 1 /\ awaited' = issued + 1
  /\ LET entry == [term |-> v, turn |-> issued + 1]
     IN IF v # 0 /\ v = term THEN Replace(entry) ELSE Open(entry)

Type(v) ==
  /\ v # text
  /\ text' = v /\ typed' = v /\ settled' = FALSE
  /\ UNCHANGED <<hist, pos, due, term, turn, awaited, issued>>

Submit ==
  /\ text # 0
  /\ OpenOwn(text)
  /\ settled' = TRUE
  /\ UNCHANGED <<text, term, turn, typed>>

Empty ==
  /\ OpenOwn(0)
  /\ text' = 0 /\ typed' = NoPromise /\ settled' = TRUE
  /\ UNCHANGED <<term, turn>>

Clear == term # 0 /\ Empty
Pick == Empty

Foreign(v) ==
  /\ Open([term |-> v, turn |-> 0])
  /\ UNCHANGED <<text, term, turn, awaited, issued, typed, settled>>

Step(to) ==
  /\ to \in 1..Len(hist) /\ to # pos
  /\ pos' = to /\ due' = TRUE
  /\ UNCHANGED <<hist, text, term, turn, awaited, issued, typed, settled>>

Own(entry) ==
  CASE OwnRule = "awaited" -> entry.turn # 0 /\ entry.turn = awaited
    [] OwnRule = "newer"   -> entry.turn > turn
    [] OwnRule = "marked"  -> entry.turn # 0
    [] OwnRule = "none"    -> FALSE

\* The field's own page as the user means it: the one its last navigation asked for.
Asked(entry) == entry.turn # 0 /\ entry.turn = awaited

Arrive ==
  /\ due /\ due' = FALSE
  /\ LET entry == hist[pos]
         changed == entry.term # term
         replaced == changed /\ ~Own(entry)
         seen == changed \/ Asked(entry)
     IN /\ text' = IF replaced THEN entry.term ELSE text
        /\ awaited' = IF seen THEN 0 ELSE awaited
        /\ term' = entry.term
        /\ turn' = IF entry.turn > turn THEN entry.turn ELSE turn
        /\ typed' = IF changed /\ ~Asked(entry) THEN NoPromise ELSE typed
        /\ settled' = IF Asked(entry) THEN settled ELSE changed \/ (settled /\ text = entry.term)
  /\ UNCHANGED <<hist, pos, issued>>

Reload ==
  /\ due' = FALSE
  /\ text' = hist[pos].term /\ term' = hist[pos].term /\ turn' = issued
  /\ awaited' = 0 /\ typed' = NoPromise /\ settled' = TRUE
  /\ UNCHANGED <<hist, pos, issued>>

Next ==
  \/ \E v \in Texts : Type(v) \/ Foreign(v)
  \/ Submit \/ Clear \/ Pick \/ Arrive \/ Reload
  \/ Step(pos + 1) \/ (pos > 1 /\ Step(pos - 1))

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ text \in Texts /\ term \in Texts /\ turn \in 0..MaxTurns /\ issued \in 0..MaxTurns /\ awaited \in 0..MaxTurns
  /\ pos \in 1..Len(hist) /\ Len(hist) <= MaxEntries

\* What was typed stays, until the cross, a pick or a page with another term that the field did not open.
TypedTextStays == typed # NoPromise => text = typed

\* With nothing typed since the last page was asked for, the field shows the term of the page.
FieldShowsThePage == (~due /\ settled) => text = term
=============================================================================
