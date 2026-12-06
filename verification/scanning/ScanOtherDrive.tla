---- MODULE ScanOtherDrive ----
\* Promise (docs user-guide/library.md, "Photos on an external drive"): a scan
\* only reads the drive with the photos. While another drive has its letter or
\* name, nothing of that drive comes into the library, and no photo takes over
\* a file with the same name (file_handlers.rekey_replaced_file would drop its
\* faces, thumbnails and tags).
\*
\* scan_photos asks OtherDrives which library folders are on another drive and
\* leaves them out (Start); the walked files are imported one after the other
\* by other tasks, perhaps hours later (Import), and each asks again
\* (swapped_meanwhile). The drive is pulled out and another one plugged in at
\* any step.
\*
\* RootCheck "code": a remembered drive is told by its identity, any other one
\* by the contents of a few known files (LibraryDrives.confirmed). "names": by
\* a file with the name of a known photo. "none": the code before.
\* GroupCheck: the identity is asked again for each group of files. Readable:
\* the drives have an identity (FALSE: FAT on macOS 15); then Start learns it.
\* Names: the known files that the other drive has a file of the same name for.
EXTENDS Naturals, FiniteSets

CONSTANTS Files, Names, RootCheck, GroupCheck, Readable, InitKnown, MaxSwaps

VARIABLES drive, known, phase, todo, imported, foreign, swaps

vars == <<drive, known, phase, todo, imported, foreign, swaps>>

Drives == {"mine", "stick", "none"}

TypeOK ==
  /\ drive \in Drives
  /\ known \in BOOLEAN
  /\ phase \in {"idle", "import", "done"}
  /\ todo \subseteq Files
  /\ imported \subseteq Files
  /\ foreign \in BOOLEAN
  /\ swaps \in 0..MaxSwaps

Init ==
  /\ drive \in {"mine", "stick"}
  /\ known = InitKnown
  /\ phase = "idle"
  /\ todo = {}
  /\ imported = {}
  /\ foreign = FALSE
  /\ swaps = 0

On(d) == CASE d = "mine" -> Files [] d = "stick" -> Names [] OTHER -> {}

Confirmed ==
  CASE RootCheck = "code" -> drive = "mine"
    [] RootCheck = "names" -> IF known THEN drive = "mine" ELSE On(drive) # {}
    [] OTHER -> TRUE

Start ==
  /\ phase = "idle"
  /\ drive # "none"
  /\ IF Confirmed
     THEN /\ phase' = "import"
          /\ todo' = On(drive)
          /\ known' = (known \/ (Readable /\ drive = "mine"))
     ELSE /\ phase' = "done"
          /\ UNCHANGED <<todo, known>>
  /\ UNCHANGED <<drive, imported, foreign, swaps>>

Swapped == GroupCheck /\ known /\ drive = "stick"

Import(f) ==
  /\ phase = "import"
  /\ f \in todo
  /\ todo' = todo \ {f}
  /\ IF f \in On(drive) /\ ~Swapped
     THEN /\ imported' = imported \cup {f}
          /\ foreign' = (foreign \/ drive = "stick")
     ELSE UNCHANGED <<imported, foreign>>
  /\ UNCHANGED <<drive, known, phase, swaps>>

End ==
  /\ phase = "import"
  /\ todo = {}
  /\ phase' = "done"
  /\ UNCHANGED <<drive, known, todo, imported, foreign, swaps>>

Swap(d) ==
  /\ swaps < MaxSwaps
  /\ d # drive
  /\ drive' = d
  /\ swaps' = swaps + 1
  /\ UNCHANGED <<known, phase, todo, imported, foreign>>

Next ==
  \/ Start \/ End
  \/ \E f \in Files : Import(f)
  \/ \E d \in Drives : Swap(d)
  \/ UNCHANGED vars

Spec == Init /\ [][Next]_vars

\* Nothing of another drive is in the library.
NothingForeign == ~foreign

\* The scan still reads the drive with the photos.
MineIsScanned ==
  (phase = "done" /\ swaps = 0 /\ drive = "mine") => imported = Files
====
