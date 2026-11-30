------------------------------ MODULE FileClaim ------------------------------
(* Two kinds of writers on one file: the rating write-back and the keyword
   write-back of the same photo, each on any worker with its own ExifTool.

   ExifTool writes a file by creating <name>_exiftool_tmp next to it, writing
   the whole file anew there from what it read, and renaming it over the
   original. A second ExifTool that starts on the same file while the first
   one's temporary file exists fails with "Error creating file" (ExifTool
   13.59, confirmed): Start finds tmp taken and the write fails.

   SetRating   edits.set_rating: rating and rating_edits + 1, then a
               write_photo_ratings job (rjobs).
   SetRatingOff a rating set while write-back is off: rating_edits_written
               moves with rating_edits, so the file falls behind until
               "Write metadata to files" runs.
   LibraryWrite "Write metadata to files": a rating job without an edit.
   SetTag      a tag edit (TagViewSet, edits.set_keywords): the link, then a
               write_photo_keywords job (kjobs). With KeywordMarker (the code)
               the job's first step, mark_keywords_unwritten, puts the name
               into Photo.unwritten_keywords and bumps keyword_edits (here at
               the edit, which comes first anyway).
   Take        a worker takes a job and its claim. Claim = "split" (up to
               this PR): Photo.rating_writer for ratings and keyword_writer
               for keywords. Claim = "unified" (the code): one file claim,
               Photo.file_writer (api/metadata/file_claim.py), which every
               ExifTool write to the photo's file or sidecar takes. A rating
               job marks the rating pending (mark_rating_pending). A job that
               finds its claim taken queues a retry for the claim's end
               (enqueue_task_at, retry_rating_writes / retry_keyword_writes);
               a rating job marks the rating pending first unless
               MarkWhenBusy = FALSE (mutation: an earlier version of this
               PR), and a rating retry writes only a pending rating
               (write_pending_rating).
   Load        the holder reads the value and the edit counter
               (renew_file, refresh_from_db / unwritten_keywords_of).
   Start, Finish
               ExifTool: Start reads the file and creates the temporary
               file; Finish renames it, with the job's field set.
   Fail        an ExifTool error at Start: tmp taken (the collision), or with
               CanFail any other error (at most MaxFails). A rating stays
               pending (count_rating_write_failure); keywords stay pending
               with KeywordMarker, and are lost without it (jobs._write_each
               logged the error, nothing retried it).
   Record      the fenced record: UPDATE ... WHERE edits = <read> AND
               file_writer = <token>; when an edit came, Load again. Then the
               claim is released, and a write still pending queues a retry.
   Sweep       write_pending_ratings / write_pending_keywords, hourly: a
               retry for a pending write nobody holds when none is queued.

   Not modelled here: the claim's lease end and a stalled holder
   (RatingWriteBack), the rescan (KeywordWriteBack, RatingWriteBack). *)
EXTENDS Naturals

CONSTANTS Claim, KeywordMarker, MarkWhenBusy, CanFail, MaxFails, MaxEdits,
          Workers, FreshKey, Early

Kinds == {"r", "k"}
Slot(kind) ==
  CASE Claim = "unified" -> "file"
    [] Claim = "keyword_unclaimed" -> IF kind = "r" THEN "file" ELSE "k"
    [] OTHER -> kind

VARIABLES r, redits, rwritten, k, kedits, kpend, fr, fk, tmp, claims,
          rjobs, rretry, kjobs, pc, kind, val, es, snap, nedits, fails, lib,
          ends, cend, kretry, early

vars == <<r, redits, rwritten, k, kedits, kpend, fr, fk, tmp, claims,
          rjobs, rretry, kjobs, pc, kind, val, es, snap, nedits, fails, lib,
          ends, cend, kretry, early>>

keys == <<ends, cend, kretry, early>>

db == <<r, redits, rwritten, k, kedits, kpend>>
queue == <<rjobs, rretry, kjobs>>
worker == <<pc, kind, val, es, snap>>

