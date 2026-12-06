----------------------------- MODULE AlbumMerge -----------------------------
(* Merge and delete user albums in bulk (POST /api/albums/user/merge/ and
   /api/albums/user/bulk-delete/, apps/backend/api/albums/merging.py), one
   transaction each, against a contributor adding a photo (_add_photos) and
   the owner turning that contributor into a viewer (_set_role), on
   PostgreSQL row locks.

   Albums A and B belong to one owner; X is a member of either, of both or
   of none. m1 merges A into B, m2 merges B into A, del deletes B.

   Member locks   with MembersFirst, _lock_owned_albums: select_for_update
                  of every member row of the albums, in album order.
   Album locks    select_for_update of the albums, in album order with
                  OneLock, else the target first and the sources after (the
                  first version). A lock on an album that is gone answers
                  404 and rolls back.
   Move           the target's member rows (select_for_update) and the
                  source's (deleted with it) wait for their locks; the
                  members join the target (a contributor of a source becomes
                  one of the target; with FreshUpgrade, take_out_contributions
                  first takes a viewer's photos out of the target, as
                  _set_role does); the source's photo links join it (with
                  VouchedOnly only the owner's photos and those a current
                  contributor of that source added); the source is deleted.
   Add            _add_photos: role_of(lock=True), the role check, the link
                  insert (FOR KEY SHARE on the album row), the commit.
   SetRole        _set_role: the member row lock, the new role, take_out
                  (lock_album) of X's photos, the commit.

   A link of X's records whether it was made while X was a contributor of
   the album it is in (`ok`). *)
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS TwoMerges, WithDelete, WithAdd, WithRole, OneLock, MembersFirst,
          VouchedOnly, FreshUpgrade

Albums == {"A", "B"}
Ord == <<"A", "B">>
Roles == {"none", "viewer", "contributor"}
Merges == {"m1", "m2", "del"}
Procs == Merges \cup {"add", "role"}
Free == "free"
Target(m) == CASE m = "m1" -> "B" [] m = "m2" -> "A" [] OTHER -> "none"
Source(m) == CASE m = "m1" -> "A" [] m = "m2" -> "B" [] OTHER -> "B"
Involved(m) == {Source(m)} \cup (IF Target(m) = "none" THEN {} ELSE {Target(m)})
InOrder(s) == SelectSeq(Ord, LAMBDA a : a \in s)
MemOrder(m) == InOrder(Involved(m))
AlbOrder(m) ==
  IF OneLock \/ Target(m) = "none" THEN MemOrder(m) ELSE <<Target(m), Source(m)>>
Active(p) == CASE p = "m1" -> TRUE [] p = "m2" -> TwoMerges [] p = "del" -> WithDelete
             [] p = "add" -> WithAdd [] OTHER -> WithRole

VARIABLES alive, role, links, albLock, keyShare, memLock, pc, idx, addOk, pnTaken

vars == <<alive, role, links, albLock, keyShare, memLock, pc, idx, addOk, pnTaken>>

Link(a, p, by, ok) == [a |-> a, p |-> p, by |-> by, ok |-> ok]

