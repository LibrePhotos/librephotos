---------------------------- MODULE ListSelection ----------------------------
(***************************************************************************)
(* The selection of a photo list while the list changes under it           *)
(* (usePhotoListSelection.ts, photoListSelection.ts): an Undo clicked      *)
(* while selecting, another tab, a job, a refetch on window focus.         *)
(*                                                                         *)
(* Change(p) photo p leaves the list on the server or comes back to it.    *)
(* Refetch   the list is fetched again: what it now holds, a part of it as *)
(*           placeholders until their page loads (isTemp). A search shows  *)
(*           at most Cap photos, the first ones of its order; a Select all *)
(*           reaches the others too.                                       *)
(* Load      the pages that were missing arrive.                           *)
(* Tick(p)   a click on a shown photo: picked or unpicked; after Select    *)
(*           all, left out or taken back in.                               *)
(* SelectAll every photo of the server's query but the ones left out.      *)
(*                                                                         *)
(* Follow: "drop" is the code since 1.8.0: a picked photo that a complete  *)
(* list no longer holds is dropped; one left out stays so, and only the    *)
(* number takes no account of it. "dropout" drops that one too, "keep" is  *)
(* the code before, "eager" drops what is not loaded.                      *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, Cap, Follow

VARIABLES server, answer, shown, mode, held, unlisted, out, lost

vars == <<server, answer, shown, mode, held, unlisted, out, lost>>

Listed(set) == {p \in set : Cardinality({q \in set : q < p}) < Cap}

Init ==
  /\ server = Photos /\ answer = Listed(Photos) /\ shown = Listed(Photos) /\ mode = "some"
  /\ held = {} /\ unlisted = {} /\ out = {} /\ lost = FALSE

Complete == shown = answer

Followed(list, loaded) ==
  IF Follow = "keep" THEN held
  ELSE IF Follow = "eager" THEN held \cap loaded
  ELSE IF mode = "all" /\ Follow = "drop" THEN held
  ELSE IF loaded = list THEN held \cap list ELSE held

Change(p) ==
  /\ server' = IF p \in server THEN server \ {p} ELSE server \cup {p}
  /\ UNCHANGED <<answer, shown, mode, held, unlisted, out, lost>>

Show(list, loaded) ==
  /\ answer' = list /\ shown' = loaded
  /\ held' = Followed(list, loaded)
  /\ unlisted' = IF mode = "all" /\ Follow = "drop" /\ loaded = list THEN held \ list ELSE unlisted
  /\ UNCHANGED out
  /\ lost' = (lost \/ (held \ Followed(list, loaded)) \cap list # {})

Refetch == \E loaded \in SUBSET Listed(server) : Show(Listed(server), loaded) /\ UNCHANGED <<server, mode>>

Load == ~Complete /\ Show(answer, answer) /\ UNCHANGED <<server, mode>>

Tick(p) ==
  /\ p \in shown
  /\ held' = IF p \in held THEN held \ {p} ELSE held \cup {p}
  /\ out' = IF mode = "some" THEN {} ELSE IF p \in held THEN out \ {p} ELSE out \cup {p}
  /\ UNCHANGED <<server, answer, shown, mode, unlisted, lost>>

Select(all) ==
  /\ mode' = (IF all THEN "all" ELSE "some") /\ held' = {} /\ unlisted' = {} /\ out' = {}
  /\ UNCHANGED <<server, answer, shown, lost>>

Next ==
  \/ \E p \in Photos : Change(p) \/ Tick(p)
  \/ Refetch \/ Load \/ Select(TRUE) \/ Select(FALSE)

Spec == Init /\ [][Next]_vars /\ WF_vars(Load)

TypeOK == server \subseteq Photos /\ answer \subseteq Photos /\ shown \subseteq answer /\ held \subseteq Photos

\* On a complete list, an action on picked photos reaches only photos that are on it.
ActsOnShown == (Complete /\ mode = "some") => held \subseteq shown

\* After Select all the bar's number (the total less the ones left out of it) is the number of ticked photos.
CountsShown ==
  (Complete /\ mode = "all") => Cardinality(answer) - Cardinality(held \ unlisted) = Cardinality(answer \ held)

\* A photo the user left out of Select all stays left out, also while the list does not show it.
LeftOutKept == mode = "all" => out \subseteq held

\* A photo still on the list is never unticked, nor taken back into Select all, by a page that is loading.
TicksKept == ~lost
=============================================================================
