---- MODULE MoveKill ----
\* Promise (move_photo_files docstring; moves.py header): "All or nothing":
\* a photo's files (main file, RAW/JPEG variant, Live Photo video, XMP
\* sidecars) move together, and the rows follow. Stated as: once no mover or
\* sweep is working and no pending-move row is left, every file of the photo
\* is in one folder, under one name, and every row points at its file.
\*
\* Two files, cr2 then jpg, move from S to T.
\*
\* Mover (api/photos/files.py _carry_out):
\*  Plan    pending_moves.begin: commit the PendingMove row (holder m)
\*  Link    journal.renew (a conditional UPDATE on the holder token; lost ->
\*          stop, no move back; Version "fixed" only), then
\*          no_replace.move_without_replacing places the file: os.link, or
\*          the copy of a cross-device move; fails when a foreign file holds
\*          the target name or the source is gone
\*  Unlink  the still_held check again, then os.unlink of the source; lost ->
\*          the second name is removed and the mover stops. With Split, a
\*          separate step, so a kill leaves the file under both names.
\*  A renew and the file step after it are one action: the lease (10
\*  minutes) is assumed to outlast any pause between the two.
\*  Record  atomic(): journal.end() by token, then the rows follow
\*  Back    on a failure, the moved files go back one by one, each after a
\*          renew (Version "fixed"); v1 moved back without asking
\* Sweep (api/photos/move_sweep.py, "fixed"): takes over a row whose lease
\* passed; settles a file under both names that is the same file (unlinks
\* the source); rolls forward only when no target is blocked, else rolls the
\* landed files back; renews before every file; records in atomic() with the
\* delete by token and keeps the row when the record fails. It registers as
\* a "Move Photos" job, so no scan runs while it works.
\* MoverRenews = FALSE (mutation of the fix): the mover never asks whether
\* it still holds the row.
\* Version "v1": the first version of this PR: the sweep moved what it could,
\* recorded what had landed and deleted the row, also when the record failed;
\* a file under both names did not count as landed; the mover never renewed.
\* Version "none": the code up to a1779aa48, no journal and no sweep.
\* Scan: the rescan follows each file to where it is (take_over_copy); a file
\* under both names keeps its row.
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Version, Split, Expiry, Foreign, RecordFails, MoverRenews

Files == {"cr2", "jpg"}
Order == <<"cr2", "jpg">>
Journaled == Version # "none"
Fixed == Version = "fixed"
Renews == Fixed /\ MoverRenews

VARIABLES loc, foreign, row, journal, holder, expired, mpc, i, moved,
          spc, fails, scans, sweeps

vars == <<loc, foreign, row, journal, holder, expired, mpc, i, moved,
          spc, fails, scans, sweeps>>

MoverAlive == mpc \in {"plan", "link", "unlink", "record", "back"}
MoverOver == mpc \in {"done", "failed", "lost", "dead"}
SweepIdle == spc \in {"idle", "done"}

TypeOK ==
  /\ loc \in [Files -> {"S", "T", "ST"}]
  /\ foreign \in [Files -> BOOLEAN]
  /\ row \in [Files -> {"S", "T"}]
  /\ journal \in BOOLEAN
  /\ holder \in {"none", "m", "s"}
  /\ expired \in BOOLEAN
  /\ mpc \in {"plan", "link", "unlink", "record", "back",
              "done", "failed", "lost", "dead"}
  /\ i \in 1..(Len(Order) + 1)
  /\ moved \subseteq Files
  /\ spc \in {"idle", "settle", "decide", "forward", "back", "rec_fwd",
              "rec_back", "done"}
  /\ fails \in 0..RecordFails
  /\ scans \in 0..1
  /\ sweeps \in 0..3

Init ==
  /\ loc = [f \in Files |-> "S"]
  /\ foreign = [f \in Files |-> FALSE]
  /\ row = [f \in Files |-> "S"]
  /\ journal = FALSE /\ holder = "none" /\ expired = FALSE
  /\ mpc = "plan" /\ i = 1 /\ moved = {}
  /\ spc = "idle" /\ fails = 0 /\ scans = 0 /\ sweeps = 0

Cur == Order[i]

Plan ==
  /\ mpc = "plan"
  /\ journal' = Journaled
  /\ holder' = IF Journaled THEN "m" ELSE "none"
  /\ mpc' = "link"
  /\ UNCHANGED <<loc, foreign, row, expired, i, moved, spc, fails, scans, sweeps>>

Next1 == IF i = Len(Order) THEN "record" ELSE "link"

