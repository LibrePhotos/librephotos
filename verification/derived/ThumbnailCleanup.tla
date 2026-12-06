-------------------------- MODULE ThumbnailCleanup --------------------------
(***************************************************************************)
(* Two upgrade jobs over the thumbnails of the whole library, while a      *)
(* rotation or an edit publishes a new picture of one photo:               *)
(* strip_thumbnail_metadata (thumbnails/metadata.py) writes a copy of the  *)
(* file without its metadata over it, and make_thumbhashes                 *)
(* (thumbnails/placeholders.py) stores the blurred placeholder it sampled  *)
(* from the file.                                                          *)
(*                                                                         *)
(* Lock, Replace, Commit  publish_thumbnails: the photo's row is locked,   *)
(*             the file replaced, its placeholder stored, the lock free.   *)
(* Read        the strip job reads the file and writes its clean copy.     *)
(* Look        it locks the photo's row (Locked) and compares the file     *)
(*             with the one it read (Compared).                            *)
(* PutBack     it moves the copy over the file if they were the same.      *)
(* Sample, Store  the placeholder job samples the file and stores what it  *)
(*             found; with OnlyMissing only while the photo has none.      *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS MaxPublished, Locked, Compared, OnlyMissing

VARIABLES published, file, hash, lock, strip, copy, sample

vars == <<published, file, hash, lock, strip, copy, sample>>

None == MaxPublished + 1

Init ==
  /\ published = 0 /\ file = 0 /\ hash = None
  /\ lock = "free" /\ strip = "idle" /\ copy = None /\ sample = None

Lock ==
  /\ lock = "free" /\ published < MaxPublished
  /\ lock' = "publish" /\ published' = published + 1
  /\ UNCHANGED <<file, hash, strip, copy, sample>>

Replace ==
  /\ lock = "publish" /\ file # published
  /\ file' = published /\ hash' = published
  /\ UNCHANGED <<published, lock, strip, copy, sample>>

Commit ==
  /\ lock = "publish" /\ hash = published
  /\ lock' = "free"
  /\ UNCHANGED <<published, file, hash, strip, copy, sample>>

Read ==
  /\ strip = "idle" /\ strip' = "read" /\ copy' = file
  /\ UNCHANGED <<published, file, hash, lock, sample>>

Look ==
  /\ strip = "read" /\ (Locked => lock = "free")
  /\ lock' = IF Locked THEN "strip" ELSE lock
  /\ strip' = IF Compared /\ file # copy THEN "done" ELSE "same"
  /\ UNCHANGED <<published, file, hash, copy, sample>>

PutBack ==
  /\ strip \in {"same", "done"} /\ (strip = "done" => lock = "strip")
  /\ file' = IF strip = "same" THEN copy ELSE file
  /\ lock' = IF lock = "strip" THEN "free" ELSE lock
  /\ strip' = "over"
  /\ UNCHANGED <<published, hash, copy, sample>>

Sample ==
  /\ hash = None /\ sample = None /\ sample' = file
  /\ UNCHANGED <<published, file, hash, lock, strip, copy>>

Store ==
  /\ sample # None /\ lock = "free"
  /\ hash' = IF OnlyMissing /\ hash # None THEN hash ELSE sample
  /\ sample' = None
  /\ UNCHANGED <<published, file, lock, strip, copy>>

Next == Lock \/ Replace \/ Commit \/ Read \/ Look \/ PutBack \/ Sample \/ Store

Spec == Init /\ [][Next]_vars

TypeOK == file \in 0..MaxPublished /\ hash \in 0..None /\ lock \in {"free", "publish", "strip"}

NewestPictureStays == lock # "publish" => file = published

PlaceholderIsThePictures == lock # "publish" /\ hash # None => hash = published
=============================================================================