Init ==
  /\ r = 0 /\ redits = 0 /\ rwritten = 0
  /\ k = FALSE /\ kedits = 0 /\ kpend = FALSE
  /\ fr = 0 /\ fk = FALSE /\ tmp = 0
  /\ claims = [s \in {"r", "k", "file"} |-> 0]
  /\ rjobs = 0 /\ rretry = 0 /\ kjobs = 0
  /\ pc = [w \in Workers |-> "idle"] /\ kind = [w \in Workers |-> "r"]
  /\ val = [w \in Workers |-> 0] /\ es = [w \in Workers |-> 0]
  /\ snap = [w \in Workers |-> <<0, FALSE>>]
  /\ nedits = 0 /\ fails = 0 /\ lib = TRUE
  /\ ends = [s \in {"r", "k", "file"} |-> 0] /\ cend = 0
  /\ kretry = {} /\ early = 0

RPending == redits # rwritten
KPending == KeywordMarker /\ kpend

SetRating ==
  /\ nedits < MaxEdits
  /\ r' = 1 - r /\ redits' = redits + 1 /\ rjobs' = rjobs + 1 /\ nedits' = nedits + 1
  /\ UNCHANGED <<rwritten, k, kedits, kpend, fr, fk, tmp, claims, rretry, kjobs, fails, lib>>
  /\ UNCHANGED worker
  /\ UNCHANGED keys

SetRatingOff ==
  /\ nedits < MaxEdits /\ \A s \in DOMAIN claims : claims[s] = 0
  /\ r' = 1 - r /\ redits' = redits + 1 /\ rwritten' = redits + 1
  /\ nedits' = nedits + 1 /\ lib' = FALSE
  /\ UNCHANGED <<k, kedits, kpend, fr, fk, tmp, claims, rjobs, rretry, kjobs, fails>>
  /\ UNCHANGED worker
  /\ UNCHANGED keys

LibraryWrite ==
  /\ ~lib
  /\ rjobs' = rjobs + 1 /\ lib' = TRUE
  /\ UNCHANGED <<r, redits, rwritten, k, kedits, kpend, fr, fk, tmp, claims, rretry, kjobs, nedits, fails>>
  /\ UNCHANGED worker
  /\ UNCHANGED keys

SetTag ==
  /\ nedits < MaxEdits
  /\ k' = ~k /\ kedits' = kedits + 1 /\ kpend' = TRUE
  /\ kjobs' = kjobs + 1 /\ nedits' = nedits + 1
  /\ UNCHANGED <<r, redits, rwritten, fr, fk, tmp, claims, rjobs, rretry, fails, lib>>
  /\ UNCHANGED worker
  /\ UNCHANGED keys

TakeRating(w, retry) ==
  /\ pc[w] = "idle"
  /\ IF retry THEN rretry > 0 ELSE rjobs > 0
  /\ rjobs' = IF retry THEN rjobs ELSE rjobs - 1
  /\ LET skip == retry /\ ~RPending
         free == claims[Slot("r")] = 0
     IN /\ IF ~skip /\ free
             THEN /\ claims' = [claims EXCEPT ![Slot("r")] = w]
                  /\ ends' = [ends EXCEPT ![Slot("r")] = cend + 1] /\ cend' = cend + 1
                  /\ pc' = [pc EXCEPT ![w] = "load"] /\ kind' = [kind EXCEPT ![w] = "r"]
             ELSE UNCHANGED <<claims, pc, kind, ends, cend>>
        /\ redits' = IF ~skip /\ (free \/ MarkWhenBusy) /\ ~RPending THEN redits + 1 ELSE redits
        /\ rretry' = (IF retry THEN rretry - 1 ELSE rretry) + (IF ~skip /\ ~free THEN 1 ELSE 0)
  /\ UNCHANGED <<r, rwritten, k, kedits, kpend, fr, fk, tmp, kjobs, val, es, snap, nedits, fails, lib>>
  /\ UNCHANGED <<kretry, early>>

ClaimKeywords(w) ==
  /\ claims' = [claims EXCEPT ![Slot("k")] = w]
  /\ ends' = [ends EXCEPT ![Slot("k")] = cend + 1] /\ cend' = cend + 1
  /\ pc' = [pc EXCEPT ![w] = "load"] /\ kind' = [kind EXCEPT ![w] = "k"]

