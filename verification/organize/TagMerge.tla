---- MODULE TagMerge ----
\* Promise (views/tags.py:288-312 schema: "its photos move over and the merged
\* tag is deleted"): a merge loses no photo's tag. Stated as: once nothing
\* runs, every photo a request linked to a tag (answered 200) is still linked
\* to a tag that exists.
\*
\* TagViewSet.merge (views/tags.py:297-312), no transaction (no
\* ATOMIC_REQUESTS), no lock:
\*  Get       self.get_object() for the target, the source by pk (404 if gone)
\*  Read      source.photos.all(), evaluated by tag.photos.add(*...)
\*  Add       tag.photos.add(...): the through rows (an FK error, 500, when the
\*            target was deleted meanwhile)
\*  Delete    source.delete(): the cascade drops every through row of the
\*            source, also those added after Read.
\* TagViewSet.add_photos (views/tags.py:258-267): get_object, then
\* tag.photos.add(p) (FK error, 500, if the tag is gone by then).
\*
\* Fixed = TRUE: the fix, as the code has it now (TagViewSet._lock_tags).
\* The merge runs in atomic() and locks both tags (select_for_update, in pk
\* order) before it reads the source's photos; add_photos and remove_photos
\* lock their tag in atomic() too and answer 404 when it is gone, so an add
\* waits for the merge and then fails on the deleted tag.
\* On SQLite the IMMEDIATE transaction serializes the same way. ReadOutside
\* = TRUE (mutation of the fix): the transaction, but Read before the lock.
\*
\* Renaming: a PATCH of tag "a" (TagViewSet.perform_update). Up to 1.7.0 the
\* serializer's full save wrote every column of the instance get_object
\* loaded: RGet loads it, RSave writes its photo_count back, and on a row a
\* merge has deleted Django's save falls back to an INSERT, so the tag comes
\* back. Destroying: a DELETE of tag "a" (perform_destroy), which read the
\* photo ids for the keyword write-back (DRead) before it deleted (DDelete).
\* EditLocked (the code): each is one atomic() block that locks the tag first
\* (404 when it is gone); the rename saves only the name, the delete reads
\* its photos under the lock. count is Tag.photo_count, which the
\* m2m_changed receiver recounts under the tag's lock on every add (AAdd and
\* the add of a merge).
EXTENDS Naturals, FiniteSets

CONSTANTS Crossing, Adding, Fixed, ReadOutside, Renaming, Destroying, EditLocked

Merges == IF Crossing THEN {<<"a", "b">>, <<"b", "a">>} ELSE {<<"a", "b">>}
Adds == IF Adding THEN {<<"p3", "a">>} ELSE {}

Tags == {"a", "b"}
Photos == {"p1", "p2", "p3"}
InitLinks == {<<"p1", "a">>, <<"p2", "b">>}
Src(m) == m[1]
Tgt(m) == m[2]
AddPhoto(x) == x[1]
AddTag(x) == x[2]

VARIABLES alive, links, mpc, read, apc, promised, count, rpc, rcount, dpc,
          dread, told, dropped, gone

vars == <<alive, links, mpc, read, apc, promised, count, rpc, rcount, dpc,
          dread, told, dropped, gone>>

edit == <<count, rpc, rcount, dpc, dread, told, dropped, gone>>

TypeOK ==
  /\ alive \in [Tags -> BOOLEAN]
  /\ links \subseteq Photos \X Tags
  /\ mpc \in [Merges -> {"get", "read", "add", "delete", "done", "failed"}]
  /\ read \in [Merges -> SUBSET Photos]
  /\ apc \in [Adds -> {"get", "add", "done", "failed"}]
  /\ promised \subseteq Photos
  /\ count \in [Tags -> 0..3]

Init ==
  /\ alive = [t \in Tags |-> TRUE]
  /\ links = InitLinks
  /\ mpc = [m \in Merges |-> "get"]
  /\ read = [m \in Merges |-> {}]
  /\ apc = [x \in Adds |-> "get"]
  /\ promised = {p \in Photos : \E t \in Tags : <<p, t>> \in InitLinks}
  /\ count = [t \in Tags |-> Cardinality({p \in Photos : <<p, t>> \in InitLinks})]
  /\ rpc = IF Renaming THEN "get" ELSE "done"
  /\ rcount = 0
  /\ dpc = IF Destroying THEN "get" ELSE "done"
  /\ dread = {}
  /\ told = {}
  /\ dropped = {}
  /\ gone = {}

