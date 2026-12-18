----------------------------- MODULE PdfSaved -----------------------------
(***************************************************************************)
(* The photo book editor's PDF popover against later changes               *)
(* (photobook/export/useDownloadPdf.ts, pdfFlow.ts shownRun and            *)
(* StoredPdfChoices). After a download it says "Saved ... Download again"; *)
(* that may only stand while the book and the choices are the ones the     *)
(* file was made from. The part choice (whole book or this spread) lives   *)
(* in the editor only, the other choices are stored in the browser.        *)
(*                                                                         *)
(* Edit       any change of the book or its title.                         *)
(* Choose(p)  the part choice in the popover.                              *)
(* Start      Download: the source (book, title, choices) is taken after   *)
(*            the drafts settle.                                           *)
(* Finish     the PDF is written and saved.                                *)
(* Reopen     the editor is left and opened again, or another book opens.  *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS MaxEdits, CheckSource, ForgetPart

VARIABLES doc, part, run, madeDoc, madePart, fresh

vars == <<doc, part, run, madeDoc, madePart, fresh>>

Parts == {"all", "spread"}

TypeOK ==
  /\ doc \in 0..MaxEdits
  /\ part \in Parts
  /\ run \in {"idle", "running", "done"}
  /\ madeDoc \in 0..MaxEdits
  /\ madePart \in Parts
  /\ fresh \in BOOLEAN

Init ==
  /\ doc = 0
  /\ part = "all"
  /\ run = "idle"
  /\ madeDoc = 0
  /\ madePart = "all"
  /\ fresh = TRUE

Stale == madeDoc # doc \/ madePart # part

Shown == IF run = "done" /\ CheckSource /\ Stale THEN "idle" ELSE run

Edit ==
  /\ doc < MaxEdits
  /\ doc' = doc + 1
  /\ fresh' = FALSE
  /\ UNCHANGED <<part, run, madeDoc, madePart>>

Choose(p) ==
  /\ Shown # "running"
  /\ part' = p
  /\ fresh' = FALSE
  /\ UNCHANGED <<doc, run, madeDoc, madePart>>

Start ==
  /\ Shown = "idle"
  /\ run' = "running"
  /\ madeDoc' = doc
  /\ madePart' = part
  /\ fresh' = FALSE
  /\ UNCHANGED <<doc, part>>

Finish ==
  /\ run = "running"
  /\ run' = "done"
  /\ UNCHANGED <<doc, part, madeDoc, madePart, fresh>>

Reopen ==
  /\ run' = "idle"
  /\ part' = IF ForgetPart THEN "all" ELSE part
  /\ fresh' = TRUE
  /\ UNCHANGED <<doc, madeDoc, madePart>>

Next == Edit \/ Start \/ Finish \/ Reopen \/ \E p \in Parts : Choose(p)

Spec == Init /\ [][Next]_vars

\* "Saved ... Download again" only for the book and the choices the file holds.
SavedIsCurrent == Shown = "done" => ~Stale
\* A freshly opened editor downloads the whole book unless the user picks a part.
FreshIsWhole == fresh => part = "all"
=============================================================================