Link ==
  /\ mpc = "link"
  /\ IF Renews /\ holder # "m"
       THEN /\ mpc' = "lost" /\ UNCHANGED <<loc, i, moved>>
       ELSE IF loc[Cur] # "S" \/ foreign[Cur]
       THEN /\ mpc' = "back" /\ UNCHANGED <<loc, i, moved>>
       ELSE IF Split
         THEN /\ loc' = [loc EXCEPT ![Cur] = "ST"] /\ mpc' = "unlink"
              /\ UNCHANGED <<i, moved>>
         ELSE /\ loc' = [loc EXCEPT ![Cur] = "T"] /\ moved' = moved \cup {Cur}
              /\ mpc' = Next1 /\ i' = IF i = Len(Order) THEN i ELSE i + 1
  /\ UNCHANGED <<foreign, row, journal, holder, expired, spc, fails, scans, sweeps>>

Unlink ==
  /\ mpc = "unlink"
  /\ IF Renews /\ holder # "m"
       THEN /\ loc' = [loc EXCEPT ![Cur] = IF loc[Cur] = "ST" THEN "S" ELSE loc[Cur]]
            /\ mpc' = "lost" /\ UNCHANGED <<i, moved>>
       ELSE /\ loc' = [loc EXCEPT ![Cur] = IF loc[Cur] = "ST" THEN "T" ELSE loc[Cur]]
            /\ moved' = moved \cup {Cur}
            /\ mpc' = Next1 /\ i' = IF i = Len(Order) THEN i ELSE i + 1
  /\ UNCHANGED <<foreign, row, journal, holder, expired, spc, fails, scans, sweeps>>

Record ==
  /\ mpc = "record"
  /\ IF Journaled /\ holder # "m"
       THEN /\ mpc' = "lost" /\ UNCHANGED <<row, journal, holder, fails>>
       ELSE IF fails < RecordFails
         THEN /\ fails' = fails + 1 /\ mpc' = "back"
              /\ UNCHANGED <<row, journal, holder>>
         ELSE /\ row' = [f \in Files |-> IF f \in moved THEN "T" ELSE row[f]]
              /\ journal' = FALSE /\ holder' = "none" /\ mpc' = "done"
              /\ UNCHANGED fails
  /\ UNCHANGED <<loc, foreign, expired, i, moved, spc, scans, sweeps>>

Back ==
  /\ mpc = "back"
  /\ IF Renews /\ holder # "m"
       THEN /\ mpc' = "lost" /\ UNCHANGED <<loc, moved, journal, holder>>
       ELSE IF moved = {}
         THEN /\ mpc' = "failed"
              /\ IF Journaled /\ holder = "m"
                   THEN journal' = FALSE /\ holder' = "none"
                   ELSE UNCHANGED <<journal, holder>>
              /\ UNCHANGED <<loc, moved>>
         ELSE \E f \in moved :
                /\ loc' = [loc EXCEPT ![f] = IF loc[f] = "T" THEN "S" ELSE loc[f]]
                /\ moved' = moved \ {f}
                /\ UNCHANGED <<mpc, journal, holder>>
  /\ UNCHANGED <<foreign, row, expired, i, spc, fails, scans, sweeps>>

Kill ==
  /\ MoverAlive /\ mpc # "plan"
  /\ mpc' = "dead"
  /\ UNCHANGED <<loc, foreign, row, journal, holder, expired, i, moved, spc, fails, scans, sweeps>>

Expire ==
  /\ journal /\ ~expired /\ holder # "none"
  /\ (holder = "m" /\ MoverAlive) => Expiry
  /\ holder = "s" => spc = "idle"
  /\ expired' = TRUE
  /\ UNCHANGED <<loc, foreign, row, journal, holder, mpc, i, moved, spc, fails, scans, sweeps>>

ForeignAppears ==
  /\ Foreign
  /\ \E f \in Files :
       /\ loc[f] = "S" /\ ~foreign[f] /\ \A g \in Files : ~foreign[g]
       /\ foreign' = [foreign EXCEPT ![f] = TRUE]
  /\ UNCHANGED <<loc, row, journal, holder, expired, mpc, i, moved, spc, fails, scans, sweeps>>

Scan ==
  /\ scans = 0 /\ ~MoverAlive /\ SweepIdle
  /\ row' = [f \in Files |-> IF loc[f] = "ST" THEN row[f] ELSE loc[f]]
  /\ scans' = 1
  /\ UNCHANGED <<loc, foreign, journal, holder, expired, mpc, i, moved, spc, fails, sweeps>>

