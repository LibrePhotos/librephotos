------------------------------ MODULE LocalEvents ------------------------------
(* The desktop's own Events (local_event in packages/local-db, queries/events.ts),*)
(* grouped by the server's rule (api/albums/auto_albums.py): the event photos    *)
(* sorted by time, a new event after a gap of Gap or more, Min photos at least.  *)
(* An event is stored as its first and last time, its count and its places; its  *)
(* photos are the event photos between those times.                               *)
(* The library (triggers of migration 0015 on local_asset, local_album_asset):    *)
(*  Move(a, x)    a file gets another date, a date, loses it, joins or leaves     *)
(*                the library (x = None: not an event photo); the trigger writes  *)
(*                the old and the new time into local_event_dirty (with           *)
(*                DirtyOld FALSE only the new one)                                *)
(*  Rename(a, p)  the file's place name changes (applyPlaces, a location edit);   *)
(*                the trigger writes its time (unless DirtyPlace is FALSE)        *)
(*  Every change wakes the rebuild (indexer.ts watches local_asset and            *)
(*  local_album_asset on the change hub), unless Wake is FALSE                    *)
(* Init is a library before the update: migration 0015 writes the time of     *)
(* every event photo into local_event_dirty.                                    *)
(* The rebuild (rebuildLocalEvents, one batch, so one step here):                 *)
(*  Rebuild       lo is the earliest dirty time, hi the latest one before          *)
(*                lo + Window; S is the latest event photo before lo that starts  *)
(*                a group (no photo less than Gap before it), E the earliest one  *)
(*                after hi that ends one; with Extend FALSE, S = lo - Gap and     *)
(*                E = hi + Gap. The stored events meeting [S, E] are replaced by  *)
(*                the groups of the event photos in [S, E], and the dirty times   *)
(*                lo..hi are settled. A rebuild that finds nothing dirty sleeps.  *)
EXTENDS Naturals, FiniteSets
CONSTANTS Assets, MaxTime, Gap, Min, Window, Places, MaxChanges,
          DirtyOld, DirtyPlace, Extend, Wake

VARIABLES time, place, dirty, events, awake, changes
vars == <<time, place, dirty, events, awake, changes>>

None == 0
Times == 1..MaxTime
Before == 0
After == MaxTime + 1

Members == {a \in Assets : time[a] # None}
TimesOf(M) == {time[a] : a \in M}
MinOf(S) == CHOOSE x \in S : \A y \in S : x <= y
MaxOf(S) == CHOOSE x \in S : \A y \in S : x >= y

Linked(M, c) == \E m \in M : time[m] > c /\ time[m] - c < Gap
SameGroup(M, x, y) == \A c \in TimesOf(M) : (x <= c /\ c < y) => Linked(M, c)
GroupOf(M, a) == {b \in M : IF time[a] <= time[b] THEN SameGroup(M, time[a], time[b]) ELSE SameGroup(M, time[b], time[a])}
Describe(G) == [s |-> MinOf(TimesOf(G)), e |-> MaxOf(TimesOf(G)), n |-> Cardinality(G), pl |-> {place[b] : b \in G}]
Groups(M) == {Describe(GroupOf(M, a)) : a \in {x \in M : Cardinality(GroupOf(M, x)) >= Min}}

Starts(x) == x \in TimesOf(Members) /\ ~\E b \in Members : time[b] < x /\ time[b] > x - Gap
Ends(x) == x \in TimesOf(Members) /\ ~\E b \in Members : time[b] > x /\ time[b] < x + Gap

Event == [s : Times, e : Times, n : 1..Cardinality(Assets), pl : SUBSET Places]

TypeOK == /\ time \in [Assets -> Times \cup {None}] /\ place \in [Assets -> Places]
          /\ dirty \subseteq Times /\ events \subseteq Event
          /\ awake \in BOOLEAN /\ changes \in 0..MaxChanges

Init == /\ time \in [Assets -> Times \cup {None}]
        /\ place = [a \in Assets |-> CHOOSE p \in Places : TRUE]
        /\ dirty = TimesOf(Members)
        /\ events = {}
        /\ awake = TRUE
        /\ changes = 0

Change == changes < MaxChanges /\ changes' = changes + 1 /\ awake' = (awake \/ Wake)

Move(a, x) == /\ x # time[a] /\ Change
              /\ time' = [time EXCEPT ![a] = x]
              /\ dirty' = dirty \cup ({x} \ {None}) \cup (IF DirtyOld THEN {time[a]} \ {None} ELSE {})
              /\ UNCHANGED <<place, events>>

Rename(a, p) == /\ p # place[a] /\ Change
                /\ place' = [place EXCEPT ![a] = p]
                /\ dirty' = IF DirtyPlace /\ time[a] # None THEN dirty \cup {time[a]} ELSE dirty
                /\ UNCHANGED <<time, events>>

Region(lo, hi) ==
  LET starts == {x \in TimesOf(Members) : x < lo /\ Starts(x)}
      ends == {x \in TimesOf(Members) : x > hi /\ Ends(x)}
      s == IF ~Extend THEN lo - Gap ELSE IF starts = {} THEN Before ELSE MaxOf(starts)
      e == IF ~Extend THEN hi + Gap ELSE IF ends = {} THEN After ELSE MinOf(ends)
  IN <<s, e>>

Rebuild == /\ awake
           /\ IF dirty = {}
              THEN /\ awake' = FALSE /\ UNCHANGED <<dirty, events>>
              ELSE LET lo == MinOf(dirty)
                       hi == MaxOf({x \in dirty : x < lo + Window})
                       r == Region(lo, hi)
                       inside == {a \in Members : time[a] >= r[1] /\ time[a] <= r[2]}
                   IN /\ events' = {ev \in events : ev.e < r[1] \/ ev.s > r[2]} \cup Groups(inside)
                      /\ dirty' = {x \in dirty : x < lo \/ x > hi}
                      /\ UNCHANGED awake
           /\ UNCHANGED <<time, place, changes>>

Next == \/ \E a \in Assets : \/ \E x \in Times \cup {None} : Move(a, x)
                             \/ \E p \in Places : Rename(a, p)
        \/ Rebuild

Spec == Init /\ [][Next]_vars /\ WF_vars(Rebuild)

Settled == dirty = {} => events = Groups(Members)
Disjoint == \A x, y \in events : x # y => (x.e < y.s \/ y.e < x.s)
AllGrouped == <>[](events = Groups(Members))
================================================================================
