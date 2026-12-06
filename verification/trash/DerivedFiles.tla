---------------------------- MODULE DerivedFiles ----------------------------
(* The files made from a photo after its row is gone, while the same file is
   added to the library again and while the server runs against another
   database.  Kinds of files:
     "thumb"  thumbnails, share copies, the cached transcode: named after
              Photo.image_hash, made again when a photo needs them.
     "edit"   the rendition and preview of an edit, named after the hash too;
              a rendition marked ready is never made again by itself.
     "crop"   a face crop, under a name of its own; never made again.
   The photo added again uses the same names, and its own files replace or
   keep the old ones.

   db      the database the server runs on: "right", or "other": an empty or
           older one, or one still being restored, on the same media folder.
           The rows of the right database stay as they were meanwhile.
   old     the photo whose row goes; new the one added again: "inserted" with
           its row, "ready" with its files.
   records the kinds whose removal is recorded: models/derived_file_removal.py
           rows, part of the right database.
   own[k]  the file of kind k on disk was made for (or kept by) the new photo.

   Delete       the row goes: photos/retention.py, albums/auto_albums.py
                delete_missing_photos, or a re-key to a new picture.  With
                Record the removals are recorded in the same transaction
                (photos/file_removal.py remove_files_named_after, remove_file).
   Settle(k)    settle_removal after the commit.  In one step for "edit"
                (_remove_unless_edited holds the PhotoEdit and Photo rows) and
                for "crop" (only the very file that was recorded, by size and
                time, and not one a row names); for "thumb" a check, the
                unlink and a second look (SettleThumb, UnlinkThumb, Again):
                with AskAgain a photo that took the name gets a render
                request, also when a replay finds it without thumbnails
                (killed between the unlink and the second look).
   Kill         the process dies before it settled.
   Replay       replay_file_removals, every 10 minutes: settles the recorded
                removals of the database the server runs on.
   AbsenceSweep mutation (the sweep of an earlier version of this fix): every
                file the current database does not know is deleted.
   Insert, Make the file is added again; its thumbnails are kept or rendered,
                its edit and crops are made new.
   Repair       render.repair_thumbnails. *)
EXTENDS Naturals

CONSTANTS Record, AskAgain, ByAbsence, CanKill, AddAgain, OtherDb

Kinds == {"thumb", "edit", "crop"}

VARIABLES db, old, new, disk, own, records, live, unlinking, again, repair,
          killed, switches

vars == <<db, old, new, disk, own, records, live, unlinking, again, repair,
          killed, switches>>

TypeOK ==
  /\ db \in {"right", "other"}
  /\ old \in {"live", "gone"}
  /\ new \in {"none", "inserted", "ready"}
  /\ disk \subseteq Kinds /\ own \subseteq Kinds
  /\ records \subseteq Kinds /\ live \subseteq Kinds
  /\ unlinking \in BOOLEAN /\ again \in BOOLEAN
  /\ repair \in BOOLEAN /\ killed \in BOOLEAN
  /\ switches \in 0..2

Init ==
  /\ db = "right" /\ old = "live" /\ new = "none"
  /\ disk = Kinds /\ own = {}
  /\ records = {} /\ live = {}
  /\ unlinking = FALSE /\ again = FALSE /\ repair = FALSE /\ killed = FALSE
  /\ switches = 0

Delete ==
  /\ db = "right" /\ old = "live"
  /\ old' = "gone"
  /\ records' = IF Record THEN Kinds ELSE {}
  /\ live' = Kinds
  /\ UNCHANGED <<db, new, disk, own, unlinking, again, repair, killed, switches>>

Used(k) == IF k = "thumb" THEN new # "none" ELSE k \in own

Remove(k) == disk' = IF Used(k) THEN disk ELSE disk \ {k}

SettleOne(k) ==
  /\ k \in live /\ k # "thumb"
  /\ Remove(k)
  /\ live' = live \ {k} /\ records' = records \ {k}
  /\ UNCHANGED <<db, old, new, own, unlinking, again, repair, killed, switches>>

