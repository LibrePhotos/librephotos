---- MODULE MoveKill ----
\* Promise (move_photo_files docstring; moves.py header): "All or nothing":
\* a photo's files (main file, RAW/JPEG variant, Live Photo video, XMP
\* sidecars) move together, and the rows follow, and "a file in the target
\* folder is never overwritten". Stated as: once no mover or sweep is
\* working and no pending-move row is left, every file of the photo is in
\* one folder, under one name, and every row points at its file; and no
\* step ever moves a file of the photo over another app's file.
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
\*  Record  atomic(): journal.end() by token, then the rows follow (the
\*          sweep's record writes the paths it found before the record:
\*          snap)
\*  Back    on a failure, the moved files go back one by one, each after a
\*          renew (Version "fixed"); v1 moved back without asking
\* Sweep (api/photos/move_sweep.py, "fixed"): any of the Sweeps (the hourly
\* run, the start of another worker) takes over a row whose lease passed,
\* by a conditional UPDATE to its own token; settles a file under both
\* names that is the same file (unlinks the source); rolls forward only when
\* no target is blocked, else rolls the landed files back; renews before
\* every file and stops when the token is gone; records in atomic() with
\* the delete by token and keeps the row when the record fails. It
\* registers as a "Move Photos" job, so no scan runs while it works. With
\* SweepExpiry a sweep's lease may pass between two of its steps, so
\* another sweep takes the row over while the first one still works.
\* Mutations of the fix: MoverRenews = FALSE (the mover never asks whether
\* it still holds the row), ForwardRenews = FALSE (the sweep moves a file
\* forward without renewing), RecordChecksToken = FALSE (the sweep's record
\* deletes the row and writes the paths whoever holds it), SweepReplaces =
\* TRUE (the sweep moves a file forward over a foreign file).
\* Version "v1": the first version of this PR: the sweep moved what it could,
\* recorded what had landed and deleted the row, also when the record failed;
\* a file under both names did not count as landed; the mover never renewed.
\* Version "none": the code up to a1779aa48, no journal and no sweep.
\* ForeignGoes: the foreign file is deleted again, so a later sweep may roll
\* forward a move an earlier one decided to roll back.
\* NoLinks: a file system without hard links. Link creates the empty
\* placeholder with open(dest, "xb") (ph = "ours"), Note records its
\* identity (dev, inode, mtime) on the PendingMoveFile row (ph = "noted"),
\* Replace renames the file over it. A kill between leaves the placeholder.
\* Note checks the token and Replace follows at once: the lease does not
\* pass between the two (the assumption the mover's other steps make).
\* EmptyForeign: another app creates an empty file at a free target name
\* (ph = "foreign"). Settle removes only a placeholder whose identity was
\* recorded; any other empty file blocks the target like a foreign file.
\* RemoveAnyEmpty (mutation): Settle removes any empty file at the target.
\* SweepGivesUp (mutation): Decide stops without settling anything.
\* UseHorizon: after three take-overs the model stops while a row is left
\* (Horizon); the hourly sweep would go on. Only the two-sweep configs set
\* it; with one sweep the deadlock check says that every row settles.
\* Scan: the rescan follows each file to where it is (take_over_copy); a file
\* under both names keeps its row.
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Version, Split, Expiry, Foreign, RecordFails, MoverRenews,
          Sweeps, SweepExpiry, ForwardRenews, RecordChecksToken, SweepReplaces,
          ForeignGoes, NoLinks, EmptyForeign, RemoveAnyEmpty, UseHorizon,
          SweepGivesUp

Files == {"cr2", "jpg"}
Order == <<"cr2", "jpg">>
Journaled == Version # "none"
Fixed == Version = "fixed"
Renews == Fixed /\ MoverRenews
V1Sweep == CHOOSE s \in Sweeps : TRUE

VARIABLES loc, foreign, clobbered, row, journal, holder, expired, mpc, i,
          moved, spc, snap, ph, fails, scans, sweeps

vars == <<loc, foreign, clobbered, row, journal, holder, expired, mpc, i,
          moved, spc, snap, ph, fails, scans, sweeps>>

MoverAlive == mpc \in {"plan", "link", "note", "replace", "unlink", "record", "back"}
Blocked(f) == foreign[f] \/ ph[f] # "none"
MoverOver == mpc \in {"done", "failed", "lost", "dead"}
SweepIdle == \A s \in Sweeps : spc[s] \in {"idle", "done"}

TypeOK ==
  /\ loc \in [Files -> {"S", "T", "ST"}]
  /\ foreign \in [Files -> BOOLEAN]
  /\ clobbered \in BOOLEAN
  /\ row \in [Files -> {"S", "T"}]
  /\ journal \in BOOLEAN
  /\ holder \in {"none", "m"} \cup Sweeps
  /\ expired \in BOOLEAN
  /\ ph \in [Files -> {"none", "ours", "noted", "foreign"}]
  /\ mpc \in {"plan", "link", "note", "replace", "unlink", "record", "back",
              "done", "failed", "lost", "dead"}
  /\ i \in 1..(Len(Order) + 1)
  /\ moved \subseteq Files
  /\ spc \in [Sweeps -> {"idle", "settle", "decide", "forward", "back",
                         "rec_fwd", "rec_back", "done"}]
  /\ snap \in [Sweeps -> [Files -> {"S", "T", "ST"}]]
  /\ fails \in 0..RecordFails
  /\ scans \in 0..1
  /\ sweeps \in 0..3

Init ==
  /\ loc = [f \in Files |-> "S"]
  /\ foreign = [f \in Files |-> FALSE]
  /\ clobbered = FALSE
  /\ row = [f \in Files |-> "S"]
  /\ journal = FALSE /\ holder = "none" /\ expired = FALSE
  /\ mpc = "plan" /\ i = 1 /\ moved = {}
  /\ spc = [s \in Sweeps |-> "idle"] /\ snap = [s \in Sweeps |-> loc]
  /\ ph = [f \in Files |-> "none"]
  /\ fails = 0 /\ scans = 0 /\ sweeps = 0

Cur == Order[i]

Plan ==
  /\ mpc = "plan"
  /\ journal' = Journaled
  /\ holder' = IF Journaled THEN "m" ELSE "none"
  /\ mpc' = "link"
  /\ UNCHANGED <<snap, ph, loc, foreign, clobbered, row, expired, i, moved, spc, fails, scans, sweeps>>

Next1 == IF i = Len(Order) THEN "record" ELSE "link"

Link ==
  /\ mpc = "link"
  /\ IF Renews /\ holder # "m"
       THEN /\ mpc' = "lost" /\ UNCHANGED <<snap, ph, loc, i, moved>>
       ELSE IF loc[Cur] # "S" \/ Blocked(Cur)
       THEN /\ mpc' = "back" /\ UNCHANGED <<snap, ph, loc, i, moved>>
       ELSE IF NoLinks
         THEN /\ ph' = [ph EXCEPT ![Cur] = "ours"] /\ mpc' = "note"
              /\ UNCHANGED <<snap, loc, i, moved>>
       ELSE IF Split
         THEN /\ loc' = [loc EXCEPT ![Cur] = "ST"] /\ mpc' = "unlink"
              /\ UNCHANGED <<snap, ph, i, moved>>
         ELSE /\ loc' = [loc EXCEPT ![Cur] = "T"] /\ moved' = moved \cup {Cur}
              /\ mpc' = Next1 /\ i' = IF i = Len(Order) THEN i ELSE i + 1
              /\ UNCHANGED <<snap, ph>>
  /\ UNCHANGED <<foreign, clobbered, row, journal, holder, expired, spc, fails, scans, sweeps>>

Note ==
  /\ mpc = "note"
  /\ IF Renews /\ holder # "m"
       THEN /\ ph' = [ph EXCEPT ![Cur] = "none"] /\ mpc' = "lost"
       ELSE /\ ph' = [ph EXCEPT ![Cur] = "noted"] /\ mpc' = "replace"
  /\ UNCHANGED <<snap, loc, foreign, clobbered, row, journal, holder, expired, i, moved, spc, fails, scans, sweeps>>

Replace ==
  /\ mpc = "replace"
  /\ loc' = [loc EXCEPT ![Cur] = "T"] /\ ph' = [ph EXCEPT ![Cur] = "none"]
  /\ moved' = moved \cup {Cur}
  /\ mpc' = Next1 /\ i' = IF i = Len(Order) THEN i ELSE i + 1
  /\ UNCHANGED <<snap, foreign, clobbered, row, journal, holder, expired, spc, fails, scans, sweeps>>

Unlink ==
  /\ mpc = "unlink"
  /\ IF Renews /\ holder # "m"
       THEN /\ loc' = [loc EXCEPT ![Cur] = IF loc[Cur] = "ST" THEN "S" ELSE loc[Cur]]
            /\ mpc' = "lost" /\ UNCHANGED <<snap, ph, i, moved>>
       ELSE /\ loc' = [loc EXCEPT ![Cur] = IF loc[Cur] = "ST" THEN "T" ELSE loc[Cur]]
            /\ moved' = moved \cup {Cur}
            /\ mpc' = Next1 /\ i' = IF i = Len(Order) THEN i ELSE i + 1
  /\ UNCHANGED <<snap, ph, foreign, clobbered, row, journal, holder, expired, spc, fails, scans, sweeps>>

Record ==
  /\ mpc = "record"
  /\ IF Journaled /\ holder # "m"
       THEN /\ mpc' = "lost" /\ UNCHANGED <<snap, ph, row, journal, holder, fails>>
       ELSE IF fails < RecordFails
         THEN /\ fails' = fails + 1 /\ mpc' = "back"
              /\ UNCHANGED <<snap, ph, row, journal, holder>>
         ELSE /\ row' = [f \in Files |-> IF f \in moved THEN "T" ELSE row[f]]
              /\ journal' = FALSE /\ holder' = "none" /\ mpc' = "done"
              /\ UNCHANGED fails
  /\ UNCHANGED <<snap, ph, loc, foreign, clobbered, expired, i, moved, spc, scans, sweeps>>

Back ==
  /\ mpc = "back"
  /\ IF Renews /\ holder # "m"
       THEN /\ mpc' = "lost" /\ UNCHANGED <<snap, ph, loc, moved, journal, holder>>
       ELSE IF moved = {}
         THEN /\ mpc' = "failed"
              /\ IF Journaled /\ holder = "m"
                   THEN journal' = FALSE /\ holder' = "none"
                   ELSE UNCHANGED <<snap, ph, journal, holder>>
              /\ UNCHANGED <<snap, ph, loc, moved>>
         ELSE \E f \in moved :
                /\ loc' = [loc EXCEPT ![f] = IF loc[f] = "T" THEN "S" ELSE loc[f]]
                /\ moved' = moved \ {f}
                /\ UNCHANGED <<snap, ph, mpc, journal, holder>>
  /\ UNCHANGED <<snap, ph, foreign, clobbered, row, expired, i, spc, fails, scans, sweeps>>

Kill ==
  /\ MoverAlive /\ mpc # "plan"
  /\ mpc' = "dead"
  /\ UNCHANGED <<snap, ph, loc, foreign, clobbered, row, journal, holder, expired, i, moved, spc, fails, scans, sweeps>>

Expire ==
  /\ journal /\ ~expired /\ holder # "none"
  /\ (holder = "m" /\ MoverAlive) => Expiry
  /\ mpc # "replace"
  /\ (holder \in Sweeps /\ spc[holder] \notin {"idle", "done"}) => SweepExpiry
  /\ expired' = TRUE
  /\ UNCHANGED <<snap, ph, loc, foreign, clobbered, row, journal, holder, mpc, i, moved, spc, fails, scans, sweeps>>

ForeignLeaves ==
  /\ ForeignGoes
  /\ \E f \in Files :
       /\ foreign[f]
       /\ foreign' = [foreign EXCEPT ![f] = FALSE]
  /\ UNCHANGED <<snap, ph, loc, clobbered, row, journal, holder, expired, mpc, i, moved, spc, fails, scans, sweeps>>

EmptyForeignAppears ==
  /\ EmptyForeign
  /\ \E f \in Files :
       /\ loc[f] = "S" /\ ~Blocked(f) /\ \A g \in Files : ph[g] # "foreign"
       /\ ph' = [ph EXCEPT ![f] = "foreign"]
  /\ UNCHANGED <<snap, loc, foreign, clobbered, row, journal, holder, expired, mpc, i, moved, spc, fails, scans, sweeps>>

ForeignAppears ==
  /\ Foreign
  /\ \E f \in Files :
       /\ loc[f] = "S" /\ ~Blocked(f) /\ \A g \in Files : ~foreign[g]
       /\ foreign' = [foreign EXCEPT ![f] = TRUE]
  /\ UNCHANGED <<snap, ph, loc, clobbered, row, journal, holder, expired, mpc, i, moved, spc, fails, scans, sweeps>>

Scan ==
  /\ scans = 0 /\ ~MoverAlive /\ SweepIdle
  /\ row' = [f \in Files |-> IF loc[f] = "ST" THEN row[f] ELSE loc[f]]
  /\ scans' = 1
  /\ UNCHANGED <<snap, ph, loc, foreign, clobbered, journal, holder, expired, mpc, i, moved, spc, fails, sweeps>>

\* ------------------------------------------------------------ v1 sweep
SweepV1 ==
  /\ Version = "v1" /\ journal /\ expired /\ spc[V1Sweep] = "idle" /\ sweeps < 3
  /\ LET loc2 == [f \in Files |-> IF loc[f] = "S" /\ ~foreign[f] THEN "T" ELSE loc[f]]
     IN /\ loc' = loc2
        /\ IF fails < RecordFails
             THEN /\ fails' = fails + 1 /\ UNCHANGED row
             ELSE /\ row' = [f \in Files |-> IF loc2[f] = "T" THEN "T" ELSE row[f]]
                  /\ UNCHANGED fails
  /\ journal' = FALSE /\ holder' = "none" /\ expired' = FALSE
  /\ spc' = [spc EXCEPT ![V1Sweep] = "done"] /\ sweeps' = sweeps + 1
  /\ UNCHANGED <<snap, ph, foreign, clobbered, mpc, i, moved, scans>>

\* --------------------------------------------------------- fixed sweep
TakeOver(s) ==
  /\ Fixed /\ journal /\ expired /\ spc[s] \in {"idle", "done"} /\ sweeps < 3
  /\ holder' = s /\ expired' = FALSE
  /\ spc' = [spc EXCEPT ![s] = "settle"] /\ sweeps' = sweeps + 1
  /\ UNCHANGED <<snap, ph, loc, foreign, clobbered, row, journal, mpc, i, moved, fails, scans>>

Removable(f) == ph[f] = "noted" \/ (RemoveAnyEmpty /\ ph[f] # "none")

Settle(s) ==
  /\ spc[s] = "settle"
  /\ loc' = [f \in Files |-> IF loc[f] = "ST" THEN "T" ELSE loc[f]]
  /\ ph' = [f \in Files |-> IF Removable(f) THEN "none" ELSE ph[f]]
  /\ clobbered' = (clobbered \/ \E f \in Files : Removable(f) /\ ph[f] = "foreign")
  /\ spc' = [spc EXCEPT ![s] = "decide"]
  /\ UNCHANGED <<snap, foreign, row, journal, holder, expired, mpc, i, moved, fails, scans, sweeps>>

Decide(s) ==
  /\ spc[s] = "decide"
  /\ spc' = [spc EXCEPT ![s] =
               IF SweepGivesUp THEN "idle"
               ELSE IF \E f \in Files : loc[f] = "S" /\ Blocked(f) THEN "back" ELSE "forward"]
  /\ UNCHANGED <<snap, ph, loc, foreign, clobbered, row, journal, holder, expired, mpc, i, moved, fails, scans, sweeps>>

SweepLost(s) == holder # s

Forward(s) ==
  /\ spc[s] = "forward"
  /\ IF ForwardRenews /\ SweepLost(s)
       THEN /\ spc' = [spc EXCEPT ![s] = "idle"] /\ UNCHANGED <<loc, clobbered, snap, ph>>
       ELSE IF \A f \in Files : loc[f] # "S"
         THEN /\ spc' = [spc EXCEPT ![s] = "rec_fwd"] /\ snap' = [snap EXCEPT ![s] = loc]
              /\ UNCHANGED <<loc, clobbered, ph>>
         ELSE \E f \in Files :
                /\ loc[f] = "S"
                /\ IF Blocked(f) /\ ~SweepReplaces
                     THEN /\ spc' = [spc EXCEPT ![s] = "back"] /\ UNCHANGED <<loc, clobbered, snap, ph>>
                     ELSE /\ loc' = [loc EXCEPT ![f] = "T"]
                          /\ clobbered' = (clobbered \/ foreign[f] \/ ph[f] = "foreign")
                          /\ ph' = [ph EXCEPT ![f] = "none"]
                          /\ UNCHANGED <<spc, snap>>
  /\ UNCHANGED <<foreign, row, journal, holder, expired, mpc, i, moved, fails, scans, sweeps>>

SweepBack(s) ==
  /\ spc[s] = "back"
  /\ IF SweepLost(s)
       THEN /\ spc' = [spc EXCEPT ![s] = "idle"] /\ UNCHANGED <<loc, snap>>
       ELSE IF \A f \in Files : loc[f] = "S"
         THEN /\ spc' = [spc EXCEPT ![s] = "rec_back"] /\ snap' = [snap EXCEPT ![s] = loc]
              /\ UNCHANGED loc
         ELSE \E f \in Files :
                /\ loc[f] # "S"
                /\ loc' = [loc EXCEPT ![f] = "S"] /\ UNCHANGED <<spc, snap>>
  /\ UNCHANGED <<ph, foreign, clobbered, row, journal, holder, expired, mpc, i, moved, fails, scans, sweeps>>

SweepRecord(s) ==
  /\ spc[s] \in {"rec_fwd", "rec_back"}
  /\ IF RecordChecksToken /\ SweepLost(s)
       THEN /\ spc' = [spc EXCEPT ![s] = "idle"] /\ UNCHANGED <<snap, ph, row, journal, holder, fails>>
       ELSE IF fails < RecordFails
         THEN /\ fails' = fails + 1 /\ spc' = [spc EXCEPT ![s] = "idle"]
              /\ UNCHANGED <<snap, ph, row, journal, holder>>
         ELSE /\ row' = [f \in Files |-> IF snap[s][f] = "ST" THEN row[f] ELSE snap[s][f]]
              /\ journal' = FALSE /\ holder' = "none"
              /\ spc' = [spc EXCEPT ![s] = "done"]
              /\ UNCHANGED fails
  /\ UNCHANGED <<snap, ph, loc, foreign, clobbered, expired, mpc, i, moved, scans, sweeps>>

Settled == ~journal /\ MoverOver /\ SweepIdle

Horizon == sweeps = 3 /\ journal /\ ~MoverAlive /\ SweepIdle

Rest == (Settled \/ (UseHorizon /\ Horizon)) /\ UNCHANGED vars

Next ==
  \/ Plan \/ Link \/ Note \/ Replace \/ Unlink \/ Record \/ Back \/ Kill
  \/ Expire \/ ForeignAppears \/ ForeignLeaves \/ EmptyForeignAppears \/ Scan
  \/ SweepV1
  \/ \E s \in Sweeps :
       TakeOver(s) \/ Settle(s) \/ Decide(s) \/ Forward(s) \/ SweepBack(s)
       \/ SweepRecord(s)
  \/ Rest

Spec == Init /\ [][Next]_vars

FilesTogether ==
  Settled => /\ \A f \in Files : loc[f] # "ST"
             /\ \A f, g \in Files : loc[f] = loc[g]

RowsAtFiles == Settled => \A f \in Files : row[f] = loc[f]

ForeignKept == ~clobbered
====
