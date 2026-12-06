---- MODULE PhotoLinks ----
\* Promise: a photo has one link to each of its files, also when two tasks add
\* the same link at once and while an old worker still writes during the
\* upgrade, and the migration that adds the unique index never fails.
\*
\* One photo and one of its files: links is how many committed rows
\* api_photo_files has for the pair, and Writers add the link as files.add
\* does (INSERT ... ON CONFLICT DO NOTHING without a look first, because
\* nothing listens to m2m_changed of Photo.files). holds has the writers with
\* an inserted row whose transaction is still open; each also holds the ROW
\* EXCLUSIVE table lock of an INSERT.
\*
\* The migration is 0273_photo_link_unique_indexes: in one transaction it
\* locks the table (ACCESS EXCLUSIVE), deletes the repeated links and creates
\* the index. LockFirst = FALSE (mutation) leaves the lock to CREATE INDEX,
\* which takes it after the delete. Migrate = FALSE is every PostgreSQL
\* database up to 1.7.0: no index. Seed is how many links the pair starts with.
EXTENDS Naturals, FiniteSets

CONSTANTS Writers, Seed, Migrate, LockFirst

VARIABLES pcW, pcM, links, holds, locked, index

vars == <<pcW, pcM, links, holds, locked, index>>

TypeOK ==
  /\ pcW \in [Writers -> {"insert", "commit", "done"}]
  /\ pcM \in {"lock", "delete", "create", "done", "failed"}
  /\ links \in 0..(Seed + Cardinality(Writers))
  /\ holds \subseteq Writers
  /\ locked \in BOOLEAN
  /\ index \in BOOLEAN

Init ==
  /\ pcW = [w \in Writers |-> "insert"]
  /\ pcM = IF Migrate THEN (IF LockFirst THEN "lock" ELSE "delete") ELSE "done"
  /\ links = Seed
  /\ holds = {}
  /\ locked = FALSE
  /\ index = FALSE

\* files.add. With the index it waits for another open insert of the pair and
\* does nothing when there is a link; without it every insert adds a row.
Insert(w) ==
  /\ pcW[w] = "insert"
  /\ ~locked
  /\ IF index
     THEN /\ holds = {}
          /\ holds' = IF links = 0 THEN {w} ELSE {}
     ELSE holds' = holds \cup {w}
  /\ pcW' = [pcW EXCEPT ![w] = "commit"]
  /\ UNCHANGED <<pcM, links, locked, index>>

Commit(w) ==
  /\ pcW[w] = "commit"
  /\ links' = IF w \in holds THEN links + 1 ELSE links
  /\ holds' = holds \ {w}
  /\ pcW' = [pcW EXCEPT ![w] = "done"]
  /\ UNCHANGED <<pcM, locked, index>>

\* LOCK TABLE ... IN ACCESS EXCLUSIVE MODE waits for every open insert.
Lock ==
  /\ pcM = "lock"
  /\ holds = {}
  /\ locked' = TRUE
  /\ pcM' = "delete"
  /\ UNCHANGED <<pcW, links, holds, index>>

\* _delete_repeated_links sees the committed rows and keeps the oldest.
Delete ==
  /\ pcM = "delete"
  /\ links' = IF links > 1 THEN 1 ELSE links
  /\ pcM' = "create"
  /\ UNCHANGED <<pcW, holds, locked, index>>

\* CREATE UNIQUE INDEX waits for every open insert and fails on a repeated
\* link, and the commit lets the lock go.
Create ==
  /\ pcM = "create"
  /\ holds = {}
  /\ index' = (links <= 1)
  /\ pcM' = IF links <= 1 THEN "done" ELSE "failed"
  /\ locked' = FALSE
  /\ UNCHANGED <<pcW, links, holds>>

Finished ==
  /\ \A w \in Writers : pcW[w] = "done"
  /\ pcM \in {"done", "failed"}
  /\ UNCHANGED vars

Next ==
  \/ \E w \in Writers : Insert(w) \/ Commit(w)
  \/ Lock \/ Delete \/ Create
  \/ Finished

Spec == Init /\ [][Next]_vars

MigrationSucceeds == pcM # "failed"

OneLink ==
  (pcM = "done" /\ \A w \in Writers : pcW[w] = "done") => links = 1
====