PhotosOf(t) == {p \in Photos : <<p, t>> \in links}
Unlinked(t) == {l \in links : l[2] # t}
CountOf(t, ls) == Cardinality({p \in Photos : <<p, t>> \in ls})

MGet(m) ==
  /\ mpc[m] = "get"
  /\ IF alive[Src(m)] /\ alive[Tgt(m)]
       THEN mpc' = [mpc EXCEPT ![m] = "read"]
       ELSE mpc' = [mpc EXCEPT ![m] = "failed"]
  /\ UNCHANGED <<alive, links, read, apc, promised>> /\ UNCHANGED edit

\* Code: three autocommitted steps.
MRead(m) ==
  /\ ~Fixed /\ mpc[m] = "read"
  /\ read' = [read EXCEPT ![m] = PhotosOf(Src(m))]
  /\ mpc' = [mpc EXCEPT ![m] = "add"]
  /\ UNCHANGED <<alive, links, apc, promised>> /\ UNCHANGED edit

MAdd(m) ==
  /\ ~Fixed /\ mpc[m] = "add"
  /\ IF alive[Tgt(m)]
       THEN /\ links' = links \cup (read[m] \X {Tgt(m)})
            /\ count' = [count EXCEPT ![Tgt(m)] = CountOf(Tgt(m), links')]
            /\ mpc' = [mpc EXCEPT ![m] = "delete"]
       ELSE /\ mpc' = [mpc EXCEPT ![m] = "failed"] /\ UNCHANGED <<links, count>>
  /\ UNCHANGED <<alive, read, apc, promised>>
  /\ UNCHANGED <<rpc, rcount, dpc, dread, told, dropped, gone>>

MDelete(m) ==
  /\ ~Fixed /\ mpc[m] = "delete"
  /\ alive' = [alive EXCEPT ![Src(m)] = FALSE]
  /\ links' = Unlinked(Src(m))
  /\ gone' = gone \cup {Src(m)}
  /\ mpc' = [mpc EXCEPT ![m] = "done"]
  /\ UNCHANGED <<read, apc, promised>>
  /\ UNCHANGED <<count, rpc, rcount, dpc, dread, told, dropped>>

\* Fixed: Read (outside the lock with ReadOutside), then one locked transaction.
FRead(m) ==
  /\ Fixed /\ ReadOutside /\ mpc[m] = "read"
  /\ read' = [read EXCEPT ![m] = PhotosOf(Src(m))]
  /\ mpc' = [mpc EXCEPT ![m] = "add"]
  /\ UNCHANGED <<alive, links, apc, promised>> /\ UNCHANGED edit

FMerge(m) ==
  /\ Fixed /\ mpc[m] = (IF ReadOutside THEN "add" ELSE "read")
  /\ IF alive[Src(m)] /\ alive[Tgt(m)]
       THEN LET moved == IF ReadOutside THEN read[m] ELSE PhotosOf(Src(m))
            IN /\ links' = Unlinked(Src(m)) \cup (moved \X {Tgt(m)})
               /\ count' = [count EXCEPT ![Tgt(m)] = CountOf(Tgt(m), links')]
               /\ alive' = [alive EXCEPT ![Src(m)] = FALSE]
               /\ gone' = gone \cup {Src(m)}
               /\ mpc' = [mpc EXCEPT ![m] = "done"]
       ELSE /\ mpc' = [mpc EXCEPT ![m] = "failed"]
            /\ UNCHANGED <<links, alive, count, gone>>
  /\ UNCHANGED <<read, apc, promised>>
  /\ UNCHANGED <<rpc, rcount, dpc, dread, told, dropped>>

AGet(x) ==
  /\ apc[x] = "get"
  /\ apc' = [apc EXCEPT ![x] = IF alive[AddTag(x)] THEN "add" ELSE "failed"]
  /\ UNCHANGED <<alive, links, mpc, read, promised>> /\ UNCHANGED edit

