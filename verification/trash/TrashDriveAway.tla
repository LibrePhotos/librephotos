---- MODULE TrashDriveAway ----
\* Promise (docs user-guide/trash.md): a photo is deleted for good only with
\* its file. While the drive with the file is away, or another drive is there
\* under its name, the photo stays in the trash, with all its files where they
\* were, and nothing on the other drive is touched.
\*
\* remove_photos (api/photos/files.py) deletes one photo of a library on a
\* drive: _refuse_if_away looks at the drive (PreCheck); in the transaction
\* _stage_for_deletion renames the files aside one by one (Stage), and where a
\* file is not there it looks at the drive again (Recheck) before it takes the
\* file as gone; then the transaction commits (Commit), or the files renamed so
\* far are put back (PutBack). Copies are the photo's files that the other
\* drive holds at the same path, Gone the ones the user deleted.
\*
\* Rule "none": the code up to 1.7.0, a file that is not there is gone.
\* "connected": only a drive that is not connected keeps its photos. "known":
\* the code, also another drive (library_drives.away).
\*
\* Model assumptions, as in ScanMissing: a drive that went away after a file
\* was not found stays away until the drive is looked at again, and the drive
\* is not swapped for another one between PreCheck and the end of the
\* transaction (milliseconds; pulling it out is).
EXTENDS Naturals, FiniteSets

CONSTANTS Files, Gone, Copies, Rule, PreChecks, Rechecks, MaxPulls

VARIABLES drive, phase, todo, original, aside, copies, pulls, missed

vars == <<drive, phase, todo, original, aside, copies, pulls, missed>>

TypeOK ==
  /\ drive \in {"mine", "other", "none"}
  /\ phase \in {"precheck", "stage", "recheck", "putback", "kept", "removed"}
  /\ todo \subseteq Files
  /\ original \subseteq Files
  /\ aside \subseteq Files
  /\ copies \subseteq Files
  /\ pulls \in 0..MaxPulls
  /\ missed \in BOOLEAN

Init ==
  /\ drive \in {"mine", "other", "none"}
  /\ phase = "precheck"
  /\ todo = Files
  /\ original = Files \ Gone
  /\ aside = {}
  /\ copies = Copies
  /\ pulls = 0
  /\ missed = FALSE

Away ==
  CASE Rule = "known" -> drive # "mine"
    [] Rule = "connected" -> drive = "none"
    [] OTHER -> FALSE

PreCheck ==
  /\ phase = "precheck"
  /\ phase' = IF PreChecks /\ Away THEN "kept" ELSE "stage"
  /\ UNCHANGED <<drive, todo, original, aside, copies, pulls, missed>>

There(f) ==
  \/ drive = "mine" /\ f \in original
  \/ drive = "other" /\ f \in copies

Stage(f) ==
  /\ phase = "stage"
  /\ f \in todo
  /\ IF There(f)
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
  /\ UNCHANGED <<drive, pulls>>

Recheck ==
  /\ phase = "recheck"
  /\ missed' = FALSE
  /\ IF Away
     THEN phase' = "putback" /\ UNCHANGED todo
     ELSE /\ phase' = "stage"
          /\ \E f \in todo : ~There(f) /\ todo' = todo \ {f}
  /\ UNCHANGED <<drive, original, aside, copies, pulls>>

PutBack ==
  /\ phase = "putback"
  /\ drive = "mine" \/ aside = {}
  /\ original' = original \cup aside
  /\ aside' = {}
  /\ phase' = "kept"
  /\ UNCHANGED <<drive, todo, copies, pulls, missed>>

Commit ==
  /\ phase = "stage"
  /\ todo = {}
  /\ phase' = "removed"
  /\ UNCHANGED <<drive, todo, original, aside, copies, pulls, missed>>

Pull ==
  /\ phase \in {"precheck", "stage"}
  /\ drive = "mine"
  /\ pulls < MaxPulls
  /\ drive' = "none"
  /\ pulls' = pulls + 1
  /\ UNCHANGED <<phase, todo, original, aside, copies, missed>>

PlugIn ==
  /\ drive = "none"
  /\ ~missed
  /\ drive' = "mine"
  /\ UNCHANGED <<phase, todo, original, aside, copies, pulls, missed>>

Finished == phase \in {"kept", "removed"} /\ UNCHANGED vars

Next ==
  \/ PreCheck \/ Recheck \/ PutBack \/ Commit \/ Pull \/ PlugIn \/ Finished
  \/ \E f \in Files : Stage(f)

Spec == Init /\ [][Next]_vars /\ WF_vars(PreCheck \/ Recheck \/ PutBack \/ Commit \/ PlugIn \/ \E f \in Files : Stage(f))

\* No photo goes while one of its files is still on its drive.
DeletedWithItsFiles == phase = "removed" => original = {}

\* A photo that is kept has its files where they were.
KeptWithItsFiles == phase = "kept" => original = Files \ Gone /\ aside = {}

\* Another drive keeps what it holds.
OtherDriveUntouched == copies = Copies

\* The photo does go when its drive is there.
Ends == <>(phase \in {"kept", "removed"})
====