\* ------------------------------------------------------------ v1 sweep
SweepV1 ==
  /\ Version = "v1" /\ journal /\ expired /\ spc = "idle" /\ sweeps < 3
  /\ LET loc2 == [f \in Files |-> IF loc[f] = "S" /\ ~foreign[f] THEN "T" ELSE loc[f]]
     IN /\ loc' = loc2
        /\ IF fails < RecordFails
             THEN /\ fails' = fails + 1 /\ UNCHANGED row
             ELSE /\ row' = [f \in Files |-> IF loc2[f] = "T" THEN "T" ELSE row[f]]
                  /\ UNCHANGED fails
  /\ journal' = FALSE /\ holder' = "none" /\ expired' = FALSE
  /\ spc' = "done" /\ sweeps' = sweeps + 1
  /\ UNCHANGED <<foreign, mpc, i, moved, scans>>

\* --------------------------------------------------------- fixed sweep
TakeOver ==
  /\ Fixed /\ journal /\ expired /\ spc \in {"idle", "done"} /\ sweeps < 3
  /\ holder' = "s" /\ expired' = FALSE /\ spc' = "settle" /\ sweeps' = sweeps + 1
  /\ UNCHANGED <<loc, foreign, row, journal, mpc, i, moved, fails, scans>>

Settle ==
  /\ spc = "settle"
  /\ loc' = [f \in Files |-> IF loc[f] = "ST" THEN "T" ELSE loc[f]]
  /\ spc' = "decide"
  /\ UNCHANGED <<foreign, row, journal, holder, expired, mpc, i, moved, fails, scans, sweeps>>

Decide ==
  /\ spc = "decide"
  /\ spc' = IF \E f \in Files : loc[f] = "S" /\ foreign[f] THEN "back" ELSE "forward"
  /\ UNCHANGED <<loc, foreign, row, journal, holder, expired, mpc, i, moved, fails, scans, sweeps>>

SweepLost == holder # "s"

Forward ==
  /\ spc = "forward"
  /\ IF SweepLost
       THEN /\ spc' = "idle" /\ UNCHANGED loc
       ELSE IF \A f \in Files : loc[f] # "S"
         THEN /\ spc' = "rec_fwd" /\ UNCHANGED loc
         ELSE \E f \in Files :
                /\ loc[f] = "S"
                /\ IF foreign[f]
                     THEN /\ spc' = "back" /\ UNCHANGED loc
                     ELSE /\ loc' = [loc EXCEPT ![f] = "T"] /\ UNCHANGED spc
  /\ UNCHANGED <<foreign, row, journal, holder, expired, mpc, i, moved, fails, scans, sweeps>>

SweepBack ==
  /\ spc = "back"
  /\ IF SweepLost
       THEN /\ spc' = "idle" /\ UNCHANGED loc
       ELSE IF \A f \in Files : loc[f] = "S"
         THEN /\ spc' = "rec_back" /\ UNCHANGED loc
         ELSE \E f \in Files :
                /\ loc[f] # "S"
                /\ loc' = [loc EXCEPT ![f] = "S"] /\ UNCHANGED spc
  /\ UNCHANGED <<foreign, row, journal, holder, expired, mpc, i, moved, fails, scans, sweeps>>

SweepRecord ==
  /\ spc \in {"rec_fwd", "rec_back"}
  /\ IF SweepLost
       THEN /\ spc' = "idle" /\ UNCHANGED <<row, journal, holder, fails>>
       ELSE IF fails < RecordFails
         THEN /\ fails' = fails + 1 /\ spc' = "idle"
              /\ UNCHANGED <<row, journal, holder>>
         ELSE /\ row' = [f \in Files |-> IF loc[f] = "ST" THEN row[f] ELSE loc[f]]
              /\ journal' = FALSE /\ holder' = "none" /\ spc' = "done"
              /\ UNCHANGED fails
  /\ UNCHANGED <<loc, foreign, expired, mpc, i, moved, scans, sweeps>>

Settled == ~journal /\ MoverOver /\ SweepIdle

Rest == Settled /\ UNCHANGED vars

Next ==
  \/ Plan \/ Link \/ Unlink \/ Record \/ Back \/ Kill
  \/ Expire \/ ForeignAppears \/ Scan
  \/ SweepV1
  \/ TakeOver \/ Settle \/ Decide \/ Forward \/ SweepBack \/ SweepRecord
  \/ Rest

Spec == Init /\ [][Next]_vars

FilesTogether ==
  Settled => /\ \A f \in Files : loc[f] # "ST"
             /\ \A f, g \in Files : loc[f] = loc[g]

RowsAtFiles == Settled => \A f \in Files : row[f] = loc[f]
====
