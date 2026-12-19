------------------------- MODULE MemoriesStripSwitch -------------------------
(***************************************************************************)
(* The Show memories above the timeline switch (User.show_memories_in_     *)
(* timeline, default on) and the row of memories on the Photos page        *)
(* (routes/_protected/index.tsx, MemoriesStrip.tsx).                       *)
(*                                                                         *)
(* Save(v)  Settings "Save changes" PATCHes the switch (the draft's merge  *)
(*          with other writes is DraftRebase).                             *)
(* Load     useCurrentUserSelfDetailsQuery answers with the stored         *)
(*          profile: the first fetch, or the refetch every save starts.    *)
(* Render   the timeline mounts MemoriesStrip while Shown and unmounts it  *)
(*          otherwise; a strip that mounts asks for /api/memories/.        *)
(*          With Eager the strip shows unless the profile says off, also   *)
(*          before it loaded (the PR's first version).                     *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS MaxSaves, Eager

VARIABLES stored, profile, mounted, saves, askedOff

vars == <<stored, profile, mounted, saves, askedOff>>

Shown == IF Eager THEN profile # "off" ELSE profile = "on"

TypeOK ==
  /\ stored \in BOOLEAN
  /\ profile \in {"none", "on", "off"}
  /\ mounted \in BOOLEAN
  /\ saves \in 0..MaxSaves
  /\ askedOff \in BOOLEAN

Init ==
  /\ stored \in BOOLEAN
  /\ profile = "none"
  /\ mounted = FALSE
  /\ saves = 0
  /\ askedOff = FALSE

Save(v) ==
  /\ saves < MaxSaves
  /\ stored' = v
  /\ saves' = saves + 1
  /\ UNCHANGED <<profile, mounted, askedOff>>

Load ==
  /\ profile' = IF stored THEN "on" ELSE "off"
  /\ UNCHANGED <<stored, mounted, saves, askedOff>>

Render ==
  /\ mounted # Shown
  /\ mounted' = Shown
  /\ askedOff' = (askedOff \/ (Shown /\ ~stored /\ profile # "on"))
  /\ UNCHANGED <<stored, profile, saves>>

Next == (\E v \in BOOLEAN : Save(v)) \/ Load \/ Render

Spec == Init /\ [][Next]_vars

OffAsksNothing == ~askedOff

FollowsTheSwitch ==
  profile = (IF stored THEN "on" ELSE "off") /\ mounted = Shown => mounted = stored
=============================================================================
