---------------------------- MODULE MigrationBoot ----------------------------
(* runMigrations at boot with one pending migration, from the two callers in *)
(* one JS runtime: apps/mobile/src/db/DatabaseGate.tsx (UI boot) and          *)
(* apps/mobile/src/sync/background/tasks.ts runBackgroundPass (OS task); both *)
(* share openDb()'s executor. Code: packages/local-db/src/migrate.ts           *)
(* runMigrations (CREATE bookkeeping; SELECT tags; one executor.batch per     *)
(* migration ending in INSERT tag; any error -> wipeAndRebuild) and           *)
(* wipeAndRebuild (read outbox/upload_queue rows into memory; batch drop +     *)
(* rebuild; a second batch restores the rows).                                 *)
(* SingleFlight: fix, the second caller awaits the first call's promise.      *)
(* RestoreInBatch: fix, the restore is part of the drop+rebuild batch.        *)
(* Broken: the pending migration itself fails, a legitimate wipe.             *)
(* MetaInBatch: code (#3177), the PRESERVED_META_KEYS rows of app_meta (the   *)
(* account and the logout marker) are read with the outbox and written back   *)
(* inside the drop+rebuild batch; FALSE drops them with the table.            *)
EXTENDS Naturals
CONSTANTS SingleFlight, RestoreInBatch, Broken, MaxKills, MetaInBatch
Runners == {"gate", "bg"}
VARIABLES applied, data, outbox, pc, seen, mem, spurious, kills, meta, memMeta
vars == <<applied, data, outbox, pc, seen, mem, spurious, kills, meta, memMeta>>
Pcs == {"create", "read", "batch", "wread", "wdrop", "wrestore", "done"}
TypeOK == /\ applied \in BOOLEAN /\ data \in BOOLEAN /\ outbox \in BOOLEAN
          /\ pc \in [Runners -> Pcs] /\ seen \in [Runners -> BOOLEAN]
          /\ mem \in [Runners -> BOOLEAN] /\ spurious \in BOOLEAN /\ kills \in 0..MaxKills
          /\ meta \in BOOLEAN /\ memMeta \in [Runners -> BOOLEAN]
Init == /\ applied = FALSE /\ data = TRUE /\ outbox = TRUE
        /\ pc = [r \in Runners |-> "create"] /\ seen = [r \in Runners |-> FALSE]
        /\ mem = [r \in Runners |-> FALSE] /\ spurious = FALSE /\ kills = 0
        /\ meta = TRUE /\ memMeta = [r \in Runners |-> FALSE]
May(r) == ~SingleFlight \/ r = "gate" \/ pc["gate"] = "done"
Go(r, p) == pc' = [pc EXCEPT ![r] = p]
(* executor.exec(CREATE_BOOKKEEPING) *)
Create(r) == /\ pc[r] = "create" /\ May(r) /\ Go(r, "read")
             /\ UNCHANGED <<applied, data, outbox, seen, mem, spurious, kills, meta, memMeta>>
(* appliedTags(executor) *)
Read(r) == /\ pc[r] = "read" /\ seen' = [seen EXCEPT ![r] = applied] /\ Go(r, "batch")
           /\ UNCHANGED <<applied, data, outbox, mem, spurious, kills, meta, memMeta>>
(* executor.batch(applyStatements(m)): rolls back on any error *)
Batch(r) == /\ pc[r] = "batch"
            /\ IF seen[r] THEN Go(r, "done") /\ UNCHANGED <<applied, spurious>>
               ELSE IF applied \/ Broken
                    THEN Go(r, "wread") /\ spurious' = (spurious \/ ~Broken) /\ UNCHANGED applied
                    ELSE Go(r, "done") /\ applied' = TRUE /\ UNCHANGED spurious
            /\ UNCHANGED <<data, outbox, seen, mem, kills, meta, memMeta>>
(* wipeAndRebuild: readRows(PRESERVED_TABLES), preservedMeta *)
WRead(r) == /\ pc[r] = "wread" /\ mem' = [mem EXCEPT ![r] = outbox] /\ Go(r, "wdrop")
            /\ memMeta' = [memMeta EXCEPT ![r] = meta]
            /\ UNCHANGED <<applied, data, outbox, seen, spurious, kills, meta>>
(* executor.batch([...drops, CREATE_BOOKKEEPING, ...rebuild, ...meta]) *)
WDrop(r) == /\ pc[r] = "wdrop" /\ data' = FALSE /\ applied' = TRUE
            /\ meta' = (MetaInBatch /\ memMeta[r])
            /\ IF RestoreInBatch THEN outbox' = mem[r] /\ Go(r, "done")
               ELSE outbox' = FALSE /\ Go(r, "wrestore")
            /\ UNCHANGED <<seen, mem, spurious, kills, memMeta>>
(* executor.batch(restores) *)
WRestore(r) == /\ pc[r] = "wrestore" /\ outbox' = (outbox \/ mem[r]) /\ Go(r, "done")
               /\ UNCHANGED <<applied, data, seen, mem, spurious, kills, meta, memMeta>>
(* the app is killed; both callers start over on the next launch *)
Kill == /\ kills < MaxKills /\ kills' = kills + 1
        /\ pc' = [r \in Runners |-> "create"] /\ mem' = [r \in Runners |-> FALSE]
        /\ memMeta' = [r \in Runners |-> FALSE]
        /\ UNCHANGED <<applied, data, outbox, seen, spurious, meta>>
Next == Kill \/ \E r \in Runners : Create(r) \/ Read(r) \/ Batch(r) \/ WRead(r) \/ WDrop(r) \/ WRestore(r)
Spec == Init /\ [][Next]_vars
NoSpuriousWipe == ~spurious
OutboxKept == (\A r \in Runners : pc[r] # "wrestore") => outbox
MetaKept == meta
=============================================================================