Skipped == KeywordMarker /\ ~kpend

TakeKeywords(w) ==
  /\ pc[w] = "idle" /\ kjobs > 0
  /\ kjobs' = kjobs - 1
  /\ IF Skipped
       THEN UNCHANGED <<claims, pc, kind, ends, cend, kretry>>
       ELSE IF claims[Slot("k")] = 0
              THEN ClaimKeywords(w) /\ UNCHANGED kretry
              ELSE /\ kretry' = kretry \cup {<<ends[Slot("k")], 0>>}
                   /\ UNCHANGED <<claims, pc, kind, ends, cend>>
  /\ UNCHANGED early
  /\ UNCHANGED <<r, redits, rwritten, k, kedits, kpend, fr, fk, tmp, rjobs, rretry, val, es, snap, nedits, fails, lib>>

RetryKeywords(w, key) ==
  /\ pc[w] = "idle" /\ key \in kretry
  /\ LET busy == claims[Slot("k")] # 0
         same == busy /\ ends[Slot("k")] = key[1]
         again == IF FreshKey /\ same THEN <<key[1], key[2] + 1>> ELSE <<ends[Slot("k")], 0>>
     IN /\ ~same \/ early < Early
        /\ early' = IF same THEN early + 1 ELSE early
        /\ IF Skipped \/ ~busy
             THEN /\ kretry' = kretry \ {key}
                  /\ IF Skipped THEN UNCHANGED <<claims, pc, kind, ends, cend>> ELSE ClaimKeywords(w)
             ELSE /\ kretry' = (kretry \ {key}) \cup (IF again = key THEN {} ELSE {again})
                  /\ UNCHANGED <<claims, pc, kind, ends, cend>>
  /\ UNCHANGED <<r, redits, rwritten, k, kedits, kpend, fr, fk, tmp, rjobs, rretry, kjobs, val, es, snap, nedits, fails, lib>>

Load(w) ==
  /\ pc[w] = "load"
  /\ val' = [val EXCEPT ![w] = IF kind[w] = "r" THEN r ELSE IF k THEN 1 ELSE 0]
  /\ es' = [es EXCEPT ![w] = IF kind[w] = "r" THEN redits ELSE kedits]
  /\ pc' = [pc EXCEPT ![w] = "start"]
  /\ UNCHANGED <<r, redits, rwritten, k, kedits, kpend, fr, fk, tmp, claims, rjobs, rretry, kjobs, kind, snap, nedits, fails, lib>>
  /\ UNCHANGED keys

Start(w) ==
  /\ pc[w] = "start" /\ tmp = 0
  /\ tmp' = w /\ snap' = [snap EXCEPT ![w] = <<fr, fk>>]
  /\ pc' = [pc EXCEPT ![w] = "finish"]
  /\ UNCHANGED <<r, redits, rwritten, k, kedits, kpend, fr, fk, claims, rjobs, rretry, kjobs, kind, val, es, nedits, fails, lib>>
  /\ UNCHANGED keys

Release(w) == claims' = [s \in DOMAIN claims |-> IF claims[s] = w THEN 0 ELSE claims[s]]

Fail(w) ==
  /\ pc[w] = "start"
  /\ \/ tmp # 0 /\ UNCHANGED fails
     \/ CanFail /\ fails < MaxFails /\ fails' = fails + 1
  /\ Release(w) /\ pc' = [pc EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<r, redits, rwritten, k, kedits, kpend, fr, fk, tmp, rjobs, rretry, kjobs, kind, val, es, snap, nedits, lib>>
  /\ UNCHANGED keys

Finish(w) ==
  /\ pc[w] = "finish"
  /\ tmp' = 0
  /\ IF kind[w] = "r"
       THEN fr' = val[w] /\ fk' = snap[w][2]
       ELSE fr' = snap[w][1] /\ fk' = (val[w] = 1)
  /\ pc' = [pc EXCEPT ![w] = "record"]
  /\ UNCHANGED <<r, redits, rwritten, k, kedits, kpend, claims, rjobs, rretry, kjobs, kind, val, es, snap, nedits, fails, lib>>
  /\ UNCHANGED keys

