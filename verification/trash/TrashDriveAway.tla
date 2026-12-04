---- MODULE TrashDriveAway ----
\* Promise (docs user-guide/trash.md): a photo is deleted for good only with
\* its file. While the drive with the file is away, or another drive is there
\* under its name, the photo stays in the trash, with all its files where they
\* were, and nothing on the other drive is touched.
\*
\* remove_photos (api/photos/files.py) deletes one photo of a library on a
\* drive: _first_look looks at the drive (PreCheck); in the transaction
\* _stage_for_deletion renames the files aside one by one (Stage), and where a
\* file is not there it looks at the drive again (Recheck) before it takes the
\* file as gone; then the transaction commits (Commit), or the files renamed so
\* far are put back (PutBack). Copies are the photo's files that the other
\* drive holds at the same path, Gone the ones the user deleted.
\*
\* Rule "none": the code up to 1.7.0, a file that is not there is gone.
\* "connected": only a drive that is not connected keeps its photos. "known":
\* the code when the drive's identity is remembered, also another drive
\* (library_drives.away). "unread": the code when the identity was never read
\* (libraries from before, FAT on macOS 15, Linux): another drive is told by
\* none of the known photos being at its place, and a file that is there is
\* compared with the content LibrePhotos knows before anything is renamed
\* (known_files.recognise, Contents). Changed are the photo's files another
\* program changed on the right drive, Same the files on the other drive with
\* the very same content. A file is renamed only while it is the one that was
\* read, and one that was read and is not there any more is not taken as gone
\* (_refuse_unrecognised, States).
\*
\* Model assumptions, as in ScanMissing: a drive that went away after a file
\* was not found stays away until the drive is looked at again. With "known"
\* the drive is not swapped for another one between PreCheck and the end of
\* the transaction (milliseconds; pulling it out is). With "unread", where the
\* files are read first, it may be (MaxSwaps). The right drive comes back some
\* day (fairness of PlugIn and TakeOut): files renamed aside wait for it, the
\* sweep (_settle_staged) puts them back then.
EXTENDS Naturals, FiniteSets

CONSTANTS Files, Gone, Copies, Same, Changed, Rule, PreChecks, Rechecks,
          Contents, States, MaxPulls, MaxSwaps

VARIABLES drive, phase, todo, original, aside, copies, pulls, swaps, missed, read

vars == <<drive, phase, todo, original, aside, copies, pulls, swaps, missed, read>>

TypeOK ==
  /\ drive \in {"mine", "other", "none"}
  /\ phase \in {"precheck", "stage", "recheck", "putback", "kept", "removed"}
  /\ todo \subseteq Files
  /\ original \subseteq Files
  /\ aside \subseteq Files
  /\ copies \subseteq Files
  /\ pulls \in 0..MaxPulls
  /\ swaps \in 0..MaxSwaps
  /\ missed \in BOOLEAN
  /\ read \in {"mine", "other", "none"}

Init ==
  /\ drive \in {"mine", "other", "none"}
  /\ phase = "precheck"
  /\ todo = Files
  /\ original = Files \ Gone
  /\ aside = {}
  /\ copies = Copies
  /\ pulls = 0
  /\ swaps = 0
  /\ missed = FALSE
  /\ read = "none"

Away ==
  CASE Rule = "known" -> drive # "mine"
    [] Rule = "unread" -> drive = "none" \/ (drive = "other" /\ copies = {})
    [] Rule = "connected" -> drive = "none"
    [] OTHER -> FALSE

There(f) ==
  \/ drive = "mine" /\ f \in original
  \/ drive = "other" /\ f \in copies

Recognised(f) ==
  IF drive = "mine" THEN f \notin Changed ELSE f \in Same

AllRecognised == \A f \in Files : There(f) => Recognised(f)

PreCheck ==
  /\ phase = "precheck"
  /\ phase' = IF \/ PreChecks /\ Away
                 \/ Rule = "unread" /\ Contents /\ ~AllRecognised
             THEN "kept" ELSE "stage"
  /\ read' = drive
  /\ UNCHANGED <<drive, todo, original, aside, copies, pulls, swaps, missed>>

ReadThere(f) ==
  \/ read = "mine" /\ f \in original
  \/ read = "other" /\ f \in copies

