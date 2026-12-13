------------------------------ MODULE MapTiles ------------------------------
(* The desktop app's OpenStreetMap tiles (apps/desktop/src-tauri/src/osm.rs): *)
(* the webview asks lpview://localhost/osm/z/x/y.png, Rust answers from its   *)
(* disk cache or downloads the tile from tile.openstreetmap.org, at most two  *)
(* downloads at a time and one per tile however many requests ask for it.    *)
(*  Read     OsmTiles::get reads the cached file: a fresh tile is the answer  *)
(*  Join     under the `waiting` lock: a tile already being downloaded adds   *)
(*           the request as a follower (a oneshot sender), otherwise the      *)
(*           request inserts the tile and leads its download                  *)
(*  Reread   OsmTiles::lead reads the file again: the previous leader may     *)
(*           have written it between Read and Join; a fresh tile answers the  *)
(*           leader and its followers                                         *)
(*  Leave    the map moved on: map_tiles_wanted sent a view without the tile *)
(*  Rewant   the map came back: a later view has the tile again             *)
(*  Acquire  the leader takes a permit of `slots` (Semaphore of 2); if no     *)
(*           request waiting for the tile still wants it, the leader answers  *)
(*           them all "unwanted" (HTTP 204) and downloads nothing; while      *)
(*           openstreetmap.org asked to wait (paused_until) it answers with   *)
(*           the stale copy it read, or an error, and downloads nothing       *)
(*  Finish   the fetch answers; on success the tile is written with its       *)
(*           keep-until (at least 7 days), on failure the stale copy the      *)
(*           leader read is served if there is one; then, under the lock, the *)
(*           tile leaves `waiting` and every follower gets the leader's answer*)
(*  Refuse   the fetch answers 429/403/418: downloads pause (paused_until),  *)
(*           the stale copy or an error answers                               *)
(*  Resume   the pause ends                                                   *)
(*  Expire   a cached tile passes its keep-until                              *)
(* misled records an error answered while a copy of the tile was on disk.   *)
(* pausedFetch records a download started while downloads were paused.      *)
(* Read and Join are two steps: between them another leader can finish.       *)
EXTENDS Naturals, FiniteSets

CONSTANTS Requests, Tiles, MaxDownloads, Coalesce, Limit, AnswerFollowers, MaxFails,
          Reread, DropAsksFollowers, HonourPause

VARIABLES state, cache, waiting, followers, answer, fails, seen, wanted, misled, paused, pausedFetch
vars == <<state, cache, waiting, followers, answer, fails, seen, wanted, misled, paused, pausedFetch>>

(* Requests 1 and 2 ask for the same tile, every other request for its own. *)
TileOf == [r \in Requests |-> IF r <= 2 THEN 1 ELSE r - 1]

States == {"idle", "read", "follower", "lead", "queued", "fetching", "answered"}
Answers == {"none", "tile", "error", "unwanted"}
Copies == {"none", "fresh", "stale"}

TypeOK == /\ state \in [Requests -> States]
          /\ cache \in [Tiles -> Copies]
          /\ waiting \in [Tiles -> BOOLEAN]
          /\ followers \in [Tiles -> SUBSET Requests]
          /\ answer \in [Requests -> Answers]
          /\ fails \in 0..MaxFails
          /\ seen \in [Requests -> Copies]
          /\ wanted \in [Requests -> BOOLEAN]
          /\ misled \in BOOLEAN
          /\ paused \in BOOLEAN
          /\ pausedFetch \in BOOLEAN

Init == /\ state = [r \in Requests |-> "idle"]
        /\ cache \in [Tiles -> {"none", "stale"}]
        /\ waiting = [t \in Tiles |-> FALSE]
        /\ followers = [t \in Tiles |-> {}]
        /\ answer = [r \in Requests |-> "none"]
        /\ fails = 0
        /\ seen = [r \in Requests |-> "none"]
        /\ wanted = [r \in Requests |-> TRUE]
        /\ misled = FALSE
        /\ paused = FALSE
        /\ pausedFetch = FALSE

Fetching == {r \in Requests : state[r] = "fetching"}

Settle(r, t, got) ==
  LET told == IF AnswerFollowers THEN followers[t] ELSE {}
  IN /\ waiting' = [waiting EXCEPT ![t] = FALSE]
     /\ followers' = [followers EXCEPT ![t] = {}]
     /\ state' = [q \in Requests |-> IF q = r \/ q \in told THEN "answered" ELSE state[q]]
     /\ answer' = [q \in Requests |-> IF q = r \/ q \in told THEN got ELSE answer[q]]
     /\ misled' = (misled \/ (got = "error" /\ cache[t] # "none"))

Read(r) == /\ state[r] = "idle"
           /\ seen' = [seen EXCEPT ![r] = cache[TileOf[r]]]
           /\ IF cache[TileOf[r]] = "fresh"
                THEN state' = [state EXCEPT ![r] = "answered"] /\ answer' = [answer EXCEPT ![r] = "tile"]
                ELSE state' = [state EXCEPT ![r] = "read"] /\ UNCHANGED answer
           /\ UNCHANGED <<cache, waiting, followers, fails, wanted, misled, paused, pausedFetch>>

Join(r) == LET t == TileOf[r] IN
           /\ state[r] = "read"
           /\ IF Coalesce /\ waiting[t]
                THEN /\ state' = [state EXCEPT ![r] = "follower"]
                     /\ followers' = [followers EXCEPT ![t] = @ \cup {r}]
                     /\ UNCHANGED waiting
                ELSE /\ state' = [state EXCEPT ![r] = "lead"]
                     /\ waiting' = [waiting EXCEPT ![t] = TRUE]
                     /\ UNCHANGED followers
           /\ UNCHANGED <<cache, answer, fails, seen, wanted, misled, paused, pausedFetch>>

ReadAgain(r) ==
  LET t == TileOf[r] IN
  /\ state[r] = "lead"
  /\ IF Reread /\ cache[t] = "fresh"
       THEN /\ Settle(r, t, "tile")
            /\ UNCHANGED seen
       ELSE /\ state' = [state EXCEPT ![r] = "queued"]
            /\ seen' = IF Reread THEN [seen EXCEPT ![r] = cache[t]] ELSE seen
            /\ UNCHANGED <<waiting, followers, answer, misled>>
  /\ UNCHANGED <<cache, fails, wanted, paused, pausedFetch>>

Leave(r) == /\ wanted[r]
            /\ state[r] # "answered"
            /\ wanted' = [wanted EXCEPT ![r] = FALSE]
            /\ UNCHANGED <<state, cache, waiting, followers, answer, fails, seen, misled, paused, pausedFetch>>

Rewant(r) == /\ ~wanted[r]
             /\ state[r] # "answered"
             /\ wanted' = [wanted EXCEPT ![r] = TRUE]
             /\ UNCHANGED <<state, cache, waiting, followers, answer, fails, seen, misled, paused, pausedFetch>>

Acquire(r) ==
  LET t == TileOf[r]
      asking == {r} \cup (IF DropAsksFollowers THEN followers[t] ELSE {})
  IN /\ state[r] = "queued"
     /\ ~Limit \/ Cardinality(Fetching) < MaxDownloads
     /\ IF \E q \in asking : wanted[q]
          THEN IF HonourPause /\ paused
                 THEN /\ Settle(r, t, IF seen[r] # "none" THEN "tile" ELSE "error")
                      /\ UNCHANGED pausedFetch
                 ELSE /\ state' = [state EXCEPT ![r] = "fetching"]
                      /\ pausedFetch' = (pausedFetch \/ paused)
                      /\ UNCHANGED <<waiting, followers, answer, misled>>
          ELSE /\ Settle(r, t, "unwanted")
               /\ UNCHANGED pausedFetch
     /\ UNCHANGED <<cache, fails, seen, wanted, paused>>

Finish(r, ok) ==
  LET t == TileOf[r]
      got == IF ok \/ seen[r] # "none" THEN "tile" ELSE "error"
  IN /\ state[r] = "fetching"
     /\ ok \/ fails < MaxFails
     /\ fails' = IF ok THEN fails ELSE fails + 1
     /\ cache' = IF ok THEN [cache EXCEPT ![t] = "fresh"] ELSE cache
     /\ Settle(r, t, got)
     /\ UNCHANGED <<seen, wanted, paused, pausedFetch>>

Refuse(r) ==
  LET t == TileOf[r] IN
  /\ state[r] = "fetching"
  /\ fails < MaxFails
  /\ fails' = fails + 1
  /\ paused' = TRUE
  /\ Settle(r, t, IF seen[r] # "none" THEN "tile" ELSE "error")
  /\ UNCHANGED <<cache, seen, wanted, pausedFetch>>

Resume == /\ paused
          /\ paused' = FALSE
          /\ UNCHANGED <<state, cache, waiting, followers, answer, fails, seen, wanted, misled, pausedFetch>>

Expire(t) == /\ cache[t] = "fresh"
             /\ cache' = [cache EXCEPT ![t] = "stale"]
             /\ UNCHANGED <<state, waiting, followers, answer, fails, seen, wanted, misled, paused, pausedFetch>>

Next == \/ \E r \in Requests : Read(r) \/ Join(r) \/ ReadAgain(r) \/ Leave(r) \/ Rewant(r) \/ Acquire(r)
                                \/ Finish(r, TRUE) \/ Finish(r, FALSE) \/ Refuse(r)
        \/ Resume
        \/ \E t \in Tiles : Expire(t)

Spec == /\ Init /\ [][Next]_vars
        /\ \A r \in Requests : /\ WF_vars(Read(r)) /\ WF_vars(Join(r)) /\ WF_vars(ReadAgain(r))
                               /\ WF_vars(Acquire(r)) /\ WF_vars(Finish(r, TRUE))

Leaders == {"lead", "queued", "fetching"}

OneDownloadPerTile == \A r, q \in Requests :
  (r # q /\ TileOf[r] = TileOf[q] /\ state[r] \in Leaders) => state[q] \notin Leaders

TwoAtATime == Cardinality(Fetching) <= MaxDownloads

NoErrorWithATileOnDisk == ~misled

NeverDropAWantedTile == \A r \in Requests : answer[r] = "unwanted" => ~wanted[r]

NeverFetchWhilePaused == ~pausedFetch

AllAnswered == \A r \in Requests : <>(state[r] = "answered")
=============================================================================