AAdd(x) ==
  /\ apc[x] = "add"
  /\ IF alive[AddTag(x)]
       THEN /\ links' = links \cup {<<AddPhoto(x), AddTag(x)>>}
            /\ count' = [count EXCEPT ![AddTag(x)] = CountOf(AddTag(x), links')]
            /\ promised' = promised \cup {AddPhoto(x)}
            /\ apc' = [apc EXCEPT ![x] = "done"]
       ELSE /\ apc' = [apc EXCEPT ![x] = "failed"]
            /\ UNCHANGED <<links, promised, count>>
  /\ UNCHANGED <<alive, mpc, read>>
  /\ UNCHANGED <<rpc, rcount, dpc, dread, told, dropped, gone>>

\* Up to 1.7.0: get_object, then the serializer's full save.
RGet ==
  /\ ~EditLocked /\ rpc = "get"
  /\ rpc' = IF alive["a"] THEN "save" ELSE "done"
  /\ rcount' = count["a"]
  /\ UNCHANGED <<alive, links, mpc, read, apc, promised, count, dpc, dread, told, dropped, gone>>

RSave ==
  /\ rpc = "save"
  /\ alive' = [alive EXCEPT !["a"] = TRUE]
  /\ count' = [count EXCEPT !["a"] = rcount]
  /\ rpc' = "done"
  /\ UNCHANGED <<links, mpc, read, apc, promised, rcount, dpc, dread, told, dropped, gone>>

\* The code: lock the tag (404 when gone), save(update_fields=["name"]).
RLocked ==
  /\ EditLocked /\ rpc = "get"
  /\ rpc' = "done"
  /\ UNCHANGED <<alive, links, mpc, read, apc, promised, count, rcount, dpc, dread, told, dropped, gone>>

DRead ==
  /\ ~EditLocked /\ dpc = "get"
  /\ IF alive["a"]
       THEN /\ dread' = PhotosOf("a") /\ dpc' = "delete"
       ELSE /\ dpc' = "done" /\ UNCHANGED dread
  /\ UNCHANGED <<alive, links, mpc, read, apc, promised, count, rpc, rcount, told, dropped, gone>>

DDelete ==
  /\ dpc = "delete"
  /\ dropped' = dropped \cup PhotosOf("a")
  /\ told' = told \cup dread
  /\ alive' = [alive EXCEPT !["a"] = FALSE]
  /\ links' = Unlinked("a")
  /\ gone' = gone \cup {"a"}
  /\ dpc' = "done"
  /\ UNCHANGED <<mpc, read, apc, promised, count, rpc, rcount, dread>>

DLocked ==
  /\ EditLocked /\ dpc = "get"
  /\ IF alive["a"]
       THEN /\ dropped' = dropped \cup PhotosOf("a")
            /\ told' = told \cup PhotosOf("a")
            /\ alive' = [alive EXCEPT !["a"] = FALSE]
            /\ links' = Unlinked("a")
            /\ gone' = gone \cup {"a"}
       ELSE UNCHANGED <<dropped, told, alive, links, gone>>
  /\ dpc' = "done"
  /\ UNCHANGED <<mpc, read, apc, promised, count, rpc, rcount, dread>>

Next ==
  \/ \E m \in Merges : MGet(m) \/ MRead(m) \/ MAdd(m) \/ MDelete(m) \/ FRead(m) \/ FMerge(m)
  \/ \E x \in Adds : AGet(x) \/ AAdd(x)
  \/ RGet \/ RSave \/ RLocked \/ DRead \/ DDelete \/ DLocked

Spec == Init /\ [][Next]_vars

Quiet ==
  /\ \A m \in Merges : mpc[m] \in {"done", "failed"}
  /\ \A x \in Adds : apc[x] \in {"done", "failed"}
  /\ rpc = "done" /\ dpc = "done"

NoTagLost ==
  Quiet => \A p \in promised : \E t \in Tags : alive[t] /\ <<p, t>> \in links

\* A tag's stored photo_count is its number of photos once nothing runs.
CountMatches == Quiet => \A t \in Tags : alive[t] => count[t] = CountOf(t, links)

\* A tag a merge or a delete removed does not come back.
DeletedStaysGone == \A t \in gone : ~alive[t]

\* Every photo a delete takes the tag from is in its keyword write-back.
DeleteWritesEveryPhoto == Quiet => dropped \subseteq told
====
