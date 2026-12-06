---------------------------- MODULE UploadQueueOwner ----------------------------
(***************************************************************************)
(* Whose files the tab's one upload queue holds                            *)
(* (apps/frontend/src/components/upload/uploadQueueStore.ts) when the      *)
(* signed-in user changes without a page load: "Leave site?" answered      *)
(* with Stay during a logout or a session end, or the shell's client-side  *)
(* <Navigate to="/login"> and an in-app sign-in (useLoginMutation), in     *)
(* this tab or, sharing the cookies, in another tab of the browser.        *)
(*                                                                         *)
(* `session` is the user of the browser's session (the refresh cookie      *)
(* every tab reads) and `gen` its token: a sign-in and a renewal after a   *)
(* password change (renew_session) give a new token. `tabUser` is the user *)
(* this tab shows. One worker (useUploadQueue drain) takes the oldest      *)
(* pending file and sends its chunks one by one; every request goes with   *)
(* the session that is signed in when it is sent. A chunk can fail (the    *)
(* file ends as error), and Retry re-queues a failed file shown in the     *)
(* card. A queued file belongs to the queue's owner: the session signed in *)
(* when the queue's first file was added (`qOwner` and `qGen`, Unset while *)
(* the queue's session has none).                                          *)
(*                                                                         *)
(* ClearAtBoundary: the code since 1.8.0 -- beginLogout, expireSession and *)
(* a sign-in (onSessionBoundary) end the queue's session: endSession       *)
(* empties it.                                                             *)
(* FenceWorker: the code since 1.8.0 -- the worker remembers the queue's   *)
(* session it started in (fenceFor) and sends nothing, and changes         *)
(* nothing, once that session ended.                                       *)
(* OtherTab: another tab signs in or out, which sets the shared cookies    *)
(* and runs no boundary in this tab.                                       *)
(* Signal: the code since 1.8.0 -- a boundary in another tab posts the     *)
(* user it leaves signed in on the session BroadcastChannel; this tab,     *)
(* when the message names another user than it shows, ends its queue's    *)
(* session and loads the page again. MaxLost messages are missed (a tab    *)
(* that was frozen, a browser without BroadcastChannel).                   *)
(* CheckPerRequest: the code since 1.8.0 -- before each request the        *)
(* worker compares the refresh cookie's user with the queue's owner, and   *)
(* the transport the bearer token's; on a difference nothing is sent, the  *)
(* queue's session ends and the page loads again.                          *)
(* KeyByUser: the code since 1.8.0 -- the check compares users; FALSE      *)
(* compares the raw tokens, so a renewal for the same user stops the queue.*)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Users, Files, Chunks, MaxBoundaries, MaxFaults, MaxLost, MaxRenewals,
          ClearAtBoundary, FenceWorker, OtherTab, Signal, CheckPerRequest, KeyByUser

None == "none"
Unset == "unset"
NoMessage == "nomessage"

VARIABLES session, gen, tabUser, qOwner, qGen, owner, status, worker, wEpoch, left, epoch,
          boundaries, renewals, faults, message, lost, foreignShown, foreignSent,
          stoppedSameUser

vars == <<session, gen, tabUser, qOwner, qGen, owner, status, worker, wEpoch, left, epoch,
          boundaries, renewals, faults, message, lost, foreignShown, foreignSent,
          stoppedSameUser>>

Statuses == {"absent", "pending", "uploading", "done", "error"}

TypeOK ==
  /\ session \in Users \cup {None}
  /\ gen \in Nat
  /\ qGen \in Nat
  /\ renewals \in 0..MaxRenewals
  /\ stoppedSameUser \in BOOLEAN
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
  /\ message \in Users \cup {None, NoMessage}
  /\ lost \in 0..MaxLost
  /\ foreignShown \in BOOLEAN
  /\ foreignSent \in BOOLEAN

Init ==
  /\ session \in Users
  /\ gen = 0
  /\ tabUser = session
  /\ qOwner = Unset
  /\ qGen = 0
  /\ renewals = 0
  /\ stoppedSameUser = FALSE
  /\ owner = [f \in Files |-> None]
  /\ status = [f \in Files |-> "absent"]
  /\ worker = None
  /\ wEpoch = 0
  /\ left = 0
  /\ epoch = 0
  /\ boundaries = 0
  /\ faults = 0
  /\ message = NoMessage
  /\ lost = 0
  /\ foreignShown = FALSE
  /\ foreignSent = FALSE

(* A request for file f goes with the session signed in now. *)
Send(f) == foreignSent' = (foreignSent \/ owner[f] # session)

Fenced == FenceWorker /\ wEpoch # epoch

(* The request about to go out belongs to a queue whose owner is no longer the browser's session. *)
Stale ==
  /\ CheckPerRequest /\ qOwner # Unset
  /\ (qOwner # session \/ (~KeyByUser /\ qGen # gen))

(* The card after the step: every file it shows is the user's the tab shows. *)
CheckShown(st, ow, u) ==
  foreignShown' = (foreignShown \/ (u # None /\ \E f \in Files : st[f] # "absent" /\ ow[f] # u))

Clear ==
  IF ClearAtBoundary
  THEN /\ owner' = [f \in Files |-> None] /\ status' = [f \in Files |-> "absent"]
       /\ qOwner' = Unset /\ qGen' = 0 /\ epoch' = epoch + 1
  ELSE UNCHANGED <<owner, status, qOwner, qGen, epoch>>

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
  /\ stoppedSameUser' = (stoppedSameUser \/ qOwner = session)
  /\ UNCHANGED <<session, gen, renewals, wEpoch, boundaries, faults, message, lost, foreignSent>>

(* start: the user the tab shows adds a file; it joins the queue's owner. *)
Start(f) ==
  /\ tabUser # None /\ status[f] = "absent" /\ owner[f] = None
  /\ qOwner' = IF qOwner = Unset THEN session ELSE qOwner
  /\ qGen' = IF qOwner = Unset THEN gen ELSE qGen
  /\ owner' = [owner EXCEPT ![f] = IF qOwner = Unset THEN session ELSE qOwner]
  /\ status' = [status EXCEPT ![f] = "pending"]
  /\ UNCHANGED <<session, gen, renewals, tabUser, worker, wEpoch, left, epoch, boundaries,
                 faults, message, lost, foreignShown, foreignSent, stoppedSameUser>>

(* drain/next: an idle worker takes the oldest pending file and sends its first chunk. *)
Take(f) ==
  /\ worker = None /\ status[f] = "pending"
  /\ IF Stale
     THEN Refuse
     ELSE /\ worker' = f /\ wEpoch' = epoch /\ left' = Chunks - 1
          /\ status' = [status EXCEPT ![f] = "uploading"]
          /\ Send(f)
          /\ UNCHANGED <<session, gen, renewals, tabUser, qOwner, qGen, owner, epoch, boundaries,
                         faults, message, lost, foreignShown, stoppedSameUser>>

(* A chunk answers: the next chunk, or the file is done. A fenced worker stops. *)
Answer ==
  /\ worker # None
  /\ IF Fenced
     THEN /\ worker' = None /\ left' = 0
          /\ UNCHANGED <<session, gen, renewals, tabUser, qOwner, qGen, owner, status, wEpoch,
                         epoch, boundaries, faults, message, lost, foreignShown, foreignSent,
                         stoppedSameUser>>
     ELSE IF left > 0 /\ Stale
     THEN Refuse
     ELSE IF left > 0
     THEN /\ left' = left - 1 /\ Send(worker)
          /\ UNCHANGED <<session, gen, renewals, tabUser, qOwner, qGen, owner, status, worker,
                         wEpoch, epoch, boundaries, faults, message, lost, foreignShown,
                         stoppedSameUser>>
     ELSE /\ status' = [status EXCEPT ![worker] = IF @ = "absent" THEN "absent" ELSE "done"]
          /\ worker' = None
          /\ UNCHANGED <<session, gen, renewals, tabUser, qOwner, qGen, owner, wEpoch, left, epoch,
                         boundaries, faults, message, lost, foreignShown, foreignSent,
                         stoppedSameUser>>

(* A chunk fails: the file ends as error, unless the worker is fenced. *)
Fail ==
  /\ worker # None /\ faults < MaxFaults
  /\ faults' = faults + 1
  /\ status' = IF Fenced \/ status[worker] = "absent" THEN status
               ELSE [status EXCEPT ![worker] = "error"]
  /\ worker' = None /\ left' = 0
  /\ UNCHANGED <<session, gen, renewals, tabUser, qOwner, qGen, owner, wEpoch, epoch,
                 boundaries, message, lost, foreignShown, foreignSent, stoppedSameUser>>

(* Retry in the card: a failed file it shows is queued again. *)
Retry(f) ==
  /\ tabUser # None /\ status[f] = "error"
  /\ status' = [status EXCEPT ![f] = "pending"]
  /\ UNCHANGED <<session, gen, renewals, tabUser, qOwner, qGen, owner, worker, wEpoch, left,
                 epoch, boundaries, faults, message, lost, foreignShown, foreignSent,
                 stoppedSameUser>>

(* beginLogout or expireSession in this tab, and the login page load that does not happen. *)
SessionEnds ==
  /\ tabUser # None /\ boundaries < MaxBoundaries
  /\ boundaries' = boundaries + 1
  /\ session' = None /\ tabUser' = None
  /\ Clear
  /\ UNCHANGED <<gen, renewals, worker, wEpoch, left, faults, message, lost, foreignShown,
                 foreignSent, stoppedSameUser>>

(* useLoginMutation: a user signs in, in this tab. *)
SignIn(u) ==
  /\ tabUser = None /\ boundaries < MaxBoundaries
  /\ boundaries' = boundaries + 1
  /\ session' = u /\ gen' = gen + 1 /\ tabUser' = u
  /\ Clear
  /\ CheckShown(ClearedStatus, ClearedOwner, u)
  /\ UNCHANGED <<renewals, worker, wEpoch, left, faults, message, lost, foreignSent,
                 stoppedSameUser>>

(* Another tab signs in as u (someone else, or the same user again), or out (u = None): *)
(* the cookies change, no boundary runs here, and with Signal the message names u.     *)
ElsewhereChanges(u) ==
  /\ OtherTab /\ (u # session \/ u # None) /\ boundaries < MaxBoundaries
  /\ boundaries' = boundaries + 1
  /\ session' = u /\ gen' = gen + 1
  /\ message' = IF Signal THEN u ELSE message
  /\ UNCHANGED <<renewals, tabUser, qOwner, qGen, owner, status, worker, wEpoch, left, epoch,
                 faults, lost, foreignShown, foreignSent, stoppedSameUser>>

(* A password change (renew_session), in any tab: a new token for the same user, no message. *)
Renew ==
  /\ session # None /\ renewals < MaxRenewals
  /\ renewals' = renewals + 1 /\ gen' = gen + 1
  /\ UNCHANGED <<session, tabUser, qOwner, qGen, owner, status, worker, wEpoch, left, epoch,
                 boundaries, faults, message, lost, foreignShown, foreignSent, stoppedSameUser>>

(* The session channel's message reaches this tab: it acts only on another user. *)
Deliver ==
  /\ message # NoMessage
  /\ message' = NoMessage
  /\ IF message # tabUser
     THEN /\ CatchUp
          /\ UNCHANGED <<session, gen, renewals, worker, wEpoch, left, boundaries, faults, lost,
                         foreignSent, stoppedSameUser>>
     ELSE UNCHANGED <<session, gen, renewals, tabUser, qOwner, qGen, owner, status, worker,
                      wEpoch, left, epoch, boundaries, faults, lost, foreignShown, foreignSent,
                      stoppedSameUser>>

(* The message never reaches this tab. *)
Lose ==
  /\ message # NoMessage /\ lost < MaxLost
  /\ message' = NoMessage /\ lost' = lost + 1
  /\ UNCHANGED <<session, gen, renewals, tabUser, qOwner, qGen, owner, status, worker, wEpoch,
                 left, epoch, boundaries, faults, foreignShown, foreignSent, stoppedSameUser>>

Next ==
  \/ Answer \/ Fail \/ SessionEnds \/ Deliver \/ Lose \/ Renew
  \/ \E f \in Files : Start(f) \/ Take(f) \/ Retry(f)
  \/ \E u \in Users : SignIn(u)
  \/ \E u \in Users \cup {None} : ElsewhereChanges(u)

Spec == Init /\ [][Next]_vars /\ WF_vars(Deliver)

(* A signed-in user never sees another user's files in the queue. *)
NoForeignItemShown == ~foreignShown

(* No request for a file goes with another user's session. *)
NoForeignSend == ~foreignSent

(* A new token for the user who owns the queue never stops it. *)
RenewalKeepsUploading == ~stoppedSameUser

(* Once the sessions stop changing, the tab shows the browser's session. *)
TabFollowsSession == <>[](tabUser = session)
=============================================================================
