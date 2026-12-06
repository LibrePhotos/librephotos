------------------------ MODULE EmbeddingConversion ------------------------
(* Search embeddings after the search model changed (migration 0152, from CLIP
   to OpenCLIP): the embedding job converts the photos of one user while Find
   things stores embeddings too, and the similarity index is rebuilt as the
   run goes.  A vector of one model cannot be compared with one of another.

   emb[p] is Photo.clip_embeddings with its clip_embeddings_model: "none",
   "old" or "new".  index is what the similarity sidecar answers from, sets of
   <<photo, model>>; it starts with the old model's vectors.

   Batch(p)     search/embedding_jobs.py _embed_batches reads the photo.
   Convert(p)   _store_embedding: the vector and its model in one UPDATE.
   Unreadable(p) the thumbnail cannot be read: _drop_earlier_embeddings clears
                an earlier model's embedding.  DropChecksModel: the UPDATE's
                own WHERE names the model (the code); FALSE is a mutation that
                clears what was read before.
   Tag(p)       semantic.generate_photo_tags stores a new embedding, also for
                a photo the batch holds.
   Begin, Page(p), Finish
                search/similarity.py: a rebuild reads the photos one page at a
                time.  OnlyCurrent: _indexed_photos takes this model's
                embeddings only (the code); FALSE is a mutation.  The first
                rebuild runs before the first batch (batch_calculate_clip_
                embedding, converting), the last one after the last. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, CanFail, DropChecksModel, OnlyCurrent

VARIABLES emb, index, pages, left, pc, todo, held, tagged, job, rebuilt

vars == <<emb, index, pages, left, pc, todo, held, tagged, job, rebuilt>>

TypeOK ==
  /\ emb \in [Photos -> {"none", "old", "new"}]
  /\ index \subseteq Photos \X {"old", "new"}
  /\ pages \subseteq Photos \X {"old", "new"}
  /\ left \subseteq Photos /\ todo \subseteq Photos /\ held \subseteq Photos
  /\ tagged \subseteq Photos
  /\ pc \in {"idle", "pages"}
  /\ job \in {"first", "batches", "last", "done"}

Init ==
  /\ emb = [p \in Photos |-> "old"]
  /\ index = {<<p, "old">> : p \in Photos}
  /\ pages = {} /\ left = {} /\ pc = "idle"
  /\ todo = Photos /\ held = {} /\ tagged = {} /\ job = "first"
  /\ rebuilt = FALSE

Begin ==
  /\ pc = "idle" /\ job \in {"first", "last"}
  /\ pc' = "pages" /\ pages' = {} /\ left' = Photos
  /\ UNCHANGED <<emb, index, todo, held, tagged, job, rebuilt>>

Page(p) ==
  /\ pc = "pages" /\ p \in left
  /\ left' = left \ {p}
  /\ pages' = IF emb[p] = "new" \/ (emb[p] = "old" /\ ~OnlyCurrent)
              THEN pages \cup {<<p, emb[p]>>} ELSE pages
  /\ UNCHANGED <<emb, index, pc, todo, held, tagged, job, rebuilt>>

Finish ==
  /\ pc = "pages" /\ left = {}
  /\ index' = pages
  /\ pc' = "idle" /\ rebuilt' = TRUE
  /\ job' = IF job = "first" THEN "batches" ELSE "done"
  /\ UNCHANGED <<emb, pages, left, todo, held, tagged>>

Batch(p) ==
  /\ job = "batches" /\ held = {} /\ p \in todo
  /\ todo' = todo \ {p}
  /\ held' = IF emb[p] = "new" THEN {} ELSE {p}
  /\ UNCHANGED <<emb, index, pages, left, pc, tagged, job, rebuilt>>

Convert(p) ==
  /\ p \in held
  /\ emb' = [emb EXCEPT ![p] = "new"]
  /\ held' = {}
  /\ UNCHANGED <<index, pages, left, pc, todo, tagged, job, rebuilt>>

Unreadable(p) ==
  /\ CanFail /\ p \in held
  /\ emb' = [emb EXCEPT ![p] = IF DropChecksModel /\ emb[p] = "new"
                               THEN "new" ELSE "none"]
  /\ held' = {}
  /\ UNCHANGED <<index, pages, left, pc, todo, tagged, job, rebuilt>>

Tag(p) ==
  /\ p \notin tagged
  /\ tagged' = tagged \cup {p}
  /\ emb' = [emb EXCEPT ![p] = "new"]
  /\ UNCHANGED <<index, pages, left, pc, todo, held, job, rebuilt>>

BatchesDone ==
  /\ job = "batches" /\ todo = {} /\ held = {}
  /\ job' = "last"
  /\ UNCHANGED <<emb, index, pages, left, pc, todo, held, tagged, rebuilt>>

Next == \/ Begin \/ Finish \/ BatchesDone
        \/ \E p \in Photos : Page(p) \/ Batch(p) \/ Convert(p) \/ Unreadable(p)
                             \/ Tag(p)
        \/ (job = "done" /\ UNCHANGED vars)

Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Begin) /\ WF_vars(Finish) /\ WF_vars(BatchesDone)
        /\ \A p \in Photos : /\ WF_vars(Page(p)) /\ WF_vars(Batch(p))
                             /\ WF_vars(Convert(p) \/ Unreadable(p))

NoMixedVectors == rebuilt => \A e \in index : e[2] = "new"
NewEmbeddingKept == [][\A p \in Photos : emb[p] = "new" => emb'[p] = "new"]_vars
ConversionEnds == <>(job = "done" /\ \A p \in Photos : emb[p] # "old")
ConvertedIsIndexed ==
  job = "done" => \A p \in Photos : emb[p] = "new" /\ p \notin tagged
                                    => <<p, "new">> \in index
=============================================================================