NotTheOneRead(f) ==
  /\ Rule = "unread"
  /\ States
  /\ IF There(f) THEN drive # read ELSE ReadThere(f)

Stage(f) ==
  /\ phase = "stage"
  /\ f \in todo
  /\ IF NotTheOneRead(f)
     THEN /\ phase' = "putback"
          /\ UNCHANGED <<todo, original, aside, copies, missed>>
     ELSE IF There(f)
     THEN /\ todo' = todo \ {f}
          /\ IF drive = "mine"
             THEN /\ original' = original \ {f}
                  /\ aside' = aside \cup {f}
                  /\ UNCHANGED copies
             ELSE /\ copies' = copies \ {f}
                  /\ UNCHANGED <<original, aside>>
          /\ UNCHANGED <<phase, missed>>
     ELSE IF Rechecks
     THEN /\ phase' = "recheck"
          /\ missed' = TRUE
          /\ UNCHANGED <<todo, original, aside, copies>>
     ELSE /\ todo' = todo \ {f}
          /\ UNCHANGED <<phase, original, aside, copies, missed>>
  /\ UNCHANGED <<drive, pulls, swaps, read>>

Recheck ==
  /\ phase = "recheck"
  /\ missed' = FALSE
  /\ IF Away
     THEN phase' = "putback" /\ UNCHANGED todo
     ELSE /\ phase' = "stage"
          /\ \E f \in todo : ~There(f) /\ ~NotTheOneRead(f) /\ todo' = todo \ {f}
  /\ UNCHANGED <<drive, original, aside, copies, pulls, swaps, read>>

PutBack ==
  /\ phase = "putback"
  /\ drive = "mine" \/ aside = {}
  /\ original' = original \cup aside
  /\ aside' = {}
  /\ phase' = "kept"
  /\ UNCHANGED <<drive, todo, copies, pulls, swaps, missed, read>>

Commit ==
  /\ phase = "stage"
  /\ todo = {}
  /\ phase' = "removed"
  /\ UNCHANGED <<drive, todo, original, aside, copies, pulls, swaps, missed, read>>

Pull ==
  /\ phase \in {"precheck", "stage"}
  /\ drive = "mine"
  /\ pulls < MaxPulls
  /\ drive' = "none"
  /\ pulls' = pulls + 1
  /\ UNCHANGED <<phase, todo, original, aside, copies, swaps, missed, read>>

PlugIn ==
  /\ drive = "none"
  /\ ~missed
  /\ drive' = "mine"
  /\ UNCHANGED <<phase, todo, original, aside, copies, pulls, swaps, missed, read>>

\* Another drive takes the place of the one that was read.
Swap ==
  /\ phase \in {"precheck", "stage", "putback", "kept"}
  /\ drive = "none"
  /\ ~missed
  /\ swaps < MaxSwaps
  /\ drive' = "other"
  /\ swaps' = swaps + 1
  /\ UNCHANGED <<phase, todo, original, aside, copies, pulls, missed, read>>

\* The user takes it out again.
TakeOut ==
  /\ drive = "other"
  /\ swaps > 0
  /\ ~missed
  /\ drive' = "none"
  /\ UNCHANGED <<phase, todo, original, aside, copies, pulls, swaps, missed, read>>

Finished == phase \in {"kept", "removed"} /\ UNCHANGED vars

Next ==
  \/ PreCheck \/ Recheck \/ PutBack \/ Commit \/ Pull \/ PlugIn \/ Swap \/ TakeOut \/ Finished
  \/ \E f \in Files : Stage(f)

Spec == Init /\ [][Next]_vars /\ WF_vars(PreCheck \/ Recheck \/ PutBack \/ Commit \/ \E f \in Files : Stage(f)) /\ SF_vars(PlugIn) /\ WF_vars(TakeOut)

\* No photo goes while one of its files is still on its drive.
DeletedWithItsFiles == phase = "removed" => original = {}

\* A photo that is kept has its files where they were.
KeptWithItsFiles == phase = "kept" => original = Files \ Gone /\ aside = {}

\* Another drive keeps what it holds.
OtherDriveUntouched == copies = Copies

\* The photo does go when its drive is there.
Ends == <>(phase \in {"kept", "removed"})
====
