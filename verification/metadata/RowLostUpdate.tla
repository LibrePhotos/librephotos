--------------------------- MODULE RowLostUpdate ---------------------------
(* Read-modify-write of one photo's rows by a rescan, an ML caption job and
   the user's edits, in different processes.

   Scan (file_handlers._process_photo -> _read_metadata ->
         photo_reader.extract_exif_data -> PhotoMetadata.apply_file_values):
     ScanLoad   the Photo row the scan holds (create_new_image / group_files_into_photo)
     ScanSave   after thumbnails + ExifTool, with ScanFix = TRUE (the code):
                photo_location.save_file_position reads the location columns
                again, applies the file's position to them (skipped when
                location_source == "user") and writes with UPDATE ... WHERE the
                position and location_source are the ones read, reading again
                when that matches no row; apply_file_values saves only the
                columns read from the file (update_fields); extract_date_time
                writes the date WHERE its input is unchanged (DateCheck). Each write
                is atomic and none writes a column from the loaded row, so the
                model takes them as one step. ScanFix = FALSE (the mutation, the
                code up to 1.7.0): apply_file_position on the loaded row,
                _apply_file_rating, then photo.save() of the whole row.
   Caption job (processing_jobs.generate_caption_job -> captioning.caption_photo;
   the tag job, generate_tag_job -> semantic.generate_photo_tags -> store_tags,
   takes the same two steps for its own key):
     CapLoad    PhotoCaption.objects.get_or_create(photo=photo)
     CapSave    after the sidecar call: store_generated_caption ->
                set_captions({"im2txt": ...}) (CaptionFix), or up to 1.7.0
                captions_json = <loaded dict> + im2txt; self.save()
   User (edits.set_rating: one UPDATE; edits._move_photos: bulk_update of
   LOCATION_COLUMNS with location_source "user"; edits.set_caption ->
   _apply_caption: get_or_create, then apply_user_caption -> self.save()).

   rating is in Photo.LIFECYCLE_FIELDS: Photo.save() without update_fields
   writes it only when this instance changed it (api/models/photo.py
   _whole_row_fields). LifecycleGuard = FALSE removes that guard (mutation).
   Photo.timestamp (the user's capture date, edits.set_capture_time) and the
   location columns are not lifecycle fields.

   The date: stamp is Photo.timestamp (0: none, the date rules read the
   file), off is exif_timestamp_offset ("dev": an upload's device time,
   "rule": the offset a date rule read, "none": a date typed in) and exif is
   exif_timestamp. set_capture_time stores the typed date with no offset
   (also the same date again). The scan computes the date from the timestamp
   and offset it loaded and writes it, under ScanFix, with
   DateCheck = "timestamp_offset" (the code): UPDATE ... WHERE timestamp =
   <loaded> AND exif_timestamp_offset = <loaded> (only the timestamp when it
   was none); "timestamp" (the first fix, the offset is not checked) and
   "unconditional" are mutations.

   The place: place is the position geolocation_json was looked up for
   (0: none). The geolocation job (photo_location.geolocate_photo) loads the
   position (GeoLoad), asks the geocoder and stores the place (GeoSave); with
   GeoCheck = TRUE (the code) only WHERE exif_gps_lat/lon are still the loaded
   ones, with FALSE (mutation, up to 1.7.0) unconditionally. A move by the
   user or the scan forgets the old place; the user's move stores the new one.

   CaptionFix = TRUE (the code): PhotoCaption.set_captions, under every
   captions_json writer (store_generated_caption, store_tags,
   apply_user_caption), reads the row again (CapMerge, CaptionMerge), sets
   only its own keys in what it read and writes that dict (CapWrite,
   CaptionWrite). CaptionLock = TRUE (the code): the read is a
   select_for_update inside transaction.atomic() (BEGIN IMMEDIATE on SQLite),
   so no other writer reads the row between a writer's read and its write;
   FALSE (mutation): the re-read without the lock. CaptionFix = FALSE
   (mutation, up to 1.7.0): each writer saves the whole dict it loaded. *)
EXTENDS Naturals

CONSTANTS CaptionLock, ScanFix, DateCheck, GeoCheck, CaptionFix, LifecycleGuard, Ratings, Captions, MaxEdits

