---- MODULE MovePathRace ----
\* Promise (files.py:283-286, move_photo_files and rename_photo_files
\* docstrings): "A file in the target folder is never overwritten";
\* "nothing is overwritten". Stated as: no photo's bytes are ever destroyed by
\* a move, a rename or an upload, and once all are done every row points at
\* its own bytes.
\*
\* Writers that can run at the same time for one user:
\*  mv  move_photo_files(A, b): A's main file a/X.jpg -> b/X.jpg (the "Move
\*      Photos" job or the in-request move).
\*  rn  rename_photo_files(B, "X"): B's main file b/Y.jpg -> b/X.jpg. A rename
\*      was not refused while a move ran up to a1779aa48: _refused_types
\*      (jobs/queue.py) added SCAN_JOB_TYPES to a move, never
\*      JOB_RENAME_PHOTOS. Exclusive models the refusal this PR adds.
\*  up  an upload completing into the same folder (views/upload.py:402-479):
\*      target_path checks os.path.exists, copy_and_import does
\*      shutil.copyfile, then get_or_create_file returns the row already at
\*      the path (media_files.py:295-300). Uploads are no job at all.
\*
\* mv/rn steps (files.py _move_on_disk -> _move_one_file, _carry_out):
\*  Check   is_taken(dest) (lexists, File row, FileCopy row)
\*  Move    up to a1779aa48: shutil.move(source, dest), os.rename, which
\*          replaces an existing dest on POSIX (on Windows copy2 + unlink,
\*          which replaces it too). Now no_replace.move_without_replacing:
\*          os.link + os.unlink, or open(dest, "xb") + os.replace where hard
\*          links are not available; the step fails when dest exists.
\*  Record  atomic(): File.path = dest (File.path is unique: IntegrityError
\*          when the other's row holds dest already) -> MoveBack
\*  MoveBack _move_back, through the same no-replace move.
\* MoveNoReplace = TRUE: the move and rename disk step never replaces a file
\* (this PR). UploadNoReplace = TRUE: the upload creates its file without
\* replacing one (#3175, merged: api/photos/upload_copies.py). Exclusive = TRUE:
\* mv and rn never run together; _refused_types (jobs/queue.py) makes a move
\* and a rename refuse each other (this PR).
EXTENDS Naturals, FiniteSets

CONSTANTS Writers, MoveNoReplace, UploadNoReplace, Exclusive, Crash

NONE == "none"
Paths == {"aX", "bY", "bX"}
Contents == {"A", "B", "U"}
Src == [w \in {"mv", "rn"} |-> IF w = "mv" THEN "aX" ELSE "bY"]
Photo == [w \in {"mv", "rn"} |-> IF w = "mv" THEN "A" ELSE "B"]
D == "bX"

VARIABLES disk, row, pc, upRow

vars == <<disk, row, pc, upRow>>

TypeOK ==
  /\ disk \in [Paths -> Contents \cup {NONE}]
  /\ row \in [{"A", "B"} -> Paths]
  /\ pc \in [Writers -> {"check", "move", "record", "back", "done", "failed", "dead",
                         "copy", "import"}]
  /\ upRow \in {NONE, "own", "shared"}

Init ==
  /\ disk = [p \in Paths |-> CASE p = "aX" -> "A" [] p = "bY" -> "B" [] OTHER -> NONE]
  /\ row = [x \in {"A", "B"} |-> IF x = "A" THEN "aX" ELSE "bY"]
  /\ pc = [w \in Writers |-> "check"]
  /\ upRow = NONE

Busy(w) == pc[w] \in {"move", "record", "back", "copy", "import"}
OtherRowAt(x, p) == \E y \in {"A", "B"} : y # x /\ row[y] = p
Taken(p) == disk[p] # NONE \/ \E y \in {"A", "B"} : row[y] = p

MayStart(w) ==
  ~(Exclusive /\ w \in {"mv", "rn"} /\
    \E o \in Writers \cap {"mv", "rn"} : o # w /\ pc[o] \notin {"check", "done", "failed", "dead"})

Check(w) ==
  /\ w \in {"mv", "rn"} /\ pc[w] = "check" /\ MayStart(w)
  /\ pc' = [pc EXCEPT ![w] = IF Taken(D) THEN "failed" ELSE "move"]
  /\ UNCHANGED <<disk, row, upRow>>

Move(w) ==
  /\ w \in {"mv", "rn"} /\ pc[w] = "move"
  /\ IF disk[Src[w]] = NONE \/ (MoveNoReplace /\ disk[D] # NONE)
       THEN /\ pc' = [pc EXCEPT ![w] = "failed"] /\ UNCHANGED disk
       ELSE /\ disk' = [disk EXCEPT ![D] = disk[Src[w]], ![Src[w]] = NONE]
            /\ pc' = [pc EXCEPT ![w] = "record"]
  /\ UNCHANGED <<row, upRow>>

Record(w) ==
  /\ w \in {"mv", "rn"} /\ pc[w] = "record"
  /\ IF OtherRowAt(Photo[w], D)
       THEN /\ pc' = [pc EXCEPT ![w] = "back"] /\ UNCHANGED row
       ELSE /\ row' = [row EXCEPT ![Photo[w]] = D]
            /\ pc' = [pc EXCEPT ![w] = "done"]
  /\ UNCHANGED <<disk, upRow>>

MoveBack(w) ==
  /\ w \in {"mv", "rn"} /\ pc[w] = "back"
  /\ IF disk[D] # NONE /\ ~(MoveNoReplace /\ disk[Src[w]] # NONE)
       THEN disk' = [disk EXCEPT ![Src[w]] = disk[D], ![D] = NONE]
       ELSE UNCHANGED disk
  /\ pc' = [pc EXCEPT ![w] = "failed"]
  /\ UNCHANGED <<row, upRow>>

UpCheck ==
  /\ "up" \in Writers /\ pc["up"] = "check"
  /\ pc' = [pc EXCEPT !["up"] = IF disk[D] # NONE THEN "failed" ELSE "copy"]
  /\ UNCHANGED <<disk, row, upRow>>

UpCopy ==
  /\ "up" \in Writers /\ pc["up"] = "copy"
  /\ IF UploadNoReplace /\ disk[D] # NONE
       THEN /\ pc' = [pc EXCEPT !["up"] = "failed"] /\ UNCHANGED disk
       ELSE /\ disk' = [disk EXCEPT ![D] = "U"]
            /\ pc' = [pc EXCEPT !["up"] = "import"]
  /\ UNCHANGED <<row, upRow>>

UpImport ==
  /\ "up" \in Writers /\ pc["up"] = "import"
  /\ upRow' = IF \E y \in {"A", "B"} : row[y] = D THEN "shared" ELSE "own"
  /\ pc' = [pc EXCEPT !["up"] = "done"]
  /\ UNCHANGED <<disk, row>>

Kill(w) ==
  /\ Crash /\ Busy(w)
  /\ pc' = [pc EXCEPT ![w] = "dead"]
  /\ UNCHANGED <<disk, row, upRow>>

Next ==
  \E w \in Writers :
    Check(w) \/ Move(w) \/ Record(w) \/ MoveBack(w) \/ Kill(w)
    \/ UpCheck \/ UpCopy \/ UpImport

Spec == Init /\ [][Next]_vars

OnDisk == {disk[p] : p \in Paths} \ {NONE}

\* The upload's bytes stay in its staging file until the import is done.
NoBytesLost ==
  \A x \in Contents :
    x \in OnDisk \/ (x = "U" /\ ("up" \notin Writers \/ pc["up"] # "done"))

Quiet == \A w \in Writers : pc[w] \in {"done", "failed", "dead"}
NoneDied == \A w \in Writers : pc[w] # "dead"

RowsAtTheirBytes ==
  (Quiet /\ NoneDied) =>
    /\ \A x \in {"A", "B"} : disk[row[x]] = x
    /\ upRow # "shared"
====
