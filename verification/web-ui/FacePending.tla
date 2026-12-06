----------------------------- MODULE FacePending -----------------------------
(***************************************************************************)
(* The face dashboard's pending faces (useFaceActions.ts:42-59) and the   *)
(* selection a toolbar action drops (useSelectedFaceActions.ts:98-108).    *)
(*                                                                         *)
(* Act(f)     confirm / Not this person / Label as / delete on face f:     *)
(*            track([f]) adds f to pendingFaceIds and returns the          *)
(*            callbacks that remove it again; they go to mutate() of the   *)
(*            hook's one useMutation (setFacesPersonLabel, deleteFaces).    *)
(* Server(r)  the server answers r: took it, or refused it.                *)
(* Notify(r)  the answer reaches the observer. MutationObserver.mutate     *)
(*            keeps only the newest call's options (#mutateOptions) and    *)
(*            stops observing the older mutation, so the callbacks run     *)
(*            only when r is the newest mutate() of that hook: LatestOnly. *)
(*            The hook-level onSuccess (applyFaceEdits) runs for every r.  *)
(* Reappear(f) a face that was labelled to another person on the same tab  *)
(*            comes back after the coalesced refresh (faceListCache.ts).   *)
(*                                                                         *)
(* Since 1.8.0 the callbacks run from mutateAsync's promise (settleEach),  *)
(* once per request: LatestOnly = FALSE is the code, TRUE the old one.     *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Faces, MaxReq, LatestOnly

VARIABLES pending, shown, reqs, latest

vars == <<pending, shown, reqs, latest>>

Init == pending = {} /\ shown = Faces /\ reqs = <<>> /\ latest = 0

\* useFaceActions.ts:54-58 labelFace -> track -> setFacesPersonLabel(..., callbacks)
Act(f) ==
  /\ Len(reqs) < MaxReq /\ f \in shown /\ f \notin pending
  /\ pending' = pending \cup {f}
  /\ reqs' = Append(reqs, [face |-> f, st |-> "sent"])
  /\ latest' = Len(reqs) + 1
  /\ UNCHANGED shown

Server(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st = "sent"
  /\ \E ok \in BOOLEAN : reqs' = [reqs EXCEPT ![i].st = IF ok THEN "took" ELSE "refused"]
  /\ UNCHANGED <<pending, shown, latest>>

\* Mutation#execute -> hook onSuccess (applyFaceEdits removes the face from the lists),
\* then MutationObserver#notify -> mutateOptions.onSuccess/onError (track's settle).
Notify(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st \in {"took", "refused"}
  /\ reqs' = [reqs EXCEPT ![i].st = "done"]
  /\ shown' = IF reqs[i].st = "took" THEN shown \ {reqs[i].face} ELSE shown
  /\ pending' = IF i = latest \/ ~LatestOnly THEN pending \ {reqs[i].face} ELSE pending
  /\ UNCHANGED latest

\* Labelled to another person on the same tab: back after the refresh.
Reappear(f) ==
  /\ f \notin shown /\ \A i \in 1..Len(reqs) : reqs[i].st = "done"
  /\ shown' = shown \cup {f}
  /\ UNCHANGED <<pending, reqs, latest>>

Next ==
  \/ \E f \in Faces : Act(f)
  \/ \E i \in 1..MaxReq : Server(i)
  \/ \E i \in 1..MaxReq : Notify(i)
  \/ \E f \in Faces : Reappear(f)

Spec == Init /\ [][Next]_vars

TypeOK == pending \subseteq Faces /\ shown \subseteq Faces

Settled == \A i \in 1..Len(reqs) : reqs[i].st = "done"

\* A face shown on the tab, with no request of it in flight, has its buttons (is not pending).
ShownFacesActionable == Settled => (pending \cap shown) = {}
=============================================================================
