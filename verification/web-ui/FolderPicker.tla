---------------------------- MODULE FolderPicker ----------------------------
(* Choosing a library folder in the desktop program while drives come and    *)
(* go. One folder of photos in the home folder ("home"), one on the system   *)
(* drive outside the home folder ("system", C:\Photos) and one on each other *)
(* drive.                                                                    *)
(*  AskTops, TopsArrive : useTopFoldersQuery, GET /api/dirtree/              *)
(*  AskListing, ListingArrives : useFolderListings for the chosen folder     *)
(*                       (apps/frontend/src/api_client/folders/hooks/        *)
(*                       useFolderTreeQueries.ts)                            *)
(*  Choose             : a click on a row of DirectoryPicker                  *)
(*  Save               : normalize_scan_directory -> folder_problem          *)
(*                       (apps/backend/api/photos/allowed_folders.py)        *)
EXTENDS Naturals

CONSTANTS Drives,        \* the drives that can be plugged in
          MaxChanges,    \* how often a drive is plugged in or out
          TopsAre,       \* "asked": the server looks the drives up for each request
                         \* "frozen": it keeps the list it made when it started
          TreeStartsAt,  \* "tops": the places; "saved": the saved folder
          AsksAgain,     \* TRUE: a refused folder is asked for again after a while
          ChecksAtSave,  \* TRUE: the server looks for the folder when it saves it
          OffersSystemDrive  \* TRUE: the system drive is a place too (system_drive,
                         \* top_folders); FALSE: only the home folder on it is

OnTheComputer == {"home", "system"}
Folders == OnTheComputer \cup Drives
None == "none"

VARIABLES plugged, changes, atStart, tops, topsOnTheWay,
          chosen, saved, verdict, listingOnTheWay, savedUnchecked

vars == <<plugged, changes, atStart, tops, topsOnTheWay,
          chosen, saved, verdict, listingOnTheWay, savedUnchecked>>

Reachable == OnTheComputer \cup plugged
Offered == {"home"} \cup (IF OffersSystemDrive THEN {"system"} ELSE {})
             \cup (IF TopsAre = "frozen" THEN atStart ELSE plugged)
Rows == IF TreeStartsAt = "saved" /\ saved # None THEN {saved} \cap tops ELSE tops

TypeOK ==
  /\ plugged \subseteq Drives
  /\ changes \in 0..MaxChanges
  /\ atStart \subseteq Drives
  /\ tops \subseteq Folders
  /\ topsOnTheWay \subseteq SUBSET Folders
  /\ chosen \in Folders \cup {None}
  /\ saved \in Folders \cup {None}
  /\ verdict \in {"asking", "usable", "refused"}
  /\ listingOnTheWay \in {"no", "usable", "refused"}
  /\ savedUnchecked \in BOOLEAN

Init ==
  /\ plugged \in SUBSET Drives
  /\ changes = 0
  /\ atStart = plugged
  /\ tops = {}
  /\ topsOnTheWay = {}
  /\ saved \in Folders \cup {None}
  /\ chosen = saved
  /\ verdict = "asking"
  /\ listingOnTheWay = "no"
  /\ savedUnchecked = FALSE

PlugOrUnplug(d) ==
  /\ changes < MaxChanges
  /\ changes' = changes + 1
  /\ plugged' = IF d \in plugged THEN plugged \ {d} ELSE plugged \cup {d}
  /\ UNCHANGED <<atStart, tops, topsOnTheWay, chosen, saved, verdict,
                 listingOnTheWay, savedUnchecked>>

AskTops ==
  /\ topsOnTheWay = {}
  /\ topsOnTheWay' = {Offered}
  /\ UNCHANGED <<plugged, changes, atStart, tops, chosen, saved, verdict,
                 listingOnTheWay, savedUnchecked>>

\* Other places than before: every folder is asked for again, and an answer
\* still on the way is dropped (invalidateQueries).
TopsArrive ==
  /\ topsOnTheWay # {}
  /\ topsOnTheWay' = {}
  /\ tops' \in topsOnTheWay
  /\ IF tops' # tops
     THEN verdict' = "asking" /\ listingOnTheWay' = "no"
     ELSE UNCHANGED <<verdict, listingOnTheWay>>
  /\ UNCHANGED <<plugged, changes, atStart, chosen, saved, savedUnchecked>>

AskListing ==
  /\ chosen # None
  /\ listingOnTheWay = "no"
  /\ \/ verdict = "asking"
     \/ verdict = "refused" /\ AsksAgain
  /\ listingOnTheWay' =
       IF chosen \in Reachable \cap Offered THEN "usable" ELSE "refused"
  /\ UNCHANGED <<plugged, changes, atStart, tops, topsOnTheWay, chosen, saved,
                 verdict, savedUnchecked>>

ListingArrives ==
  /\ listingOnTheWay # "no"
  /\ verdict' = listingOnTheWay
  /\ listingOnTheWay' = "no"
  /\ UNCHANGED <<plugged, changes, atStart, tops, topsOnTheWay, chosen, saved,
                 savedUnchecked>>

Choose(f) ==
  /\ f \in Rows
  /\ f # chosen
  /\ chosen' = f
  /\ verdict' = "asking"
  /\ listingOnTheWay' = "no"
  /\ UNCHANGED <<plugged, changes, atStart, tops, topsOnTheWay, saved,
                 savedUnchecked>>

\* The button only waits for a known refusal; the server looks again.
Save ==
  /\ chosen # None
  /\ chosen # saved
  /\ verdict # "refused"
  /\ ChecksAtSave => chosen \in Reachable \cap Offered
  /\ saved' = chosen
  /\ savedUnchecked' = (savedUnchecked \/ chosen \notin Reachable)
  /\ UNCHANGED <<plugged, changes, atStart, tops, topsOnTheWay, chosen, verdict,
                 listingOnTheWay>>

Next ==
  \/ \E d \in Drives : PlugOrUnplug(d)
  \/ AskTops \/ TopsArrive \/ AskListing \/ ListingArrives
  \/ \E f \in Folders : Choose(f)
  \/ Save

Spec ==
  /\ Init
  /\ [][Next]_vars
  /\ WF_vars(AskTops) /\ WF_vars(TopsArrive)
  /\ WF_vars(AskListing) /\ WF_vars(ListingArrives)

\* Only a folder that was there is saved.
SavedWasThere == ~savedUnchecked

\* Every connected drive ends up among the rows, the system drive included, and
\* no other one stays there, whatever is saved.
EveryConnectedDriveIsOffered == <>[](Rows = Reachable)

\* A folder that is there is not refused for good.
NoLastingRefusal == []<>(chosen \in Reachable => verdict # "refused")
=============================================================================
