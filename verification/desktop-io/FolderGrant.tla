---------------------------- MODULE FolderGrant ----------------------------
(* One security-scoped bookmark of a library folder on an external drive, in the Mac App
   Store build (src-tauri/src/folder_access.rs FolderAccess::restore_at), over the starts
   of the app and the days between them.
   A start resolves the bookmark. It fails when the drive is not plugged in, when access
   was revoked for good (the folder deleted, the bookmark no longer valid), or once in a
   while for a passing reason (Flaky, at most MaxFlaky times).
   CountUnmounted: a failure counts even when the folder's volume is absent (the first
     version); the code counts only failures on a mounted volume (Scope::volume_mounted).
   Both: forgetting needs MaxFailedStarts counted failures and ForgetDays days since the
     first (the code); without it either one is enough.
   Promise: the app forgets a bookmark only when its access was revoked for good.        *)
EXTENDS Integers

CONSTANTS CountUnmounted, Both, MaxFailedStarts, ForgetDays, MaxFlaky

VARIABLES plugged, revoked, flaky, day, failed, first, kept

vars == <<plugged, revoked, flaky, day, failed, first, kept>>

Cap == MaxFailedStarts + 1

Init ==
  /\ plugged = TRUE /\ revoked = FALSE /\ flaky = 0
  /\ day = 0 /\ failed = 0 /\ first = -1 /\ kept = TRUE

Plug == plugged' = ~plugged /\ UNCHANGED <<revoked, flaky, day, failed, first, kept>>

Revoke == ~revoked /\ revoked' = TRUE /\ UNCHANGED <<plugged, flaky, day, failed, first, kept>>

Tick == day < ForgetDays /\ day' = day + 1 /\ UNCHANGED <<plugged, revoked, flaky, failed, first, kept>>

Forgets(n, since) ==
  IF Both THEN n >= MaxFailedStarts /\ day - since >= ForgetDays
          ELSE n >= MaxFailedStarts \/ day - since >= ForgetDays

Count(transient) ==
  LET n == IF failed + 1 > Cap THEN Cap ELSE failed + 1
      since == IF first = -1 THEN day ELSE first
  IN /\ flaky' = IF transient THEN flaky + 1 ELSE flaky
     /\ IF Forgets(n, since)
          THEN kept' = FALSE /\ failed' = 0 /\ first' = -1
          ELSE kept' = TRUE /\ failed' = n /\ first' = since

\* restore_at: one start of the app.
Start ==
  /\ kept
  /\ \/ /\ plugged /\ ~revoked
        /\ failed' = 0 /\ first' = -1
        /\ UNCHANGED <<flaky, kept>>
     \/ /\ plugged /\ ~revoked /\ flaky < MaxFlaky
        /\ Count(TRUE)
     \/ /\ plugged /\ revoked
        /\ Count(FALSE)
     \/ /\ ~plugged /\ CountUnmounted
        /\ Count(FALSE)
     \/ /\ ~plugged /\ ~CountUnmounted
        /\ UNCHANGED <<flaky, failed, first, kept>>
  /\ UNCHANGED <<plugged, revoked, day>>

Next == Plug \/ Revoke \/ Tick \/ Start

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ plugged \in BOOLEAN /\ revoked \in BOOLEAN /\ kept \in BOOLEAN
  /\ failed \in 0..Cap /\ first \in -1..ForgetDays /\ flaky \in 0..MaxFlaky

ForgetsOnlyRevoked == ~kept => revoked
=============================================================================
