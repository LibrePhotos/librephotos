--------------------------- MODULE EditThumbCache ---------------------------
(* An editor save against the thumbnail HTTP cache.

   _store (editing/renditions.py:315-357) runs in one transaction: edit.version
   + 1, then _show -> regenerate_thumbnails, which writes the new thumbnail
   bytes IN PLACE under <image_hash>.webp (DiskChange.keep made a copy) and
   bumps Thumbnail.revision (_count_rebuild), then _touch, then commit.
   The grid's ?v= is a digest of the ThumbHash and thumbnail_version =
   2 * edit.version + ready + revision (serializers/simple.py:48-54), read
   from COMMITTED rows; a ?v= response is cached for a year, immutable
   (serving/caching.py:131,162).

   Begin/Write   the transaction opens; regenerate_thumbnails writes the
                 new picture to the file.
   Commit        the transaction commits: the new version is visible.
   Abort         an exception after _show: transaction rolled back and
                 DiskChange.roll_back puts the old files back.
   Kill          the process dies before commit: the database rolls back,
                 roll_back never runs, the file keeps the new picture.
   ReadList      a grid request reads the committed version (its ?v=).
   Fetch         the browser asks for that ?v= once and keeps the answer.
   Pictures are numbered by the version that shows them; the file shows
   picture `file`, the database is at version `cv`.
   Fix = TRUE: a proposed fix, not in the code yet: the rebuilt
   thumbnails go under new names and the Thumbnail
   row's file names switch in the same transaction, so the media view
   (which serves the stored name) only ever serves committed bytes. *)
EXTENDS Naturals

CONSTANTS MaxSaves, Fix, CanKill

NOV == 99

VARIABLES cv, file, staged, open, saves, seen, cache

vars == <<cv, file, staged, open, saves, seen, cache>>

Versions == 0..MaxSaves

TypeOK ==
  /\ cv \in Versions /\ file \in Versions /\ staged \in Versions \cup {NOV}
  /\ open \in BOOLEAN /\ saves \in 0..MaxSaves
  /\ seen \in Versions /\ cache \in [Versions -> Versions \cup {NOV}]

Init ==
  /\ cv = 0 /\ file = 0 /\ staged = NOV /\ open = FALSE /\ saves = 0
  /\ seen = 0 /\ cache = [v \in Versions |-> NOV]

Begin ==
  /\ ~open /\ saves < MaxSaves
  /\ open' = TRUE /\ saves' = saves + 1
  /\ UNCHANGED <<cv, file, staged, seen, cache>>

Write ==
  /\ open /\ staged = NOV
  /\ IF Fix THEN staged' = cv + 1 /\ UNCHANGED file
            ELSE file' = cv + 1 /\ staged' = cv + 1
  /\ UNCHANGED <<cv, open, saves, seen, cache>>

Commit ==
  /\ open /\ staged # NOV
  /\ cv' = cv + 1 /\ file' = cv + 1
  /\ open' = FALSE /\ staged' = NOV
  /\ UNCHANGED <<saves, seen, cache>>

Abort ==
  /\ open
  /\ file' = cv
  /\ open' = FALSE /\ staged' = NOV
  /\ UNCHANGED <<cv, saves, seen, cache>>

Kill ==
  /\ CanKill /\ open
  /\ open' = FALSE /\ staged' = NOV
  /\ UNCHANGED <<cv, file, saves, seen, cache>>

ReadList ==
  /\ seen' = cv
  /\ UNCHANGED <<cv, file, staged, open, saves, cache>>

Fetch ==
  /\ cache[seen] = NOV
  /\ cache' = [cache EXCEPT ![seen] = file]
  /\ UNCHANGED <<cv, file, staged, open, saves, seen>>

Next == Begin \/ Write \/ Commit \/ Abort \/ Kill \/ ReadList \/ Fetch

Spec == Init /\ [][Next]_vars

\* With no save in progress, the media view serves the committed edit's picture.
ServerShowsCommitted == ~open => file = cv

\* What a browser keeps under the current ?v= is the committed picture.
CacheShowsCommitted == ~open => cache[cv] \in {NOV, cv}
=============================================================================