Record(w) ==
  /\ pc[w] = "record"
  /\ LET edits == IF kind[w] = "r" THEN redits ELSE kedits
         held == claims[Slot(kind[w])] = w
     IN IF edits = es[w] /\ held
          THEN /\ rwritten' = IF kind[w] = "r" THEN es[w] ELSE rwritten
               /\ kpend' = IF kind[w] = "k" THEN FALSE ELSE kpend
               /\ Release(w) /\ pc' = [pc EXCEPT ![w] = "check"]
          ELSE IF held
                 THEN /\ pc' = [pc EXCEPT ![w] = "load"]
                      /\ UNCHANGED <<rwritten, kpend, claims>>
                 ELSE /\ pc' = [pc EXCEPT ![w] = "check"]
                      /\ UNCHANGED <<rwritten, kpend, claims>>
  /\ UNCHANGED <<r, redits, k, kedits, fr, fk, tmp, rjobs, rretry, kjobs, kind, val, es, snap, nedits, fails, lib>>
  /\ UNCHANGED keys

Check(w) ==
  /\ pc[w] = "check"
  /\ rretry' = IF kind[w] = "r" /\ RPending THEN rretry + 1 ELSE rretry
  /\ kjobs' = IF kind[w] = "k" /\ KPending THEN kjobs + 1 ELSE kjobs
  /\ pc' = [pc EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<r, redits, rwritten, k, kedits, kpend, fr, fk, tmp, claims, rjobs, kind, val, es, snap, nedits, fails, lib>>
  /\ UNCHANGED keys

Idle == \A w \in Workers : pc[w] = "idle"
Free == \A s \in DOMAIN claims : claims[s] = 0

Sweep ==
  /\ Idle /\ Free /\ rjobs = 0 /\ rretry = 0 /\ kjobs = 0 /\ kretry = {}
  /\ RPending \/ KPending
  /\ rretry' = IF RPending THEN 1 ELSE 0
  /\ kjobs' = IF KPending THEN 1 ELSE 0
  /\ UNCHANGED <<r, redits, rwritten, k, kedits, kpend, fr, fk, tmp, claims, rjobs, nedits, fails, lib>>
  /\ UNCHANGED worker
  /\ UNCHANGED keys

Next ==
  \/ SetRating \/ SetRatingOff \/ LibraryWrite \/ SetTag \/ Sweep
  \/ \E w \in Workers : \/ TakeRating(w, FALSE) \/ TakeRating(w, TRUE)
                        \/ TakeKeywords(w) \/ (\E key \in kretry : RetryKeywords(w, key))
                        \/ Load(w) \/ Start(w) \/ Fail(w)
                        \/ Finish(w) \/ Record(w) \/ Check(w)

Spec == Init /\ [][Next]_vars

Fairness ==
  /\ \A w \in Workers :
       /\ WF_vars(TakeRating(w, FALSE)) /\ WF_vars(TakeRating(w, TRUE))
       /\ WF_vars(TakeKeywords(w)) /\ WF_vars(\E key \in kretry : RetryKeywords(w, key))
       /\ WF_vars(Load(w)) /\ WF_vars(Start(w))
       /\ WF_vars(Finish(w)) /\ WF_vars(Record(w)) /\ WF_vars(Check(w))
  /\ WF_vars(Sweep) /\ WF_vars(LibraryWrite)

FairSpec == Spec /\ Fairness

TypeOK ==
  /\ r \in {0, 1} /\ fr \in {0, 1} /\ k \in BOOLEAN /\ fk \in BOOLEAN
  /\ tmp \in Workers \cup {0}
  /\ claims \in [{"r", "k", "file"} -> Workers \cup {0}]

Quiet ==
  /\ nedits = MaxEdits /\ lib /\ Idle /\ rjobs = 0 /\ rretry = 0 /\ kjobs = 0 /\ kretry = {}
  /\ ~RPending /\ ~KPending

\* Once nothing is pending, queued or running, the file holds the rating and
\* the keyword the database has.
FileFollowsDb == Quiet => fr = r /\ fk = k

\* Every pending write lands in the end.
WritesLand == (RPending \/ KPending) ~> ~(RPending \/ KPending)
=============================================================================
