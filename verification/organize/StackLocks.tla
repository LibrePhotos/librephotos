----------------------------- MODULE StackLocks -----------------------------
(***************************************************************************)
(* "No two changes of stacks, of the trash or of the library wait for each *)
(* other for ever." The row locks on PostgreSQL (READ COMMITTED), as in    *)
(* sharing/AccountLocks: a transaction takes its locks in its order, waits *)
(* while another holds a conflicting one, and frees them at its commit.    *)
(* Stack 1 has the photos 1 and 3, stack 2 the photos 2 and 4; l1 to l4    *)
(* are the rows that put a photo into its stack.                           *)
(*                                                                         *)
(* "x" is FOR UPDATE and DELETE, "n" FOR NO KEY UPDATE and UPDATE, "k" the *)
(* FOR KEY SHARE of a foreign key, which is taken at the commit. Each step *)
(* of a transaction is a set of locks: PostgreSQL takes them in any order. *)
(*                                                                         *)
(* create, add, remove, merge, delete  api/views/stacks.py                 *)
(* trash, restore  trash_photos, restore_photos (api/models/photo.py)      *)
(* resolve         Duplicate.resolve and revert (api/models/duplicate.py)  *)
(*                 for the group d1 of the photos 2 and 3                  *)
(* purge           remove_photo (api/photos/files.py), here of photo 3     *)
(* missing         delete_missing_photos (api/albums/auto_albums.py), here *)
(*                 of the photos 2 and 3                                   *)
(*                                                                         *)
(* Up to three of them run at once. Old: those that take the order they    *)
(* had before api/models/stack_locks.py.                                   *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Txns, Old

VARIABLES running, held, step, got

vars == <<running, held, step, got>>

All(rows, mode) == {<<row, mode>> : row \in rows}
One(row, mode) == {<<row, mode>>}
P1 == One("p1", "n")
P2 == One("p2", "n")
P3 == One("p3", "n")
P4 == One("p4", "n")
EveryPhoto == <<P1, P2, P3, P4>>
Stacks == <<One("s1", "x"), One("s2", "x")>>
Links == {"l1", "l2", "l3", "l4"}

New(t) ==
  CASE t \in {"create", "merge"} -> EveryPhoto \o Stacks \o <<All(Links, "x")>>
    [] t = "add" -> <<P1, P2, P3, One("s1", "x")>>
    [] t = "remove" -> <<P1, P3, One("s1", "x"), One("l1", "x")>>
    [] t = "delete" -> <<P2, P4, One("s2", "x"), All({"l2", "l4"}, "x")>>
    [] t = "trash" -> EveryPhoto
    [] t = "restore" -> EveryPhoto \o Stacks
    [] t = "resolve" -> EveryPhoto \o Stacks \o <<One("d1", "x")>>
    [] t = "purge" -> <<P1, P3, One("s1", "x"), One("l3", "x")>>
    [] t = "missing" -> <<One("p2", "x"), One("p3", "x"), All({"l2", "l3"}, "x"), All({"s1", "s2"}, "n")>>

Before(t) ==
  CASE t = "create" -> EveryPhoto \o <<All({"s1", "l1"}, "x"), One("s2", "x")>>
    [] t = "remove" -> <<One("s1", "x"), One("l1", "x"), One("p3", "k")>>
    [] t = "merge" -> Stacks \o <<All(Links, "x"), All({"p2", "p4"}, "k")>>
    [] t = "delete" -> <<All({"l2", "l4"}, "x"), One("s2", "x")>>
    [] t = "trash" -> <<All({"p1", "p2", "p3", "p4"}, "n")>>
    [] t = "restore" -> <<All({"p1", "p2", "p3", "p4"}, "n")>> \o Stacks
    [] t = "resolve" -> <<P2, P3, One("d1", "x")>> \o EveryPhoto \o Stacks
    [] OTHER -> New(t)

Order(t) == IF t \in Old THEN Before(t) ELSE New(t)

Conflict(a, b) == {a, b} \notin {{"k"}, {"k", "n"}}

Free(t, row, mode) ==
  \A h \in held : h[2] = row /\ h[1] # t => ~Conflict(h[3], mode)

Init ==
  /\ running \in {r \in SUBSET Txns : Cardinality(r) \in 1..3}
  /\ held = {}
  /\ step = [t \in Txns |-> 1]
  /\ got = [t \in Txns |-> {}]

Acquire(t) ==
  /\ step[t] <= Len(Order(t))
  /\ \E lock \in Order(t)[step[t]] \ got[t] :
       /\ Free(t, lock[1], lock[2])
       /\ held' = held \cup {<<t, lock[1], lock[2]>>}
       /\ IF got[t] \cup {lock} = Order(t)[step[t]]
            THEN step' = [step EXCEPT ![t] = @ + 1] /\ got' = [got EXCEPT ![t] = {}]
            ELSE got' = [got EXCEPT ![t] = @ \cup {lock}] /\ UNCHANGED step
  /\ UNCHANGED running

Commit(t) ==
  /\ step[t] > Len(Order(t))
  /\ held' = {h \in held : h[1] # t}
  /\ running' = running \ {t}
  /\ UNCHANGED <<step, got>>

Finished == running = {} /\ UNCHANGED vars

Next == (\E t \in running : Acquire(t) \/ Commit(t)) \/ Finished

Spec == Init /\ [][Next]_vars
=============================================================================
