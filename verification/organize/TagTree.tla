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
\*  Import   the scan's nest_tags_from_paths: for a HierarchicalSubject
\*           path, the last name that already is a tag (IGet reads it), then
\*           get_or_create of the names after it, chained under it; no owner
\*           lock. A tag the import creates gets its parent in its INSERT;
\*           the foreign key is checked at commit (PostgreSQL: DEFERRABLE
\*           INITIALLY DEFERRED), so a parent deleted meanwhile fails that
\*           path (ICommit; the scan then links the keyword flat). An
\*           existing tag is never re-parented, no name before it created.
\*           "n" is the tag a scan creates; a path whose existing leaf was
\*           deleted meanwhile creates a new row, which is left out here.
\*  Handover api/accounts/deletion.py _hand_over_unique_rows when u1 is
\*           deleted, in one transaction that holds u1's User row (u1's
\*           locked requests wait for it and fail after it): u1's tag "a"
\*           has the name of "d", a tag of the deleted account. HLock reads
\*           the colliding names and locks a and d (_lock_tags, FOR UPDATE);
\*           HMove moves a's tags inside into d (children.update); HDelete
\*           deletes a (Django's RESTRICT check reads a's tags inside) and
\*           gives every tag of u1 to the deleted account. The scan's INSERT
\*           of a tag inside a checks its foreign key with FOR KEY SHARE on
\*           a, which waits for the FOR UPDATE lock: ICommit of a path under
\*           a cannot run between HLock and the end of the handover. Its
\*           writes are seen by others only when it ends, so SameOwner is
\*           checked outside it.
\* Tag.parent is on_delete=RESTRICT: deleting a tag that still has tags
\* inside raises RestrictedError and the request fails (restricted).
\* Every write of Tag.parent but the import's INSERT holds the owner's lock,
\* so OwnerLock = TRUE makes each Locked step one step. On SQLite the
\* IMMEDIATE transaction serializes the same way.
\*
\* Switches (TRUE is the code): OwnerLock (FALSE: the move's check and its
\* write are two steps, no lock between), Reparent (FALSE: a delete leaves
\* the tags inside pointing at it), Lift (FALSE: a merge into a tag inside
\* the source does not move the target up first), OwnerCheck (FALSE: the
\* parent's owner is not compared), ReparentExisting (TRUE: the import moves
\* an existing tag under the path's parent), HandoverMoves (FALSE: the
\* handover deletes a without moving its tags inside), HandoverLock (FALSE:
\* the handover does not lock a, so a scan can nest a tag in a between the
\* move and the delete).
EXTENDS Naturals, FiniteSets

CONSTANTS OwnerLock, Reparent, Lift, OwnerCheck, ReparentExisting, HandoverMoves,
          HandoverLock

None == "none"
Tags == {"a", "b", "c", "d", "f", "n"}
Fresh == {"n"}
Owner0 == [t \in Tags |-> CASE t = "f" -> "u2" [] t = "d" -> "del" [] OTHER -> "u1"]
Owners == {"u1", "u2", "del"}
HandSrc == "a"
HandHeld == "d"

Moves == {<<"a", "b">>, <<"b", "a">>, <<"c", "f">>}
Merges == {<<"a", "c">>}
Deletes == {"b"}
Imports == {<<"b", "n">>, <<"c", "a">>, <<"a", "n">>}

Child(x) == x[1]
Par(x) == x[2]
Src(x) == x[1]
Tgt(x) == x[2]
ImportParent(x) == x[1]
Leaf(x) == x[2]

VARIABLES alive, parent, mpc, ok, xpc, dpc, ipc, owner, hpc, restricted

vars == <<alive, parent, mpc, ok, xpc, dpc, ipc, owner, hpc, restricted>>

Live == hpc # "done"
Holding == hpc \in {"move", "delete"}
Frozen == <<owner, hpc, restricted>>

RECURSIVE Up(_, _)
Up(t, k) ==
  IF k = 0 \/ parent[t] = None THEN {}
  ELSE {parent[t]} \cup Up(parent[t], k - 1)

Above(t) == Up(t, Cardinality(Tags))
Subtree(t) == {t} \cup {s \in Tags : alive[s] /\ t \in Above(s)}
ChildrenOf(t) == {s \in Tags : alive[s] /\ parent[s] = t}
SameOwnerOk(t, p) == ~OwnerCheck \/ owner[t] = owner[p]
HasInside(t, par) == \E s \in Tags : alive[s] /\ s # t /\ par[s] = t
CanHold(t, p) == alive[t] /\ alive[p] /\ SameOwnerOk(t, p) /\ p \notin Subtree(t)

