------------------------- MODULE GeneratedCaptions -------------------------
(* What the models say about one photo against a replaced picture, against
   each other and against the user: the generated caption and the things of
   PhotoCaption.captions_json, the things' albums (AlbumThing.photos) and the
   search embedding stored with them.  Tasks: a caption job, a Find things
   job, an upload's follow-ups and "Generate caption" in the lightbox, each on
   any worker.

   The picture is 0, 1, ...; hash is the picture Photo.image_hash names.
   thumb is the picture of the big thumbnail the row names, NONE while the
   row names none (between a re-key and its render).  things and albums are
   <<picture, task>> of the run they came from.

   Load(t)     classification/captioning.py caption_photo, search/semantic.py
               generate_photo_tags: the photo and its big thumbnail.
   Read(t)     the sidecar's answer, for the thumbnail as loaded.
   Store(t)    one transaction (Atomic): still_the_loaded_picture locks the
               Photo row and compares image_hash (Guard), then captions_json
               under its row lock, then the albums.
   StoreCaptions(t), StoreAlbums(t)  without Atomic: two transactions, as
               before 1.8.0.
   Rekey       file_handlers.py on a new picture: the new image_hash, the
               generated keys, the things' albums and the embedding dropped,
               in one transaction that holds the Photo row.  The row then
               names no thumbnail until Render.
   Render      the re-key's render.
   UserCaption PhotoCaption.apply_user_caption: merges its key under the
               captions_json row lock.
   Requeue     the next run picks a photo without things or caption. *)
EXTENDS Naturals

CONSTANTS Tasks, MaxPic, Guard, Atomic

NONE == <<9, 9>>

VARIABLES hash, thumb, things, albums, user, pc, loaded, read

vars == <<hash, thumb, things, albums, user, pc, loaded, read>>

Runs == ((0..MaxPic) \X Tasks) \cup {NONE}

TypeOK ==
  /\ hash \in 0..MaxPic /\ thumb \in 0..MaxPic \cup {9}
  /\ things \in Runs /\ albums \in Runs /\ user \in BOOLEAN
  /\ pc \in [Tasks -> {"idle", "loaded", "read", "albums", "done"}]

Init ==
  /\ hash = 0 /\ thumb = 0 /\ things = NONE /\ albums = NONE /\ user = FALSE
  /\ pc = [t \in Tasks |-> "idle"]
  /\ loaded = [t \in Tasks |-> 0]
  /\ read = [t \in Tasks |-> 0]

Load(t) ==
  /\ pc[t] = "idle" /\ thumb # 9
  /\ loaded' = [loaded EXCEPT ![t] = hash]
  /\ read' = [read EXCEPT ![t] = thumb]
  /\ pc' = [pc EXCEPT ![t] = "loaded"]
  /\ UNCHANGED <<hash, thumb, things, albums, user>>

Read(t) ==
  /\ pc[t] = "loaded"
  /\ pc' = [pc EXCEPT ![t] = "read"]
  /\ UNCHANGED <<hash, thumb, things, albums, user, loaded, read>>

Store(t) ==
  /\ Atomic /\ pc[t] = "read"
  /\ IF Guard /\ hash # loaded[t]
     THEN UNCHANGED <<things, albums>>
     ELSE things' = <<read[t], t>> /\ albums' = <<read[t], t>>
  /\ pc' = [pc EXCEPT ![t] = "done"]
  /\ UNCHANGED <<hash, thumb, user, loaded, read>>

StoreCaptions(t) ==
  /\ ~Atomic /\ pc[t] = "read"
  /\ IF Guard /\ hash # loaded[t]
     THEN /\ pc' = [pc EXCEPT ![t] = "done"]
          /\ UNCHANGED things
     ELSE /\ pc' = [pc EXCEPT ![t] = "albums"]
          /\ things' = <<read[t], t>>
  /\ UNCHANGED <<hash, thumb, albums, user, loaded, read>>

StoreAlbums(t) ==
  /\ pc[t] = "albums"
  /\ albums' = <<read[t], t>>
  /\ pc' = [pc EXCEPT ![t] = "done"]
  /\ UNCHANGED <<hash, thumb, things, user, loaded, read>>

Rekey ==
  /\ hash < MaxPic
  /\ hash' = hash + 1
  /\ thumb' = 9 /\ things' = NONE /\ albums' = NONE
  /\ UNCHANGED <<user, pc, loaded, read>>

Render ==
  /\ thumb = 9
  /\ thumb' = hash
  /\ UNCHANGED <<hash, things, albums, user, pc, loaded, read>>

UserCaption ==
  /\ ~user
  /\ user' = TRUE
  /\ UNCHANGED <<hash, thumb, things, albums, pc, loaded, read>>

Resting == \A t \in Tasks : pc[t] \in {"idle", "done"}

Requeue ==
  /\ Resting /\ things = NONE /\ thumb # 9
  /\ \E t \in Tasks : /\ pc[t] = "done"
                      /\ pc' = [pc EXCEPT ![t] = "idle"]
  /\ UNCHANGED <<hash, thumb, things, albums, user, loaded, read>>

Step(t) == Load(t) \/ Read(t) \/ Store(t) \/ StoreCaptions(t) \/ StoreAlbums(t)

Next == Rekey \/ Render \/ UserCaption \/ Requeue \/ (\E t \in Tasks : Step(t))
        \/ ((\A t \in Tasks : pc[t] = "done") /\ UNCHANGED vars)

Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Render) /\ WF_vars(Requeue)
        /\ \A t \in Tasks : WF_vars(Step(t))

DescribesThePicture == things # NONE => things[1] = hash
AlbumsAreTheThings == Resting => albums = things
UserCaptionKept == [][user => user']_vars
EventuallyDescribed == <>[](things # NONE /\ things[1] = hash)
=============================================================================
