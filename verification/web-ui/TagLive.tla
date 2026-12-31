-------------------------------- MODULE TagLive --------------------------------
(***************************************************************************)
(* The Tags section of the viewer (lightbox/TagsSection.tsx,               *)
(* useLiveTags.ts, usePhotoTagChangeMutation in useTagPhotosMutations.ts): *)
(* a tag is added or removed at once, each change its own request, while   *)
(* the user steps to the next photo and the photo's tags are fetched again. *)
(*                                                                         *)
(* Click(p, n)  the user adds tag n to photo p, the photo on screen, or    *)
(*              takes it off: a change for n goes out unless one is still  *)
(*              in flight for n.                                           *)
(* Step(p)      the viewer shows photo p.                                  *)
(* Arrive(c, ok) the server takes change c, or refuses it.                 *)
(* Settle(c)    the answer reaches the page: an accepted change is written *)
(*              into the cached tags of a photo; the pill stops pending.   *)
(* Fetch(p)     a fetch of photo p's tags reads the server.                *)
(* Land(p)      that fetch answers and replaces the cached tags.           *)
(* Elsewhere(p, n) another tab or a scan adds or takes off tag n, and the  *)
(*              photo's tags are invalidated: a fetch starts.              *)
(*                                                                         *)
(* A photo's tags may not be loaded yet: the first fetch is in flight.     *)
(* Refetch: an accepted change fetches the photo's tags again after its    *)
(* write (the code).                                                       *)
(*                                                                         *)
(* Write: "change" (the code) adds or drops the one tag in the cache as it *)
(* is at the answer; "list" writes the list the click saw with the change; *)
(* "early" writes at the click and leaves it on a refusal.                 *)
(* Cancel: the answer stops a fetch of the photo still in flight (code).   *)
(* Target: "clicked" the photo of the click (code), "shown" the photo on   *)
(* screen when the answer comes.                                           *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, Names, MaxClicks, Write, Cancel, Target, Refetch

VARIABLES server, cache, loaded, shown, changes, fetching, read, meant, clicks

vars == <<server, cache, loaded, shown, changes, fetching, read, meant, clicks>>

Kinds == {"add", "remove"}
Change == [photo: Photos, name: Names, kind: Kinds, list: SUBSET Names, ok: BOOLEAN, at: Photos, arrived: BOOLEAN]

Apply(tags, n, kind) == IF kind = "add" THEN tags \cup {n} ELSE tags \ {n}

Init ==
  /\ server \in [Photos -> SUBSET Names]
  /\ loaded \in [Photos -> BOOLEAN]
  /\ cache = [p \in Photos |-> IF loaded[p] THEN server[p] ELSE {}]
  /\ shown \in Photos
  /\ changes = {}
  /\ fetching = [p \in Photos |-> ~loaded[p]]
  /\ read = server
  /\ meant = server
  /\ clicks = 0

Busy(p, n) == \E c \in changes : c.photo = p /\ c.name = n

Click(n) ==
  /\ clicks < MaxClicks /\ ~Busy(shown, n)
  /\ LET kind == IF n \in cache[shown] THEN "remove" ELSE "add"
     IN /\ changes' = changes \cup {[photo |-> shown, name |-> n, kind |-> kind,
                                     list |-> Apply(cache[shown], n, kind), ok |-> FALSE,
                                     at |-> shown, arrived |-> FALSE]}
        /\ cache' = IF Write = "early" THEN [cache EXCEPT ![shown] = Apply(@, n, kind)] ELSE cache
  /\ clicks' = clicks + 1
  /\ UNCHANGED <<server, loaded, shown, fetching, read, meant>>

Step(p) ==
  /\ p # shown /\ shown' = p
  /\ UNCHANGED <<server, cache, loaded, changes, fetching, read, meant, clicks>>

Aimed(c) == IF Target = "clicked" THEN c.photo ELSE shown

Arrive(c, ok) ==
  /\ c \in changes /\ ~c.arrived
  /\ LET at == Aimed(c)
     IN /\ server' = IF ok THEN [server EXCEPT ![at] = Apply(@, c.name, c.kind)] ELSE server
        /\ changes' = (changes \ {c}) \cup {[c EXCEPT !.ok = ok, !.at = at, !.arrived = TRUE]}
  /\ meant' = IF ok THEN [meant EXCEPT ![c.photo] = Apply(@, c.name, c.kind)] ELSE meant
  /\ UNCHANGED <<cache, loaded, shown, fetching, read, clicks>>

Written(c) ==
  CASE ~c.ok \/ ~loaded[c.at] -> cache[c.at]
    [] Write = "change" -> Apply(cache[c.at], c.name, c.kind)
    [] Write = "list" -> c.list
    [] OTHER -> cache[c.at]

Settle(c) ==
  /\ c \in changes /\ c.arrived
  /\ cache' = [cache EXCEPT ![c.at] = Written(c)]
  /\ IF Refetch /\ c.ok
       THEN /\ fetching' = [fetching EXCEPT ![c.at] = TRUE]
            /\ read' = [read EXCEPT ![c.at] = server[c.at]]
       ELSE /\ fetching' = IF Cancel /\ c.ok THEN [fetching EXCEPT ![c.at] = FALSE] ELSE fetching
            /\ UNCHANGED read
  /\ changes' = changes \ {c}
  /\ UNCHANGED <<server, loaded, shown, meant, clicks>>

Fetch(p) ==
  /\ ~fetching[p]
  /\ fetching' = [fetching EXCEPT ![p] = TRUE] /\ read' = [read EXCEPT ![p] = server[p]]
  /\ UNCHANGED <<server, cache, loaded, shown, changes, meant, clicks>>

Land(p) ==
  /\ fetching[p]
  /\ cache' = [cache EXCEPT ![p] = read[p]] /\ fetching' = [fetching EXCEPT ![p] = FALSE]
  /\ loaded' = [loaded EXCEPT ![p] = TRUE]
  /\ UNCHANGED <<server, shown, changes, read, meant, clicks>>

Elsewhere(p, n) ==
  /\ clicks < MaxClicks /\ clicks' = clicks + 1
  /\ LET kind == IF n \in server[p] THEN "remove" ELSE "add"
     IN /\ server' = [server EXCEPT ![p] = Apply(@, n, kind)]
        /\ meant' = [meant EXCEPT ![p] = Apply(@, n, kind)]
        /\ read' = [read EXCEPT ![p] = Apply(server[p], n, kind)]
  /\ fetching' = [fetching EXCEPT ![p] = TRUE]
  /\ UNCHANGED <<cache, loaded, shown, changes>>

Next ==
  \/ \E n \in Names : Click(n)
  \/ \E p \in Photos : Step(p) \/ Fetch(p) \/ Land(p) \/ \E n \in Names : Elsewhere(p, n)
  \/ \E c \in changes : Settle(c) \/ \E ok \in BOOLEAN : Arrive(c, ok)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ server \in [Photos -> SUBSET Names] /\ cache \in [Photos -> SUBSET Names]
  /\ loaded \in [Photos -> BOOLEAN]
  /\ changes \subseteq Change /\ shown \in Photos /\ meant \in [Photos -> SUBSET Names]

OnlyWhereMeant == server = meant

AtRest == changes = {} /\ \A p \in Photos : ~fetching[p]

ShowsTheServer == AtRest => \A p \in Photos : loaded[p] /\ cache[p] = server[p]
=============================================================================