TypeOK ==
  /\ alive \in [Tags -> BOOLEAN]
  /\ parent \in [Tags -> Tags \cup {None}]
  /\ mpc \in [Moves -> {"get", "lock", "write", "done", "failed"}]
  /\ ok \in [Moves -> BOOLEAN]
  /\ xpc \in [Merges -> {"get", "lock", "done", "failed"}]
  /\ dpc \in [Deletes -> {"get", "lock", "done", "failed"}]
  /\ ipc \in [Imports -> {"get", "commit", "done", "failed"}]
  /\ owner \in [Tags -> Owners]
  /\ hpc \in {"run", "move", "delete", "done", "failed"}
  /\ restricted \in BOOLEAN

Init ==
  /\ alive = [t \in Tags |-> t # "n"]
  /\ parent = [t \in Tags |-> IF t = "c" THEN "a" ELSE None]
  /\ mpc = [m \in Moves |-> "get"]
  /\ ok = [m \in Moves |-> FALSE]
  /\ xpc = [x \in Merges |-> "get"]
  /\ dpc = [d \in Deletes |-> "get"]
  /\ ipc = [i \in Imports |-> "get"]
  /\ owner = Owner0
  /\ hpc = "run"
  /\ restricted = FALSE

MGet(m) ==
  /\ mpc[m] = "get"
  /\ mpc' = [mpc EXCEPT ![m] =
       IF Live /\ alive[Child(m)] /\ alive[Par(m)] /\ SameOwnerOk(Child(m), Par(m))
         THEN "lock" ELSE "failed"]
  /\ UNCHANGED <<alive, parent, ok, xpc, dpc, ipc>> /\ UNCHANGED Frozen

MLocked(m) ==
  /\ OwnerLock /\ mpc[m] = "lock" /\ ~Holding
  /\ IF Live /\ CanHold(Child(m), Par(m))
       THEN /\ parent' = [parent EXCEPT ![Child(m)] = Par(m)]
            /\ mpc' = [mpc EXCEPT ![m] = "done"]
       ELSE /\ mpc' = [mpc EXCEPT ![m] = "failed"]
            /\ UNCHANGED parent
  /\ UNCHANGED <<alive, ok, xpc, dpc, ipc>> /\ UNCHANGED Frozen

MCheck(m) ==
  /\ ~OwnerLock /\ mpc[m] = "lock"
  /\ ok' = [ok EXCEPT ![m] = CanHold(Child(m), Par(m))]
  /\ mpc' = [mpc EXCEPT ![m] = "write"]
  /\ UNCHANGED <<alive, parent, xpc, dpc, ipc>> /\ UNCHANGED Frozen

MWrite(m) ==
  /\ mpc[m] = "write"
  /\ IF ok[m] /\ alive[Child(m)]
       THEN /\ parent' = [parent EXCEPT ![Child(m)] = Par(m)]
            /\ mpc' = [mpc EXCEPT ![m] = "done"]
       ELSE /\ mpc' = [mpc EXCEPT ![m] = "failed"]
            /\ UNCHANGED parent
  /\ UNCHANGED <<alive, ok, xpc, dpc, ipc>> /\ UNCHANGED Frozen

DGet(d) ==
  /\ dpc[d] = "get"
  /\ dpc' = [dpc EXCEPT ![d] = IF Live /\ alive[d] THEN "lock" ELSE "failed"]
  /\ UNCHANGED <<alive, parent, mpc, ok, xpc, ipc>> /\ UNCHANGED Frozen

DLocked(d) ==
  /\ dpc[d] = "lock" /\ ~Holding
  /\ LET moved == IF Reparent
                     THEN [t \in Tags |->
                             IF t \in ChildrenOf(d) THEN parent[d] ELSE parent[t]]
                     ELSE parent
     IN CASE ~Live \/ ~alive[d] ->
               /\ dpc' = [dpc EXCEPT ![d] = "failed"]
               /\ UNCHANGED <<alive, parent, restricted>>
          [] HasInside(d, moved) ->
               /\ dpc' = [dpc EXCEPT ![d] = "failed"]
               /\ restricted' = TRUE
               /\ UNCHANGED <<alive, parent>>
          [] OTHER ->
               /\ parent' = moved
               /\ alive' = [alive EXCEPT ![d] = FALSE]
               /\ dpc' = [dpc EXCEPT ![d] = "done"]
               /\ UNCHANGED restricted
  /\ UNCHANGED <<mpc, ok, xpc, ipc, owner, hpc>>

