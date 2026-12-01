--------------------------- MODULE ClusteringGate ---------------------------
(* Two rebuilds of one user's clusters (classify.create_all_clusters): both  *)
(* may be queued (views.faces start, enqueue_unique_followups after Scan     *)
(* Faces, upload_followups.cluster_new_faces via enqueue_followup with       *)
(* exclusive=False after a _busy read). Each takes watermark =               *)
(* latest_face_id and plans (HDBSCAN) outside any transaction, then in one   *)
(* transaction: lock_clustering (select_for_update / SQLite IMMEDIATE),      *)
(* delete_clustered_people, delete_clusters, write_clusters,                 *)
(* record_clustering(watermark) -- an unconditional UPDATE.                  *)
(* Locked = FALSE is the mutation: delete and write as separate steps.       *)
(* SkipStale = TRUE is the code since 1.8.0: under the lock, a rebuild whose *)
(* watermark is below the recorded one while a face between the two exists  *)
(* (clustering_gate.newer_clustering_recorded; faces are never deleted here) *)
(* changes nothing, and record_clustering keeps the greater watermark.       *)
(* SkipStale = FALSE is the code before it: an unconditional UPDATE.         *)
EXTENDS Naturals, FiniteSets
CONSTANTS Rebuilds, MaxFaces, Locked, SkipStale
VARIABLES faces, pc, plan, clusteredUpTo, watermark, lockHolder
vars == <<faces, pc, plan, clusteredUpTo, watermark, lockHolder>>
TypeOK == /\ faces \in 0..MaxFaces /\ pc \in [Rebuilds -> {"idle", "planned", "deleted", "done"}]
          /\ clusteredUpTo \in 0..MaxFaces /\ watermark \in 0..MaxFaces
Init == /\ faces = 0 /\ pc = [r \in Rebuilds |-> "idle"] /\ plan = [r \in Rebuilds |-> 0]
        /\ clusteredUpTo = 0 /\ watermark = 0 /\ lockHolder = {}
AddFace == /\ faces < MaxFaces /\ faces' = faces + 1 /\ UNCHANGED <<pc, plan, clusteredUpTo, watermark, lockHolder>>
Plan(r) == /\ pc[r] = "idle" /\ plan' = [plan EXCEPT ![r] = faces] /\ pc' = [pc EXCEPT ![r] = "planned"]
           /\ UNCHANGED <<faces, clusteredUpTo, watermark, lockHolder>>
Stale(r) == SkipStale /\ watermark > plan[r]
Commit(r) == /\ Locked /\ pc[r] = "planned"
             /\ pc' = [pc EXCEPT ![r] = "done"]
             /\ IF Stale(r)
                  THEN UNCHANGED <<clusteredUpTo, watermark>>
                  ELSE /\ clusteredUpTo' = plan[r]
                       /\ watermark' = IF SkipStale /\ watermark > plan[r] THEN watermark ELSE plan[r]
             /\ UNCHANGED <<faces, plan, lockHolder>>
Delete(r) == /\ ~Locked /\ pc[r] = "planned" /\ lockHolder' = lockHolder \cup {r}
             /\ pc' = [pc EXCEPT ![r] = "deleted"] /\ clusteredUpTo' = 0
             /\ UNCHANGED <<faces, plan, watermark>>
Write(r) == /\ pc[r] = "deleted" /\ lockHolder' = lockHolder \ {r}
            /\ clusteredUpTo' = plan[r] /\ watermark' = plan[r] /\ pc' = [pc EXCEPT ![r] = "done"]
            /\ UNCHANGED <<faces, plan>>
Next == AddFace \/ \E r \in Rebuilds : Plan(r) \/ Commit(r) \/ Delete(r) \/ Write(r)
Spec == Init /\ [][Next]_vars
NoInterleavedRebuild == Cardinality(lockHolder) <= 1
NotNewMeansClustered == watermark <= clusteredUpTo
WatermarkMonotone == [][watermark' >= watermark]_vars
ClustersNeverOlder == [][clusteredUpTo' >= clusteredUpTo]_vars
=============================================================================