FileLat == 9
FileDate == 3

VARIABLES place, geoPc, geoSnap, rating, stamp, off, exif, lastStamp, lat, locsrc, ucap, im2txt,
          scanPc, scanSnap, capPc, capSnap, upc, uSnap, uArg,
          lastRating, lastLat, lastCap, edits

vars == <<place, geoPc, geoSnap, rating, stamp, off, exif, lastStamp, lat, locsrc, ucap, im2txt, scanPc, scanSnap, capPc, capSnap,
          upc, uSnap, uArg, lastRating, lastLat, lastCap, edits>>

Row == [rating : Ratings, lat : {0, 1, 2, FileLat}, locsrc : {"file", "user"}]

Init ==
  /\ \E s0 \in {0, 1} :
       /\ stamp = s0
       /\ off = IF s0 = 0 THEN "rule" ELSE "dev"
       /\ exif = IF s0 = 0 THEN FileDate ELSE s0
  /\ lastStamp = 0
  /\ place = 0 /\ geoPc = "idle" /\ geoSnap = 0
  /\ rating = 0 /\ lat = 0 /\ locsrc = "file" /\ ucap = "none" /\ im2txt = "none"
  /\ scanPc = "idle" /\ scanSnap = [rating |-> 0, stamp |-> 0, off |-> "none", lat |-> 0, place |-> 0, locsrc |-> "file"]
  /\ capPc = "idle" /\ capSnap = [ucap |-> "none", im2txt |-> "none"]
  /\ upc = "idle" /\ uSnap = [ucap |-> "none", im2txt |-> "none"] /\ uArg = "none"
  /\ lastRating = 0 /\ lastLat = 0 /\ lastCap = "none" /\ edits = 0

\* ---- rescan of the photo (once)
ScanLoad ==
  /\ scanPc = "idle"
  /\ scanSnap' = [rating |-> rating, stamp |-> stamp, off |-> off, lat |-> lat, place |-> place, locsrc |-> locsrc]
  /\ scanPc' = "loaded"
  /\ UNCHANGED <<place, geoPc, geoSnap, stamp, off, exif, lastStamp, rating, lat, locsrc, ucap, im2txt, capPc, capSnap, upc, uSnap, uArg,
                 lastRating, lastLat, lastCap, edits>>

ScanDate == IF scanSnap.stamp = 0 THEN FileDate ELSE scanSnap.stamp
ScanOff == IF scanSnap.stamp = 0 THEN "rule" ELSE scanSnap.off
DateInputUnchanged ==
  CASE DateCheck = "unconditional" -> TRUE
    [] DateCheck = "timestamp" -> stamp = scanSnap.stamp
    [] DateCheck = "timestamp_offset" ->
         stamp = scanSnap.stamp /\ (scanSnap.stamp = 0 \/ off = scanSnap.off)

ScanSave ==
  /\ scanPc = "loaded"
  /\ IF ScanFix
       THEN \* save_file_position: lat = file WHERE location_source <> 'user'; rating untouched;
            \* extract_date_time: the date columns WHERE the date input is unchanged
            /\ lat' = IF locsrc = "user" THEN lat ELSE FileLat
            /\ place' = IF lat' = lat THEN place ELSE 0
            /\ exif' = IF DateInputUnchanged THEN ScanDate ELSE exif
            /\ off' = IF DateInputUnchanged THEN ScanOff ELSE off
            /\ UNCHANGED <<rating, locsrc, stamp>>
       ELSE \* apply_file_position on the loaded row, then photo.save() (all columns)
            /\ lat' = IF scanSnap.locsrc = "user" THEN scanSnap.lat ELSE FileLat
            /\ locsrc' = IF scanSnap.locsrc = "user" THEN "user" ELSE "file"
            /\ place' = IF lat' = scanSnap.lat THEN scanSnap.place ELSE 0
            /\ rating' = IF LifecycleGuard THEN rating ELSE scanSnap.rating
            \* extract_date_time(photo, True): the date from the loaded
            \* photo.timestamp, then photo.save() writes timestamp back too.
            /\ stamp' = scanSnap.stamp
            /\ exif' = ScanDate
            /\ off' = ScanOff
  /\ scanPc' = "done"
  /\ UNCHANGED <<geoPc, geoSnap, lastStamp, ucap, im2txt, scanSnap, capPc, capSnap, upc, uSnap, uArg,
                 lastRating, lastLat, lastCap, edits>>

