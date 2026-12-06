---------------------------- MODULE RekeyHolders ----------------------------
(* Which photos a changed file belongs to, whether they follow it, and what
   it costs them.  One file at one path.  Photos in Start hold it at first:
   "A" was indexed from it; "C" had another main file, which is gone, so that
   this file stands in for it (photos/files.py stand_in_for_main_file) while
   its thumbnails and its perceptual hash still come from the one that is
   gone.  "D" has another main file, which is there and which its thumbnails
   come from, and was named after this one (a RAW next to its JPEG).  "B" is
   the photo of a second user who scans the same folder.  Other
   programs replace the picture or only rewrite the metadata; a scan finds
   the changed bytes and re-keys the File row (file_handlers.py
   rekey_replaced_file).

   pic and meta are what is in the file; row is the content the File row was
   hashed from, <<pic, meta>>.  A photo's keyed is the content its
   image_hash was taken from, shows the picture of its thumbnails, src the
   file they were rendered from (Thumbnail.rendered_from): "file", "other", or
   "unknown" for thumbnails of a release before 1.8.0.

   Replace, WriteMetadata   another program changes the file.
   Attach, RenderB   group_files_into_photo for B, then its thumbnails.
   Look          rekey_replaced_file: the file's hash differs from the row;
                 _picture_verdict compares the file with a photo shown from
                 it, the scanning user's first, and answers "uncomparable"
                 when there is none.
   Commit        _rekey: with LookUnderLock the photos are looked up again
                 with their rows and the File row locked (_lock_holders); else
                 (before 1.8.0) the set of Look is used.
                 A photo shown from the file takes the verdict: on a new
                 picture its image_hash, faces, things, text and edit go.  One
                 that has it as main file and is shown from nothing else is
                 rendered again whatever the verdict, which came from another
                 photo, and keeps all of them (_shown_from_nothing_else).
   ShownFrom(p)  Source = "rendered" (the code): rendered_from names the file,
                 or it is unknown, the photo is keyed on the file and has it
                 as main file.  "named": without the last condition.
                 "key": the code before 1.8.0.  "main": an earlier version of
                 the fix, every photo with the file as main file.

   lost: a photo lost its faces and the rest although the picture in the file
   had not changed. *)
EXTENDS Naturals, FiniteSets

CONSTANTS LookUnderLock, Source, Start, Second, Written, Known, MaxPic, MaxMeta

Photos == {"A", "B", "C", "D"}
Main == {"A", "B", "C"}
NONE == 9
Gone == <<8, 8>>

VARIABLES pic, meta, row, attached, keyed, shows, src, bRendered, pc, seen,
          verdict, read, lost

vars == <<pic, meta, row, attached, keyed, shows, src, bRendered, pc, seen,
          verdict, read, lost>>

Contents == ((0..MaxPic) \X (0..MaxMeta)) \cup {Gone}

TypeOK ==
  /\ <<pic, meta>> \in Contents /\ row \in Contents
  /\ attached \subseteq Photos /\ seen \subseteq Photos
  /\ keyed \in [Photos -> Contents]
  /\ shows \in [Photos -> 0..MaxPic \cup {8, NONE}]
  /\ src \in [Photos -> {"file", "other", "unknown"}]
  /\ pc \in {"idle", "looked"}
  /\ verdict \in {"none", "same", "new", "uncomparable"}
  /\ lost \in BOOLEAN

Init ==
  /\ pic = 0 /\ meta = Written /\ row = <<0, Written>>
  /\ attached = Start
  /\ keyed = [p \in Photos |-> IF p = "C" THEN Gone ELSE <<0, 0>>]
  /\ shows = [p \in Photos |-> IF p = "A" THEN 0 ELSE IF p = "B" THEN NONE ELSE 8]
  /\ src = [p \in Photos |-> IF ~Known THEN "unknown"
                             ELSE IF p \in {"C", "D"} THEN "other"
                             ELSE "file"]
  /\ bRendered = FALSE
  /\ pc = "idle" /\ seen = {} /\ verdict = "none" /\ read = <<0, 0>>
  /\ lost = FALSE

