---- MODULE TagTree ----
\* Promises of nested tags (Tag.parent, api/models/tag.py):
\*  NoCycle     no tag is inside itself, however deep;
\*  NoOrphan    a tag's parent exists;
\*  SameOwner   a tag's parent belongs to the tag's owner.
\*
\* Actors, each a request of apps/backend/api/views/tags.py:
\*  Move     PATCH {parent}: get_object and the serializer's OwnedTagField
\*           (MGet, no lock), then in one atomic() block
\*           tag_edits.check_parent (lock_account: the owner's User row,
\*           then the tree read, the parent's owner and the cycle check)
\*           and _lock_tags + save(update_fields=["parent"]) (MLocked)
\*  Delete   perform_destroy: lock_account, the children read under it,
\*           _lock_tags of the tag and its children, children.update to the
\*           tag's parent, delete (DLocked)
\*  Merge    merge: lock_account, TagTree.of, _lock_tags, take_children
\*           (a target inside the source first takes the source's place),
\*           the photos, source.delete (XLocked)
\*  Import   the scan's nest_tags_from_paths: get_or_create of each name of
\*           a HierarchicalSubject path, no owner lock. A tag the import
\*           creates gets the path's parent in its INSERT; the foreign key
\*           is checked at commit (PostgreSQL: DEFERRABLE INITIALLY
\*           DEFERRED), so a parent deleted meanwhile fails the scan's
\*           transaction (ICommit). An existing tag is never re-parented.
\*           "n" is the tag a scan creates; a path whose existing leaf was
\*           deleted meanwhile creates a new row, which is left out here.
\* Every write of Tag.parent but the import's INSERT holds the owner's lock,
\* so OwnerLock = TRUE makes each Locked step one step. On SQLite the
\* IMMEDIATE transaction serializes the same way.
\*
\* Switches (TRUE is the code): OwnerLock (FALSE: the move's check and its
\* write are two steps, no lock between), Reparent (FALSE: a delete leaves
\* the tags inside pointing at it), Lift (FALSE: a merge into a tag inside
\* the source does not move the target up first), OwnerCheck (FALSE: the
\* parent's owner is not compared), ReparentExisting (TRUE: the import moves
\* an existing tag under the path's parent).
EXTENDS Naturals, FiniteSets

CONSTANTS OwnerLock, Reparent, Lift, OwnerCheck, ReparentExisting

None == "none"
Tags == {"a", "b", "c", "f", "n"}
Fresh == {"n"}
Owner == [t \in Tags |-> IF t = "f" THEN "u2" ELSE "u1"]

Moves == {<<"a", "b">>, <<"b", "a">>, <<"c", "f">>}
Merges == {<<"a", "c">>}
Deletes == {"b"}
Imports == {<<"b", "n">>, <<"c", "a">>}

Child(x) == x[1]
Par(x) == x[2]
Src(x) == x[1]
Tgt(x) == x[2]
ImportParent(x) == x[1]
Leaf(x) == x[2]

VARIABLES alive, parent, mpc, ok, xpc, dpc, ipc

vars == <<alive, parent, mpc, ok, xpc, dpc, ipc>>

RECURSIVE Up(_, _)
Up(t, k) ==
  IF k = 0 \/ parent[t] = None THEN {}
  ELSE {parent[t]} \cup Up(parent[t], k - 1)

Above(t) == Up(t, Cardinality(Tags))
Subtree(t) == {t} \cup {s \in Tags : alive[s] /\ t \in Above(s)}
ChildrenOf(t) == {s \in Tags : alive[s] /\ parent[s] = t}
SameOwnerOk(t, p) == ~OwnerCheck \/ Owner[t] = Owner[p]
CanHold(t, p) == alive[t] /\ alive[p] /\ SameOwnerOk(t, p) /\ p \notin Subtree(t)

TypeOK ==
  /\ alive \in [Tags -> BOOLEAN]
  /\ parent \in [Tags -> Tags \cup {None}]
  /\ mpc \in [Moves -> {"get", "lock", "write", "done", "failed"}]
  /\ ok \in [Moves -> BOOLEAN]
  /\ xpc \in [Merges -> {"get", "lock", "done", "failed"}]
  /\ dpc \in [Deletes -> {"get", "lock", "done", "failed"}]
  /\ ipc \in [Imports -> {"get", "commit", "done", "failed"}]

Init ==
  /\ alive = [t \in Tags |-> t # "n"]
  /\ parent = [t \in Tags |-> IF t = "c" THEN "a" ELSE None]
  /\ mpc = [m \in Moves |-> "get"]
  /\ ok = [m \in Moves |-> FALSE]
  /\ xpc = [x \in Merges |-> "get"]
  /\ dpc = [d \in Deletes |-> "get"]
  /\ ipc = [i \in Imports |-> "get"]

MGet(m) ==
  /\ mpc[m] = "get"
  /\ mpc' = [mpc EXCEPT ![m] =
       IF alive[Child(m)] /\ alive[Par(m)] /\ SameOwnerOk(Child(m), Par(m))
         THEN "lock" ELSE "failed"]
  /\ UNCHANGED <<alive, parent, ok, xpc, dpc, ipc>>

MLocked(m) ==
  /\ OwnerLock /\ mpc[m] = "lock"
  /\ IF CanHold(Child(m), Par(m))
       THEN /\ parent' = [parent EXCEPT ![Child(m)] = Par(m)]
            /\ mpc' = [mpc EXCEPT ![m] = "done"]
       ELSE /\ mpc' = [mpc EXCEPT ![m] = "failed"]
            /\ UNCHANGED parent
  /\ UNCHANGED <<alive, ok, xpc, dpc, ipc>>

MCheck(m) ==
  /\ ~OwnerLock /\ mpc[m] = "lock"
  /\ ok' = [ok EXCEPT ![m] = CanHold(Child(m), Par(m))]
  /\ mpc' = [mpc EXCEPT ![m] = "write"]
  /\ UNCHANGED <<alive, parent, xpc, dpc, ipc>>

MWrite(m) ==
  /\ mpc[m] = "write"
  /\ IF ok[m] /\ alive[Child(m)]
       THEN /\ parent' = [parent EXCEPT ![Child(m)] = Par(m)]
            /\ mpc' = [mpc EXCEPT ![m] = "done"]
       ELSE /\ mpc' = [mpc EXCEPT ![m] = "failed"]
            /\ UNCHANGED parent
  /\ UNCHANGED <<alive, ok, xpc, dpc, ipc>>

DGet(d) ==
  /\ dpc[d] = "get"
  /\ dpc' = [dpc EXCEPT ![d] = IF alive[d] THEN "lock" ELSE "failed"]
  /\ UNCHANGED <<alive, parent, mpc, ok, xpc, ipc>>

DLocked(d) ==
  /\ dpc[d] = "lock"
  /\ IF alive[d]
       THEN /\ parent' = IF Reparent
                           THEN [t \in Tags |->
                                   IF t \in ChildrenOf(d) THEN parent[d] ELSE parent[t]]
                           ELSE parent
            /\ alive' = [alive EXCEPT ![d] = FALSE]
            /\ dpc' = [dpc EXCEPT ![d] = "done"]
       ELSE /\ dpc' = [dpc EXCEPT ![d] = "failed"]
            /\ UNCHANGED <<alive, parent>>
  /\ UNCHANGED <<mpc, ok, xpc, ipc>>

XGet(x) ==
  /\ xpc[x] = "get"
  /\ xpc' = [xpc EXCEPT ![x] = IF alive[Src(x)] /\ alive[Tgt(x)] THEN "lock" ELSE "failed"]
  /\ UNCHANGED <<alive, parent, mpc, ok, dpc, ipc>>

Lifted(x) ==
  IF Lift /\ Tgt(x) \in Subtree(Src(x))
    THEN [parent EXCEPT ![Tgt(x)] = parent[Src(x)]]
    ELSE parent

XLocked(x) ==
  /\ xpc[x] = "lock"
  /\ IF alive[Src(x)] /\ alive[Tgt(x)]
       THEN LET lifted == Lifted(x)
            IN /\ parent' = [t \in Tags |->
                               IF alive[t] /\ lifted[t] = Src(x)
                                 THEN Tgt(x) ELSE lifted[t]]
               /\ alive' = [alive EXCEPT ![Src(x)] = FALSE]
               /\ xpc' = [xpc EXCEPT ![x] = "done"]
       ELSE /\ xpc' = [xpc EXCEPT ![x] = "failed"]
            /\ UNCHANGED <<alive, parent>>
  /\ UNCHANGED <<mpc, ok, dpc, ipc>>

IGet(i) ==
  /\ ipc[i] = "get"
  /\ ipc' = [ipc EXCEPT ![i] = IF alive[ImportParent(i)] THEN "commit" ELSE "failed"]
  /\ UNCHANGED <<alive, parent, mpc, ok, xpc, dpc>>

ICommit(i) ==
  /\ ipc[i] = "commit"
  /\ CASE alive[Leaf(i)] /\ ReparentExisting ->
            /\ parent' = [parent EXCEPT ![Leaf(i)] = ImportParent(i)]
            /\ ipc' = [ipc EXCEPT ![i] = "done"]
            /\ UNCHANGED alive
       [] alive[Leaf(i)] ->
            /\ ipc' = [ipc EXCEPT ![i] = "done"]
            /\ UNCHANGED <<alive, parent>>
       [] Leaf(i) \notin Fresh ->
            /\ ipc' = [ipc EXCEPT ![i] = "done"]
            /\ UNCHANGED <<alive, parent>>
       [] alive[ImportParent(i)] ->
            /\ alive' = [alive EXCEPT ![Leaf(i)] = TRUE]
            /\ parent' = [parent EXCEPT ![Leaf(i)] = ImportParent(i)]
            /\ ipc' = [ipc EXCEPT ![i] = "done"]
       [] OTHER ->
            /\ ipc' = [ipc EXCEPT ![i] = "failed"]
            /\ UNCHANGED <<alive, parent>>
  /\ UNCHANGED <<mpc, ok, xpc, dpc>>

Next ==
  \/ \E m \in Moves : MGet(m) \/ MLocked(m) \/ MCheck(m) \/ MWrite(m)
  \/ \E d \in Deletes : DGet(d) \/ DLocked(d)
  \/ \E x \in Merges : XGet(x) \/ XLocked(x)
  \/ \E i \in Imports : IGet(i) \/ ICommit(i)

Spec == Init /\ [][Next]_vars

NoCycle == \A t \in Tags : alive[t] => t \notin Above(t)

NoOrphan == \A t \in Tags : alive[t] /\ parent[t] # None => alive[parent[t]]

SameOwner == \A t \in Tags : alive[t] /\ parent[t] # None => Owner[parent[t]] = Owner[t]
====
