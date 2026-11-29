--------------------------- MODULE RowLostUpdate ---------------------------
(* Read-modify-write of one photo's rows by a rescan, an ML caption job and
   the user's edits, in different processes.

   Scan (file_handlers._process_photo -> _read_metadata ->
         photo_reader.extract_exif_data -> PhotoMetadata.apply_file_values):
     ScanLoad   the Photo row the scan holds (create_new_image / group_files_into_photo)
     ScanSave   after thumbnails + ExifTool, with ScanFix = TRUE (the code):
                photo_location.save_file_position reads the location columns
                again under select_for_update in transaction.atomic() and applies
                the file's position to them (skipped when location_source ==
                "user"); apply_file_values saves only the columns read from the
                file (update_fields); extract_date_time writes the date with
                UPDATE ... WHERE timestamp = <the timestamp it used>. Each write
                is atomic and none writes a column from the loaded row, so the
                model takes them as one step. ScanFix = FALSE (the mutation, the
                code up to 1.7.0): apply_file_position on the loaded row,
                _apply_file_rating, then photo.save() of the whole row.
   Caption job (processing_jobs.generate_caption_job -> captioning.caption_photo):
     CapLoad    PhotoCaption.objects.get_or_create(photo=photo)
     CapSave    after the sidecar call: store_generated_caption ->
                captions_json = <loaded dict> + im2txt; self.save()
   User (edits.set_rating: one UPDATE; edits._move_photos: bulk_update of
   LOCATION_COLUMNS with location_source "user"; edits.set_caption ->
   _apply_caption: get_or_create, then apply_user_caption -> self.save()).

   rating is in Photo.LIFECYCLE_FIELDS: Photo.save() without update_fields
   writes it only when this instance changed it (api/models/photo.py
   _whole_row_fields). LifecycleGuard = FALSE removes that guard (mutation).
   Photo.timestamp (the user's capture date, edits.set_capture_time) and the
   location columns are not lifecycle fields.

   CaptionFix = TRUE: each captions_json writer merges its key in one
   statement (the proposed fix of #3; FALSE is the code). *)
EXTENDS Naturals

CONSTANTS ScanFix, CaptionFix, LifecycleGuard, Ratings, Captions, MaxEdits

FileLat == 9

VARIABLES rating, stamp, lastStamp, lat, locsrc, ucap, im2txt,
          scanPc, scanSnap, capPc, capSnap, upc, uSnap, uArg,
          lastRating, lastLat, lastCap, edits

vars == <<rating, stamp, lastStamp, lat, locsrc, ucap, im2txt, scanPc, scanSnap, capPc, capSnap,
          upc, uSnap, uArg, lastRating, lastLat, lastCap, edits>>

Row == [rating : Ratings, lat : {0, 1, 2, FileLat}, locsrc : {"file", "user"}]

Init ==
  /\ stamp = 0 /\ lastStamp = 0
  /\ rating = 0 /\ lat = 0 /\ locsrc = "file" /\ ucap = "none" /\ im2txt = "none"
  /\ scanPc = "idle" /\ scanSnap = [rating |-> 0, stamp |-> 0, lat |-> 0, locsrc |-> "file"]
  /\ capPc = "idle" /\ capSnap = [ucap |-> "none", im2txt |-> "none"]
  /\ upc = "idle" /\ uSnap = [ucap |-> "none", im2txt |-> "none"] /\ uArg = "none"
  /\ lastRating = 0 /\ lastLat = 0 /\ lastCap = "none" /\ edits = 0

\* ---- rescan of the photo (once)
ScanLoad ==
  /\ scanPc = "idle"
  /\ scanSnap' = [rating |-> rating, stamp |-> stamp, lat |-> lat, locsrc |-> locsrc]
  /\ scanPc' = "loaded"
  /\ UNCHANGED <<stamp, lastStamp, rating, lat, locsrc, ucap, im2txt, capPc, capSnap, upc, uSnap, uArg,
                 lastRating, lastLat, lastCap, edits>>

ScanSave ==
  /\ scanPc = "loaded"
  /\ IF ScanFix
       THEN \* UPDATE ... SET lat = file WHERE location_source <> 'user'; rating untouched
            /\ lat' = IF locsrc = "user" THEN lat ELSE FileLat
            /\ UNCHANGED <<rating, locsrc, stamp>>
       ELSE \* apply_file_position on the loaded row, then photo.save() (all columns)
            /\ lat' = IF scanSnap.locsrc = "user" THEN scanSnap.lat ELSE FileLat
            /\ locsrc' = IF scanSnap.locsrc = "user" THEN "user" ELSE "file"
            /\ rating' = IF LifecycleGuard THEN rating ELSE scanSnap.rating
            \* extract_date_time(photo, True): exif_timestamp from the loaded
            \* photo.timestamp, then photo.save() writes timestamp back too.
            /\ stamp' = scanSnap.stamp
  /\ scanPc' = "done"
  /\ UNCHANGED <<lastStamp, ucap, im2txt, scanSnap, capPc, capSnap, upc, uSnap, uArg,
                 lastRating, lastLat, lastCap, edits>>

\* ---- generate_caption_job (once)
CapLoad ==
  /\ capPc = "idle"
  /\ capSnap' = [ucap |-> ucap, im2txt |-> im2txt]
  /\ capPc' = "loaded"
  /\ UNCHANGED <<stamp, lastStamp, rating, lat, locsrc, ucap, im2txt, scanPc, scanSnap, upc, uSnap, uArg,
                 lastRating, lastLat, lastCap, edits>>

CapSave ==
  /\ capPc = "loaded"
  /\ im2txt' = "gen"
  /\ ucap' = IF CaptionFix THEN ucap ELSE capSnap.ucap
  /\ capPc' = "done"
  /\ UNCHANGED <<stamp, lastStamp, rating, lat, locsrc, scanPc, scanSnap, capSnap, upc, uSnap, uArg,
                 lastRating, lastLat, lastCap, edits>>

\* ---- the user, from any client
SetRating(v) ==
  /\ edits < MaxEdits /\ v # rating
  /\ rating' = v /\ lastRating' = v /\ edits' = edits + 1
  /\ UNCHANGED <<stamp, lastStamp, lat, locsrc, ucap, im2txt, scanPc, scanSnap, capPc, capSnap, upc, uSnap,
                 uArg, lastLat, lastCap>>

SetDate(d) ==
  /\ edits < MaxEdits /\ d # stamp
  /\ stamp' = d /\ lastStamp' = d /\ edits' = edits + 1
  /\ UNCHANGED <<rating, lat, locsrc, ucap, im2txt, scanPc, scanSnap, capPc, capSnap, upc,
                 uSnap, uArg, lastRating, lastLat, lastCap>>

SetLocation(l) ==
  /\ edits < MaxEdits /\ l # lat
  /\ lat' = l /\ locsrc' = "user" /\ lastLat' = l /\ edits' = edits + 1
  /\ UNCHANGED <<stamp, lastStamp, rating, ucap, im2txt, scanPc, scanSnap, capPc, capSnap, upc, uSnap, uArg,
                 lastRating, lastCap>>

CaptionLoad(c) ==
  /\ edits < MaxEdits /\ upc = "idle"
  /\ uSnap' = [ucap |-> ucap, im2txt |-> im2txt] /\ uArg' = c /\ upc' = "loaded"
  /\ edits' = edits + 1
  /\ UNCHANGED <<stamp, lastStamp, rating, lat, locsrc, ucap, im2txt, scanPc, scanSnap, capPc, capSnap,
                 lastRating, lastLat, lastCap>>

CaptionSave ==
  /\ upc = "loaded"
  /\ ucap' = uArg
  /\ im2txt' = IF CaptionFix THEN im2txt ELSE uSnap.im2txt
  /\ lastCap' = uArg /\ upc' = "idle"
  /\ UNCHANGED <<stamp, lastStamp, rating, lat, locsrc, scanPc, scanSnap, capPc, capSnap, uSnap, uArg,
                 lastRating, lastLat, edits>>

Next ==
  \/ ScanLoad \/ ScanSave \/ CapLoad \/ CapSave \/ CaptionSave
  \/ \E v \in Ratings : SetRating(v)
  \/ \E l \in {1, 2} : SetLocation(l)
  \/ \E d \in {1, 2} : SetDate(d)
  \/ \E c \in Captions : CaptionLoad(c)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ stamp \in {0, 1, 2}
  /\ rating \in Ratings /\ lat \in {0, 1, 2, FileLat} /\ locsrc \in {"file", "user"}
  /\ ucap \in Captions \cup {"none"} /\ im2txt \in {"none", "gen"}

Quiet == scanPc # "loaded" /\ capPc # "loaded" /\ upc # "loaded"

\* The user's last rating stands once nobody is mid-write.
RatingSurvives == Quiet => rating = lastRating
\* The capture date the user typed stands (#2254).
UserDateSurvives == Quiet => stamp = lastStamp
\* A position the user set stays theirs: a rescan neither replaces nor clears it (#2264).
UserLocationSurvives == (Quiet /\ lastLat # 0) => (lat = lastLat /\ locsrc = "user")
\* caption_photo: "the user's own user_caption is never touched".
UserCaptionSurvives == (Quiet /\ lastCap # "none") => ucap = lastCap
\* The generated caption, once stored, is not wiped by a user caption edit.
GeneratedSurvives == (Quiet /\ capPc = "done") => im2txt = "gen"
=============================================================================
