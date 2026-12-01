---------------------------- MODULE UploadQueueOwner ----------------------------
(***************************************************************************)
(* Whose files the tab's one upload queue holds                            *)
(* (apps/frontend/src/components/upload/uploadQueueStore.ts) when the      *)
(* signed-in user changes without a page load: "Leave site?" answered      *)
(* with Stay during a logout or a session end, or the shell's client-side  *)
(* <Navigate to="/login"> and an in-app sign-in (useLoginMutation).        *)
(*                                                                         *)
(* One worker (useUploadQueue drain) takes the oldest pending file and     *)
(* sends its chunks one by one; every request goes with the session that   *)
(* is signed in when it is sent. A chunk can fail (the file ends as        *)
(* error), and Retry re-queues a failed file shown in the card.            *)
(*                                                                         *)
(* ClearAtBoundary: the code since 1.8.0 -- beginLogout, expireSession and *)
(* a sign-in (onSessionBoundary) end the queue's session: endSession       *)
(* empties it.                                                             *)
(* FenceWorker: the code since 1.8.0 -- the worker remembers the queue's   *)
(* session it started in (fenceFor) and sends nothing, and changes         *)
(* nothing, once that session ended.                                       *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Users, Files, Chunks, MaxBoundaries, MaxFaults, ClearAtBoundary, FenceWorker

None == "none"

VARIABLES session, owner, status, worker, wEpoch, left, epoch, boundaries, faults,
          foreignShown, foreignSent

vars == <<session, owner, status, worker, wEpoch, left, epoch, boundaries, faults,
          foreignShown, foreignSent>>

Statuses == {"absent", "pending", "uploading", "done", "error"}

TypeOK ==
  /\ session \in Users \cup {None}
  /\ owner \in [Files -> Users \cup {None}]
  /\ status \in [Files -> Statuses]
  /\ worker \in Files \cup {None}
  /\ wEpoch \in 0..MaxBoundaries
  /\ left \in 0..Chunks
  /\ epoch \in 0..MaxBoundaries
  /\ boundaries \in 0..MaxBoundaries
  /\ faults \in 0..MaxFaults
  /\ foreignShown \in BOOLEAN
  /\ foreignSent \in BOOLEAN

Init ==
  /\ session \in Users
  /\ owner = [f \in Files |-> None]
  /\ status = [f \in Files |-> "absent"]
  /\ worker = None
  /\ wEpoch = 0
  /\ left = 0
  /\ epoch = 0
  /\ boundaries = 0
  /\ faults = 0
  /\ foreignShown = FALSE
  /\ foreignSent = FALSE

Shown(f) == status[f] # "absent"

(* A request for file f goes with the session signed in now. *)
Send(f) == foreignSent' = (foreignSent \/ owner[f] # session)

Fenced == FenceWorker /\ wEpoch # epoch

(* The card after the step: every file it shows is the signed-in user's. *)
CheckShown(st, ow, s) ==
  foreignShown' = (foreignShown \/ (s # None /\ \E f \in Files : st[f] # "absent" /\ ow[f] # s))

(* start: the signed-in user adds a file. *)
Start(f) ==
  /\ session # None /\ status[f] = "absent" /\ owner[f] = None
  /\ owner' = [owner EXCEPT ![f] = session]
  /\ status' = [status EXCEPT ![f] = "pending"]
  /\ UNCHANGED <<session, worker, wEpoch, left, epoch, boundaries, faults, foreignShown, foreignSent>>

(* drain/next: an idle worker takes the oldest pending file and sends its first chunk. *)
Take(f) ==
  /\ worker = None /\ status[f] = "pending"
  /\ worker' = f /\ wEpoch' = epoch /\ left' = Chunks - 1
  /\ status' = [status EXCEPT ![f] = "uploading"]
  /\ Send(f)
  /\ UNCHANGED <<session, owner, epoch, boundaries, faults, foreignShown>>

(* A chunk answers: the next chunk, or the file is done. A fenced worker stops. *)
Answer ==
  /\ worker # None
  /\ IF Fenced
     THEN /\ worker' = None /\ left' = 0
          /\ UNCHANGED <<status, foreignSent>>
     ELSE IF left > 0
     THEN /\ left' = left - 1 /\ Send(worker)
          /\ UNCHANGED <<worker, status>>
     ELSE /\ status' = [status EXCEPT ![worker] = IF @ = "absent" THEN "absent" ELSE "done"]
          /\ worker' = None
          /\ UNCHANGED <<left, foreignSent>>
  /\ UNCHANGED <<session, owner, wEpoch, epoch, boundaries, faults, foreignShown>>

(* A chunk fails: the file ends as error, unless the worker is fenced. *)
Fail ==
  /\ worker # None /\ faults < MaxFaults
  /\ faults' = faults + 1
  /\ status' = IF Fenced \/ status[worker] = "absent" THEN status
               ELSE [status EXCEPT ![worker] = "error"]
  /\ worker' = None /\ left' = 0
  /\ UNCHANGED <<session, owner, wEpoch, epoch, boundaries, foreignShown, foreignSent>>

(* Retry in the card: a failed file it shows is queued again. *)
Retry(f) ==
  /\ session # None /\ status[f] = "error"
  /\ status' = [status EXCEPT ![f] = "pending"]
  /\ UNCHANGED <<session, owner, worker, wEpoch, left, epoch, boundaries, faults, foreignShown, foreignSent>>

Clear ==
  IF ClearAtBoundary
  THEN /\ owner' = [f \in Files |-> None] /\ status' = [f \in Files |-> "absent"]
       /\ epoch' = epoch + 1
  ELSE UNCHANGED <<owner, status, epoch>>

(* beginLogout or expireSession, and the login page load that does not happen. *)
SessionEnds ==
  /\ session # None /\ boundaries < MaxBoundaries
  /\ boundaries' = boundaries + 1
  /\ session' = None
  /\ Clear
  /\ UNCHANGED <<worker, wEpoch, left, faults, foreignShown, foreignSent>>

(* useLoginMutation: a user signs in, in this tab. *)
SignIn(u) ==
  /\ session = None /\ boundaries < MaxBoundaries
  /\ boundaries' = boundaries + 1
  /\ session' = u
  /\ Clear
  /\ CheckShown(IF ClearAtBoundary THEN [f \in Files |-> "absent"] ELSE status,
                IF ClearAtBoundary THEN [f \in Files |-> None] ELSE owner, u)
  /\ UNCHANGED <<worker, wEpoch, left, faults, foreignSent>>

Next ==
  \/ Answer \/ Fail \/ SessionEnds
  \/ \E f \in Files : Start(f) \/ Take(f) \/ Retry(f)
  \/ \E u \in Users : SignIn(u)

Spec == Init /\ [][Next]_vars

(* A signed-in user never sees another user's files in the queue. *)
NoForeignItemShown == ~foreignShown

(* No request for a file goes with another user's session. *)
NoForeignSend == ~foreignSent
=============================================================================
