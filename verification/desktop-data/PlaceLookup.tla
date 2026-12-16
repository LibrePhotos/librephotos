------------------------------ MODULE PlaceLookup ------------------------------
(* The place names of the desktop library's files (the place_ columns of   *)
(* local_asset), looked up offline from the bundled GeoNames towns, and the *)
(* location a user sets or removes.                                           *)
(* The user and the disk:                                                       *)
(*  Set          savePhotoEdit({ location }): the sidecar or the JPEG gets the  *)
(*               position, setLocalAssetEdits writes latitude and longitude    *)
(*               and drops "location" from app_only_fields                     *)
(*  ClearSidecar savePhotoEdit({ location: null }) with the sidecar target:    *)
(*               the sidecar loses its position but the file keeps its own     *)
(*               EXIF one; with KeepInApp (keptInApp: nothing was written into *)
(*               the file) "location" goes into app_only_fields                *)
(*  ClearFile    the same into a JPEG: the EXIF and XMP positions are removed   *)
(*  Reread       applyFileMetadata after the file changed or a rescan: the     *)
(*               position read from the file, unless "location" is app-only    *)
(* The place pass (library/indexer.ts placePass in a worker(), local-db        *)
(* queries/places.ts):                                                          *)
(*  Claim        pendingPlaces: the rows whose latitude/longitude differ from  *)
(*               geocoded_lat/geocoded_lon, with the position read; the lookup *)
(*               (places_lookup in Rust) names that position; a pass that      *)
(*               finds none puts the worker to sleep                           *)
(*  Apply        applyPlaces for one row: with ClaimCheck only while the row   *)
(*               still has the position that was looked up; it stores the      *)
(*               names and geocoded = the row's position                       *)
(* Every change of the position wakes the worker (wakePlaces after a metadata  *)
(* batch, placesChanged after a location edit), unless WakeOnEdit is FALSE for *)
(* edits. Origin is the position 0, 0, which has no place, as on the server.   *)
(* An update can bring newer place data (places_version):                    *)
(*  Update       at start, renameForNewPlaceData compares the version with    *)
(*               app_meta; with RenameOnUpdate, requestPlaceLookups marks the *)
(*               rows named for their own position (with ResetSettledOnly,    *)
(*               only those) as named from older data: geocoded_lat becomes   *)
(*               latitude + 1000, Older(p) here. Such a row is pending, and   *)
(*               its names still show while it keeps that position. A row     *)
(*               that was pending already, and not named from older data for  *)
(*               its own position, gets 2000, Stale here: never a position,   *)
(*               so it stays pending until named from the new data            *)
(* Readers show only fresh names (FRESH_PLACE): a row with a position whose   *)
(* geocoded is that position or Older of it.                                  *)
EXTENDS Naturals, FiniteSets
CONSTANTS Assets, Positions, Origin, MaxEdits, ClaimCheck, KeepInApp, WakeOnEdit,
          MaxData, RenameOnUpdate, ResetSettledOnly, MarkStale

VARIABLES filePos, pos, appOnly, cleared, geo, place, claim, awake, edits, data
vars == <<filePos, pos, appOnly, cleared, geo, place, claim, awake, edits, data>>

None == 0
Unclaimed == 99
Pos == Positions \cup {Origin}
NoPlace == <<0, 0>>
Name(p, v) == IF p \in Positions THEN <<p, v>> ELSE NoPlace
Older(p) == p + 10
Stale == 50
Versions == 1..MaxData

TypeOK == /\ filePos \in [Assets -> Pos \cup {None}] /\ pos \in [Assets -> Pos \cup {None}]
          /\ appOnly \in [Assets -> BOOLEAN] /\ cleared \in [Assets -> BOOLEAN]
          /\ geo \in [Assets -> Pos \cup {Older(p) : p \in Pos} \cup {None, Stale}]
          /\ place \in [Assets -> (Positions \X Versions) \cup {NoPlace}]
          /\ claim \in [Assets -> Pos \cup {None, Unclaimed}]
          /\ awake \in BOOLEAN /\ edits \in 0..MaxEdits /\ data \in Versions

Init == /\ filePos \in [Assets -> Pos \cup {None}]
        /\ pos = filePos
        /\ appOnly = [a \in Assets |-> FALSE] /\ cleared = [a \in Assets |-> FALSE]
        /\ geo = [a \in Assets |-> None] /\ place = [a \in Assets |-> NoPlace]
        /\ claim = [a \in Assets |-> Unclaimed]
        /\ awake = TRUE /\ edits = 0 /\ data = 1

Pending(a) == pos[a] # geo[a]
Settled(a) == ~Pending(a)
Fresh(a) == pos[a] # None /\ (geo[a] = pos[a] \/ geo[a] = Older(pos[a]))

Edit == edits < MaxEdits /\ edits' = edits + 1
Woken(byEdit) == awake' = (awake \/ ~byEdit \/ WakeOnEdit)

Set(a, p) == /\ Edit
             /\ filePos' = [filePos EXCEPT ![a] = p] /\ pos' = [pos EXCEPT ![a] = p]
             /\ appOnly' = [appOnly EXCEPT ![a] = FALSE] /\ cleared' = [cleared EXCEPT ![a] = FALSE]
             /\ Woken(TRUE) /\ UNCHANGED <<geo, place, claim, data>>

ClearSidecar(a) == /\ Edit /\ pos[a] # None
                   /\ pos' = [pos EXCEPT ![a] = None]
                   /\ appOnly' = [appOnly EXCEPT ![a] = KeepInApp] /\ cleared' = [cleared EXCEPT ![a] = TRUE]
                   /\ Woken(TRUE) /\ UNCHANGED <<filePos, geo, place, claim, data>>

ClearFile(a) == /\ Edit /\ pos[a] # None
                /\ filePos' = [filePos EXCEPT ![a] = None] /\ pos' = [pos EXCEPT ![a] = None]
                /\ appOnly' = [appOnly EXCEPT ![a] = FALSE] /\ cleared' = [cleared EXCEPT ![a] = TRUE]
                /\ Woken(TRUE) /\ UNCHANGED <<geo, place, claim, data>>

Reread(a) == /\ Edit
             /\ pos' = [pos EXCEPT ![a] = IF appOnly[a] THEN pos[a] ELSE filePos[a]]
             /\ awake' = TRUE
             /\ UNCHANGED <<filePos, appOnly, cleared, geo, place, claim, data>>

Claim == /\ awake /\ \A a \in Assets : claim[a] = Unclaimed
         /\ IF \E a \in Assets : Pending(a)
            THEN /\ claim' = [a \in Assets |-> IF Pending(a) THEN pos[a] ELSE Unclaimed]
                 /\ UNCHANGED awake
            ELSE /\ awake' = FALSE /\ UNCHANGED claim
         /\ UNCHANGED <<filePos, pos, appOnly, cleared, geo, place, edits, data>>

Apply(a) == /\ claim[a] # Unclaimed
            /\ IF ~ClaimCheck \/ pos[a] = claim[a]
               THEN /\ place' = [place EXCEPT ![a] = Name(claim[a], data)]
                    /\ geo' = [geo EXCEPT ![a] = pos[a]]
               ELSE UNCHANGED <<place, geo>>
            /\ claim' = [claim EXCEPT ![a] = Unclaimed]
            /\ UNCHANGED <<filePos, pos, appOnly, cleared, awake, edits, data>>

Update == /\ data < MaxData /\ \A a \in Assets : claim[a] = Unclaimed
          /\ data' = data + 1
          /\ geo' = IF RenameOnUpdate
                    THEN [a \in Assets |->
                            IF pos[a] # None /\ (Settled(a) \/ ~ResetSettledOnly) THEN Older(pos[a])
                            ELSE IF Pending(a) /\ geo[a] # Older(pos[a]) /\ MarkStale THEN Stale
                            ELSE geo[a]]
                    ELSE geo
          /\ awake' = TRUE
          /\ UNCHANGED <<filePos, pos, appOnly, cleared, place, claim, edits>>

Next == \/ \E a \in Assets : \/ \E p \in Pos : Set(a, p)
                             \/ ClearSidecar(a) \/ ClearFile(a) \/ Reread(a) \/ Apply(a)
        \/ Claim \/ Update

Spec == Init /\ [][Next]_vars /\ WF_vars(Claim) /\ \A a \in Assets : WF_vars(Apply(a))

PlaceOfPosition == \A a \in Assets : Settled(a) => place[a] = Name(pos[a], data)
ShownIsOfPosition == \A a \in Assets : Fresh(a) => \E v \in 1..data : place[a] = Name(pos[a], v)
RemovedStaysRemoved == \A a \in Assets : cleared[a] => pos[a] = None
AllNamed == <>[](\A a \in Assets : Settled(a))
================================================================================
