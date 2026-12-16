---- MODULE SharedUploadAlbum ----
\* Shared files uploaded into an album: ShareIntentScreen enqueues the uploads
\* and remembers a filing (rememberAlbumFiling, an app_meta row); the filer
\* (fileSharedUploads in apps/mobile/src/features/shareIntent/albumFiling.ts,
\* run by SharedUploadFiler whenever the upload queue, the photos or the
\* filings change) adds the uploaded photos to the album through the outbox
\* once every upload has settled.
\*   Upload(a)   : the upload worker ends an item: done with the server's photo
\*                 id, skipped_exists (the photo id arrives with the next sync),
\*                 or failed for good.
\*   Sync(a)     : the photos delta brings the photo of a skipped item.
\*   Retry(a)    : "retry failed" puts a failed item back to pending.
\*   Expire      : the filing turns a week old.
\*   Read(r)     : runner r reads the filing and the items (assetRows, outcomeOf).
\*   Claim(r)    : DELETE ... RETURNING of the filing's app_meta row; with Claim
\*                 FALSE the row is deleted only after the outbox write.
\*   File(r)     : addPhotosToAlbum or createAlbum: one outbox write with the
\*                 photos read in Read(r).
\*   Crash(r)    : the app dies between the claim and the outbox write; the
\*                 photos stay in the library only.
\* Two runners stand for a run that overlaps another (the filer's promise chain
\* serialises runs in one process; the claim keeps it safe without that).
EXTENDS Naturals, FiniteSets

CONSTANTS Claim, WaitForAll

Assets == {"a1", "a2"}
Runners == {"r1", "r2"}
States == {"pending", "done", "skippedNoPhoto", "skippedWithPhoto", "failed"}

VARIABLES state, filing, expired, pc, seen, writes, leftBehind
vars == <<state, filing, expired, pc, seen, writes, leftBehind>>

Uploaded(s) == s \in {"done", "skippedWithPhoto"}
Waiting(s) == s \in {"pending", "skippedNoPhoto"}

Init ==
  /\ state = [a \in Assets |-> "pending"]
  /\ filing = TRUE
  /\ expired = FALSE
  /\ pc = [r \in Runners |-> "idle"]
  /\ seen = [r \in Runners |-> {}]
  /\ writes = 0
  /\ leftBehind = FALSE

TypeOK ==
  /\ state \in [Assets -> States]
  /\ filing \in BOOLEAN
  /\ expired \in BOOLEAN
  /\ pc \in [Runners -> {"idle", "read", "claimed", "done"}]
  /\ seen \in [Runners -> SUBSET Assets]
  /\ writes \in 0..2
  /\ leftBehind \in BOOLEAN

Upload(a, s) ==
  /\ state[a] = "pending"
  /\ s \in {"done", "skippedNoPhoto", "failed"}
  /\ state' = [state EXCEPT ![a] = s]
  /\ UNCHANGED <<filing, expired, pc, seen, writes, leftBehind>>

Sync(a) ==
  /\ state[a] = "skippedNoPhoto"
  /\ state' = [state EXCEPT ![a] = "skippedWithPhoto"]
  /\ UNCHANGED <<filing, expired, pc, seen, writes, leftBehind>>

Retry(a) ==
  /\ state[a] = "failed"
  /\ state' = [state EXCEPT ![a] = "pending"]
  /\ UNCHANGED <<filing, expired, pc, seen, writes, leftBehind>>

Expire ==
  /\ ~expired
  /\ expired' = TRUE
  /\ UNCHANGED <<state, filing, pc, seen, writes, leftBehind>>

Read(r) ==
  /\ pc[r] = "idle"
  /\ filing
  /\ ~WaitForAll \/ expired \/ \A a \in Assets : ~Waiting(state[a])
  /\ pc' = [pc EXCEPT ![r] = "read"]
  /\ seen' = [seen EXCEPT ![r] = {a \in Assets : Uploaded(state[a])}]
  /\ leftBehind' = (leftBehind \/ (~expired /\ \E a \in Assets : Waiting(state[a])))
  /\ UNCHANGED <<state, filing, expired, writes>>

ClaimStep(r) ==
  /\ pc[r] = "read"
  /\ IF Claim
       THEN /\ filing
            /\ filing' = FALSE
            /\ pc' = [pc EXCEPT ![r] = "claimed"]
       ELSE /\ pc' = [pc EXCEPT ![r] = "claimed"]
            /\ UNCHANGED filing
  /\ UNCHANGED <<state, expired, seen, writes, leftBehind>>

Lost(r) ==
  /\ pc[r] = "read"
  /\ Claim
  /\ ~filing
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED <<state, filing, expired, seen, writes, leftBehind>>

File(r) ==
  /\ pc[r] = "claimed"
  /\ writes' = IF seen[r] = {} THEN writes ELSE writes + 1
  /\ filing' = IF Claim THEN filing ELSE FALSE
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED <<state, expired, seen, leftBehind>>

Crash(r) ==
  /\ pc[r] = "claimed"
  /\ Claim
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED <<state, filing, expired, seen, writes, leftBehind>>

Next ==
  \/ \E a \in Assets, s \in States : Upload(a, s)
  \/ \E a \in Assets : Sync(a) \/ Retry(a)
  \/ Expire
  \/ \E r \in Runners : Read(r) \/ ClaimStep(r) \/ Lost(r) \/ File(r) \/ Crash(r)

Spec == Init /\ [][Next]_vars

FiledAtMostOnce == writes <= 1

NoneLeftBehind == ~leftBehind
====
