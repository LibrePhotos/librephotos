---------------------------- MODULE GridSelection ----------------------------
(***************************************************************************)
(* The multi-select of a mobile photo grid and the actions it hands the    *)
(* selection to (features/selection/reducer.ts, useGridSelection.tsx,      *)
(* useBulkEdits.tsx). The grid's photos come from a live query, so a sync  *)
(* can change them at any time, also while a sheet is open.                *)
(*                                                                         *)
(* Change(p)  photo p leaves the grid or comes back (a live-query re-run). *)
(* Enter(p)   a long press on p starts selection mode with p.             *)
(* Toggle(p)  a tap on p while selecting.                                  *)
(* SelectAll  "Select all": the reducer's selectAll with the grid's items. *)
(* Cancel     the bar's Cancel.                                            *)
(* Direct     a server-side edit from the More sheet (mark as photo,       *)
(*            screenshot or document, make public or private): the bar     *)
(*            reads the selection, ends selection mode and sends.          *)
(* OpenSheet  "Add a tag": the hashes are kept for the tag sheet, which is *)
(*            drawn inside the selection overlay.                          *)
(* Tag        the sheet sends the tag for the kept hashes and ends         *)
(*            selection mode; Dismiss closes it and keeps the selection.   *)
(* SheetGone  the overlay unmounts while the sheet is open: the sheet goes *)
(*            with it and the tag the user was choosing is never sent.     *)
(* StackPick  create, merge or break apart stacks from the More sheet      *)
(*            (features/organize/useStackSelectionActions.ts): the hashes  *)
(*            are read and the request starts.                             *)
(* StackReply the server answers that request.                             *)
(*                                                                         *)
(* ReadAfterDone: the edit reads the selection after ending selection      *)
(* mode. DoneAtPick: "Add a tag" ends selection mode when the sheet opens. *)
(* NormalizeSelectAll: Select all on an empty grid leaves selection mode.  *)
(* DoneOnReply: a stack action ends selection mode when the server answers *)
(* rather than when it is picked. The code is FALSE, FALSE, TRUE, FALSE.   *)
(***************************************************************************)
EXTENDS FiniteSets

CONSTANTS Photos, ReadAfterDone, DoneAtPick, NormalizeSelectAll, DoneOnReply

VARIABLES view, selected, active, open, sheet, sent, lost, inflight, pending, clobbered

vars == <<view, selected, active, open, sheet, sent, lost, inflight, pending, clobbered>>

stack == <<inflight, pending, clobbered>>

TypeOK ==
  /\ view \subseteq Photos
  /\ selected \subseteq Photos
  /\ active \in BOOLEAN
  /\ open \in BOOLEAN
  /\ sheet \subseteq Photos
  /\ sent \subseteq SUBSET Photos
  /\ lost \in BOOLEAN
  /\ inflight \in BOOLEAN
  /\ pending \subseteq Photos
  /\ clobbered \in BOOLEAN

Init ==
  /\ view = Photos /\ selected = {} /\ active = FALSE
  /\ open = FALSE /\ sheet = {} /\ sent = {} /\ lost = FALSE
  /\ inflight = FALSE /\ pending = {} /\ clobbered = FALSE

Change(p) ==
  /\ view' = IF p \in view THEN view \ {p} ELSE view \cup {p}
  /\ UNCHANGED <<selected, active, open, sheet, sent, lost, stack>>

Enter(p) ==
  /\ ~open /\ ~active /\ p \in view
  /\ selected' = {p} /\ active' = TRUE
  /\ UNCHANGED <<view, open, sheet, sent, lost, stack>>

Toggle(p) ==
  /\ ~open /\ active /\ p \in view
  /\ selected' = IF p \in selected THEN selected \ {p} ELSE selected \cup {p}
  /\ active' = (selected' # {})
  /\ UNCHANGED <<view, open, sheet, sent, lost, stack>>

SelectAll ==
  /\ ~open /\ active
  /\ selected' = view
  /\ active' = IF NormalizeSelectAll THEN view # {} ELSE TRUE
  /\ UNCHANGED <<view, open, sheet, sent, lost, stack>>

Cancel ==
  /\ ~open /\ active
  /\ selected' = {} /\ active' = FALSE
  /\ UNCHANGED <<view, open, sheet, sent, lost, stack>>

Direct ==
  /\ ~open /\ active
  /\ sent' = sent \cup {IF ReadAfterDone THEN {} ELSE selected}
  /\ selected' = {} /\ active' = FALSE
  /\ UNCHANGED <<view, open, sheet, lost, stack>>

OpenSheet ==
  /\ ~open /\ active
  /\ open' = TRUE /\ sheet' = selected
  /\ IF DoneAtPick THEN selected' = {} /\ active' = FALSE ELSE UNCHANGED <<selected, active>>
  /\ UNCHANGED <<view, sent, lost, stack>>

Tag ==
  /\ open /\ active
  /\ sent' = sent \cup {sheet}
  /\ open' = FALSE /\ sheet' = {} /\ selected' = {} /\ active' = FALSE
  /\ UNCHANGED <<view, lost, stack>>

Dismiss ==
  /\ open /\ active
  /\ open' = FALSE /\ sheet' = {}
  /\ UNCHANGED <<view, selected, active, sent, lost, stack>>

SheetGone ==
  /\ open /\ ~active
  /\ open' = FALSE /\ sheet' = {} /\ lost' = TRUE
  /\ UNCHANGED <<view, selected, active, sent, stack>>

StackPick ==
  /\ ~open /\ active /\ ~inflight
  /\ sent' = sent \cup {IF ReadAfterDone THEN {} ELSE selected}
  /\ inflight' = TRUE /\ pending' = selected
  /\ IF DoneOnReply THEN UNCHANGED <<selected, active>> ELSE selected' = {} /\ active' = FALSE
  /\ UNCHANGED <<view, open, sheet, lost, clobbered>>

StackReply ==
  /\ inflight
  /\ inflight' = FALSE /\ pending' = {}
  /\ IF DoneOnReply
       THEN /\ clobbered' = (clobbered \/ (selected \ pending) # {})
            /\ selected' = {} /\ active' = FALSE
       ELSE UNCHANGED <<selected, active, clobbered>>
  /\ UNCHANGED <<view, open, sheet, sent, lost>>

Next ==
  \/ \E p \in Photos : Change(p) \/ Enter(p) \/ Toggle(p)
  \/ SelectAll \/ Cancel \/ Direct \/ OpenSheet \/ Tag \/ Dismiss \/ SheetGone
  \/ StackPick \/ StackReply

Spec == Init /\ [][Next]_vars

\* Selection mode shows exactly while something is selected: the bar never counts zero.
ActiveIffSelected == active <=> selected # {}

\* Every edit sent to the server names the photos that were selected when it was picked, never none.
SentNonEmpty == \A s \in sent : s # {}

\* A tag the user is choosing is never thrown away by the grid.
NoLostSheet == ~lost

\* A stack action's answer never clears photos the user selected after picking it.
NoClobberedSelection == ~clobbered
=============================================================================
