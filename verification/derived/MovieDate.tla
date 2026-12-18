----------------------------- MODULE MovieDate ------------------------------
(* The date of an exported movie (api/movies/exports.py, api/movies/
   ffmpeg_args.py, api/metadata/photo_datetime.py).

   Import       exports._import: one transaction creates the photo row
                (create_new_image) and, with DateInImport, dates it from the
                file (_date -> extract_date_time) before it commits; the
                import task is queued in it.
   ImportTask   import_uploaded_photo: process_uploaded_photo reads the file
                again (_read_metadata -> extract_date_time).
   Rescan       a rescan of the file or "Read dates again"
                (reapply_date_rules): the owner's date rules read the file,
                at any time after the commit, also before the import task.
   SetByHand    the person sets the date (Photo.timestamp), which wins over
                the rules from then on.

   Read is what the owner's date rules find in the file. With WriteKeys
   (encode_movie_args) the file carries the export's local time with its
   offset as the QuickTime CreationDate key, which the rule "Local time from
   the video's QuickTime:CreationDate tag" reads before the file name; else
   only the UTC creation_time, read after the file name, so a title with a
   date in it (TitleDated) dates the movie by that date.

   DateInImport = FALSE is the code before: the row committed undated.
   WriteKeys = FALSE is a mutation: the file carries no CreationDate key. *)
EXTENDS Naturals

CONSTANTS DateInImport, WriteKeys, TitleDated

VARIABLES row, date, task, hand, firstDate

vars == <<row, date, task, hand, firstDate>>

Dates == {"none", "export", "title", "hand"}

Read == IF WriteKeys \/ ~TitleDated THEN "export" ELSE "title"

TypeOK ==
  /\ row \in {"none", "committed"}
  /\ date \in Dates /\ firstDate \in Dates
  /\ task \in {"none", "queued", "done"}
  /\ hand \in BOOLEAN

Init ==
  /\ row = "none" /\ date = "none" /\ task = "none" /\ hand = FALSE
  /\ firstDate = "none"

Import ==
  /\ row = "none"
  /\ row' = "committed"
  /\ date' = IF DateInImport THEN Read ELSE "none"
  /\ firstDate' = date'
  /\ task' = "queued"
  /\ UNCHANGED hand

ImportTask ==
  /\ task = "queued"
  /\ task' = "done"
  /\ date' = IF hand THEN date ELSE Read
  /\ UNCHANGED <<row, hand, firstDate>>

Rescan ==
  /\ row = "committed" /\ ~hand
  /\ date' = Read
  /\ UNCHANGED <<row, task, hand, firstDate>>

SetByHand ==
  /\ row = "committed" /\ ~hand
  /\ hand' = TRUE /\ date' = "hand"
  /\ UNCHANGED <<row, task, firstDate>>

Next == Import \/ ImportTask \/ Rescan \/ SetByHand

Spec == Init /\ [][Next]_vars

\* The movie has a date whenever its row can be listed: "Open" never lands on "Without timestamp".
DatedWhenListed == row = "committed" => date # "none"

\* Until the person sets one, the date is the export's local time, never one read from the title.
ExportDate == (row = "committed" /\ ~hand) => date = "export"

\* The import task and every rescan keep the date the row was committed with.
SameDateAlways == (row = "committed" /\ ~hand) => date = firstDate

\* Only the person makes a date one set by hand.
HandOnlyByPerson == date = "hand" => hand
=============================================================================
