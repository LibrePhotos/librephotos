----------------------------- MODULE DraftRebase -----------------------------
(***************************************************************************)
(* The Settings page's draft of the profile (useUserSettingsDraft.ts over  *)
(* useServerDraft.ts) while another surface changes the same profile: a    *)
(* second tab, the mobile app, the photo grid's order or the timeline's    *)
(* default filter.                                                         *)
(*                                                                         *)
(* Edit(k, v)      the page edits field k; the first edit takes the        *)
(*                 server's profile as the draft's base.                   *)
(* Elsewhere(k, v) another surface PATCHes field k.                        *)
(* Save            "Save changes": the PATCH is applied and the draft is   *)
(*                 clean again. With Rebase the draft shows the server's   *)
(*                 value for every field it did not edit and the PATCH     *)
(*                 holds only the fields that differ from the stored       *)
(*                 profile; without it the PATCH is the whole copy taken  *)
(*                 at the first edit (the code before 1.8.0).              *)
(*                                                                         *)
(* `other` is the newest value someone meant each field to have: the last  *)
(* write elsewhere, or the page's own value for a field it edited.         *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Fields, Vals, MaxSteps, Rebase

VARIABLES server, editing, base, draft, edited, other, steps

vars == <<server, editing, base, draft, edited, other, steps>>

Init ==
  /\ server = [k \in Fields |-> 0]
  /\ editing = FALSE
  /\ base = server /\ draft = server
  /\ edited = {} /\ other = server /\ steps = 0

Shown == IF Rebase
           THEN [k \in Fields |-> IF draft[k] # base[k] THEN draft[k] ELSE server[k]]
           ELSE draft

Edit(k, v) ==
  /\ steps < MaxSteps
  /\ LET start == IF editing THEN draft ELSE server
     IN /\ draft' = [start EXCEPT ![k] = v]
        /\ base' = IF editing THEN base ELSE server
  /\ editing' = TRUE
  /\ edited' = edited \cup {k}
  /\ steps' = steps + 1
  /\ UNCHANGED <<server, other>>

Elsewhere(k, v) ==
  /\ steps < MaxSteps
  /\ server' = [server EXCEPT ![k] = v]
  /\ other' = [other EXCEPT ![k] = v]
  /\ steps' = steps + 1
  /\ UNCHANGED <<editing, base, draft, edited>>

Save ==
  /\ editing
  /\ LET sent == Shown
         patch == IF Rebase THEN {k \in Fields : sent[k] # server[k]} ELSE Fields
     IN server' = [k \in Fields |-> IF k \in patch THEN sent[k] ELSE server[k]]
  /\ other' = [k \in Fields |-> IF k \in edited THEN Shown[k] ELSE other[k]]
  /\ editing' = FALSE
  /\ edited' = {}
  /\ UNCHANGED <<base, draft, steps>>

Next ==
  \/ \E k \in Fields, v \in Vals : Edit(k, v) \/ Elsewhere(k, v)
  \/ Save

Spec == Init /\ [][Next]_vars

TypeOK == server \in [Fields -> Vals \cup {0}] /\ editing \in BOOLEAN

LatestWriteKept == ~editing => server = other
=============================================================================