XGet(x) ==
  /\ xpc[x] = "get"
  /\ xpc' = [xpc EXCEPT ![x] = IF Live /\ alive[Src(x)] /\ alive[Tgt(x)] THEN "lock" ELSE "failed"]
  /\ UNCHANGED <<alive, parent, mpc, ok, dpc, ipc>> /\ UNCHANGED Frozen

Lifted(x) ==
  IF Lift /\ Tgt(x) \in Subtree(Src(x))
    THEN [parent EXCEPT ![Tgt(x)] = parent[Src(x)]]
    ELSE parent

XLocked(x) ==
  /\ xpc[x] = "lock" /\ ~Holding
  /\ IF Live /\ alive[Src(x)] /\ alive[Tgt(x)]
       THEN LET lifted == Lifted(x)
            IN /\ parent' = [t \in Tags |->
                               IF alive[t] /\ lifted[t] = Src(x)
                                 THEN Tgt(x) ELSE lifted[t]]
               /\ alive' = [alive EXCEPT ![Src(x)] = FALSE]
               /\ xpc' = [xpc EXCEPT ![x] = "done"]
       ELSE /\ xpc' = [xpc EXCEPT ![x] = "failed"]
            /\ UNCHANGED <<alive, parent>>
  /\ UNCHANGED <<mpc, ok, dpc, ipc>> /\ UNCHANGED Frozen

IGet(i) ==
  /\ ipc[i] = "get"
  /\ ipc' = [ipc EXCEPT ![i] = IF Live /\ alive[ImportParent(i)] THEN "commit" ELSE "failed"]
  /\ UNCHANGED <<alive, parent, mpc, ok, xpc, dpc>> /\ UNCHANGED Frozen

ICommit(i) ==
  /\ ipc[i] = "commit"
  /\ ~(HandoverLock /\ Holding /\ ImportParent(i) = HandSrc)
  /\ CASE ~Live ->
            /\ ipc' = [ipc EXCEPT ![i] = "failed"]
            /\ UNCHANGED <<alive, parent>>
       [] alive[Leaf(i)] /\ ReparentExisting ->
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
  /\ UNCHANGED <<mpc, ok, xpc, dpc>> /\ UNCHANGED Frozen

HandOverOwners == [t \in Tags |-> IF owner[t] = "u1" THEN "del" ELSE owner[t]]

HLock ==
  /\ hpc = "run"
  /\ IF alive[HandSrc]
       THEN /\ hpc' = "move"
            /\ UNCHANGED owner
       ELSE /\ owner' = HandOverOwners
            /\ hpc' = "done"
  /\ UNCHANGED <<alive, parent, restricted, mpc, ok, xpc, dpc, ipc>>

HMove ==
  /\ hpc = "move"
  /\ parent' = IF HandoverMoves
                  THEN [t \in Tags |->
                          IF alive[t] /\ parent[t] = HandSrc THEN HandHeld ELSE parent[t]]
                  ELSE parent
  /\ hpc' = "delete"
  /\ UNCHANGED <<alive, owner, restricted, mpc, ok, xpc, dpc, ipc>>

HDelete ==
  /\ hpc = "delete"
  /\ IF HasInside(HandSrc, parent)
       THEN /\ hpc' = "failed"
            /\ restricted' = TRUE
            /\ UNCHANGED <<alive, owner>>
       ELSE /\ alive' = [alive EXCEPT ![HandSrc] = FALSE]
            /\ owner' = HandOverOwners
            /\ hpc' = "done"
            /\ UNCHANGED restricted
  /\ UNCHANGED <<parent, mpc, ok, xpc, dpc, ipc>>

Next ==
  \/ \E m \in Moves : MGet(m) \/ MLocked(m) \/ MCheck(m) \/ MWrite(m)
  \/ \E d \in Deletes : DGet(d) \/ DLocked(d)
  \/ \E x \in Merges : XGet(x) \/ XLocked(x)
  \/ \E i \in Imports : IGet(i) \/ ICommit(i)
  \/ HLock \/ HMove \/ HDelete

Spec == Init /\ [][Next]_vars

NoCycle == \A t \in Tags : alive[t] => t \notin Above(t)

NoOrphan == \A t \in Tags : alive[t] /\ parent[t] # None => alive[parent[t]]

SameOwner ==
  ~Holding => \A t \in Tags : alive[t] /\ parent[t] # None => owner[parent[t]] = owner[t]

NoRestrictedDelete == ~restricted
====
