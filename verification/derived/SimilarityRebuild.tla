------------------------- MODULE SimilarityRebuild -------------------------
(* Two rebuilds of one user's similarity index (search/similarity.py
   build_image_similarity_index; sidecar image_similarity/retrieval_index.py,
   one single-threaded process, so each POST is one atomic step).

   Rebuilds are started by the embedding job's end and its mid-conversion
   rebuilds (embedding_jobs.py:154,213), the upload follow-ups
   (upload_followups.rebuild_similarity_index) and build_similarity_index.
   Embed       store_clip_embeddings saves photo p's embedding (commit).
               "trig" is the rebuild the embedding job runs after that
               commit; "other" may start at any time.
   Read(r,k)   _build_pages: the keyset query of page k (a fresh SELECT).
   Post(r,k)   _post_build_page: page 1 carries begin (begin_rebuild
               supersedes an open rebuild, its token goes to _superseded),
               the last page carries commit (commit_rebuild swaps the
               staged rows in).  A page of a superseded rebuild answers 409
               rebuild_superseded: build_image_similarity_index logs and
               returns 0, the job completes.
   Kill(r)     the worker dies; the task is delivered again and starts over.
   p is on page PageOfP of Pages pages.
   BeginFirst = TRUE: the code since 1.8.0 (_begin_rebuild) -- the begin POST is sent (empty) before the
   first page is read, so every page a rebuild reads is read after its
   begin. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Pages, PageOfP, BeginFirst

Rebuilds == {"trig", "other"}

VARIABLES embedded, pc, page, sawP, open, index, superseded

vars == <<embedded, pc, page, sawP, open, index, superseded>>

TypeOK ==
  /\ embedded \in BOOLEAN
  /\ pc \in [Rebuilds -> {"idle", "begun", "read", "posted", "done"}]
  /\ page \in [Rebuilds -> 0..Pages]
  /\ sawP \in [Rebuilds -> BOOLEAN]
  /\ open \in Rebuilds \cup {"none"}
  /\ index \in {"old", "withP", "withoutP"}

Init ==
  /\ embedded = FALSE
  /\ pc = [r \in Rebuilds |-> "idle"]
  /\ page = [r \in Rebuilds |-> 0]
  /\ sawP = [r \in Rebuilds |-> FALSE]
  /\ open = "none"
  /\ index = "old"
  /\ superseded = {}

Embed ==
  /\ ~embedded /\ embedded' = TRUE
  /\ UNCHANGED <<pc, page, sawP, open, index, superseded>>

CanStart(r) == r = "trig" => embedded

\* The begin-only POST of the fix.
BeginEarly(r) ==
  /\ BeginFirst /\ pc[r] = "idle" /\ CanStart(r)
  /\ superseded' = IF open # "none" THEN superseded \cup {open} ELSE superseded
  /\ open' = r
  /\ pc' = [pc EXCEPT ![r] = "begun"]
  /\ page' = [page EXCEPT ![r] = 1]
  /\ sawP' = [sawP EXCEPT ![r] = FALSE]
  /\ UNCHANGED <<embedded, index>>

Read(r) ==
  /\ \/ (~BeginFirst /\ pc[r] = "idle" /\ CanStart(r) /\ page' = [page EXCEPT ![r] = 1]
         /\ sawP' = [sawP EXCEPT ![r] = (PageOfP = 1 /\ embedded)])
     \/ (pc[r] = "begun" /\ UNCHANGED page
         /\ sawP' = [sawP EXCEPT ![r] = @ \/ (PageOfP = page[r] /\ embedded)])
  /\ pc' = [pc EXCEPT ![r] = "read"]
  /\ UNCHANGED <<embedded, open, index, superseded>>

Post(r) ==
  /\ pc[r] = "read"
  /\ LET k == page[r]
         first == k = 1 /\ ~BeginFirst
         live == first \/ open = r
     IN
     /\ IF first
          THEN /\ superseded' = IF open # "none" THEN superseded \cup {open} ELSE superseded
               /\ open' = IF k = Pages THEN "none" ELSE r
          ELSE /\ UNCHANGED superseded
               /\ open' = IF live /\ k = Pages THEN "none" ELSE open
     /\ index' = IF live /\ k = Pages THEN (IF sawP[r] THEN "withP" ELSE "withoutP") ELSE index
     /\ IF ~live \/ k = Pages
          THEN pc' = [pc EXCEPT ![r] = "done"] /\ UNCHANGED page
          ELSE pc' = [pc EXCEPT ![r] = "begun"] /\ page' = [page EXCEPT ![r] = k + 1]
  /\ UNCHANGED <<embedded, sawP>>

Kill(r) ==
  /\ pc[r] \in {"begun", "read"}
  /\ pc' = [pc EXCEPT ![r] = "idle"]
  /\ page' = [page EXCEPT ![r] = 0]
  /\ sawP' = [sawP EXCEPT ![r] = FALSE]
  /\ UNCHANGED <<embedded, open, index, superseded>>

\* An open rebuild whose sender is gone expires (REBUILD_TTL_SECONDS).
Expire ==
  /\ open # "none" /\ pc[open] = "idle"
  /\ open' = "none"
  /\ UNCHANGED <<embedded, pc, page, sawP, index, superseded>>

Next == Embed \/ Expire \/ \E r \in Rebuilds : BeginEarly(r) \/ Read(r) \/ Post(r) \/ Kill(r)

Spec == Init /\ [][Next]_vars

\* Once the rebuild the embedding job ran after storing p has returned, and
\* every rebuild has, the index holds p.
NewEmbeddingIndexed == (\A r \in Rebuilds : pc[r] = "done") => index = "withP"
=============================================================================
