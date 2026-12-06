-------------------------- MODULE UploadProviderMount --------------------------
(***************************************************************************)
(* Who knows that files are uploading. The queue's store is React state of *)
(* the UploadProvider (useUploadQueue.ts:134 useState(createQueueStore)),  *)
(* which the protected shell mounts (routes/_protected/route.tsx:37). The  *)
(* worker's promise chain (drain) holds its own store, and nothing stops   *)
(* it on unmount: mutateAsync still sends (query-core MutationObserver     *)
(* .mutate has no mounted check).                                          *)
(*                                                                         *)
(* The shell unmounts on an in-app navigation out of it, "My public        *)
(* photos" in the photos view menu (PhotosViewSwitcher.tsx:196) or the     *)
(* public gallery links of Settings and Sharing, and when the cached       *)
(* "logged in" answer turns false. Coming back mounts a new provider with  *)
(* a new, empty store. The guards read only the mounted store:             *)
(* useLogoutGuard (useLogoutGuard.ts:16-18, upload?.isUploading, null on   *)
(* public pages that share the account menu) and useBeforeUnloadWarning    *)
(* (UploadContext.tsx:35).                                                 *)
(*                                                                         *)
(* StoreOutlivesShell: the code since 1.8.0 (uploadQueueStore.ts) -- one   *)
(* module-level store per tab, which                                       *)
(* the guards read whether or not the shell is mounted.                    *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS MaxMounts, Chunks, StoreOutlivesShell

None == 0

VARIABLES mounted, stores, left, outcome

vars == <<mounted, stores, left, outcome>>

Gens == 1..MaxMounts

TypeOK ==
  /\ mounted \in 0..MaxMounts
  /\ stores \in 1..MaxMounts
  /\ left \in [Gens -> 0..Chunks]
  /\ outcome \in {"running", "askedFirst", "loggedOutSilently", "closedAsked", "closedSilently"}

Init ==
  /\ mounted = 1
  /\ stores = 1
  /\ left = [g \in Gens |-> 0]
  /\ outcome = "running"

(* The store the guards read: the mounted provider's, or the one store. *)
GuardStore == IF StoreOutlivesShell THEN 1 ELSE mounted

GuardSeesUpload == GuardStore # None /\ left[GuardStore] > 0

AnyUploading == \E g \in Gens : left[g] > 0

Live == outcome = "running"

(* useUploadQueue.ts:260 start, in the mounted shell's queue. *)
UseUploadQueue_start ==
  /\ Live /\ mounted # None
  /\ LET s == IF StoreOutlivesShell THEN 1 ELSE mounted IN
       /\ left[s] = 0
       /\ left' = [left EXCEPT ![s] = Chunks]
  /\ UNCHANGED <<mounted, stores, outcome>>

(* uploadFile: one chunk answered, whatever is mounted. *)
UploadFile_chunk(g) ==
  /\ Live /\ left[g] > 0
  /\ left' = [left EXCEPT ![g] = @ - 1]
  /\ UNCHANGED <<mounted, stores, outcome>>

(* Router navigation out of /_protected: the provider unmounts. *)
ProtectedShell_unmount ==
  /\ Live /\ mounted # None
  /\ mounted' = None
  /\ UNCHANGED <<stores, left, outcome>>

(* Back into the app: a new UploadProvider, a new store unless it outlives the shell. *)
ProtectedShell_mount ==
  /\ Live /\ mounted = None /\ stores < MaxMounts
  /\ stores' = IF StoreOutlivesShell THEN stores ELSE stores + 1
  /\ mounted' = IF StoreOutlivesShell THEN 1 ELSE stores + 1
  /\ UNCHANGED <<left, outcome>>

(* useLogoutGuard.requestLogout: asks only when the store it reads uploads. *)
UseLogoutGuard_requestLogout ==
  /\ Live
  /\ outcome' = IF GuardSeesUpload THEN "askedFirst"
                ELSE IF AnyUploading THEN "loggedOutSilently" ELSE outcome
  /\ UNCHANGED <<mounted, stores, left>>

(* Closing or reloading the tab: "Leave site?" only from the guard's store. *)
CloseTab ==
  /\ Live /\ AnyUploading
  /\ outcome' = IF GuardSeesUpload THEN "closedAsked" ELSE "closedSilently"
  /\ UNCHANGED <<mounted, stores, left>>

Next ==
  \/ UseUploadQueue_start \/ ProtectedShell_unmount \/ ProtectedShell_mount
  \/ UseLogoutGuard_requestLogout \/ CloseTab
  \/ \E g \in Gens : UploadFile_chunk(g)

Spec == Init /\ [][Next]_vars

(* Logging out mid-upload asks first. *)
LogoutAsksWhileUploading == outcome # "loggedOutSilently"

(* Closing the tab mid-upload asks first. *)
CloseAsksWhileUploading == outcome # "closedSilently"
=============================================================================
