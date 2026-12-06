---------------------------- MODULE ClusterWrite ----------------------------
(* The write step of a face cluster rebuild, read in pages, while the user
   labels and deletes faces.

   HDBSCAN put faces 1, 2 and 3 into one group.  label is the person the user
   gave a face, filed the cluster a face was filed under ("anna" for Anna's
   cluster, "u1" for the cluster person Unknown 1), suggested the cluster
   person written on a face, summed the faces whose encodings went into the
   cluster's mean, kept and labelled the faces there and their labels when
   the rebuild committed.

   Plan     api/faces/classify.py plan_clusters: HDBSCAN outside any
            transaction; the faces may be labelled or deleted after it.
   Lock     create_all_clusters: the transaction under the clustering lock;
            with Locked, lock_rebuilt_rows locks every face the rebuild reads
            that is still in the library
            (on SQLite the write transaction holds the database).
   Read     write_clusters -> api/faces/cluster_manager.py faces_to_file: the
            ids and people of the group's faces still there, PageSize faces a
            query.
   File     ClusterManager.try_add_cluster: a group with a labelled face is
            filed under that person's cluster (_split_by_person,
            _join_main_person), else under a new cluster person
            (_create_cluster_person); the UPDATEs only reach rows still there.
   Sum      encoding_sum: the encodings of the faces filed under the cluster's
            person, PageSize faces a query, for the mean.
   Label, Delete   api/faces/labels.py relabel_faces and a face deleted with
            its photo; they wait for the rebuild's locks. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Locked, PageSize, MaxUser

Faces == {1, 2, 3}
None == "none"
Gone == "gone"

VARIABLES label, alive, phase, next, seen, filed, suggested, summed, user,
          kept, labelled

vars == <<label, alive, phase, next, seen, filed, suggested, summed, user,
          kept, labelled>>

TypeOK ==
  /\ label \in [Faces -> {None, "anna"}]
  /\ alive \subseteq Faces
  /\ phase \in {"plan", "lock", "read", "file", "sum", "done"}
  /\ next \in 1..4
  /\ seen \in [Faces -> {None, "anna", Gone}]
  /\ filed \in [Faces -> {None, "anna", "u1"}]
  /\ suggested \in [Faces -> {None, "u1"}]
  /\ summed \subseteq Faces
  /\ user \in 0..MaxUser
  /\ kept \subseteq Faces
  /\ labelled \in [Faces -> {None, "anna"}]

Init ==
  /\ label = [f \in Faces |-> None]
  /\ alive = Faces
  /\ phase = "plan" /\ next = 1
  /\ seen = [f \in Faces |-> Gone]
  /\ filed = [f \in Faces |-> None]
  /\ suggested = [f \in Faces |-> None]
  /\ summed = {}
  /\ user = 0
  /\ kept = {}
  /\ labelled = [f \in Faces |-> None]

Page == {f \in Faces : f >= next /\ f < next + PageSize}

Known == {f \in Faces : seen[f] = "anna"}
Unlabelled == {f \in Faces : seen[f] = None}
Sources == IF Known # {} THEN Known ELSE Unlabelled

Plan ==
  /\ phase = "plan" /\ phase' = "lock"
  /\ UNCHANGED <<label, alive, next, seen, filed, suggested, summed, user, kept, labelled>>

Lock ==
  /\ phase = "lock" /\ phase' = "read"
  /\ UNCHANGED <<label, alive, next, seen, filed, suggested, summed, user, kept, labelled>>

Read ==
  /\ phase = "read"
  /\ seen' = [f \in Faces |-> IF f \in Page
                              THEN IF f \in alive THEN label[f] ELSE Gone
                              ELSE seen[f]]
  /\ next' = IF next + PageSize > 3 THEN 1 ELSE next + PageSize
  /\ phase' = IF next + PageSize > 3 THEN "file" ELSE "read"
  /\ UNCHANGED <<label, alive, filed, suggested, summed, user, kept, labelled>>

File ==
  /\ phase = "file" /\ phase' = "sum"
  /\ filed' = [f \in Faces |->
                 IF f \in alive /\ seen[f] # Gone
                 THEN IF Known # {} THEN "anna" ELSE "u1"
                 ELSE filed[f]]
  /\ suggested' = [f \in Faces |->
                     IF f \in alive /\ Known = {} /\ seen[f] = None
                     THEN "u1" ELSE suggested[f]]
  /\ UNCHANGED <<label, alive, next, seen, summed, user, kept, labelled>>

Sum ==
  /\ phase = "sum"
  /\ summed' = summed \cup (Page \cap Sources \cap alive)
  /\ next' = IF next + PageSize > 3 THEN 1 ELSE next + PageSize
  /\ phase' = IF next + PageSize > 3 THEN "done" ELSE "sum"
  /\ kept' = IF next + PageSize > 3 THEN alive ELSE kept
  /\ labelled' = IF next + PageSize > 3 THEN label ELSE labelled
  /\ UNCHANGED <<label, alive, seen, filed, suggested, user>>

UserMayWrite == ~Locked \/ phase \in {"plan", "lock", "done"}

Label ==
  /\ user < MaxUser /\ UserMayWrite /\ user' = user + 1
  /\ \E f \in alive :
       /\ label[f] = None
       /\ label' = [label EXCEPT ![f] = "anna"]
       /\ suggested' = [suggested EXCEPT ![f] = None]
  /\ UNCHANGED <<alive, phase, next, seen, filed, summed, kept, labelled>>

Delete ==
  /\ user < MaxUser /\ UserMayWrite /\ user' = user + 1
  /\ \E f \in alive : alive' = alive \ {f}
  /\ UNCHANGED <<label, phase, next, seen, filed, suggested, summed, kept,
                 labelled>>

Next ==
  \/ Plan \/ Lock \/ Read \/ File \/ Sum \/ Label \/ Delete
  \/ (phase = "done" /\ UNCHANGED vars)

Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Plan) /\ WF_vars(Lock) /\ WF_vars(Read)
        /\ WF_vars(File) /\ WF_vars(Sum)

Written == phase = "done"

FiledByItsLabel ==
  Written => \A f \in kept : labelled[f] = seen[f]

MeanOfItsFaces ==
  Written => summed = {f \in kept : f \in Sources}

EveryFaceFiled ==
  Written => \A f \in kept : filed[f] # None

RebuildEnds == <>Written
=============================================================================
