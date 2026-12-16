--------------------------- MODULE SharedListRefresh ---------------------------
(* The Sharing screen's "Shared by me" list after the phone shares or stops   *)
(* sharing photos.  The list is a TanStack query (staleTime 5 minutes), the   *)
(* change a loop of one request per user, which may fail half way.           *)
(* Code (apps/mobile/src): features/sharing/unsharePhotos.ts                  *)
(* usePhotoSharingMutation, used by features/sharing/ShareSheet.tsx (share /  *)
(* stop sharing with one user) and features/sharing/SharingScreen.tsx (stop   *)
(* sharing selected photos with one or every recipient).                      *)
(*  Start     the user confirms a change for the users S; share or unshare   *)
(*  Send(u)   setPhotosShared for one user: the server changes               *)
(*  Fail      a request fails; the loop stops with users left                *)
(*  Done      the loop sent every request                                    *)
(*  Settle    onSettled (InvalidateOn "settled"), or onSuccess only after   *)
(*            Done ("success"), or nothing ("never", the code before 1.8.0): *)
(*            invalidateQueries marks the list stale and, while the screen   *)
(*            shows it, refetches; with CancelRefetch (TanStack's default)   *)
(*            a read in flight is dropped, without it the read in flight is  *)
(*            the refetch.  RefetchInactive: refetchType "all", so a list   *)
(*            the screen does not show is read again too; with TanStack's    *)
(*            default ("active") a read in flight while the screen is closed *)
(*            lands after the change and clears the stale mark               *)
(*  Refetch   a read starts (focus, mount of a stale list, pull)            *)
(*  Read      the server answers with what it holds now                     *)
(*  Land      the answer becomes what the screen shows                      *)
(*  Show      the screen opens (a stale list is read again) or closes       *)
(*  Expire    the five minutes pass and the list is stale                   *)
(* Other devices are left out: the promise is about the phone's own change.  *)
EXTENDS Naturals, FiniteSets
CONSTANTS Users, MaxChanges, InvalidateOn, CancelRefetch, RefetchInactive
VARIABLES server, shown, fetch, snap, mut, todo, dir, failed, stale, active, changes
vars == <<server, shown, fetch, snap, mut, todo, dir, failed, stale, active, changes>>

TypeOK == /\ server \subseteq Users /\ shown \subseteq Users /\ snap \subseteq Users
          /\ fetch \in {"idle", "asked", "read"}
          /\ mut \in {"idle", "sending", "settled"}
          /\ todo \subseteq Users /\ dir \in {"share", "unshare"}
          /\ failed \in BOOLEAN /\ stale \in BOOLEAN /\ active \in BOOLEAN
          /\ changes \in 0..MaxChanges

Init == /\ server \subseteq Users /\ shown = server /\ snap = {} /\ fetch = "idle"
        /\ mut = "idle" /\ todo = {} /\ dir = "share" /\ failed = FALSE
        /\ stale = FALSE /\ active = TRUE /\ changes = 0

Start(S, d) == /\ mut = "idle" /\ changes < MaxChanges /\ S # {}
               /\ mut' = "sending" /\ todo' = S /\ dir' = d /\ failed' = FALSE
               /\ changes' = changes + 1
               /\ UNCHANGED <<server, shown, fetch, snap, stale, active>>

Send(u) == /\ mut = "sending" /\ u \in todo
           /\ server' = IF dir = "share" THEN server \union {u} ELSE server \ {u}
           /\ todo' = todo \ {u}
           /\ UNCHANGED <<shown, fetch, snap, mut, dir, failed, stale, active, changes>>

Fail == /\ mut = "sending" /\ todo # {}
        /\ mut' = "settled" /\ failed' = TRUE /\ todo' = {}
        /\ UNCHANGED <<server, shown, fetch, snap, dir, stale, active, changes>>

Done == /\ mut = "sending" /\ todo = {}
        /\ mut' = "settled"
        /\ UNCHANGED <<server, shown, fetch, snap, todo, dir, failed, stale, active, changes>>

Invalidates == InvalidateOn = "settled" \/ (InvalidateOn = "success" /\ ~failed)

Settle == /\ mut = "settled" /\ mut' = "idle"
          /\ IF Invalidates
               THEN /\ stale' = TRUE
                    /\ fetch' = IF ~(active \/ RefetchInactive) THEN fetch
                                ELSE IF CancelRefetch \/ fetch = "idle" THEN "asked" ELSE fetch
                    /\ snap' = IF (active \/ RefetchInactive) /\ CancelRefetch THEN {} ELSE snap
               ELSE UNCHANGED <<stale, fetch, snap>>
          /\ UNCHANGED <<server, shown, todo, dir, failed, active, changes>>

Refetch == /\ active /\ fetch = "idle" /\ fetch' = "asked"
           /\ UNCHANGED <<server, shown, snap, mut, todo, dir, failed, stale, active, changes>>

Read == /\ fetch = "asked" /\ fetch' = "read" /\ snap' = server
        /\ UNCHANGED <<server, shown, mut, todo, dir, failed, stale, active, changes>>

Land == /\ fetch = "read" /\ fetch' = "idle" /\ shown' = snap /\ stale' = FALSE
        /\ UNCHANGED <<server, snap, mut, todo, dir, failed, active, changes>>

Show == /\ active' = ~active
        /\ fetch' = IF ~active /\ stale /\ fetch = "idle" THEN "asked" ELSE fetch
        /\ UNCHANGED <<server, shown, snap, mut, todo, dir, failed, stale, changes>>

Expire == /\ ~stale /\ stale' = TRUE
          /\ UNCHANGED <<server, shown, fetch, snap, mut, todo, dir, failed, active, changes>>

Next == \/ \E S \in SUBSET Users, d \in {"share", "unshare"} : Start(S, d)
        \/ \E u \in Users : Send(u)
        \/ Fail \/ Done \/ Settle \/ Refetch \/ Read \/ Land \/ Show \/ Expire

Spec == Init /\ [][Next]_vars

(* once the change is settled and no read is on its way, the open screen     *)
(* shows who the photo is shared with on the server                           *)
Quiet == active /\ mut = "idle" /\ fetch = "idle" /\ ~stale
Fresh == Quiet => shown = server
=============================================================================
