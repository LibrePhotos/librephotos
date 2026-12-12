------------------------------ MODULE LocalTrash ------------------------------
(* The desktop app's own Trash for photos on this computer: a deleted      *)
(* photo's row gets trashed_at, the file stays; Restore clears it; Empty   *)
(* trash and the 30-day cleaner send the file to the Recycle Bin and drop  *)
(* the row. Promise: a photo the user was told is restored keeps its file  *)
(* (Kept), the cleaner only recycles photos that were in the trash for 30  *)
(* days when it recycles them (AutoOnlyExpired), and the cleaner never     *)
(* deletes a file for good on a drive without a Recycle Bin               *)
(* (NoSilentDelete), and no file the user did not delete goes to the      *)
(* Recycle Bin when another app saved it under a trashed photo's name      *)
(* (NoStranger).                                                           *)
(* Code (apps/desktop/src/edits/localFlags.ts, packages/local-db          *)
(* src/queries/local-flags.ts):                                            *)
(*  Trash    moveToTrash -> trashLocalAssets (trashed_at = now)           *)
(*  Age      thirty days pass                                              *)
(*  Restore  restoreFromTrash -> restoreLocalAssets in the photo's lane   *)
(*           (inPhotoLane); with Lane FALSE outside it                     *)
(*  List     manual: the Trash view's list when Empty trash is confirmed;  *)
(*           auto: emptyExpiredTrash -> expiredLocalTrash, minus the       *)
(*           paths withoutRecycleBin reports (BinCheck)                    *)
(*  Claim    recycle -> trashedLocalAsset in the lane: skip a photo no    *)
(*           longer in the trash (ClaimCheck) or, for the cleaner, trashed *)
(*           again since (AgeCheck: trashedBefore); the claim keeps the    *)
(*           row's size and mtime                                          *)
(*  Recycle  statPaths, then trash_file: to the Recycle Bin, or gone for   *)
(*           good on a drive without one; with IdentityCheck a file whose  *)
(*           size or mtime is not the claim's is skipped                   *)
(*  Replace  another app saves a different file under the photo's name    *)
(*  Rescan   upsertWalkedFiles reads the new size and mtime; with          *)
(*           WalkClears it drops trashed_at when they changed              *)
(*  Drop     removeLocalPaths, the lane is free again                     *)
EXTENDS Naturals

CONSTANTS Files, NoBin, Lane, ClaimCheck, AgeCheck, BinCheck, MaxTrash,
          IdentityCheck, WalkClears, MaxGen

Workers == {"manual", "auto"}
None == "none"

VARIABLES row, old, disk, lane, pc, tgt, keep, trashes, autoFresh, autoDeleted,
          gen, rowGen, trashedGen, claimGen, stranger
vars == <<row, old, disk, lane, pc, tgt, keep, trashes, autoFresh, autoDeleted,
          gen, rowGen, trashedGen, claimGen, stranger>>
ids == <<gen, rowGen, trashedGen, claimGen, stranger>>

TypeOK == /\ row \in [Files -> {"live", "trashed", "gone"}]
          /\ old \in [Files -> BOOLEAN]
          /\ disk \in [Files -> {"present", "bin", "deleted"}]
          /\ lane \in [Files -> Workers \cup {None}]
          /\ pc \in [Workers -> {"idle", "listed", "claimed", "recycled"}]
          /\ tgt \in [Workers -> Files \cup {None}]
          /\ keep \in [Files -> BOOLEAN]
          /\ trashes \in [Files -> 0..MaxTrash]
          /\ autoFresh \in BOOLEAN
          /\ autoDeleted \in BOOLEAN
          /\ gen \in [Files -> 0..MaxGen]
          /\ rowGen \in [Files -> 0..MaxGen]
          /\ trashedGen \in [Files -> 0..MaxGen]
          /\ claimGen \in [Workers -> 0..MaxGen]
          /\ stranger \in BOOLEAN

Init == /\ row = [f \in Files |-> "live"]
        /\ old = [f \in Files |-> FALSE]
        /\ disk = [f \in Files |-> "present"]
        /\ lane = [f \in Files |-> None]
        /\ pc = [w \in Workers |-> "idle"]
        /\ tgt = [w \in Workers |-> None]
        /\ keep = [f \in Files |-> FALSE]
        /\ trashes = [f \in Files |-> 0]
        /\ autoFresh = FALSE
        /\ autoDeleted = FALSE
        /\ gen = [f \in Files |-> 0]
        /\ rowGen = [f \in Files |-> 0]
        /\ trashedGen = [f \in Files |-> 0]
        /\ claimGen = [w \in Workers |-> 0]
        /\ stranger = FALSE

Trash(f) == /\ row[f] = "live" /\ trashes[f] < MaxTrash
            /\ row' = [row EXCEPT ![f] = "trashed"]
            /\ old' = [old EXCEPT ![f] = FALSE]
            /\ keep' = [keep EXCEPT ![f] = FALSE]
            /\ trashes' = [trashes EXCEPT ![f] = @ + 1]
            /\ trashedGen' = [trashedGen EXCEPT ![f] = rowGen[f]]
            /\ UNCHANGED <<disk, lane, pc, tgt, autoFresh, autoDeleted, gen, rowGen, claimGen, stranger>>

Age(f) == /\ row[f] = "trashed" /\ ~old[f]
          /\ old' = [old EXCEPT ![f] = TRUE]
          /\ UNCHANGED <<row, disk, lane, pc, tgt, keep, trashes, autoFresh, autoDeleted>>
          /\ UNCHANGED ids

Restore(f) == /\ row[f] = "trashed"
              /\ Lane => lane[f] = None
              /\ row' = [row EXCEPT ![f] = "live"]
              /\ keep' = [keep EXCEPT ![f] = TRUE]
              /\ UNCHANGED <<old, disk, lane, pc, tgt, trashes, autoFresh, autoDeleted>>
              /\ UNCHANGED ids

Listable(w, f) == /\ row[f] = "trashed"
                  /\ w = "auto" => old[f] /\ (BinCheck => f \notin NoBin)

List(w, f) == /\ pc[w] = "idle" /\ Listable(w, f)
              /\ pc' = [pc EXCEPT ![w] = "listed"]
              /\ tgt' = [tgt EXCEPT ![w] = f]
              /\ UNCHANGED <<row, old, disk, lane, keep, trashes, autoFresh, autoDeleted>>
              /\ UNCHANGED ids

StillWanted(w, f) == /\ ClaimCheck => row[f] = "trashed"
                     /\ (w = "auto" /\ AgeCheck) => old[f]

Claim(w) == LET f == tgt[w] IN
            /\ pc[w] = "listed" /\ lane[f] = None
            /\ IF StillWanted(w, f) /\ row[f] # "gone"
                 THEN /\ pc' = [pc EXCEPT ![w] = "claimed"]
                      /\ lane' = [lane EXCEPT ![f] = w]
                      /\ claimGen' = [claimGen EXCEPT ![w] = rowGen[f]]
                      /\ UNCHANGED tgt
                 ELSE /\ pc' = [pc EXCEPT ![w] = "idle"]
                      /\ tgt' = [tgt EXCEPT ![w] = None]
                      /\ UNCHANGED <<lane, claimGen>>
            /\ UNCHANGED <<row, old, disk, keep, trashes, autoFresh, autoDeleted>>
            /\ UNCHANGED <<gen, rowGen, trashedGen, stranger>>

Recycle(w) == LET f == tgt[w] IN
              /\ pc[w] = "claimed" /\ disk[f] = "present"
              /\ IF IdentityCheck /\ gen[f] # claimGen[w]
                   THEN /\ pc' = [pc EXCEPT ![w] = "idle"]
                        /\ lane' = [lane EXCEPT ![f] = None]
                        /\ tgt' = [tgt EXCEPT ![w] = None]
                        /\ UNCHANGED <<disk, autoFresh, autoDeleted, stranger>>
                   ELSE /\ disk' = [disk EXCEPT ![f] = IF f \in NoBin THEN "deleted" ELSE "bin"]
                        /\ pc' = [pc EXCEPT ![w] = "recycled"]
                        /\ autoFresh' = (autoFresh \/ (w = "auto" /\ ~(row[f] = "trashed" /\ old[f])))
                        /\ autoDeleted' = (autoDeleted \/ (w = "auto" /\ f \in NoBin))
                        /\ stranger' = (stranger \/ gen[f] # trashedGen[f])
                        /\ UNCHANGED <<lane, tgt>>
              /\ UNCHANGED <<row, old, keep, trashes, gen, rowGen, trashedGen, claimGen>>

Drop(w) == LET f == tgt[w] IN
           /\ pc[w] = "recycled"
           /\ row' = [row EXCEPT ![f] = "gone"]
           /\ lane' = [lane EXCEPT ![f] = None]
           /\ pc' = [pc EXCEPT ![w] = "idle"]
           /\ tgt' = [tgt EXCEPT ![w] = None]
           /\ UNCHANGED <<old, disk, keep, trashes, autoFresh, autoDeleted>>
           /\ UNCHANGED ids

Replace(f) == /\ row[f] # "gone" /\ disk[f] = "present" /\ gen[f] < MaxGen
              /\ gen' = [gen EXCEPT ![f] = @ + 1]
              /\ UNCHANGED <<row, old, disk, lane, pc, tgt, keep, trashes, autoFresh, autoDeleted>>
              /\ UNCHANGED <<rowGen, trashedGen, claimGen, stranger>>

Rescan(f) == /\ row[f] # "gone" /\ disk[f] = "present" /\ gen[f] # rowGen[f]
             /\ rowGen' = [rowGen EXCEPT ![f] = gen[f]]
             /\ row' = [row EXCEPT ![f] = IF WalkClears /\ @ = "trashed" THEN "live" ELSE @]
             /\ UNCHANGED <<old, disk, lane, pc, tgt, keep, trashes, autoFresh, autoDeleted>>
             /\ UNCHANGED <<gen, trashedGen, claimGen, stranger>>

Next == \/ \E f \in Files : Trash(f) \/ Age(f) \/ Restore(f) \/ Replace(f) \/ Rescan(f)
        \/ \E w \in Workers, f \in Files : List(w, f)
        \/ \E w \in Workers : Claim(w) \/ Recycle(w) \/ Drop(w)

Spec == Init /\ [][Next]_vars

Kept == \A f \in Files : keep[f] => disk[f] = "present"
AutoOnlyExpired == ~autoFresh
NoSilentDelete == ~autoDeleted
NoStranger == ~stranger
=============================================================================
