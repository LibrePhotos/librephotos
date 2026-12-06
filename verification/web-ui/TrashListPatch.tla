---------------------------- MODULE TrashListPatch ----------------------------
(***************************************************************************)
(* A timeline day list in the React Query cache, edited in place after a  *)
(* trash (removeFromDateAlbums.ts:75-124, applyTrashToggleToGrids) while   *)
(* a fetch of the same list may be running.                                *)
(*                                                                         *)
(* Invalidate   anything that refreshes every grid: a favourite or hide    *)
(*              toggle (invalidatePhotoLists), window focus, a trash of    *)
(*              another list. The active list refetches (useQuery).        *)
(* Read         the server answers the fetch with its photos as they are   *)
(*              at that moment (READ COMMITTED: committed rows only).      *)
(* Land         the answer reaches the cache: setData, isInvalidated off.  *)
(* TrashSend/   D in the lightbox, Delete in the selection bar: the server *)
(* TrashCommit  trashes the photo (setPhotosDeleted).                      *)
(* TrashDone    useMarkPhotosDeletedMutation.onSuccess ->                  *)
(*              applyTrashToggleToGrids: the photo leaves the cached list  *)
(*              in place (setQueryData). The list is excluded from the     *)
(*              invalidation that follows (its predicate), and nothing     *)
(*              cancels the fetch already running (no cancelQueries).      *)
(*                                                                         *)
(* Fixed (the code since 1.8.0): TrashDone also refetches a list that is   *)
(* fetching, with cancelRefetch, so React Query drops the running fetch's  *)
(* answer and reads the list again after the trash.                        *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, ToTrash, Fixed

VARIABLES server, cache, fetch, answer, invalidated, trash

vars == <<server, cache, fetch, answer, invalidated, trash>>

Init ==
  /\ server = Photos /\ cache = Photos
  /\ fetch = "none" /\ answer = {} /\ invalidated = FALSE
  /\ trash = [p \in ToTrash |-> "idle"]

\* invalidateQueries on an active list: a fetch starts (an older one is cancelled).
Invalidate ==
  /\ fetch' = "sent" /\ invalidated' = TRUE
  /\ UNCHANGED <<server, cache, answer, trash>>

Read ==
  /\ fetch = "sent"
  /\ fetch' = "answered" /\ answer' = server
  /\ UNCHANGED <<server, cache, invalidated, trash>>

Land ==
  /\ fetch = "answered"
  /\ fetch' = "none" /\ cache' = answer /\ invalidated' = FALSE
  /\ UNCHANGED <<server, answer, trash>>

TrashSend(p) ==
  /\ trash[p] = "idle"
  /\ trash' = [trash EXCEPT ![p] = "sent"]
  /\ UNCHANGED <<server, cache, fetch, answer, invalidated>>

TrashCommit(p) ==
  /\ trash[p] = "sent"
  /\ server' = server \ {p}
  /\ trash' = [trash EXCEPT ![p] = "committed"]
  /\ UNCHANGED <<cache, fetch, answer, invalidated>>

\* applyTrashToggleToGrids: dayWithout -> setQueryData; removeQueries of later day pages;
\* invalidateQueries with a predicate that leaves this list out.
TrashDone(p) ==
  /\ trash[p] = "committed"
  /\ trash' = [trash EXCEPT ![p] = "done"]
  /\ cache' = cache \ {p}
  /\ IF Fixed /\ fetch # "none"
       THEN fetch' = "sent" /\ invalidated' = TRUE
       ELSE UNCHANGED <<fetch, invalidated>>
  /\ UNCHANGED <<server, answer>>

Next ==
  \/ Invalidate \/ Read \/ Land
  \/ \E p \in ToTrash : TrashSend(p) \/ TrashCommit(p) \/ TrashDone(p)

Spec == Init /\ [][Next]_vars

TypeOK == cache \subseteq Photos /\ server \subseteq Photos /\ fetch \in {"none", "sent", "answered"}

Quiet == fetch = "none" /\ ~invalidated /\ \A p \in ToTrash : trash[p] \in {"idle", "done"}

\* With nothing running and nothing marked stale, the list shows what the server holds.
ListMatchesServer == Quiet => cache = server
=============================================================================
