---------------------------- MODULE StackChanges ----------------------------
(***************************************************************************)
(* Manual stacks of photos (api/views/stacks.py, models/photo_stack.py)    *)
(* while photos are added and taken out, stacks are made, merged and       *)
(* deleted at once. Stacks 1 and 2 are there, 3 is one a request makes.    *)
(*                                                                         *)
(* AddGet, AddPut    AddToStackView: finds the stack, puts the photo in.   *)
(* RemGet, RemCount, RemDelete  RemoveFromStackView: takes a photo out,    *)
(*                   counts the rest, and deletes a stack of fewer than 2. *)
(* MergeGet, MergeMove, MergeDelete  MergeStacksView: lists the photos of  *)
(*                   stack 2, moves them to stack 1, deletes stack 2.      *)
(* DelGet, DelUnlink, DelDelete  the two DELETE views: list the photos,    *)
(*                   take them out, delete the stack.                      *)
(* NewGet, NewPut    CreateManualStackView: finds the stacks two photos    *)
(*                   are in, then puts both photos into one stack.         *)
(*                                                                         *)
(* Lock = "members" is the code: a request locks the photos it names and   *)
(* those of its stacks, then the stacks (api/models/stack_locks.py), and   *)
(* looks again. "stacks": adding, taking out and merging lock their stacks *)
(* alone, deleting locks nothing, and making a stack locks those it found. *)
(* "none": nothing is locked.                                              *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, Lock

VARIABLES members, there, req, dropped

vars == <<members, there, req, dropped>>

Stacks == {1, 2, 3}
Kinds == {"add", "remove", "merge", "delete", "new"}
Idle == [at |-> "idle", stacks |-> {}, photos |-> {}, list |-> {}, holds |-> {}]

Init ==
  /\ members \in [Stacks -> SUBSET Photos]
  /\ Cardinality(members[1]) >= 2 /\ Cardinality(members[2]) >= 2
  /\ members[1] \cap members[2] = {} /\ members[3] = {}
  /\ there = [s \in Stacks |-> s # 3]
  /\ req = [k \in Kinds |-> Idle]
  /\ dropped = {}

Of(stacks) == UNION {members[s] : s \in stacks}

StackRows(stacks) == {<<"stack", s>> : s \in stacks}
PhotoRows(photos) == {<<"photo", p>> : p \in photos}

Rows(kind, stacks, photos) ==
  CASE Lock = "members" -> StackRows(stacks) \cup PhotoRows(photos \cup Of(stacks))
    [] Lock = "stacks" /\ kind \notin {"delete", "new"} -> StackRows(stacks)
    [] OTHER -> {}

FreeFor(kind, rows) == \A k \in Kinds \ {kind} : req[k].holds \cap rows = {}

Get(kind, stacks, photos, list) ==
  LET rows == Rows(kind, stacks, photos)
  IN /\ req[kind] = Idle /\ FreeFor(kind, rows)
     /\ req' = [req EXCEPT ![kind] = [at |-> "got", stacks |-> stacks, photos |-> photos,
                                      list |-> list, holds |-> rows]]
     /\ UNCHANGED <<members, there, dropped>>

Go(kind, at) == req' = [req EXCEPT ![kind].at = at]
End(kind) == req' = [req EXCEPT ![kind] = Idle]

Drop(s) ==
  /\ there' = [there EXCEPT ![s] = FALSE]
  /\ members' = [members EXCEPT ![s] = {}]

AddGet(s, p) == there[s] /\ p \notin Of(Stacks) /\ Get("add", {s}, {p}, {})

AddPut ==
  /\ req["add"].at = "got" /\ End("add")
  /\ members' = [s \in Stacks |-> IF s \in req["add"].stacks /\ there[s]
                                    THEN members[s] \cup req["add"].photos ELSE members[s]]
  /\ UNCHANGED <<there, dropped>>

RemGet(s, p) == there[s] /\ p \in members[s] /\ Get("remove", {s}, {p}, {})

RemCount ==
  /\ req["remove"].at = "got"
  /\ \E s \in req["remove"].stacks :
       LET left == members[s] \ req["remove"].photos
       IN /\ members' = [members EXCEPT ![s] = left]
          /\ IF Cardinality(left) < 2 THEN Go("remove", "delete") ELSE End("remove")
  /\ UNCHANGED <<there, dropped>>

RemDelete ==
  /\ req["remove"].at = "delete" /\ End("remove")
  /\ \E s \in req["remove"].stacks :
       /\ Drop(s)
       /\ dropped' = IF Cardinality(members[s]) < 2 THEN dropped ELSE dropped \cup members[s]

MergeGet == there[1] /\ there[2] /\ Get("merge", {1, 2}, {}, members[2])

MergeMove ==
  /\ req["merge"].at = "got" /\ Go("merge", "delete")
  /\ members' = [members EXCEPT ![1] = @ \cup req["merge"].list, ![2] = @ \ req["merge"].list]
  /\ UNCHANGED <<there, dropped>>

MergeDelete ==
  /\ req["merge"].at = "delete" /\ End("merge")
  /\ Drop(2) /\ dropped' = dropped \cup (members[2] \ members[1])

DelGet(s) == there[s] /\ Get("delete", {s}, {}, members[s])

DelUnlink ==
  /\ req["delete"].at = "got" /\ Go("delete", "delete")
  /\ members' = [s \in Stacks |-> IF s \in req["delete"].stacks
                                    THEN members[s] \ req["delete"].list ELSE members[s]]
  /\ UNCHANGED <<there, dropped>>

DelDelete ==
  /\ req["delete"].at = "delete" /\ End("delete")
  /\ \E s \in req["delete"].stacks : Drop(s) /\ dropped' = dropped \cup members[s]

NewGet(p, q) ==
  LET found == {s \in Stacks : there[s] /\ members[s] \cap {p, q} # {}}
  IN p # q /\ ~there[3] /\ Get("new", found, {p, q}, {})

NewPut ==
  LET r == req["new"]
      found == {s \in r.stacks : there[s]}
      into == IF found = {} THEN 3 ELSE CHOOSE s \in found : \A t \in found : s <= t
      others == IF Lock = "members" THEN found \ {into} ELSE {}
  IN /\ r.at = "got" /\ End("new")
     /\ Lock = "stacks" => FreeFor("new", StackRows(r.stacks))
     /\ members' = [s \in Stacks |-> CASE s = into -> members[s] \cup r.photos \cup Of(others)
                                       [] s \in others -> {}
                                       [] OTHER -> members[s]]
     /\ there' = [s \in Stacks |-> s = into \/ (there[s] /\ s \notin others)]
     /\ UNCHANGED dropped

Next ==
  \/ AddPut \/ RemCount \/ RemDelete \/ MergeGet \/ MergeMove \/ MergeDelete
  \/ DelUnlink \/ DelDelete \/ NewPut
  \/ \E s \in Stacks : DelGet(s) \/ \E p \in Photos : AddGet(s, p) \/ RemGet(s, p)
  \/ \E p, q \in Photos : NewGet(p, q)

Spec == Init /\ [][Next]_vars

TypeOK == members \in [Stacks -> SUBSET Photos] /\ there \in [Stacks -> BOOLEAN]

NoPhotoDropped == dropped = {}

OneStackEach == (\A k \in Kinds : req[k] = Idle) =>
                  \A s, t \in Stacks : s # t => members[s] \cap members[t] = {}
=============================================================================