\* ---- generate_caption_job (once)
CapLoad ==
  /\ capPc = "idle"
  /\ capSnap' = [ucap |-> ucap, im2txt |-> im2txt]
  /\ capPc' = "loaded"
  /\ UNCHANGED <<place, geoPc, geoSnap, stamp, off, exif, lastStamp, rating, lat, locsrc, ucap, im2txt, scanPc, scanSnap, upc, uSnap, uArg,
                 lastRating, lastLat, lastCap, edits>>

CapSave ==
  /\ capPc = "loaded" /\ ~CaptionFix
  /\ im2txt' = "gen"
  /\ ucap' = capSnap.ucap
  /\ capPc' = "done"
  /\ UNCHANGED <<place, geoPc, geoSnap, stamp, off, exif, lastStamp, rating, lat, locsrc, scanPc, scanSnap, capSnap, upc, uSnap, uArg,
                 lastRating, lastLat, lastCap, edits>>

CapMerge ==
  /\ capPc = "loaded" /\ CaptionFix
  /\ CaptionLock => upc # "merging"
  /\ capSnap' = [ucap |-> ucap, im2txt |-> im2txt]
  /\ capPc' = "merging"
  /\ UNCHANGED <<place, geoPc, geoSnap, stamp, off, exif, lastStamp, rating, lat, locsrc, ucap, im2txt, scanPc, scanSnap, upc, uSnap, uArg,
                 lastRating, lastLat, lastCap, edits>>

CapWrite ==
  /\ capPc = "merging"
  /\ im2txt' = "gen"
  /\ ucap' = capSnap.ucap
  /\ capPc' = "done"
  /\ UNCHANGED <<place, geoPc, geoSnap, stamp, off, exif, lastStamp, rating, lat, locsrc, scanPc, scanSnap, capSnap, upc, uSnap, uArg,
                 lastRating, lastLat, lastCap, edits>>

\* ---- the geolocation job (once)
GeoLoad ==
  /\ geoPc = "idle" /\ lat # 0
  /\ geoSnap' = lat /\ geoPc' = "loaded"
  /\ UNCHANGED <<place, rating, stamp, off, exif, lastStamp, lat, locsrc, ucap, im2txt, scanPc, scanSnap,
                 capPc, capSnap, upc, uSnap, uArg, lastRating, lastLat, lastCap, edits>>

GeoSave ==
  /\ geoPc = "loaded"
  /\ place' = IF ~GeoCheck \/ lat = geoSnap THEN geoSnap ELSE place
  /\ geoPc' = "done"
  /\ UNCHANGED <<geoSnap, rating, stamp, off, exif, lastStamp, lat, locsrc, ucap, im2txt, scanPc, scanSnap,
                 capPc, capSnap, upc, uSnap, uArg, lastRating, lastLat, lastCap, edits>>

\* ---- the user, from any client
SetRating(v) ==
  /\ edits < MaxEdits /\ v # rating
  /\ rating' = v /\ lastRating' = v /\ edits' = edits + 1
  /\ UNCHANGED <<place, geoPc, geoSnap, stamp, off, exif, lastStamp, lat, locsrc, ucap, im2txt, scanPc, scanSnap, capPc, capSnap, upc, uSnap,
                 uArg, lastLat, lastCap>>

SetDate(d) ==
  /\ edits < MaxEdits
  /\ stamp' = d /\ off' = "none" /\ exif' = d /\ lastStamp' = d /\ edits' = edits + 1
  /\ UNCHANGED <<place, geoPc, geoSnap, rating, lat, locsrc, ucap, im2txt, scanPc, scanSnap, capPc, capSnap, upc,
                 uSnap, uArg, lastRating, lastLat, lastCap>>

SetLocation(l) ==
  /\ edits < MaxEdits /\ l # lat
  /\ lat' = l /\ locsrc' = "user" /\ place' = l /\ lastLat' = l /\ edits' = edits + 1
  /\ UNCHANGED <<geoPc, geoSnap, stamp, off, exif, lastStamp, rating, ucap, im2txt, scanPc, scanSnap, capPc, capSnap, upc, uSnap, uArg,
                 lastRating, lastCap>>

