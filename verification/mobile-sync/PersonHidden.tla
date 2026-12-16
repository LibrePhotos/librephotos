---------------------------- MODULE PersonHidden ----------------------------
(* People the owner hides (#3038) while the phone mirrors them. The People   *)
(* list leaves hidden people out unless asked for them; the delta feed and   *)
(* /api/sync/counts/ keep them. After a sync the integrity check compares    *)
(* the phone's count of people with the server's and reseeds on a           *)
(* difference, so the seed has to read the same people the counts count.    *)
(* Code: apps/backend/api/faces/hidden_people.py set_people_hidden (one      *)
(* UPDATE that moves last_modified, hidden being in Person.SYNCED_FIELDS),   *)
(* apps/backend/api/views/albums.py PersonViewSet._listed (visibility),     *)
(* apps/backend/api/views/sync.py SyncPersonsView and the persons count,     *)
(* apps/mobile/src/sync/remote/seed-source.ts people (visibility "all"),     *)
(* apps/mobile/src/sync/remote/seed.ts seedPeople, the person step of        *)
(* remote_delta and apps/mobile/src/sync/integrity.ts.                       *)
(* SeedAll: the seed asks the list for hidden people too                     *)
EXTENDS Naturals, FiniteSets
CONSTANTS People, MaxEdits, SeedAll
VARIABLES hidden, changed, clock, mirror, cursor, seeded, edits
vars == <<hidden, changed, clock, mirror, cursor, seeded, edits>>
TypeOK == /\ hidden \in [People -> BOOLEAN]
          /\ changed \in [People -> 0..MaxEdits]
          /\ clock \in 0..MaxEdits
          /\ mirror \subseteq People /\ cursor \in 0..MaxEdits
          /\ seeded \in BOOLEAN /\ edits \in 0..MaxEdits
Init == /\ hidden \in [People -> BOOLEAN]
        /\ changed = [p \in People |-> 0] /\ clock = 0
        /\ mirror = {} /\ cursor = 0 /\ seeded = FALSE /\ edits = 0
(* POST /api/persons/hidden/ or PATCH hidden: one person's flag *)
SetHidden(p, h) ==
  /\ edits < MaxEdits /\ hidden[p] # h
  /\ hidden' = [hidden EXCEPT ![p] = h]
  /\ clock' = clock + 1
  /\ changed' = [changed EXCEPT ![p] = clock + 1]
  /\ edits' = edits + 1
  /\ UNCHANGED <<mirror, cursor, seeded>>
Listed == {p \in People : SeedAll \/ ~hidden[p]}
(* seedPeople: GET /api/persons/ in one read, the cursor at the server's now *)
Seed == /\ ~seeded
        /\ mirror' = Listed /\ cursor' = clock /\ seeded' = TRUE
        /\ UNCHANGED <<hidden, changed, clock, edits>>
(* remote_delta person page: every named person changed past the cursor *)
Pull == /\ seeded /\ cursor < clock
        /\ mirror' = mirror \cup {p \in People : changed[p] > cursor}
        /\ cursor' = clock
        /\ UNCHANGED <<hidden, changed, clock, seeded, edits>>
Next == \/ \E p \in People, h \in BOOLEAN : SetHidden(p, h)
        \/ Seed \/ Pull
Spec == Init /\ [][Next]_vars
Synced == seeded /\ cursor = clock
(* integrity.ts: after a sync the phone has as many people as the counts *)
NoDrift == Synced => Cardinality(mirror) = Cardinality(People)
=============================================================================
