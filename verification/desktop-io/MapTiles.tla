------------------------------ MODULE MapTiles ------------------------------
(* The desktop app's OpenStreetMap tiles (apps/desktop/src-tauri/src/osm.rs): *)
(* the webview asks lpview://localhost/osm/z/x/y.png, Rust answers from its   *)
(* disk cache or downloads the tile from tile.openstreetmap.org, at most two  *)
(* downloads at a time and one per tile however many requests ask for it.    *)
(*  Read     OsmTiles::get reads the cached file: a fresh tile is the answer  *)
(*  Join     under the `waiting` lock: a tile already being downloaded adds   *)
(*           the request as a follower (a oneshot sender), otherwise the      *)
(*           request inserts the tile and leads its download                  *)
(*  Acquire  download: the leader takes a permit of `slots` (Semaphore of 2)  *)
(*  Finish   the fetch answers; on success the tile is written with its       *)
(*           keep-until (at least 7 days), on failure a stale copy is served  *)
(*           if there is one; then, under the lock, the tile leaves `waiting` *)
(*           and every follower gets the leader's answer                      *)
(*  Expire   a cached tile passes its keep-until                              *)
(* Read and Join are two steps: between them another leader can finish.       *)
EXTENDS Naturals, FiniteSets

CONSTANTS Requests, Tiles, MaxDownloads, Coalesce, Limit, AnswerFollowers, MaxFails

VARIABLES state, cache, waiting, followers, answer, fails
vars == <<state, cache, waiting, followers, answer, fails>>

(* Requests 1 and 2 ask for the same tile, every other request for its own. *)
TileOf == [r \in Requests |-> IF r <= 2 THEN 1 ELSE r - 1]

States == {"idle", "read", "follower", "queued", "fetching", "answered"}
Answers == {"none", "tile", "error"}

TypeOK == /\ state \in [Requests -> States]
          /\ cache \in [Tiles -> {"none", "fresh", "stale"}]
          /\ waiting \in [Tiles -> BOOLEAN]
          /\ followers \in [Tiles -> SUBSET Requests]
          /\ answer \in [Requests -> Answers]
          /\ fails \in 0..MaxFails

Init == /\ state = [r \in Requests |-> "idle"]
        /\ cache \in [Tiles -> {"none", "stale"}]
        /\ waiting = [t \in Tiles |-> FALSE]
        /\ followers = [t \in Tiles |-> {}]
        /\ answer = [r \in Requests |-> "none"]
        /\ fails = 0

Fetching == {r \in Requests : state[r] = "fetching"}

Read(r) == /\ state[r] = "idle"
           /\ IF cache[TileOf[r]] = "fresh"
                THEN state' = [state EXCEPT ![r] = "answered"] /\ answer' = [answer EXCEPT ![r] = "tile"]
                ELSE state' = [state EXCEPT ![r] = "read"] /\ UNCHANGED answer
           /\ UNCHANGED <<cache, waiting, followers, fails>>

Join(r) == LET t == TileOf[r] IN
           /\ state[r] = "read"
           /\ IF Coalesce /\ waiting[t]
                THEN /\ state' = [state EXCEPT ![r] = "follower"]
                     /\ followers' = [followers EXCEPT ![t] = @ \cup {r}]
                     /\ UNCHANGED waiting
                ELSE /\ state' = [state EXCEPT ![r] = "queued"]
                     /\ waiting' = [waiting EXCEPT ![t] = TRUE]
                     /\ UNCHANGED followers
           /\ UNCHANGED <<cache, answer, fails>>

Acquire(r) == /\ state[r] = "queued"
              /\ ~Limit \/ Cardinality(Fetching) < MaxDownloads
              /\ state' = [state EXCEPT ![r] = "fetching"]
              /\ UNCHANGED <<cache, waiting, followers, answer, fails>>

Finish(r, ok) ==
  LET t == TileOf[r]
      got == IF ok \/ cache[t] # "none" THEN "tile" ELSE "error"
      told == IF AnswerFollowers THEN followers[t] ELSE {}
  IN /\ state[r] = "fetching"
     /\ ok \/ fails < MaxFails
     /\ fails' = IF ok THEN fails ELSE fails + 1
     /\ cache' = IF ok THEN [cache EXCEPT ![t] = "fresh"] ELSE cache
     /\ waiting' = [waiting EXCEPT ![t] = FALSE]
     /\ followers' = [followers EXCEPT ![t] = {}]
     /\ state' = [q \in Requests |-> IF q = r \/ q \in told THEN "answered" ELSE state[q]]
     /\ answer' = [q \in Requests |-> IF q = r \/ q \in told THEN got ELSE answer[q]]

Expire(t) == /\ cache[t] = "fresh"
             /\ cache' = [cache EXCEPT ![t] = "stale"]
             /\ UNCHANGED <<state, waiting, followers, answer, fails>>

Next == \/ \E r \in Requests : Read(r) \/ Join(r) \/ Acquire(r) \/ Finish(r, TRUE) \/ Finish(r, FALSE)
        \/ \E t \in Tiles : Expire(t)

Spec == /\ Init /\ [][Next]_vars
        /\ \A r \in Requests : WF_vars(Read(r)) /\ WF_vars(Join(r)) /\ WF_vars(Acquire(r)) /\ WF_vars(Finish(r, TRUE))

OneDownloadPerTile == \A r, q \in Requests :
  (r # q /\ TileOf[r] = TileOf[q] /\ state[r] \in {"queued", "fetching"}) => state[q] \notin {"queued", "fetching"}

TwoAtATime == Cardinality(Fetching) <= MaxDownloads

AllAnswered == \A r \in Requests : <>(state[r] = "answered")
=============================================================================