InitLinks(r) ==
  {Link("A", "pa", "owner", TRUE), Link("B", "pb", "owner", TRUE)}
  \cup {Link(a, IF a = "A" THEN "xa" ELSE "xb", "x", r[a] = "contributor") :
          a \in {b \in Albums : r[b] # "none"}}

Init ==
  /\ alive = Albums
  /\ role \in [Albums -> Roles]
  /\ links = InitLinks(role)
  /\ albLock = [a \in Albums |-> Free] /\ keyShare = [a \in Albums |-> {}]
  /\ memLock = [a \in Albums |-> Free]
  /\ pc = [p \in Procs |-> IF ~Active(p) THEN "done"
                           ELSE IF p \in Merges THEN "mem" ELSE "lockm"]
  /\ idx = [p \in Procs |-> 1]
  /\ addOk = FALSE /\ pnTaken = FALSE

ReleaseLocks(p) ==
  /\ albLock' = [a \in Albums |-> IF albLock[a] = p THEN Free ELSE albLock[a]]
  /\ memLock' = [a \in Albums |-> IF memLock[a] = p THEN Free ELSE memLock[a]]
  /\ keyShare' = [a \in Albums |-> keyShare[a] \ {p}]

MemStep(m) ==
  /\ pc[m] = "mem"
  /\ IF ~MembersFirst \/ idx[m] > Len(MemOrder(m))
       THEN /\ pc' = [pc EXCEPT ![m] = "alb"] /\ idx' = [idx EXCEPT ![m] = 1]
            /\ UNCHANGED memLock
       ELSE LET a == MemOrder(m)[idx[m]] IN
            IF role[a] = "none" \/ a \notin alive
              THEN /\ idx' = [idx EXCEPT ![m] = @ + 1]
                   /\ UNCHANGED <<pc, memLock>>
              ELSE /\ memLock[a] \in {Free, m}
                   /\ memLock' = [memLock EXCEPT ![a] = m]
                   /\ idx' = [idx EXCEPT ![m] = @ + 1]
                   /\ UNCHANGED pc
  /\ UNCHANGED <<alive, role, links, albLock, keyShare, addOk, pnTaken>>

AlbStep(m) ==
  /\ pc[m] = "alb"
  /\ IF idx[m] > Len(AlbOrder(m))
       THEN /\ pc' = [pc EXCEPT ![m] = "move"]
            /\ UNCHANGED <<albLock, keyShare, memLock, idx>>
       ELSE LET a == AlbOrder(m)[idx[m]] IN
            /\ albLock[a] \in {Free, m} /\ keyShare[a] \subseteq {m}
            /\ IF a \notin alive
                 THEN /\ ReleaseLocks(m) /\ pc' = [pc EXCEPT ![m] = "done"]
                      /\ UNCHANGED idx
                 ELSE /\ albLock' = [albLock EXCEPT ![a] = m]
                      /\ idx' = [idx EXCEPT ![m] = @ + 1]
                      /\ UNCHANGED <<pc, keyShare, memLock>>
  /\ UNCHANGED <<alive, role, links, addOk, pnTaken>>

MemberRows(m) == {a \in Involved(m) : role[a] # "none"}

Upgrade(t, s) == role[t] = "viewer" /\ role[s] = "contributor"

NewRole(t, s) ==
  IF role[s] = "contributor" THEN "contributor"
  ELSE IF role[t] = "none" THEN role[s] ELSE role[t]

Keep(s, l) ==
  l.a = s /\ (~VouchedOnly \/ l.by = "owner" \/ role[s] = "contributor")

MergeLinks(t, s) ==
  LET base == IF FreshUpgrade /\ Upgrade(t, s)
                THEN {l \in links : ~(l.a = t /\ l.by = "x")} ELSE links
      held == {l.p : l \in {k \in base : k.a = t}}
      moved == {Link(t, l.p, l.by, l.ok) : l \in {k \in links : Keep(s, k) /\ k.p \notin held}}
  IN {l \in base : l.a # s} \cup moved

Move(m) ==
  /\ pc[m] = "move"
  /\ \A a \in MemberRows(m) : memLock[a] \in {Free, m}
  /\ memLock' = [a \in Albums |-> IF a \in MemberRows(m) THEN m ELSE memLock[a]]
  /\ LET s == Source(m) t == Target(m) IN
     IF t = "none"
       THEN /\ links' = {l \in links : l.a # s}
            /\ role' = [role EXCEPT ![s] = "none"]
       ELSE /\ links' = MergeLinks(t, s)
            /\ role' = [role EXCEPT ![t] = NewRole(t, s), ![s] = "none"]
  /\ alive' = alive \ {Source(m)}
  /\ pnTaken' = (pnTaken \/ ((\E l \in links : l.p = "pn") /\ ~\E l \in links' : l.p = "pn"))
  /\ pc' = [pc EXCEPT ![m] = "commit"]
  /\ UNCHANGED <<albLock, keyShare, idx, addOk>>

MergeCommit(m) ==
  /\ pc[m] = "commit"
  /\ ReleaseLocks(m) /\ pc' = [pc EXCEPT ![m] = "done"]
  /\ UNCHANGED <<alive, role, links, idx, addOk, pnTaken>>

AddLockMember ==
  /\ pc["add"] = "lockm"
  /\ IF "A" \notin alive \/ role["A"] = "none"
       THEN pc' = [pc EXCEPT !["add"] = "done"] /\ UNCHANGED memLock
       ELSE /\ memLock["A"] = Free /\ memLock' = [memLock EXCEPT !["A"] = "add"]
            /\ pc' = [pc EXCEPT !["add"] = "check"]
  /\ UNCHANGED <<alive, role, links, albLock, keyShare, idx, addOk, pnTaken>>

AddCheck ==
  /\ pc["add"] = "check"
  /\ IF role["A"] = "contributor"
       THEN pc' = [pc EXCEPT !["add"] = "insert"] /\ UNCHANGED <<albLock, memLock, keyShare>>
       ELSE ReleaseLocks("add") /\ pc' = [pc EXCEPT !["add"] = "done"]
  /\ UNCHANGED <<alive, role, links, idx, addOk, pnTaken>>

AddInsert ==
  /\ pc["add"] = "insert" /\ albLock["A"] = Free
  /\ IF "A" \notin alive
       THEN ReleaseLocks("add") /\ pc' = [pc EXCEPT !["add"] = "done"] /\ UNCHANGED links
       ELSE /\ keyShare' = [keyShare EXCEPT !["A"] = @ \cup {"add"}]
            /\ links' = links \cup {Link("A", "pn", "x", TRUE)}
            /\ pc' = [pc EXCEPT !["add"] = "commit"]
            /\ UNCHANGED <<albLock, memLock>>
  /\ UNCHANGED <<alive, role, idx, addOk, pnTaken>>

AddCommit ==
  /\ pc["add"] = "commit"
  /\ ReleaseLocks("add") /\ addOk' = TRUE /\ pc' = [pc EXCEPT !["add"] = "done"]
  /\ UNCHANGED <<alive, role, links, idx, pnTaken>>

RoleLockMember ==
  /\ pc["role"] = "lockm"
  /\ IF "A" \notin alive \/ role["A"] # "contributor"
       THEN pc' = [pc EXCEPT !["role"] = "done"] /\ UNCHANGED memLock
       ELSE /\ memLock["A"] = Free /\ memLock' = [memLock EXCEPT !["A"] = "role"]
            /\ pc' = [pc EXCEPT !["role"] = "lockalb"]
  /\ UNCHANGED <<alive, role, links, albLock, keyShare, idx, addOk, pnTaken>>

RoleLockAlbum ==
  /\ pc["role"] = "lockalb"
  /\ albLock["A"] = Free /\ keyShare["A"] = {}
  /\ albLock' = [albLock EXCEPT !["A"] = "role"]
  /\ pc' = [pc EXCEPT !["role"] = "takeout"]
  /\ UNCHANGED <<alive, role, links, keyShare, memLock, idx, addOk, pnTaken>>

RoleTakeOut ==
  /\ pc["role"] = "takeout"
  /\ links' = {l \in links : ~(l.a = "A" /\ l.by = "x")}
  /\ pnTaken' = (pnTaken \/ Link("A", "pn", "x", TRUE) \in links)
  /\ role' = [role EXCEPT !["A"] = "viewer"]
  /\ ReleaseLocks("role") /\ pc' = [pc EXCEPT !["role"] = "done"]
  /\ UNCHANGED <<alive, idx, addOk>>

Finished ==
  /\ \A p \in Procs : pc[p] = "done"
  /\ UNCHANGED vars

Next ==
  \/ \E m \in Merges : MemStep(m) \/ AlbStep(m) \/ Move(m) \/ MergeCommit(m)
  \/ AddLockMember \/ AddCheck \/ AddInsert \/ AddCommit
  \/ RoleLockMember \/ RoleLockAlbum \/ RoleTakeOut
  \/ Finished

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ alive \subseteq Albums /\ role \in [Albums -> Roles]
  /\ albLock \in [Albums -> Procs \cup {Free}] /\ memLock \in [Albums -> Procs \cup {Free}]
  /\ \A l \in links : l.a \in Albums

NoRevivedLink ==
  \A l \in links : (l.by = "x" /\ l.a \in alive /\ role[l.a] = "contributor") => l.ok

AddKept ==
  (\A p \in Procs : pc[p] = "done") /\ addOk /\ ~pnTaken =>
    \E l \in links : l.p = "pn" /\ l.a \in alive
=============================================================================
