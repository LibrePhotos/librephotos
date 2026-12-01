---------------------------- MODULE UploadQueueOwner ----------------------------
(***************************************************************************)
(* Whose files the tab's one upload queue holds                            *)
(* (apps/frontend/src/components/upload/uploadQueueStore.ts) when the      *)
(* signed-in user changes without a page load: "Leave site?" answered      *)
(* with Stay during a logout or a session end, or the shell's client-side  *)
(* <Navigate to="/login"> and an in-app sign-in (useLoginMutation), in     *)
(* this tab or, sharing the cookies, in another tab of the browser.        *)
(*                                                                         *)
(* `session` is the browser's session (the refresh cookie every tab        *)
(* reads); `tabUser` is the user this tab shows. One worker                *)
(* (useUploadQueue drain) takes the oldest pending file and sends its      *)
(* chunks one by one; every request goes with the session that is signed   *)
(* in when it is sent. A chunk can fail (the file ends as error), and      *)
(* Retry re-queues a failed file shown in the card. A queued file belongs  *)
(* to the queue's owner: the session signed in when the queue's first      *)
(* file was added (`qOwner`, Unset while the queue's session has none).  *)
(*                                                                         *)
(* ClearAtBoundary: the code since 1.8.0 -- beginLogout, expireSession and *)
(* a sign-in (onSessionBoundary) end the queue's session: endSession       *)
(* empties it.                                                             *)
(* FenceWorker: the code since 1.8.0 -- the worker remembers the queue's   *)
(* session it started in (fenceFor) and sends nothing, and changes         *)
(* nothing, once that session ended.                                       *)
(* OtherTab: another tab signs in or out, which sets the shared cookies    *)
(* and runs no boundary in this tab.                                       *)
(* Signal: the code since 1.8.0 -- a boundary in another tab posts on the  *)
(* session BroadcastChannel, and this tab, when the message arrives, ends  *)
(* its queue's session and loads the page again. MaxLost messages are      *)
(* missed (a tab that was frozen, a browser without BroadcastChannel).     *)
(* CheckPerRequest: the code since 1.8.0 -- before each request the        *)
(* worker, and the transport after it reads the access token, compare the  *)
(* refresh cookie with the queue's owner; on a difference nothing is sent, *)
(* the queue's session ends and the page loads again.                      *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Users, Files, Chunks, MaxBoundaries, MaxFaults, MaxLost,
          ClearAtBoundary, FenceWorker, OtherTab, Signal, CheckPerRequest

None == "none"
Unset == "unset"

VARIABLES session, tabUser, qOwner, owner, status, worker, wEpoch, left, epoch,
          boundaries, faults, message, lost, foreignShown, foreignSent

vars == <<session, tabUser, qOwner, owner, status, worker, wEpoch, left, epoch,
          boundaries, faults, message, lost, foreignShown, foreignSent>>

Statuses == {"absent", "pending", "uploading", "done", "error"}

TypeOK ==
  /\ session \in Users \cup {None}
  /\ tabUser \in Users \cup {None}
  /\ qOwner \in Users \cup {None, Unset}
  /\ owner \in [Files -> Users \cup {None}]
  /\ status \in [Files -> Statuses]
  /\ worker \in Files \cup {None}
  /\ wEpoch \in Nat
  /\ left \in 0..Chunks
  /\ epoch \in Nat
  /\ boundaries \in 0..MaxBoundaries
  /\ faults \in 0..MaxFaults
  /\ message \in BOOLEAN
  /\ lost \in 0..MaxLost
  /\ foreignShown \in BOOLEAN
  /\ foreignSent \in BOOLEAN

Init ==
  /\ session \in Users
  /\ tabUser = session
  /\ qOwner = Unset
  /\ owner = [f \in Files |-> None]
  /\ status = [f \in Files |-> "absent"]
  /\ worker = None
  /\ wEpoch = 0
  /\ left = 0
  /\ epoch = 0
  /\ boundaries = 0
  /\ faults = 0
  /\ message = FALSE
  /\ lost = 0
  /\ foreignShown = FALSE
  /\ foreignSent = FALSE

(* A request for file f goes with the session signed in now. *)
Send(f) == foreignSent' = (foreignSent \/ owner[f] # session)

Fenced == FenceWorker /\ wEpoch # epoch

(* The request about to go out belongs to a queue whose owner is no longer the browser's session. *)
Stale == CheckPerRequest /\ qOwner # Unset /\ qOwner # session

(* The card after the step: every file it shows is the user's the tab shows. *)
CheckShown(st, ow, u) ==
  foreignShown' = (foreignShown \/ (u # None /\ \E f \in Files : st[f] # "absent" /\ ow[f] # u))

Clear ==
  IF ClearAtBoundary
  THEN /\ owner' = [f \in Files |-> None] /\ status' = [f \in Files |-> "absent"]
       /\ qOwner' = Unset /\ epoch' = epoch + 1
  ELSE UNCHANGED <<owner, status, qOwner, epoch>>

ClearedStatus == IF ClearAtBoundary THEN [f \in Files |-> "absent"] ELSE status
ClearedOwner == IF ClearAtBoundary THEN [f \in Files |-> None] ELSE owner

(* The tab learns that the browser's session changed: endSession, then the page loads again. *)
CatchUp ==
  /\ Clear
  /\ tabUser' = session
  /\ CheckShown(ClearedStatus, ClearedOwner, session)

(* The per-request check refuses the request: nothing is sent, and the worker stops. *)
Refuse ==
  /\ CatchUp
  /\ worker' = None /\ left' = 0
  /\ UNCHANGED <<session, wEpoch, boundaries, faults, message, lost, foreignSent>>

(* start: the user the tab shows adds a file; it joins the queue's owner. *)
Start(f) ==
  /\ tabUser # None /\ status[f] = "absent" /\ owner[f] = None
  /\ qOwner' = IF qOwner = Unset THEN session ELSE qOwner
  /\ owner' = [owner EXCEPT ![f] = IF qOwner = Unset THEN session ELSE qOwner]
  /\ status' = [status EXCEPT ![f] = "pending"]
  /\ UNCHANGED <<session, tabUser, worker, wEpoch, left, epoch, boundaries, faults,
                 message, lost, foreignShown, foreignSent>>

(* drain/next: an idle worker takes the oldest pending file and sends its first chunk. *)
Take(f) ==
  /\ worker = None /\ status[f] = "pending"
  /\ IF Stale
     THEN Refuse
     ELSE /\ worker' = f /\ wEpoch' = epoch /\ left' = Chunks - 1
          /\ status' = [status EXCEPT ![f] = "uploading"]
          /\ Send(f)
          /\ UNCHANGED <<session, tabUser, qOwner, owner, epoch, boundaries, faults,
                         message, lost, foreignShown>>

(* A chunk answers: the next chunk, or the file is done. A fenced worker stops. *)
Answer ==
  /\ worker # None
  /\ IF Fenced
     THEN /\ worker' = None /\ left' = 0
          /\ UNCHANGED <<session, tabUser, qOwner, owner, status, wEpoch, epoch, boundaries,
                         faults, message, lost, foreignShown, foreignSent>>
     ELSE IF left > 0 /\ Stale
     THEN Refuse
     ELSE IF left > 0
     THEN /\ left' = left - 1 /\ Send(worker)
          /\ UNCHANGED <<session, tabUser, qOwner, owner, status, worker, wEpoch, epoch,
                         boundaries, faults, message, lost, foreignShown>>
     ELSE /\ status' = [status EXCEPT ![worker] = IF @ = "absent" THEN "absent" ELSE "done"]
          /\ worker' = None
          /\ UNCHANGED <<session, tabUser, qOwner, owner, wEpoch, left, epoch, boundaries,
                         faults, message, lost, foreignShown, foreignSent>>

(* A chunk fails: the file ends as error, unless the worker is fenced. *)
Fail ==
  /\ worker # None /\ faults < MaxFaults
  /\ faults' = faults + 1
  /\ status' = IF Fenced \/ status[worker] = "absent" THEN status
               ELSE [status EXCEPT ![worker] = "error"]
  /\ worker' = None /\ left' = 0
  /\ UNCHANGED <<session, tabUser, qOwner, owner, wEpoch, epoch, boundaries, message, lost,
                 foreignShown, foreignSent>>

(* Retry in the card: a failed file it shows is queued again. *)
Retry(f) ==
  /\ tabUser # None /\ status[f] = "error"
  /\ status' = [status EXCEPT ![f] = "pending"]
  /\ UNCHANGED <<session, tabUser, qOwner, owner, worker, wEpoch, left, epoch, boundaries,
                 faults, message, lost, foreignShown, foreignSent>>

(* beginLogout or expireSession in this tab, and the login page load that does not happen. *)
SessionEnds ==
  /\ tabUser # None /\ boundaries < MaxBoundaries
  /\ boundaries' = boundaries + 1
  /\ session' = None /\ tabUser' = None
  /\ Clear
  /\ UNCHANGED <<worker, wEpoch, left, faults, message, lost, foreignShown, foreignSent>>

(* useLoginMutation: a user signs in, in this tab. *)
SignIn(u) ==
  /\ tabUser = None /\ boundaries < MaxBoundaries
  /\ boundaries' = boundaries + 1
  /\ session' = u /\ tabUser' = u
  /\ Clear
  /\ CheckShown(ClearedStatus, ClearedOwner, u)
  /\ UNCHANGED <<worker, wEpoch, left, faults, message, lost, foreignSent>>

(* Another tab signs in as u, or out (u = None): the cookies change, no boundary runs here. *)
ElsewhereChanges(u) ==
  /\ OtherTab /\ u # session /\ boundaries < MaxBoundaries
  /\ boundaries' = boundaries + 1
  /\ session' = u
  /\ message' = (message \/ Signal)
  /\ UNCHANGED <<tabUser, qOwner, owner, status, worker, wEpoch, left, epoch, faults, lost,
                 foreignShown, foreignSent>>

(* The session channel's message reaches this tab. *)
Deliver ==
  /\ message
  /\ message' = FALSE
  /\ CatchUp
  /\ UNCHANGED <<session, worker, wEpoch, left, boundaries, faults, lost, foreignSent>>

(* The message never reaches this tab. *)
Lose ==
  /\ message /\ lost < MaxLost
  /\ message' = FALSE /\ lost' = lost + 1
  /\ UNCHANGED <<session, tabUser, qOwner, owner, status, worker, wEpoch, left, epoch,
                 boundaries, faults, foreignShown, foreignSent>>

Next ==
  \/ Answer \/ Fail \/ SessionEnds \/ Deliver \/ Lose
  \/ \E f \in Files : Start(f) \/ Take(f) \/ Retry(f)
  \/ \E u \in Users : SignIn(u)
  \/ \E u \in Users \cup {None} : ElsewhereChanges(u)

Spec == Init /\ [][Next]_vars /\ WF_vars(Deliver)

(* A signed-in user never sees another user's files in the queue. *)
NoForeignItemShown == ~foreignShown

(* No request for a file goes with another user's session. *)
NoForeignSend == ~foreignSent

(* Once the sessions stop changing, the tab shows the browser's session. *)
TabFollowsSession == <>[](tabUser = session)
=============================================================================
