-------------------------- MODULE StaleEnrichment --------------------------
(* A per-photo ML task against a replaced picture and a user's category
   correction.  The task is generate_ocr_job (processing_jobs.py); the
   search embedding (embedding_jobs.store_clip_embeddings) and the
   caption/tags tasks have the same shape.

   Load(t)      _photo_for_task: Photo.objects.filter(pk).first(): its
                image_hash, category_source and is_document.
   Read(t)      _run_ocr_for_photo: sidecars.post("ocr", image_path) reads
                the main file (or big thumbnail) as it is on disk now.
   Write(t)     PhotoOcr.objects.update_or_create(photo=photo, ...) with
                engine = the active model; then _derive_is_document: when
                the LOADED category_source is not "user" and the verdict
                differs from the LOADED is_document,
                photo.save(update_fields=["is_document", "last_modified"]).
   Replace      another program writes a different picture to the file.
   Rekey        the scan (rekey_replaced_file, NEW_PICTURE): new image_hash,
                discard_generated_content -> _discard_text deletes PhotoOcr.
   Requeue      the follow-up OCR run picks photos without a row for the
                active engine (needs_ocr) and queues a task.
   UserSet(b)   PATCH category / SetPhotosCategory: is_document = b,
                category_source = "user" (update_fields / queryset update).
   Guard = TRUE: the code since 1.8.0 (Guard = FALSE before it).  Write runs in atomic() with the Photo row locked,
   writes the text only if image_hash is still the loaded one, and writes
   is_document only where category_source is not "user" (a conditional
   UPDATE).  GuardCategoryOnly = TRUE keeps only the second half. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Tasks, MaxReplace, Guard, GuardCategoryOnly

NONE == 99

VARIABLES fileGen, hash, ocr, isDoc, source, userVal, pc, lHash, lSource,
          lDoc, readGen, queued

vars == <<fileGen, hash, ocr, isDoc, source, userVal, pc, lHash, lSource,
          lDoc, readGen, queued>>

TypeOK ==
  /\ fileGen \in 0..MaxReplace /\ hash \in 0..MaxReplace
  /\ ocr \in 0..MaxReplace \cup {NONE}
  /\ isDoc \in BOOLEAN /\ source \in {"auto", "user"}
  /\ pc \in [Tasks -> {"waiting", "queued", "loaded", "read", "done"}]

Init ==
  /\ fileGen = 0 /\ hash = 0 /\ ocr = NONE
  /\ isDoc = FALSE /\ source = "auto" /\ userVal = FALSE
  /\ pc = [t \in Tasks |-> IF t = CHOOSE x \in Tasks : TRUE THEN "queued" ELSE "waiting"]
  /\ lHash = [t \in Tasks |-> 0] /\ lSource = [t \in Tasks |-> "auto"]
  /\ lDoc = [t \in Tasks |-> FALSE] /\ readGen = [t \in Tasks |-> 0]
  /\ queued = 1

Load(t) ==
  /\ pc[t] = "queued"
  /\ lHash' = [lHash EXCEPT ![t] = hash]
  /\ lSource' = [lSource EXCEPT ![t] = source]
  /\ lDoc' = [lDoc EXCEPT ![t] = isDoc]
  /\ pc' = [pc EXCEPT ![t] = "loaded"]
  /\ UNCHANGED <<fileGen, hash, ocr, isDoc, source, userVal, readGen, queued>>

Read(t) ==
  /\ pc[t] = "loaded"
  /\ readGen' = [readGen EXCEPT ![t] = fileGen]
  /\ pc' = [pc EXCEPT ![t] = "read"]
  /\ UNCHANGED <<fileGen, hash, ocr, isDoc, source, userVal, lHash, lSource, lDoc, queued>>

TextOK(t) == ~Guard \/ GuardCategoryOnly \/ lHash[t] = hash
CategoryOK == IF Guard \/ GuardCategoryOnly THEN source # "user" ELSE TRUE

Write(t) ==
  /\ pc[t] = "read"
  /\ \E verdict \in BOOLEAN :
       /\ ocr' = IF TextOK(t) THEN readGen[t] ELSE ocr
       /\ isDoc' = IF TextOK(t) /\ lSource[t] # "user" /\ verdict # lDoc[t] /\ CategoryOK
                     THEN verdict ELSE isDoc
  /\ pc' = [pc EXCEPT ![t] = "done"]
  /\ UNCHANGED <<fileGen, hash, source, userVal, lHash, lSource, lDoc, readGen, queued>>

Replace ==
  /\ fileGen < MaxReplace
  /\ fileGen' = fileGen + 1
  /\ UNCHANGED <<hash, ocr, isDoc, source, userVal, pc, lHash, lSource, lDoc, readGen, queued>>

Rekey ==
  /\ hash # fileGen
  /\ hash' = fileGen /\ ocr' = NONE
  /\ UNCHANGED <<fileGen, isDoc, source, userVal, pc, lHash, lSource, lDoc, readGen, queued>>

Requeue ==
  /\ ocr = NONE
  /\ ~\E t \in Tasks : pc[t] \in {"queued", "loaded", "read"}
  /\ \E t \in Tasks : pc[t] = "waiting" /\ pc' = [pc EXCEPT ![t] = "queued"]
  /\ queued' = queued + 1
  /\ UNCHANGED <<fileGen, hash, ocr, isDoc, source, userVal, lHash, lSource, lDoc, readGen>>

UserSet(b) ==
  /\ source = "auto"
  /\ isDoc' = b /\ source' = "user" /\ userVal' = b
  /\ UNCHANGED <<fileGen, hash, ocr, pc, lHash, lSource, lDoc, readGen, queued>>

Next ==
  \/ \E t \in Tasks : Load(t) \/ Read(t) \/ Write(t)
  \/ Replace \/ Rekey \/ Requeue
  \/ \E b \in BOOLEAN : UserSet(b)

Spec == Init /\ [][Next]_vars

Quiet == hash = fileGen /\ \A t \in Tasks : pc[t] \in {"waiting", "done"}

\* Once the scan has caught up and no task runs, the stored text is the
\* current picture's or there is none (and needs_ocr reads it again).
TextDescribesPicture == Quiet => ocr \in {NONE, hash}

\* A category the user set stays as they set it.
UserCategoryKept == source = "user" => isDoc = userVal
=============================================================================
