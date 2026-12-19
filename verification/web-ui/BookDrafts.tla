---------------------------- MODULE BookDrafts ----------------------------
(***************************************************************************)
(* The photo book editor's open drafts against leaving the editor          *)
(* (photobook/workspace/drafts.ts, useBookViewState.ts settleDrafts,      *)
(* BookWorkspace.tsx leave guard, useDraftsUnload.ts). A draft is a text   *)
(* box being typed in (canvas/TextEditor.tsx, textDraft.ts) or a photo     *)
(* being repositioned (canvas/useModeCommit.ts): what is on screen that    *)
(* the document does not hold yet. A slider run (toolbar/liveRun.ts) is a  *)
(* third kind: it registers while open and has no discard, so undo        *)
(* settles it into the history first and then undoes it.                  *)
(*                                                                         *)
(* Type(d)    a key in the text box or a drag of the crop: the draft moves *)
(*            on, the document does not.                                   *)
(* Commit(d)  blur, Enter, Esc or a click elsewhere: commands.change with  *)
(*            the draft.                                                   *)
(* Undo       undo by key or toolbar with no draft pending               *)
(*            (useBookViewState undo): the document goes back one step,    *)
(*            the step goes to redo, and an open draft follows it          *)
(*            (TextEditor adjusts its draft when item.text changes).       *)
(* Drop(d)    undo while draft d is pending: drafts.discard() drops the    *)
(*            draft and the history is not touched (that undo takes back   *)
(*            the draft).                                                  *)
(* Leave      Back, a link or closing the tab: the leave guard's flush, or *)
(*            beforeunload, settles every dirty draft into the document    *)
(*            (flushSync), then the autosave sends the document.           *)
(* Unmount    the editor goes away: each draft's cleanup commits into a    *)
(*            document nobody saves any more.                              *)
(***************************************************************************)
EXTENDS Naturals, Sequences

CONSTANTS Drafts, MaxTypes, SettleFirst, DraftFollows, DropFirst, Droppable, Registered

None == MaxTypes + 1

VARIABLES typed, doc, pending, sent, phase, past, future, lost

vars == <<typed, doc, pending, sent, phase, past, future, lost>>

TypeOK ==
  /\ typed \in [Drafts -> 0..MaxTypes]
  /\ doc \in [Drafts -> 0..MaxTypes]
  /\ pending \in [Drafts -> BOOLEAN]
  /\ sent \in [Drafts -> 0..None]
  /\ phase \in {"editing", "left", "gone"}
  /\ past \in Seq([Drafts -> 0..MaxTypes])
  /\ future \in Seq([Drafts -> 0..MaxTypes])
  /\ lost \in BOOLEAN

Init ==
  /\ typed = [d \in Drafts |-> 0]
  /\ doc = [d \in Drafts |-> 0]
  /\ pending = [d \in Drafts |-> FALSE]
  /\ sent = [d \in Drafts |-> None]
  /\ phase = "editing"
  /\ past = <<>>
  /\ future = <<>>
  /\ lost = FALSE

History == <<past, future, lost>>

Type(d) ==
  /\ phase = "editing" /\ typed[d] < MaxTypes
  /\ typed' = [typed EXCEPT ![d] = typed[d] + 1]
  /\ pending' = [pending EXCEPT ![d] = TRUE]
  /\ UNCHANGED <<doc, sent, phase>>
  /\ UNCHANGED History

Commit(d) ==
  /\ phase = "editing" /\ pending[d]
  /\ doc' = [doc EXCEPT ![d] = typed[d]]
  /\ pending' = [pending EXCEPT ![d] = FALSE]
  /\ past' = Append(past, doc)
  /\ future' = <<>>
  /\ UNCHANGED <<typed, sent, phase, lost>>

AnyPending == \E d \in Drafts : pending[d]

Undo ==
  /\ phase = "editing" /\ past # <<>>
  /\ DropFirst => ~AnyPending
  /\ LET back == past[Len(past)]
         left == [d \in Drafts |-> IF pending[d] THEN typed[d] ELSE back[d]]
     IN IF AnyPending
          THEN /\ doc' = left
               /\ past' = Append(SubSeq(past, 1, Len(past) - 1), back)
               /\ future' = <<>>
               /\ lost' = TRUE
               /\ pending' = [d \in Drafts |-> FALSE]
               /\ typed' = left
          ELSE /\ doc' = back
               /\ past' = SubSeq(past, 1, Len(past) - 1)
               /\ future' = <<doc>> \o future
               /\ typed' = IF DraftFollows THEN back ELSE typed
               /\ UNCHANGED <<pending, lost>>
  /\ UNCHANGED <<sent, phase>>

Drop(d) ==
  /\ phase = "editing" /\ DropFirst /\ pending[d] /\ d \in Droppable
  /\ typed' = [typed EXCEPT ![d] = doc[d]]
  /\ pending' = [pending EXCEPT ![d] = FALSE]
  /\ UNCHANGED <<doc, sent, phase>>
  /\ UNCHANGED History

Settled == [d \in Drafts |-> IF pending[d] THEN typed[d] ELSE doc[d]]

Known == [d \in Drafts |-> IF pending[d] /\ d \in Registered THEN typed[d] ELSE doc[d]]

Leave ==
  /\ phase = "editing"
  /\ IF SettleFirst
       THEN /\ doc' = Known
            /\ pending' = [d \in Drafts |-> pending[d] /\ d \notin Registered]
            /\ sent' = Known
       ELSE /\ sent' = doc
            /\ UNCHANGED <<doc, pending>>
  /\ phase' = "left"
  /\ UNCHANGED typed
  /\ UNCHANGED History

Unmount ==
  /\ phase = "left"
  /\ doc' = Settled
  /\ pending' = [d \in Drafts |-> FALSE]
  /\ phase' = "gone"
  /\ UNCHANGED <<typed, sent>>
  /\ UNCHANGED History

Next == Leave \/ Unmount \/ Undo \/ \E d \in Drafts : Type(d) \/ Commit(d) \/ Drop(d)

Spec == Init /\ [][Next]_vars

\* What was on screen when the user left is what the autosave sent.
NothingTypedLost == phase # "editing" => sent = Settled
\* Outside an open draft, the screen shows the document.
ScreenIsDocument == \A d \in Drafts : ~pending[d] => typed[d] = doc[d]
\* Undo never leaves a committed step out of both undo and redo.
UndoKeepsSteps == ~lost
=============================================================================