CaptionLoad(c) ==
  /\ edits < MaxEdits /\ upc = "idle"
  /\ uSnap' = [ucap |-> ucap, im2txt |-> im2txt] /\ uArg' = c /\ upc' = "loaded"
  /\ edits' = edits + 1
  /\ UNCHANGED <<place, geoPc, geoSnap, stamp, off, exif, lastStamp, rating, lat, locsrc, ucap, im2txt, scanPc, scanSnap, capPc, capSnap,
                 lastRating, lastLat, lastCap>>

CaptionSave ==
  /\ upc = "loaded" /\ ~CaptionFix
  /\ ucap' = uArg
  /\ im2txt' = uSnap.im2txt
  /\ lastCap' = uArg /\ upc' = "idle"
  /\ UNCHANGED <<place, geoPc, geoSnap, stamp, off, exif, lastStamp, rating, lat, locsrc, scanPc, scanSnap, capPc, capSnap, uSnap, uArg,
                 lastRating, lastLat, edits>>

CaptionMerge ==
  /\ upc = "loaded" /\ CaptionFix
  /\ CaptionLock => capPc # "merging"
  /\ uSnap' = [ucap |-> ucap, im2txt |-> im2txt]
  /\ upc' = "merging"
  /\ UNCHANGED <<place, geoPc, geoSnap, stamp, off, exif, lastStamp, rating, lat, locsrc, ucap, im2txt, scanPc, scanSnap, capPc, capSnap, uArg,
                 lastRating, lastLat, lastCap, edits>>

CaptionWrite ==
  /\ upc = "merging"
  /\ ucap' = uArg
  /\ im2txt' = uSnap.im2txt
  /\ lastCap' = uArg /\ upc' = "idle"
  /\ UNCHANGED <<place, geoPc, geoSnap, stamp, off, exif, lastStamp, rating, lat, locsrc, scanPc, scanSnap, capPc, capSnap, uSnap, uArg,
                 lastRating, lastLat, edits>>

Next ==
  \/ ScanLoad \/ ScanSave \/ GeoLoad \/ GeoSave \/ CapLoad \/ CapSave \/ CapMerge \/ CapWrite \/ CaptionSave \/ CaptionMerge \/ CaptionWrite
  \/ \E v \in Ratings : SetRating(v)
  \/ \E l \in {1, 2} : SetLocation(l)
  \/ \E d \in {1, 2} : SetDate(d)
  \/ \E c \in Captions : CaptionLoad(c)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ stamp \in {0, 1, 2} /\ off \in {"none", "dev", "rule"} /\ exif \in {1, 2, FileDate}
  /\ place \in {0, 1, 2, FileLat} /\ geoPc \in {"idle", "loaded", "done"}
  /\ rating \in Ratings /\ lat \in {0, 1, 2, FileLat} /\ locsrc \in {"file", "user"}
  /\ ucap \in Captions \cup {"none"} /\ im2txt \in {"none", "gen"}

Quiet == scanPc # "loaded" /\ capPc \notin {"loaded", "merging"} /\ upc \notin {"loaded", "merging"}

\* The user's last rating stands once nobody is mid-write.
RatingSurvives == Quiet => rating = lastRating
\* The capture date the user typed stands (#2254).
UserDateSurvives ==
  (Quiet /\ lastStamp # 0) => (stamp = lastStamp /\ exif = lastStamp /\ off = "none")
\* A position the user set stays theirs: a rescan neither replaces nor clears it (#2264).
UserLocationSurvives == (Quiet /\ lastLat # 0) => (lat = lastLat /\ locsrc = "user")
\* caption_photo: "the user's own user_caption is never touched".
UserCaptionSurvives == (Quiet /\ lastCap # "none") => ucap = lastCap
\* The place stored for the photo is the place of its position, or none, once no lookup is mid-way.
PlaceMatchesPosition == (scanPc # "loaded" /\ geoPc # "loaded") => place \in {0, lat}
\* The generated caption, once stored, is not wiped by a user caption edit.
GeneratedSurvives == (Quiet /\ capPc = "done") => im2txt = "gen"
=============================================================================
