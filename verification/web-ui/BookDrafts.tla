---------------------------- MODULE BookDrafts ----------------------------
(***************************************************************************)
(* The photo book editor's open drafts against leaving the editor          *)
(* (photobook/workspace/drafts.ts, useBookViewState.ts settleDrafts,      *)
(* BookWorkspace.tsx leave guard, useDraftsUnload.ts). A draft is a text   *)
(* box being typed in (canvas/TextEditor.tsx, textDraft.ts) or a photo     *)
(* being repositioned (canvas/useModeCommit.ts): what is on screen that    *)
(* the document does not hold yet.                                         *)
(*                                                                         *)
(* Type(d)    a key in the text box or a drag of the crop: the draft moves *)
(*            on, the document does not.                                   *)
(* Commit(d)  blur, Enter, Esc or a click elsewhere: commands.change with  *)
(*            the draft.                                                   *)
(* Undo(d)    undo from the toolbar after a commit: the document goes back *)
(*            one step and the open draft follows it (TextEditor adjusts   *)
(*            its draft when item.text changes from outside).              *)
(* Leave      Back, a link or closing the tab: the leave guard's flush, or *)
(*            beforeunload, settles every dirty draft into the document    *)
(*            (flushSync), then the autosave sends the document.           *)
(* Unmount    the editor goes away: each draft's cleanup commits into a    *)
(*            document nobody saves any more.                              *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Drafts, MaxTypes, SettleFirst, DraftFollows

None == MaxTypes + 1

VARIABLES typed, doc, pending, sent, phase

vars == <<typed, doc, pending, sent, phase>>

TypeOK ==
  /\ typed \in [Drafts -> 0..MaxTypes]
  /\ doc \in [Drafts -> 0..MaxTypes]
  /\ pending \in [Drafts -> BOOLEAN]
  /\ sent \in [Drafts -> 0..None]
  /\ phase \in {"editing", "left", "gone"}

Init ==
  /\ typed = [d \in Drafts |-> 0]
  /\ doc = [d \in Drafts |-> 0]
  /\ pending = [d \in Drafts |-> FALSE]
  /\ sent = [d \in Drafts |-> None]
  /\ phase = "editing"

Type(d) ==
  /\ phase = "editing" /\ typed[d] < MaxTypes
  /\ typed' = [typed EXCEPT ![d] = typed[d] + 1]
  /\ pending' = [pending EXCEPT ![d] = TRUE]
  /\ UNCHANGED <<doc, sent, phase>>

Commit(d) ==
  /\ phase = "editing" /\ pending[d]
  /\ doc' = [doc EXCEPT ![d] = typed[d]]
  /\ pending' = [pending EXCEPT ![d] = FALSE]
  /\ UNCHANGED <<typed, sent, phase>>

Undo(d) ==
  /\ phase = "editing" /\ ~pending[d] /\ doc[d] > 0
  /\ doc' = [doc EXCEPT ![d] = doc[d] - 1]
  /\ typed' = IF DraftFollows THEN [typed EXCEPT ![d] = doc[d] - 1] ELSE typed
  /\ UNCHANGED <<pending, sent, phase>>

Settled == [d \in Drafts |-> IF pending[d] THEN typed[d] ELSE doc[d]]

Leave ==
  /\ phase = "editing"
  /\ IF SettleFirst
       THEN /\ doc' = Settled
            /\ pending' = [d \in Drafts |-> FALSE]
            /\ sent' = Settled
       ELSE /\ sent' = doc
            /\ UNCHANGED <<doc, pending>>
  /\ phase' = "left"
  /\ UNCHANGED typed

Unmount ==
  /\ phase = "left"
  /\ doc' = Settled
  /\ pending' = [d \in Drafts |-> FALSE]
  /\ phase' = "gone"
  /\ UNCHANGED <<typed, sent>>

Next == Leave \/ Unmount \/ \E d \in Drafts : Type(d) \/ Commit(d) \/ Undo(d)

Spec == Init /\ [][Next]_vars

\* What was on screen when the user left is what the autosave sent.
NothingTypedLost == phase # "editing" => sent = Settled
\* Outside an open draft, the screen shows the document.
ScreenIsDocument == \A d \in Drafts : ~pending[d] => typed[d] = doc[d]
=============================================================================
