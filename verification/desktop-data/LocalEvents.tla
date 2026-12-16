------------------------------ MODULE LocalEvents ------------------------------
(* The desktop's own Events (local_event in packages/local-db, queries/events.ts),*)
(* grouped by the server's rule (api/albums/auto_albums.py): the event photos    *)
(* sorted by time, a new event after a gap of Gap or more, two photos at least.  *)
(* An event is stored as its first and last time, its count and its places (the  *)
(* place counts of local_event_place); its photos are the event photos between    *)
(* those times.                                                                   *)
(* The library (triggers of migration 0018 on local_asset, local_album_asset):    *)
(*  Move(a, x)    a file gets another date, a date, loses it, joins or leaves     *)
(*                the library (x = None: not an event photo); the trigger writes  *)
(*                the old and the new time into local_event_dirty (with           *)
(*                DirtyOld FALSE only the new one)                                *)
(*  Rename(a, p)  the file's town changes (applyPlaces, a location edit); the     *)
(*                trigger writes its time (unless DirtyPlace is FALSE)            *)
(*  Hide(a)       the file is hidden or trashed, or comes back (setLocalHidden,   *)
(*                trashLocalAssets, restoreLocalAssets); the trigger writes its   *)
(*                time (unless DirtyShown is FALSE). Like the server, hidden and  *)
(*                trashed photos still group; an event counts (v) and shows only  *)
(*                the others, and the list leaves out an event with none.         *)
(*  Every change wakes the rebuild (indexer.ts watches local_asset and            *)
(*  local_album_asset on the change hub), unless Wake is FALSE                    *)
(* Init is a library before the update: migration 0018 writes the time of     *)
(* every event photo into local_event_dirty.                                    *)
(* The rebuild (rebuildLocalEvents, one batch, so one step here) reads at least   *)
(* Cap + 1 photos, and every photo of the last time read, from where the stored   *)
(* events say the group of lo starts:                                            *)
(*  lo   the earliest dirty time; p the latest event photo before lo, L the       *)
(*       stored event holding p.                                                 *)
(*  L ends before lo: it is exact (nothing before lo changed), so its group       *)
(*       continues from L (count and places added to), reading from lo.          *)
(*  L reaches lo or later: its photos are read again from its start.              *)
(*  no L: p is a group of its own, read again with the photos from lo.            *)
(*  The groups of what was read end at x: the first closed group (Gap or more     *)
(*  before the next photo) that reaches the latest dirty time read; else, when    *)
(*  Cap cut the read, the last photo read (the last group is open), and x + 1 is  *)
(*  marked dirty so the next batch continues there; an event or remembered range  *)
(*  that reached past x also marks x + 1. The stored events meeting [start, x]    *)
(*  are replaced, the dirty times up to x settled. A rebuild that finds nothing   *)
(*  dirty sleeps.                                                                 *)
(* Ids: each group of two photos or more (and the open group) takes, in time     *)
(* order, the id of the old event with the earliest end that meets it, unless    *)
(* the group before took that id; then the next one; else a new id. Old events   *)
(* are the stored ones, but an event the rebuild changed keeps its range from    *)
(* before in local_event_old (olds) while it reaches keep (x + 1, or the open     *)
(* group's start), so the groups after x still meet it; such a range is matched  *)
(* only while its id is free (no stored event outside the batch holds it). An    *)
(* open group that took no id, or has one photo, is held (local_event_open,      *)
(* opens): hidden, with the id taken before it, and the next batch matches it    *)
(* again as it grows.                                                            *)
(* Matched and Kept compare the ids with before, the events when nothing was     *)
(* last dirty, unless a change came after the rebuild's first batch (clean).     *)
(* Mutations: Anchor FALSE reads from lo only; Straddle FALSE continues from an   *)
(* L that reaches lo; Marker FALSE marks nothing at a cut; Remember FALSE keeps   *)
(* no old ranges; Hold FALSE stores an open group like a closed one.             *)
(* Scenario 0 begins from any library; 1 from six photos at 1, 2, 4, 5, 6, 7     *)
(* (too many to begin from every library): moving 5 to 3 joins 1..4, a cut       *)
(* there drops the old 4..7, and 6..7 after the cut must get its id back.        *)
EXTENDS Naturals, FiniteSets, Sequences
CONSTANTS Assets, MaxTime, Gap, Cap, Places, MaxChanges,
          DirtyOld, DirtyPlace, DirtyShown, Wake, Anchor, Straddle, Marker, Remember, Hold, Scenario

VARIABLES time, place, visible, dirty, events, olds, opens, next, awake, changes, before, clean, busy
vars == <<time, place, visible, dirty, events, olds, opens, next, awake, changes, before, clean, busy>>

None == 0
Min == 2
Times == 1..MaxTime
After == MaxTime + 1

Members == {a \in Assets : time[a] # None}
TimesOf(M) == {time[a] : a \in M}
MinOf(S) == CHOOSE x \in S : \A y \in S : x <= y
MaxOf(S) == CHOOSE x \in S : \A y \in S : x >= y

LinkedIn(T, c) == \E m \in T : m > c /\ m - c < Gap
SameIn(T, x, y) == \A c \in T : (x <= c /\ c < y) => LinkedIn(T, c)
ChainIn(T, x) == {y \in T : IF x <= y THEN SameIn(T, x, y) ELSE SameIn(T, y, x)}

GroupOf(M, a) == {b \in M : time[b] \in ChainIn(TimesOf(M), time[a])}
Seen(G) == Cardinality({b \in G : visible[b]})
Describe(G) == [s |-> MinOf(TimesOf(G)), e |-> MaxOf(TimesOf(G)), n |-> Cardinality(G), v |-> Seen(G), pl |-> {place[b] : b \in G}]
Groups(M) == {Describe(GroupOf(M, a)) : a \in {x \in M : Cardinality(GroupOf(M, x)) >= Min}}

Event == [id : Nat, s : Times, e : Times, n : 1..Cardinality(Assets), v : 0..Cardinality(Assets), pl : SUBSET Places]
Range == [id : Nat, s : Times, e : Times]
Shape(ev) == [s |-> ev.s, e |-> ev.e, n |-> ev.n, v |-> ev.v, pl |-> ev.pl]
RangeOf(ev) == [id |-> ev.id, s |-> ev.s, e |-> ev.e]
IdsOf(S) == {ev.id : ev \in S}

RECURSIVE BySpan(_)
BySpan(S) == IF S = {} THEN <<>>
             ELSE LET c == CHOOSE c \in S : \A d \in S : c.s <= d.s IN <<c>> \o BySpan(S \ {c})

Earliest(R) == CHOOSE r \in R : \A o \in R : r.e < o.e \/ (r.e = o.e /\ r.id <= o.id)

RECURSIVE Match(_, _, _)
Match(q, R, last) ==
  IF q = <<>> THEN <<>>
  ELSE LET c == Head(q)
           meet == {r \in R : r.e >= c.s /\ r.s <= c.e}
           first == IF meet = {} THEN None ELSE Earliest(meet).id
           rest == {r \in meet : r.id # first}
           got == IF first = None THEN None
                  ELSE IF first # last THEN first
                  ELSE IF rest = {} THEN None ELSE Earliest(rest).id
       IN <<[got |-> got, prev |-> last]>> \o Match(Tail(q), R, IF got = None THEN last ELSE got)

TypeOK == /\ time \in [Assets -> Times \cup {None}] /\ place \in [Assets -> Places] /\ visible \in [Assets -> BOOLEAN]
          /\ dirty \subseteq Times \cup {After} /\ events \subseteq Event
          /\ olds \subseteq Range /\ opens \subseteq [id : Nat, last : Nat]
          /\ next \in Nat \ {None} /\ awake \in BOOLEAN /\ changes \in 0..MaxChanges
          /\ before \subseteq Event /\ clean \in BOOLEAN /\ busy \in BOOLEAN

Init == /\ time \in IF Scenario = 0 THEN [Assets -> Times \cup {None}] ELSE {<<1, 2, 4, 5, 6, 7>>}
        /\ place = [a \in Assets |-> CHOOSE p \in Places : TRUE]
        /\ visible = [a \in Assets |-> TRUE]
        /\ dirty = TimesOf(Members)
        /\ events = {} /\ olds = {} /\ opens = {} /\ next = 1
        /\ awake = TRUE
        /\ changes = 0
        /\ before = {} /\ clean = TRUE /\ busy = FALSE

Change == /\ changes < MaxChanges /\ changes' = changes + 1 /\ awake' = (awake \/ Wake)
          /\ clean' = (clean /\ ~busy)
          /\ UNCHANGED <<events, olds, opens, next, before, busy>>

Move(a, x) == /\ x # time[a] /\ Change
              /\ time' = [time EXCEPT ![a] = x]
              /\ dirty' = dirty \cup ({x} \ {None}) \cup (IF DirtyOld THEN {time[a]} \ {None} ELSE {})
              /\ UNCHANGED <<place, visible>>

Rename(a, p) == /\ p # place[a] /\ Change
                /\ place' = [place EXCEPT ![a] = p]
                /\ dirty' = IF DirtyPlace /\ time[a] # None THEN dirty \cup {time[a]} ELSE dirty
                /\ UNCHANGED <<time, visible>>

Hide(a) == /\ Change
           /\ visible' = [visible EXCEPT ![a] = ~@]
           /\ dirty' = IF DirtyShown /\ time[a] # None THEN dirty \cup {time[a]} ELSE dirty
           /\ UNCHANGED <<time, place>>

NthTime(R, k) == LET cs == {c \in TimesOf(R) : Cardinality({a \in R : time[a] <= c}) >= k}
                 IN IF cs = {} THEN None ELSE MinOf(cs)

Step(lo) ==
  LET below == {a \in Members : time[a] < lo}
      p == IF below = {} THEN None ELSE MaxOf(TimesOf(below))
      holding == {ev \in events : p # None /\ ev.s <= p /\ p <= ev.e}
      hasL == Anchor /\ holding # {}
      L == CHOOSE ev \in holding : \A o \in holding : ev.s >= o.s
      held == IdsOf(opens)
      lOpen == hasL /\ L.id \in held
      lLast == IF lOpen THEN (CHOOSE o \in opens : o.id = L.id).last ELSE None
      straddle == hasL /\ Straddle /\ L.e >= lo
      seeded == hasL /\ ~straddle
      single == Anchor /\ holding = {} /\ p # None
      from == IF straddle THEN L.s ELSE IF single THEN p ELSE lo
      countFrom == IF straddle THEN L.s ELSE lo
      counted == {a \in Members : time[a] >= countFrom}
      c0 == NthTime(counted, Cap + 1)
      later == {c \in TimesOf(counted) : c > c0}
      cut == IF c0 = None \/ later = {} THEN None ELSE MinOf(later)
      proc == {a \in Members : time[a] >= from /\ (cut = None \/ time[a] < cut)}
      pts == TimesOf(proc) \cup (IF seeded THEN {L.e} ELSE {})
      chains == {ChainIn(pts, y) : y \in pts}
      seedC == IF seeded THEN ChainIn(pts, L.e) ELSE {}
      rows(C) == {a \in proc : time[a] \in C}
      desc(C) == IF seeded /\ C = seedC
                 THEN [s |-> L.s, e |-> MaxOf(C), n |-> L.n + Cardinality(rows(C)), v |-> L.v + Seen(rows(C)),
                       pl |-> L.pl \cup {place[a] : a \in rows(C)}]
                 ELSE [s |-> MinOf(C), e |-> MaxOf(C), n |-> Cardinality(rows(C)), v |-> Seen(rows(C)), pl |-> {place[a] : a \in rows(C)}]
      read == {d \in dirty : cut = None \/ d < cut}
      hik == IF read = {} THEN None ELSE MaxOf(read)
      closed(C) == \/ \E D \in chains : MinOf(D) > MaxOf(C)
                   \/ cut = None
                   \/ cut - MaxOf(C) >= Gap
      stops == {C \in chains : closed(C) /\ hik # None /\ MaxOf(C) >= hik}
      capped == cut # None /\ stops = {}
      x == IF stops # {} THEN MinOf({MaxOf(C) : C \in stops})
           ELSE IF cut = None \/ proc = {} THEN After ELSE MaxOf(TimesOf(proc))
      kept == {C \in chains : MaxOf(C) <= x}
      openC == IF capped THEN CHOOSE C \in kept : \A D \in kept : MinOf(C) >= MinOf(D) ELSE {}
      fixed(C) == seeded /\ ~lOpen /\ C = seedC
      stored(C) == desc(C).n >= Min \/ (Hold /\ capped /\ C = openC)
      matched == {C \in kept : stored(C) /\ ~fixed(C)}
      order == BySpan({[s |-> desc(C).s, e |-> desc(C).e, c |-> C] : C \in matched})
      gone == {ev \in events : ev.e >= from /\ ev.s <= x} \cup (IF seeded /\ lOpen THEN {L} ELSE {})
      free(g) == g.id \notin IdsOf(events \ gone)
      cands == {g \in olds : free(g)} \cup {RangeOf(ev) : ev \in {ev \in events : ev.id \notin IdsOf(olds) \cup held}}
      first == IF lOpen THEN lLast ELSE IF seeded THEN L.id ELSE None
      picks == Match(order, cands, first)
      at(C) == CHOOSE i \in 1..Len(order) : order[i].c = C
      pick(C) == picks[at(C)].got
      pending == Hold /\ capped /\ openC \in matched /\ (pick(openC) = None \/ desc(openC).n < Min)
      keep == IF pending THEN desc(openC).s ELSE x + 1
      reuse(C) == seeded /\ lOpen /\ C = seedC /\ (desc(C).n >= Min \/ (pending /\ C = openC))
      given(C) == IF fixed(C) THEN L.id ELSE IF pick(C) # None THEN pick(C) ELSE IF reuse(C) THEN L.id ELSE None
      built == {C \in kept : stored(C) \/ fixed(C)}
      fresh == BySpan({[s |-> desc(C).s, c |-> C] : C \in {D \in built : given(D) = None}})
      idOf(C) == IF given(C) # None THEN given(C) ELSE next + (CHOOSE i \in 1..Len(fresh) : fresh[i].c = C) - 1
      made == {[id |-> idOf(C), s |-> desc(C).s, e |-> desc(C).e, n |-> desc(C).n, v |-> desc(C).v, pl |-> desc(C).pl] : C \in built}
      replaced == {ev \in events : ev.e >= from /\ ev.s <= x}
      taken == {idOf(C) : C \in built}
      remembered == olds \cup {RangeOf(ev) : ev \in {ev \in replaced : ev.e >= keep /\ ev.id \notin held \cup IdsOf(olds)}}
      mark == Marker /\ (capped \/ (\E ev \in replaced : ev.e > x) \/ (\E g \in olds : g.e > x))
  IN /\ events' = {ev \in events : ev \notin gone /\ ev.id \notin taken} \cup made
     /\ olds' = IF Remember THEN {g \in remembered : g.e >= keep} ELSE {}
     /\ opens' = {o \in opens : o.id \notin taken /\ o.id \in IdsOf(events')}
                \cup (IF pending THEN {[id |-> idOf(openC), last |-> picks[at(openC)].prev]} ELSE {})
     /\ next' = next + Len(fresh)
     /\ dirty' = {d \in dirty : d > x} \cup (IF mark /\ x < After THEN {x + 1} ELSE {})

Rebuild == /\ awake
           /\ IF dirty = {}
              THEN /\ awake' = FALSE /\ before' = events /\ clean' = TRUE /\ busy' = FALSE
                   /\ UNCHANGED <<dirty, events, olds, opens, next>>
              ELSE /\ Step(MinOf(dirty)) /\ busy' = TRUE
                   /\ UNCHANGED <<awake, before, clean>>
           /\ UNCHANGED <<time, place, visible, changes>>

Next == \/ \E a \in Assets : \/ \E x \in Times \cup {None} : Move(a, x)
                             \/ \E p \in Places : Rename(a, p)
                             \/ Hide(a)
        \/ Rebuild

Spec == Init /\ [][Next]_vars /\ WF_vars(Rebuild)

Unheld == {ev \in events : ev.id \notin IdsOf(opens)}
Expected == Match(BySpan(Groups(Members)), {RangeOf(b) : b \in before}, None)

Settled == dirty = {} => {Shape(ev) : ev \in Unheld} = Groups(Members) /\ opens = {} /\ olds = {}
Disjoint == \A x, y \in events : x # y => (x.e < y.s \/ y.e < x.s)
Unique == \A x, y \in events : x # y => x.id # y.id
Kept == (dirty = {} /\ clean) =>
          \A ev \in events, b \in before : (ev.s = b.s /\ ev.e = b.e /\ ev.n = b.n) => ev.id = b.id
Matched == (dirty = {} /\ clean) =>
             LET q == BySpan(Groups(Members))
             IN \A i \in 1..Len(q) : \A ev \in events :
                  ev.s = q[i].s => IF Expected[i].got = None THEN ev.id \notin IdsOf(before) ELSE ev.id = Expected[i].got
AllGrouped == <>[]({Shape(ev) : ev \in Unheld} = Groups(Members))
================================================================================
