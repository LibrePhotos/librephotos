---------------------------- MODULE ListSelection ----------------------------
(***************************************************************************)
(* The selection of a photo list while the list changes under it           *)
(* (usePhotoListSelection.ts, photoListSelection.ts): an Undo clicked      *)
(* while selecting, another tab, a job, a refetch on window focus.         *)
(*                                                                         *)
(* Change(p) photo p leaves the list on the server or comes back to it.    *)
(* Refetch   the list is fetched again: the photos it now matches and the  *)
(*           first Cap of them, which it shows (a size sort lists 1,000, a *)
(*           semantic search 5,000), a part of those as placeholders until *)
(*           their page loads (isTemp).                                    *)
(* Load      the pages that were missing arrive.                           *)
(* Tick(p)   a click on a shown photo: picked or unpicked; after Select    *)
(*           all, left out or taken back in.                               *)
(* SelectAll every photo the list matches but the ones left out, by the    *)
(*           list's query, which the server runs without the cap; on a     *)
(*           list that is cut off, with AllBy "list", the loaded photos.   *)
(*                                                                         *)
(* AllBy: "list" is the code since 1.8.0: a list that is cut off has no    *)
(* query, and a selection ends when a refetch cuts the list off or makes   *)
(* it whole. "query" is the code before.                                   *)
(* Follow: "drop" is the code since 1.8.0: a picked photo that a complete  *)
(* list no longer holds is dropped; one left out stays so, and only the    *)
(* number takes no account of it. "dropout" drops that one too, "keep" is  *)
(* the code before, "eager" drops what is not loaded.                      *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, Cap, Follow, AllBy

VARIABLES server, matches, shown, mode, held, unlisted, out, lost

vars == <<server, matches, shown, mode, held, unlisted, out, lost>>

Listed(set) == {p \in set : Cardinality({q \in set : q < p}) < Cap}

answer == Listed(matches)

CutOff(set) == AllBy = "list" /\ Listed(set) # set

Init ==
  /\ server = Photos /\ matches = Photos /\ shown = Listed(Photos) /\ mode = "some"
  /\ held = {} /\ unlisted = {} /\ out = {} /\ lost = FALSE

Complete == shown = answer

Followed(list, loaded) ==
  IF Follow = "keep" THEN held
  ELSE IF Follow = "eager" THEN held \cap loaded
  ELSE IF mode = "all" /\ Follow = "drop" THEN held
  ELSE IF loaded = list THEN held \cap list ELSE held

Change(p) ==
  /\ server' = IF p \in server THEN server \ {p} ELSE server \cup {p}
  /\ UNCHANGED <<matches, shown, mode, held, unlisted, out, lost>>

Follows(list, loaded) ==
  /\ held' = Followed(list, loaded)
  /\ unlisted' = IF mode = "all" /\ Follow = "drop" /\ loaded = list THEN held \ list ELSE unlisted
  /\ lost' = (lost \/ (held \ Followed(list, loaded)) \cap list # {})
  /\ UNCHANGED <<mode, out>>

Ends == mode' = "some" /\ held' = {} /\ unlisted' = {} /\ out' = {} /\ UNCHANGED lost

Show(set, loaded) ==
  /\ matches' = set /\ shown' = loaded
  /\ IF CutOff(set) = CutOff(matches) THEN Follows(Listed(set), loaded) ELSE Ends
  /\ UNCHANGED server

Refetch == \E loaded \in SUBSET Listed(server) : Show(server, loaded)

Load == ~Complete /\ Show(matches, answer)

Tick(p) ==
  /\ p \in shown
  /\ held' = IF p \in held THEN held \ {p} ELSE held \cup {p}
  /\ out' = IF mode = "some" THEN {} ELSE IF p \in held THEN out \ {p} ELSE out \cup {p}
  /\ UNCHANGED <<server, matches, shown, mode, unlisted, lost>>

SelectAll ==
  /\ mode' = IF CutOff(matches) THEN "some" ELSE "all"
  /\ held' = IF CutOff(matches) THEN shown ELSE {}
  /\ unlisted' = {} /\ out' = {}
  /\ UNCHANGED <<server, matches, shown, lost>>

Deselect == Ends /\ UNCHANGED <<server, matches, shown>>

Next ==
  \/ \E p \in Photos : Change(p) \/ Tick(p)
  \/ Refetch \/ Load \/ SelectAll \/ Deselect

Spec == Init /\ [][Next]_vars /\ WF_vars(Load)

\* What an action reaches while nothing changed on the server since the list was fetched.
Reached == IF mode = "all" THEN matches \ held ELSE held

\* The number the bar shows: the photos picked, or the total less the ones left out of it.
Counted == IF mode = "all" THEN Cardinality(answer) - Cardinality(held \ unlisted) ELSE Cardinality(held)

TypeOK == server \subseteq Photos /\ matches \subseteq Photos /\ shown \subseteq answer /\ held \subseteq Photos

\* The bar's number is the number of photos an action reaches.
CountsShown == Complete => Counted = Cardinality(Reached)

\* On a complete list, an action reaches only photos that are on it.
ActsOnShown == Complete => Reached \subseteq answer

\* A photo the user left out of Select all stays left out, also while the list does not show it.
LeftOutKept == mode = "all" => out \subseteq held

\* A photo still on the list is never unticked, nor taken back into Select all, by a page that is loading.
TicksKept == ~lost
=============================================================================
