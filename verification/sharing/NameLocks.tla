---- MODULE NameLocks ----
\* "No two writers of shared names wait for each other in a circle." (#632)
\* Each writer is the row locks its transaction takes, in order, on
\* PostgreSQL. Anna shares her names with Ben.
\*   share     : NameShareViewSet (apps/backend/api/views/name_shares.py)
\*   groups    : set_person_groups (apps/backend/api/faces/groups.py)
\*   ungroup   : delete_person_group, the same file
\*   delperson : PersonViewSet.perform_destroy (apps/backend/api/views/albums.py)
\*   merge     : merge_people (apps/backend/api/faces/merge.py)
\*   store     : _store (apps/backend/api/faces/name_matching.py), for Ben
\*   reject, restore, accept : apps/backend/api/faces/name_answers.py, by Ben.
\*               A No also locks the people his Yes went to (NameAcceptance), and
\*               writes "refusals", the rejected_persons of his faces
\*   mergeown  : merge_people of Ben's people
\*   hide      : set_people_hidden (apps/backend/api/faces/hidden_people.py)
\*   label     : relabel_faces of Ben's faces
\*   purge     : one of Ben's photos leaves the library
\*   deletion  : prepare_user_deletion of Anna and Ben together
\* Locks: both accounts, Ben's NameMatching row, his photo, people, face and
\* suggestion, Anna's people, the rows that put a person in a group
\* ("members") and a group in a share ("shared").
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS AsksFirst, AnswersAskFirst, DeletionAsksFirst, StoreLocksPhoto, AtOnce

Writers == {"share", "groups", "ungroup", "delperson", "merge", "store",
            "reject", "restore", "accept", "mergeown", "hide", "label", "purge", "deletion"}

Order(w) ==
  CASE w = "share"     -> IF AsksFirst THEN <<"accounts", "matching", "shared">>
                          ELSE <<"accounts", "shared", "matching">>
    [] w = "groups"    -> IF AsksFirst THEN <<"matching", "members">>
                          ELSE <<"members", "matching">>
    [] w = "ungroup"   -> IF AsksFirst THEN <<"matching", "members", "shared">>
                          ELSE <<"members", "shared", "matching">>
    [] w = "delperson" -> <<"matching", "annas", "members", "suggestion">>
    [] w = "merge"     -> <<"matching", "annas", "suggestion", "members">>
    [] w = "store"     -> IF StoreLocksPhoto
                          THEN <<"matching", "photo", "annas", "face", "suggestion">>
                          ELSE <<"matching", "annas", "face", "suggestion">>
    [] w = "reject"    -> <<"matching", "photo", "annas", "bens", "face", "refusals">>
    [] w = "restore"   -> <<"matching", "photo", "annas", "bens", "face", "refusals">>
    [] w = "accept"    -> IF AnswersAskFirst
                          THEN <<"matching", "annas", "bens", "face", "refusals">>
                          ELSE <<"annas", "bens", "face", "refusals", "matching">>
    [] w = "mergeown"  -> <<"bens", "face", "refusals">>
    [] w = "hide"      -> <<"matching", "annas">>
    [] w = "label"     -> <<"bens", "face">>
    [] w = "purge"     -> <<"photo", "bens", "suggestion", "face">>
    [] w = "deletion"  ->
         IF DeletionAsksFirst
         THEN <<"accounts", "matching", "photo", "annas", "bens", "suggestion",
                "face", "members", "shared">>
         ELSE <<"accounts", "photo", "annas", "bens", "suggestion", "face",
                "members", "shared", "matching">>

VARIABLES running, taken
vars == <<running, taken>>

Init == running \in {p \in SUBSET Writers : Cardinality(p) = AtOnce}
        /\ taken = [w \in Writers |-> 0]

Held(w) == {Order(w)[i] : i \in 1..taken[w]}
Free(lock, w) == \A other \in running \ {w} : lock \notin Held(other)

Take(w) ==
  /\ w \in running /\ taken[w] < Len(Order(w))
  /\ Free(Order(w)[taken[w] + 1], w)
  /\ taken' = [taken EXCEPT ![w] = @ + 1] /\ UNCHANGED running

Commit(w) ==
  /\ w \in running /\ taken[w] = Len(Order(w))
  /\ running' = running \ {w} /\ taken' = [taken EXCEPT ![w] = 0]

Next == \E w \in Writers : Take(w) \/ Commit(w)
Spec == Init /\ [][Next]_vars

TypeOK == running \subseteq Writers /\ taken \in [Writers -> 0..9]
NobodyIsStuck == running # {} => ENABLED Next
====
