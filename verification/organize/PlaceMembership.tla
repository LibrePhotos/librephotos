---- MODULE PlaceMembership ----
\* Promise (places/membership.py:1-12, 112-118): a photo is in a place
\* exactly when its position lies inside the circle; membership is refreshed
\* when a place is drawn, moved, resized or deleted, and when a photo's
\* position changes. Stated as: once nothing runs, the photo is linked to the
\* place iff its position is inside the place, and no refresh failed.
\*
\* One place, one photo. pos is 1, 2 or 3 (3: far away), radius 1 or 2;
\* inside iff pos <= radius. A place save may keep the circle (a rename).
\* A position change (edits._move_photos / _clear_location, edits.py:466-498;
\* the scan's _read_metadata, file_handlers.py:1093-1099) commits the new
\* position, then runs refresh_photo_places([photo]). A place edit
\* (UserPlaceViewSet.perform_update/create, views/user_places.py:62-75)
\* commits the circle, then runs refresh_user_places(owner). No transaction,
\* no lock. A refresh (membership.py:112-128, 80-109):
\*  Places  _smallest_first(owner)
\*  Pos     the photos' positions (evaluated by _wanted)
\*  Links   _sync_links: current = the through rows
\*  Write   delete the stale links, bulk_create the missing ones: a link the
\*          other refresh created meanwhile is an IntegrityError (unique
\*          (userplace, photo)), a 500 for the place edit, a failed metadata
\*          step for the scan.
\* Locked = TRUE: the fix, as the code has it now (membership._lock_owner).
\* A refresh runs in atomic() and first locks the
\* owner's row (select_for_update; SQLite's IMMEDIATE transaction does the
\* same), then reads places, positions and links. The edits still commit
\* outside the lock. PlacesOutside = TRUE (mutation of the fix): the places
\* are read before the lock.
EXTENDS Naturals

CONSTANTS Locked, PlacesOutside, MaxMoves, MaxResizes

Refreshers == {"photo", "place"}

VARIABLES pos, radius, link, pc, sRadius, sPos, sLink, holder, moves, resizes, failed

vars == <<pos, radius, link, pc, sRadius, sPos, sLink, holder, moves, resizes, failed>>

TypeOK ==
  /\ pos \in {1, 2, 3} /\ radius \in {1, 2} /\ link \in BOOLEAN
  /\ pc \in [Refreshers -> {"idle", "lock", "places", "pos", "links", "write"}]
  /\ sRadius \in [Refreshers -> {1, 2}]
  /\ sPos \in [Refreshers -> {1, 2, 3}]
  /\ sLink \in [Refreshers -> BOOLEAN]
  /\ holder \in Refreshers \cup {"none"}
  /\ moves \in 0..MaxMoves /\ resizes \in 0..MaxResizes
  /\ failed \in BOOLEAN

Init ==
  /\ pos = 3 /\ radius = 1 /\ link = FALSE
  /\ pc = [r \in Refreshers |-> "idle"]
  /\ sRadius = [r \in Refreshers |-> 1]
  /\ sPos = [r \in Refreshers |-> 3]
  /\ sLink = [r \in Refreshers |-> FALSE]
  /\ holder = "none"
  /\ moves = 0 /\ resizes = 0
  /\ failed = FALSE

Start(r) ==
  pc' = [pc EXCEPT ![r] = IF Locked /\ ~PlacesOutside THEN "lock" ELSE "places"]

MovePhoto ==
  /\ moves < MaxMoves /\ pc["photo"] = "idle"
  /\ pos' \in {1, 2, 3} \ {pos}
  /\ moves' = moves + 1
  /\ Start("photo")
  /\ UNCHANGED <<radius, link, sRadius, sPos, sLink, holder, resizes, failed>>

ResizePlace ==
  /\ resizes < MaxResizes /\ pc["place"] = "idle"
  /\ radius' \in {1, 2}
  /\ resizes' = resizes + 1
  /\ Start("place")
  /\ UNCHANGED <<pos, link, sRadius, sPos, sLink, holder, moves, failed>>

Lock(r) ==
  /\ pc[r] = "lock" /\ holder = "none"
  /\ holder' = r
  /\ pc' = [pc EXCEPT ![r] = IF PlacesOutside THEN "pos" ELSE "places"]
  /\ UNCHANGED <<pos, radius, link, sRadius, sPos, sLink, moves, resizes, failed>>

ReadPlaces(r) ==
  /\ pc[r] = "places"
  /\ sRadius' = [sRadius EXCEPT ![r] = radius]
  /\ pc' = [pc EXCEPT ![r] = IF Locked /\ PlacesOutside THEN "lock" ELSE "pos"]
  /\ UNCHANGED <<pos, radius, link, sPos, sLink, holder, moves, resizes, failed>>

ReadPos(r) ==
  /\ pc[r] = "pos"
  /\ sPos' = [sPos EXCEPT ![r] = pos]
  /\ pc' = [pc EXCEPT ![r] = "links"]
  /\ UNCHANGED <<pos, radius, link, sRadius, sLink, holder, moves, resizes, failed>>

ReadLinks(r) ==
  /\ pc[r] = "links"
  /\ sLink' = [sLink EXCEPT ![r] = link]
  /\ pc' = [pc EXCEPT ![r] = "write"]
  /\ UNCHANGED <<pos, radius, link, sRadius, sPos, holder, moves, resizes, failed>>

Write(r) ==
  /\ pc[r] = "write"
  /\ LET wanted == sPos[r] <= sRadius[r] IN
       CASE sLink[r] /\ ~wanted -> link' = FALSE /\ failed' = failed
         [] ~sLink[r] /\ wanted -> IF link THEN failed' = TRUE /\ link' = link
                                   ELSE link' = TRUE /\ failed' = failed
         [] OTHER -> UNCHANGED <<link, failed>>
  /\ pc' = [pc EXCEPT ![r] = "idle"]
  /\ holder' = IF holder = r THEN "none" ELSE holder
  /\ UNCHANGED <<pos, radius, sRadius, sPos, sLink, moves, resizes>>

Next ==
  \/ MovePhoto \/ ResizePlace
  \/ \E r \in Refreshers : Lock(r) \/ ReadPlaces(r) \/ ReadPos(r) \/ ReadLinks(r) \/ Write(r)

Spec == Init /\ [][Next]_vars

Quiet == \A r \in Refreshers : pc[r] = "idle"

MembershipMatches == Quiet => link = (pos <= radius)
NoFailedRefresh == ~failed
====
