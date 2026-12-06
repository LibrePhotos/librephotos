---------------------------- MODULE EditorSession ----------------------------
(***************************************************************************)
(* One photo editor: the session's dirty flag (session.ts:131-135), Save  *)
(* (useEditorPersistence.ts:21-33), the leave guard (useEditorLeaveGuard   *)
(* .ts) and the unsaved-changes dialog (EditorWorkspace.tsx:85-192).       *)
(*                                                                         *)
(* Edit         a slider, a crop, undo/redo, paste: a new session state.   *)
(*              While a save runs the shell is `inert` and every hotkey    *)
(*              checks inertNow (EditorWorkspace.tsx:89,130;               *)
(*              editorHotkeys.ts): Inert.                                  *)
(* SaveClick    the top bar's Save (only when dirty): sends toServerEdit.  *)
(* CloseRequest close button or Escape (inert while saving): asks when     *)
(*              dirty (requestClose reads dirtyNow).                       *)
(* Navigate     Back or a link: useBlocker holds it when dirty, even while *)
(*              a save runs (the browser's Back is not inert).             *)
(* Answer*      the dialog: Discard leaves, Keep stays, Save saves then    *)
(*              leaves. Its buttons are disabled while saving.             *)
(* SaveOk       onSuccess: onSaved(edit) marks what was SENT as saved      *)
(*              (SavedSent; the code's choice), then after() closes.       *)
(* SaveFail     the editor stays open, the session as it was.              *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS MaxEdits, Inert, SavedSent, AskWhenDirty

VARIABLES session, saved, server, busy, req, phase, discarded, edits

vars == <<session, saved, server, busy, req, phase, discarded, edits>>

Init ==
  /\ session = 0 /\ saved = 0 /\ server = 0 /\ busy = FALSE /\ req = 0
  /\ phase = "editing" /\ discarded = FALSE /\ edits = 0

Dirty == session # saved

Edit ==
  /\ phase = "editing" /\ edits < MaxEdits
  /\ ~busy \/ ~Inert
  /\ edits' = edits + 1 /\ session' = edits + 1
  /\ UNCHANGED <<saved, server, busy, req, phase, discarded>>

\* EditorWorkspace.tsx:155-157 -> useEditorPersistence.save(onDone)
SaveClick ==
  /\ phase = "editing" /\ ~busy /\ Dirty
  /\ busy' = TRUE /\ req' = session
  /\ UNCHANGED <<session, saved, server, phase, discarded, edits>>

\* useEditorLeaveGuard.requestClose
CloseRequest ==
  /\ phase = "editing" /\ ~busy
  /\ phase' = IF Dirty /\ AskWhenDirty THEN "asking" ELSE "closed"
  /\ UNCHANGED <<session, saved, server, busy, req, discarded, edits>>

\* useBlocker({shouldBlockFn: () => dirtyNow.current, disabled: !dirty})
Navigate ==
  /\ phase = "editing"
  /\ phase' = IF Dirty /\ AskWhenDirty THEN "asking" ELSE "closed"
  /\ UNCHANGED <<session, saved, server, busy, req, discarded, edits>>

AnswerDiscard ==
  /\ phase = "asking" /\ ~busy
  /\ phase' = "closed" /\ discarded' = TRUE
  /\ UNCHANGED <<session, saved, server, busy, req, edits>>

AnswerKeep ==
  /\ phase = "asking" /\ ~busy
  /\ phase' = "editing"
  /\ UNCHANGED <<session, saved, server, busy, req, discarded, edits>>

\* UnsavedEditModal onSave -> persistence.save(guard.leave)
AnswerSave ==
  /\ phase = "asking" /\ ~busy /\ Dirty
  /\ busy' = TRUE /\ req' = session
  /\ UNCHANGED <<session, saved, server, phase, discarded, edits>>

\* saveMutation onSuccess: onSaved(edit); after() (onDone, or leave: proceed / onClose)
SaveOk ==
  /\ busy
  /\ server' = req
  /\ saved' = IF SavedSent THEN req ELSE session
  /\ busy' = FALSE /\ phase' = "closed"
  /\ UNCHANGED <<session, req, discarded, edits>>

SaveFail ==
  /\ busy
  /\ busy' = FALSE
  /\ UNCHANGED <<session, saved, server, req, phase, discarded, edits>>

Next ==
  \/ Edit \/ SaveClick \/ CloseRequest \/ Navigate
  \/ AnswerDiscard \/ AnswerKeep \/ AnswerSave \/ SaveOk \/ SaveFail

Spec == Init /\ [][Next]_vars

TypeOK == session \in 0..MaxEdits /\ phase \in {"editing", "asking", "closed"}

\* Leaving keeps the work: the editor closes on the stored state unless the user chose Discard.
NoSilentLoss == (phase = "closed" /\ ~discarded) => session = server

\* "Saved" on screen is what the server stores.
NotDirtyMeansStored == (~busy /\ ~Dirty) => session = server
=============================================================================