Replace ==
  /\ pic < MaxPic
  /\ pic' = pic + 1
  /\ UNCHANGED <<meta, row, attached, keyed, shows, src, bRendered, pc, seen,
                 verdict, read, lost>>

WriteMetadata ==
  /\ meta < MaxMeta
  /\ meta' = meta + 1
  /\ UNCHANGED <<pic, row, attached, keyed, shows, src, bRendered, pc, seen,
                 verdict, read, lost>>

Attach ==
  /\ Second /\ "B" \notin attached
  /\ attached' = attached \cup {"B"}
  /\ keyed' = [keyed EXCEPT !["B"] = row]
  /\ UNCHANGED <<pic, meta, row, shows, src, bRendered, pc, seen, verdict,
                 read, lost>>

RenderB ==
  /\ "B" \in attached /\ ~bRendered
  /\ shows' = [shows EXCEPT !["B"] = pic]
  /\ src' = [src EXCEPT !["B"] = "file"]
  /\ bRendered' = TRUE
  /\ UNCHANGED <<pic, meta, row, attached, keyed, pc, seen, verdict, read, lost>>

ShownFrom(p) ==
  /\ p \in attached
  /\ CASE Source = "key" -> keyed[p] = row
       [] Source = "main" -> TRUE
       [] Source = "rendered" ->
            src[p] = "file" \/ (src[p] = "unknown" /\ keyed[p] = row /\ p \in Main)
       [] Source = "named" ->
            src[p] = "file" \/ (src[p] = "unknown" /\ keyed[p] = row)

Compared == {p \in attached : ShownFrom(p) /\ shows[p] # NONE}

Look ==
  /\ pc = "idle" /\ row # <<pic, meta>>
  /\ pc' = "looked"
  /\ seen' = attached
  /\ read' = <<pic, meta>>
  /\ IF Compared = {}
     THEN verdict' = "uncomparable"
     ELSE LET p == IF Start \cap Compared # {}
                   THEN CHOOSE q \in Start \cap Compared : TRUE
                   ELSE CHOOSE q \in Compared : TRUE
          IN verdict' = IF shows[p] = pic THEN "same" ELSE "new"
  /\ UNCHANGED <<pic, meta, row, attached, keyed, shows, src, bRendered, lost>>

Commit ==
  /\ pc = "looked"
  /\ pc' = "idle"
  /\ LET holders == IF LookUnderLock THEN attached ELSE seen
         shown == {p \in holders : ShownFrom(p)}
         others == IF Source = "rendered" THEN (holders \cap Main) \ shown ELSE {}
         new == IF verdict = "new" THEN shown ELSE {}
         drawn == others \cup (IF verdict = "same" THEN {} ELSE shown)
     IN /\ keyed' = [p \in Photos |-> IF p \in new THEN read ELSE keyed[p]]
        /\ shows' = [p \in Photos |-> IF p \in drawn THEN pic ELSE shows[p]]
        /\ src' = [p \in Photos |-> IF p \in shown \cup drawn THEN "file"
                                    ELSE src[p]]
        /\ lost' = (lost \/ (new # {} /\ read[1] = row[1]))
  /\ row' = read
  /\ seen' = {} /\ verdict' = "none"
  /\ UNCHANGED <<pic, meta, attached, bRendered, read>>

Quiet == /\ pc = "idle" /\ row = <<pic, meta>>
         /\ ("B" \in attached => bRendered)

Next == Replace \/ WriteMetadata \/ Attach \/ RenderB \/ Look \/ Commit
        \/ (Quiet /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars /\ WF_vars(RenderB) /\ WF_vars(Look) /\ WF_vars(Commit)

ShowsThePicture == (Quiet /\ pic > 0) => \A p \in attached \cap Main : shows[p] = pic
NamedAfterThePicture == Quiet => \A p \in attached : keyed[p][1] = pic
NothingLostToMetadata == ~lost
EveryPhotoFollows == <>[](pic > 0 => \A p \in attached \cap Main : shows[p] = pic)
=============================================================================