SettleThumb ==
  /\ "thumb" \in live /\ ~unlinking /\ ~again
  /\ IF Used("thumb")
     THEN /\ live' = live \ {"thumb"} /\ records' = records \ {"thumb"}
          /\ repair' = (repair \/ (AskAgain /\ "thumb" \notin disk))
          /\ UNCHANGED unlinking
     ELSE unlinking' = TRUE /\ UNCHANGED <<live, records, repair>>
  /\ UNCHANGED <<db, old, new, disk, own, again, killed, switches>>

UnlinkThumb ==
  /\ unlinking
  /\ unlinking' = FALSE
  /\ disk' = disk \ {"thumb"}
  /\ again' = TRUE
  /\ UNCHANGED <<db, old, new, own, records, live, repair, killed, switches>>

Again ==
  /\ again
  /\ again' = FALSE
  /\ repair' = (repair \/ (AskAgain /\ new # "none"))
  /\ live' = live \ {"thumb"} /\ records' = records \ {"thumb"}
  /\ UNCHANGED <<db, old, new, disk, own, unlinking, killed, switches>>

Kill ==
  /\ CanKill /\ ~killed /\ live # {}
  /\ killed' = TRUE
  /\ live' = {} /\ unlinking' = FALSE /\ again' = FALSE
  /\ UNCHANGED <<db, old, new, disk, own, records, repair, switches>>

Replay ==
  /\ db = "right" /\ live = {} /\ records # {}
  /\ live' = records
  /\ UNCHANGED <<db, old, new, disk, own, records, unlinking, again, repair,
                 killed, switches>>

Known(k) == db = "right" /\ (old = "live" \/ new # "none")

AbsenceSweep ==
  /\ ByAbsence
  /\ \E k \in disk : /\ ~Known(k)
                     /\ disk' = disk \ {k}
                     /\ repair' = (repair \/ (k = "thumb" /\ db = "right"
                                              /\ new # "none"))
  /\ UNCHANGED <<db, old, new, own, records, live, unlinking, again, killed,
                 switches>>

Insert ==
  /\ AddAgain /\ db = "right" /\ old = "gone" /\ new = "none"
  /\ new' = "inserted"
  /\ UNCHANGED <<db, old, disk, own, records, live, unlinking, again, repair,
                 killed, switches>>

Make ==
  /\ db = "right" /\ new = "inserted"
  /\ new' = "ready"
  /\ disk' = Kinds /\ own' = Kinds
  /\ UNCHANGED <<db, old, records, live, unlinking, again, repair, killed,
                 switches>>

Repair ==
  /\ db = "right" /\ repair
  /\ repair' = FALSE
  /\ disk' = disk \cup {"thumb"}
  /\ UNCHANGED <<db, old, new, own, records, live, unlinking, again, killed,
                 switches>>

SwitchDb ==
  /\ OtherDb /\ switches < 2
  /\ live = {}
  /\ db' = IF db = "right" THEN "other" ELSE "right"
  /\ switches' = switches + 1
  /\ UNCHANGED <<old, new, disk, own, records, live, unlinking, again, repair,
                 killed>>

Settling == (\E k \in Kinds : SettleOne(k)) \/ SettleThumb \/ UnlinkThumb \/ Again

Quiet == live = {} /\ records = {} /\ ~repair /\ new # "inserted"

Next == Delete \/ Settling \/ Kill \/ Replay \/ AbsenceSweep \/ Insert \/ Make
        \/ Repair \/ SwitchDb \/ (Quiet /\ UNCHANGED vars)

Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Settling) /\ WF_vars(Replay) /\ WF_vars(Make)
        /\ WF_vars(Repair) /\ WF_vars(db = "other" /\ SwitchDb)

FilesInUseKept ==
  /\ old = "live" => disk = Kinds
  /\ new = "ready" => {"edit", "crop"} \subseteq disk
  /\ (new = "ready" /\ Quiet) => "thumb" \in disk
NothingLeftBehind == (old = "gone") ~> (disk = {} \/ new # "none")
=============================================================================
