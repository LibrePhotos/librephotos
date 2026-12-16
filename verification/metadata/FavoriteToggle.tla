--------------------------- MODULE FavoriteToggle ---------------------------
(* One photo's rating, its edit history and the favorite toggle. A photo is  *)
(* a favorite from Min stars on; the toggle takes the rating the photo had   *)
(* on the other side of Min from the history (MetadataEdit).                 *)
(* Code (apps/backend/api/metadata/edits.py):                                *)
(*  ToggleRead(c, v)  set_favorite -> _rate_batch: the rating, read under    *)
(*                    select_for_update (Locked), and _ratings_across: the   *)
(*                    history from the newest edit back                      *)
(*  ToggleWrite(c)    _store_rating and _record in the same transaction      *)
(*  Rate(r)           set_rating, restore_ratings (an Undo) and a revert:    *)
(*                    one transaction that holds the row (Locked)            *)
(*  Record            without RecordsInTxn: _record after the commit of the  *)
(*                    stars, as before 1.9.0                                 *)
(*  Scan(r)           PhotoMetadata._save_file_rating: the file's rating     *)
(*                    changed; nothing is recorded                           *)
(*  RestoreBegin      revert_all: the "_all" row                             *)
(*  RestoreEnd        save_restored_rating: the file's rating, unless the    *)
(*                    user rated the photo since                             *)
(* Walk: which edits the toggle may go back over.                            *)
(*  "chain"   each edit must give the rating the one after it replaced, and  *)
(*            the newest one the rating the photo has (the code)             *)
(*  "any"     start at the newest edit that gave the rating the photo has    *)
(*  "newest"  start at the newest edit, whatever the photo has now           *)
(* A rescan that gives the photo a rating and a later one that gives it back *)
(* the rating of the newest edit leave no trace: Scan leaves that out.       *)
EXTENDS Integers, Sequences

CONSTANTS Clients, Top, Min, MaxEdits, Locked, RecordsInTxn, Walk

VARIABLES rating, history, holder, read, unrecorded, edits, restoring,
          across, back, lossless, stale, overwrote
vars == <<rating, history, holder, read, unrecorded, edits, restoring,
          across, back, lossless, stale, overwrote>>

Ratings == 0..Top
None == -1
Favorite(r) == r >= Min
Otherwise(v) == IF v THEN Min ELSE 0
Nobody == [from |-> None, to |-> None]
All == [old |-> None, new |-> None]
Edit(old, new) == [old |-> old, new |-> new]

RECURSIVE WalkBack(_, _, _)
WalkBack(i, r, favorite) ==
  IF i = 0 \/ history[i].new = None \/ history[i].new # r THEN None
  ELSE IF Favorite(history[i].old) # favorite THEN history[i].old
  ELSE WalkBack(i - 1, history[i].old, favorite)

Gave(r) == {i \in 1..Len(history) : history[i].new = r}
Newest(s) == CHOOSE i \in s : \A j \in s : j <= i

Earlier(r) ==
  IF Walk = "chain" THEN WalkBack(Len(history), r, Favorite(r))
  ELSE IF Walk = "any" THEN IF Gave(r) = {} THEN None ELSE WalkBack(Newest(Gave(r)), r, Favorite(r))
  ELSE IF history = <<>> \/ history[Len(history)].new = None THEN None
  ELSE WalkBack(Len(history), history[Len(history)].new, Favorite(r))

Init == /\ rating \in Ratings /\ history = <<>> /\ holder = None
        /\ read = [c \in Clients |-> Nobody] /\ unrecorded = Nobody /\ edits = 0
        /\ restoring = None /\ across = None /\ back = None
        /\ lossless = TRUE /\ stale = FALSE /\ overwrote = FALSE

Free == holder = None

Change(new) ==
  /\ rating' = new
  /\ across' = IF Favorite(new) # Favorite(rating) THEN rating ELSE across

ToggleRead(c, v) ==
  /\ read[c] = Nobody /\ edits < MaxEdits /\ (Locked => Free)
  /\ Favorite(rating) # v
  /\ LET earlier == Earlier(rating)
     IN read' = [read EXCEPT ![c] = [from |-> rating,
                                     to |-> IF earlier = None \/ Favorite(earlier) # v THEN Otherwise(v) ELSE earlier]]
  /\ holder' = IF Locked THEN c ELSE None
  /\ UNCHANGED <<rating, history, unrecorded, edits, restoring, across, back, lossless, stale, overwrote>>

ToggleWrite(c) ==
  /\ read[c] # Nobody /\ edits < MaxEdits
  /\ LET new == read[c].to
     IN /\ Change(new)
        /\ history' = Append(history, Edit(read[c].from, new))
        /\ lossless' = (lossless /\ (back # None => new = back))
        /\ stale' = (stale \/ (new \notin {0, Min, across}))
        /\ overwrote' = (overwrote \/ rating # read[c].from)
  /\ back' = rating
  /\ read' = [read EXCEPT ![c] = Nobody] /\ holder' = None /\ edits' = edits + 1
  /\ UNCHANGED <<unrecorded, restoring>>

Rate(r) ==
  /\ Free /\ edits < MaxEdits /\ unrecorded = Nobody /\ r # rating
  /\ Change(r) /\ edits' = edits + 1 /\ back' = None
  /\ IF RecordsInTxn THEN history' = Append(history, Edit(rating, r)) /\ UNCHANGED unrecorded
     ELSE unrecorded' = [from |-> rating, to |-> r] /\ UNCHANGED history
  /\ UNCHANGED <<holder, read, restoring, lossless, stale, overwrote>>

Record ==
  /\ unrecorded # Nobody
  /\ history' = Append(history, Edit(unrecorded.from, unrecorded.to)) /\ unrecorded' = Nobody
  /\ UNCHANGED <<rating, holder, read, edits, restoring, across, back, lossless, stale, overwrote>>

Scan(r) ==
  /\ Free /\ r # rating /\ edits < MaxEdits
  /\ IF history = <<>> THEN TRUE ELSE history[Len(history)].new # r
  /\ Change(r) /\ back' = None /\ edits' = edits + 1
  /\ UNCHANGED <<history, holder, read, unrecorded, restoring, lossless, stale, overwrote>>

RestoreBegin ==
  /\ restoring = None /\ edits < MaxEdits
  /\ history' = Append(history, All) /\ restoring' = edits /\ back' = None
  /\ UNCHANGED <<rating, holder, read, unrecorded, edits, across, lossless, stale, overwrote>>

RestoreEnd(r) ==
  /\ Free /\ restoring # None /\ restoring' = None
  /\ IF restoring = edits THEN Change(r) /\ edits' = edits + 1 /\ back' = None
     ELSE UNCHANGED <<rating, edits, across, back>>
  /\ UNCHANGED <<history, holder, read, unrecorded, lossless, stale, overwrote>>

Next ==
  \/ \E c \in Clients : ToggleWrite(c) \/ \E v \in BOOLEAN : ToggleRead(c, v)
  \/ \E r \in Ratings : Rate(r) \/ Scan(r) \/ RestoreEnd(r)
  \/ Record \/ RestoreBegin

Spec == Init /\ [][Next]_vars

TypeOK == /\ rating \in Ratings /\ holder \in Clients \cup {None} /\ edits \in 0..MaxEdits
          /\ restoring \in 0..MaxEdits \cup {None} /\ across \in Ratings \cup {None}
          /\ back \in Ratings \cup {None}
          /\ \A i \in 1..Len(history) : history[i] = All \/ history[i] \in [old : Ratings, new : Ratings]

\* Two toggles with nothing between them give the photo the rating it had.
ToggleTwiceIsLossless == lossless

\* A toggle gives the photo no star, as many as make a favorite, or the rating it really
\* had when it last turned: never one that a later change replaced.
NoStaleRating == ~stale

\* A toggle never replaces a rating it has not seen.
NoRatingOverwritten == ~overwrote
=============================================================================
