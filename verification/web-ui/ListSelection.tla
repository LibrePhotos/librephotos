---------------------------- MODULE ListSelection ----------------------------
(***************************************************************************)
(* The selection of a photo list while the list changes under it           *)
(* (usePhotoListSelection.ts, photoListSelection.ts): an Undo clicked      *)
(* while selecting, another tab, a job, a refetch on window focus.         *)
(*                                                                         *)
(* Change(p) photo p leaves the list on the server or comes back to it.    *)
(* Refetch   the list is fetched again: what it now holds, a part of it as *)
(*           placeholders until their page loads (isTemp).                 *)
(* Load      the pages that were missing arrive.                           *)
(* Tick(p)   a click on a shown photo: picked or unpicked; after Select    *)
(*           all, left out or taken back in.                               *)
(* SelectAll every photo of the server's query but the ones left out.      *)
(*                                                                         *)
(* Follow: "drop" is the code since 1.8.0: a held photo that a complete    *)
(* list no longer holds is dropped. "keep" is the code before, "eager"     *)
(* drops what is not loaded.                                               *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, Follow

VARIABLES server, answer, shown, mode, held, lost

vars == <<server, answer, shown, mode, held, lost>>

Init == server = Photos /\ answer = Photos /\ shown = Photos /\ mode = "some" /\ held = {} /\ lost = FALSE

Complete == shown = answer

Followed(list, loaded) ==
  IF Follow = "keep" THEN held
  ELSE IF Follow = "eager" THEN held \cap loaded
  ELSE IF loaded = list THEN held \cap list ELSE held

Change(p) ==
  /\ server' = IF p \in server THEN server \ {p} ELSE server \cup {p}
  /\ UNCHANGED <<answer, shown, mode, held, lost>>

Show(list, loaded) ==
  /\ answer' = list /\ shown' = loaded
  /\ held' = Followed(list, loaded)
  /\ lost' = (lost \/ (held \ Followed(list, loaded)) \cap list # {})

Refetch == \E loaded \in SUBSET server : Show(server, loaded) /\ UNCHANGED <<server, mode>>

Load == ~Complete /\ Show(answer, answer) /\ UNCHANGED <<server, mode>>

Tick(p) ==
  /\ p \in shown
  /\ held' = IF p \in held THEN held \ {p} ELSE held \cup {p}
  /\ UNCHANGED <<server, answer, shown, mode, lost>>

SelectAll == mode' = "all" /\ held' = {} /\ UNCHANGED <<server, answer, shown, lost>>
Deselect == mode' = "some" /\ held' = {} /\ UNCHANGED <<server, answer, shown, lost>>

Next ==
  \/ \E p \in Photos : Change(p) \/ Tick(p)
  \/ Refetch \/ Load \/ SelectAll \/ Deselect

Spec == Init /\ [][Next]_vars /\ WF_vars(Load)

TypeOK == server \subseteq Photos /\ answer \subseteq Photos /\ shown \subseteq answer /\ held \subseteq Photos

\* On a complete list, an action reaches only photos that are on it.
ActsOnShown == Complete => held \subseteq shown

\* After Select all the bar's number (the total less the ones left out) is the number the server acts on.
CountsShown == (Complete /\ mode = "all") => Cardinality(answer) = Cardinality(answer \ held) + Cardinality(held)

\* A photo still on the list is never unticked, nor taken back into Select all, by a page that is loading.
TicksKept == ~lost
=============================================================================
