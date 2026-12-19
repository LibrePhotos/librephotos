---------------------------- MODULE RotateWrite ----------------------------
(* One JPEG with EXIF and an XMP packet that carries tiff:Orientation.
   Rotate: App.tsx rotate -> rotate_file (ops.rs) -> jpegmeta::set_file_orientation.
     Without OneWrite (the code up to #3225): read the head, write 2 EXIF bytes in place,
     then patch the XMP digit in place at the offset read before.
     With OneWrite: EXIF and XMP are patched in a copy of the file that
     filelock::replace_file renames over it in one step, only if the file still has the
     size and mtime that were read (otherwise the rotation is refused).
     Rotations are chained in JS (the photo's lane, turnPicture), so one at a time.
   Save: savePhotoEdit -> write_metadata Target::File -> xmp::files::write_jpeg: read the
     whole file, rebuild the XMP segment, replace_file.
   Lock: both hold filelock::lock_all on the file from the read to the last write.
   Promise: when nothing is running, the file has every rotation, EXIF and XMP agree,
   and the XMP packet is intact.                                               *)
EXTENDS Naturals

CONSTANTS MaxRot, MaxSave, Lock, Crashes, OneWrite

VARIABLES file, rot, rotSeen, save, saveSnap, rotations, saves, lock, crashed

vars == <<file, rot, rotSeen, save, saveSnap, rotations, saves, lock, crashed>>

Init ==
  /\ file = [exif |-> 0, xmpo |-> 0, xmp |-> "ok", layout |-> 0]
  /\ rot = "idle" /\ rotSeen = [exif |-> 0, layout |-> 0]
  /\ save = "idle" /\ saveSnap = file
  /\ rotations = 0 /\ saves = 0 /\ lock = "free" /\ crashed = FALSE

Turn(o) == (o + 1) % 4

RotRead ==
  /\ rot = "idle" /\ rotations < MaxRot
  /\ (Lock => lock = "free")
  /\ lock' = IF Lock THEN "rot" ELSE lock
  /\ rotSeen' = [exif |-> file.exif, layout |-> file.layout]
  /\ rot' = IF OneWrite THEN "replace" ELSE "exif"
  /\ rotations' = rotations + 1
  /\ UNCHANGED <<file, save, saveSnap, saves, crashed>>

\* replace_file: the stamp check refuses a file that changed since the read.
RotReplace ==
  /\ rot = "replace"
  /\ IF file.layout = rotSeen.layout
       THEN /\ file' = [file EXCEPT !.exif = Turn(rotSeen.exif), !.xmpo = Turn(rotSeen.exif)]
            /\ UNCHANGED rotations
       ELSE /\ rotations' = rotations - 1
            /\ UNCHANGED file
  /\ rot' = "idle"
  /\ lock' = IF Lock THEN "free" ELSE lock
  /\ UNCHANGED <<rotSeen, save, saveSnap, saves, crashed>>

\* The EXIF APP1 comes first and write_jpeg never moves it, so this write lands right.
RotExif ==
  /\ rot = "exif"
  /\ file' = [file EXCEPT !.exif = Turn(rotSeen.exif)]
  /\ rot' = "xmp"
  /\ UNCHANGED <<rotSeen, save, saveSnap, rotations, saves, lock, crashed>>

\* The XMP digit is written at an offset into the packet that was read in RotRead.
RotXmp ==
  /\ rot = "xmp"
  /\ file' = IF file.layout = rotSeen.layout
               THEN [file EXCEPT !.xmpo = Turn(rotSeen.exif)]
               ELSE [file EXCEPT !.xmp = "corrupt"]
  /\ rot' = "idle"
  /\ lock' = IF Lock THEN "free" ELSE lock
  /\ UNCHANGED <<rotSeen, save, saveSnap, rotations, saves, crashed>>

SaveRead ==
  /\ save = "idle" /\ saves < MaxSave
  /\ (Lock => lock = "free")
  /\ lock' = IF Lock THEN "save" ELSE lock
  /\ saveSnap' = file
  /\ save' = "rename"
  /\ saves' = saves + 1
  /\ UNCHANGED <<file, rot, rotSeen, rotations, crashed>>

\* update_packet keeps tiff:Orientation but the packet changes length, so its layout changes.
SaveRename ==
  /\ save = "rename"
  /\ file' = [saveSnap EXCEPT !.layout = (saveSnap.layout + 1) % 3]
  /\ save' = "idle"
  /\ lock' = IF Lock THEN "free" ELSE lock
  /\ UNCHANGED <<rot, rotSeen, saveSnap, rotations, saves, crashed>>

\* The app is killed: in-place writes already done stay, a pending rename never happens.
Crash ==
  /\ Crashes /\ ~crashed /\ (rot # "idle" \/ save # "idle")
  /\ rot' = "idle" /\ save' = "idle" /\ lock' = "free" /\ crashed' = TRUE
  /\ rotations' = IF rot \in {"exif", "replace"} THEN rotations - 1 ELSE rotations
  /\ saves' = saves
  /\ UNCHANGED <<file, rotSeen, saveSnap>>

Next == RotRead \/ RotReplace \/ RotExif \/ RotXmp \/ SaveRead \/ SaveRename \/ Crash

Spec == Init /\ [][Next]_vars

TypeOK == file.exif \in 0..3 /\ file.xmpo \in 0..3 /\ file.xmp \in {"ok", "corrupt"}

Quiet == rot = "idle" /\ save = "idle"

KeepsEveryRotation == Quiet => file.exif = rotations % 4
ExifXmpAgree == Quiet => file.exif = file.xmpo
XmpIntact == file.xmp = "ok"
=============================================================================
