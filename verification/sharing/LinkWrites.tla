------------------------------ MODULE LinkWrites ------------------------------
(***************************************************************************)
(* The dialog of a public link (of a photo or an album) in one window, as  *)
(* the user changes its expiry or address and revokes it, here or in       *)
(* another window (api_client/linkWrites.ts in the web app).               *)
(*                                                                         *)
(* Pick        the user changes the link: the change waits in line.        *)
(* Ask, Asked  its turn: with Check the app first asks the server whether  *)
(*             the link is still open, and drops the change if it is not.  *)
(* Land        the server makes the change, which also opens the link.     *)
(*             With ServerChecks the change says "only if still open"      *)
(*             (only_if_open), and the server refuses it on a closed link. *)
(* Revoke      the user revokes the link in this window. The request goes  *)
(*             out at once (LandNow). After = "again": what waits is       *)
(*             dropped, and when a change was on its way, a second request *)
(*             follows its answer (SendAgain, LandAgain). "once": without  *)
(*             the second one. "goesOn": the line goes on as if nothing had*)
(*             happened.                                                   *)
(* Elsewhere   the user revokes it in another window. With Race also while a*)
(*             change of this one is on its way.                           *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS MaxPicks, After, Check, Race, ServerChecks

VARIABLES open, meant, window, picks, waiting, change, now, again

vars == <<open, meant, window, picks, waiting, change, now, again>>

Init ==
  /\ open = TRUE /\ meant = "open" /\ window = "shown"
  /\ picks = 0 /\ waiting = 0 /\ change = "idle"
  /\ now = "idle" /\ again = "idle"

Pick ==
  /\ window = "shown" /\ picks < MaxPicks
  /\ now = "idle" \/ After = "goesOn"
  /\ picks' = picks + 1 /\ waiting' = waiting + 1
  /\ UNCHANGED <<open, meant, window, change, now, again>>

Ask ==
  /\ waiting > 0 /\ change = "idle"
  /\ waiting' = waiting - 1
  /\ change' = IF Check THEN "asking" ELSE "sent"
  /\ UNCHANGED <<open, meant, window, picks, now, again>>

Asked ==
  /\ change = "asking"
  /\ IF open
       THEN change' = "sent" /\ UNCHANGED <<window, waiting>>
       ELSE change' = "idle" /\ window' = "revoked" /\ waiting' = 0
  /\ UNCHANGED <<open, meant, picks, now, again>>

Land ==
  /\ change = "sent" /\ change' = "idle"
  /\ IF ServerChecks /\ ~open
       THEN window' = "revoked" /\ waiting' = 0 /\ UNCHANGED open
       ELSE open' = TRUE /\ UNCHANGED <<window, waiting>>
  /\ UNCHANGED <<meant, picks, now, again>>

Revoke ==
  /\ window = "shown" /\ now = "idle"
  /\ meant' = "closed" /\ now' = "sent"
  /\ IF After = "goesOn"
       THEN UNCHANGED <<waiting, change, again>>
       ELSE /\ waiting' = 0
            /\ change' = IF change = "asking" THEN "idle" ELSE change
            /\ again' = IF After = "again" /\ change = "sent" THEN "due" ELSE "idle"
  /\ UNCHANGED <<open, window, picks>>

LandNow ==
  /\ now = "sent"
  /\ open' = FALSE /\ now' = "done"
  /\ UNCHANGED <<meant, window, picks, waiting, change, again>>

SendAgain ==
  /\ again = "due" /\ now = "done" /\ change = "idle"
  /\ again' = "sent"
  /\ UNCHANGED <<open, meant, window, picks, waiting, change, now>>

LandAgain ==
  /\ again = "sent"
  /\ open' = FALSE /\ again' = "idle"
  /\ UNCHANGED <<meant, window, picks, waiting, change, now>>

Elsewhere ==
  /\ open /\ (Race \/ change # "sent")
  /\ open' = FALSE /\ meant' = "closed"
  /\ UNCHANGED <<window, picks, waiting, change, now, again>>

Next ==
  \/ Pick \/ Ask \/ Asked \/ Land \/ Revoke \/ LandNow \/ SendAgain \/ LandAgain \/ Elsewhere

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ meant \in {"open", "closed"} /\ window \in {"shown", "revoked"}
  /\ change \in {"idle", "asking", "sent"}
  /\ now \in {"idle", "sent", "done"} /\ again \in {"idle", "due", "sent"}

Quiet == waiting = 0 /\ change = "idle" /\ now # "sent" /\ again = "idle"

RevokedIsClosed == Quiet /\ meant = "closed" => ~open
=============================================================================
