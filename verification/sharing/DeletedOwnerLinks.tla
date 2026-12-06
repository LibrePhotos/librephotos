---- MODULE DeletedOwnerLinks ----
\* "No public link outlives its account": a photo of a deleted user is never
\* open without an account. Nobody can sign in as the "deleted" account that
\* takes it over, so nobody could turn that link off.
\* One photo without a link, its owner turning one on, and an admin deleting
\* the owner (one transaction, apps/backend/api/accounts/deletion.py):
\*   Prepare : the pre_delete receiver. Mode = "pre" (the code before this
\*             fix) turns the links off here, the ones there are.
\*   HandOver: Django's collector moves the photo to "deleted"; the photo's
\*             row stays locked until the commit. Everything else the delete
\*             touches lies in between: seconds for a big library.
\*   After   : the post_delete receiver. Mode = "post" (the code) turns the
\*             links of everything "deleted" owns off here.
\*   Commit, Kill : the delete commits, or its process dies and it rolls back.
\*   Check, TurnOn : SetPhotoShare.post (api/views/public_photos.py). With
\*             Recheck (the code) both are one step under the photo's row
\*             lock, through owned_by(requester); without it the owner is
\*             checked first and the link saved later.
\* An album and its link work the same way (SetUserAlbumPublic); the album
\* moves to "deleted" in Prepare already.
EXTENDS Naturals

CONSTANTS Mode, Recheck

VARIABLES owner, on, turningOff, pc, rq
vars == <<owner, on, turningOff, pc, rq>>

Init ==
  /\ owner = "anna"
  /\ on = FALSE
  /\ turningOff = FALSE
  /\ pc = "idle"
  /\ rq = "idle"

Prepare ==
  /\ pc = "idle"
  /\ pc' = "prepared"
  /\ turningOff' = (Mode = "pre" /\ on)
  /\ UNCHANGED <<owner, on, rq>>

HandOver ==
  /\ pc = "prepared"
  /\ pc' = "moved"
  /\ UNCHANGED <<owner, on, turningOff, rq>>

After ==
  /\ pc = "moved"
  /\ pc' = "after"
  /\ turningOff' = (turningOff \/ (Mode = "post" /\ on))
  /\ UNCHANGED <<owner, on, rq>>

Commit ==
  /\ pc = "after"
  /\ pc' = "done"
  /\ owner' = "deleted"
  /\ on' = (on /\ ~turningOff)
  /\ turningOff' = FALSE
  /\ UNCHANGED rq

Kill ==
  /\ pc \in {"prepared", "moved", "after"}
  /\ pc' = "idle"
  /\ turningOff' = FALSE
  /\ UNCHANGED <<owner, on, rq>>

Check ==
  /\ rq = "idle"
  /\ ~Recheck
  /\ owner = "anna"
  /\ rq' = "checked"
  /\ UNCHANGED <<owner, on, turningOff, pc>>

TurnOn ==
  /\ ~turningOff
  /\ IF Recheck
       THEN rq = "idle" /\ owner = "anna" /\ pc \notin {"moved", "after"}
       ELSE rq = "checked"
  /\ on' = TRUE
  /\ rq' = "done"
  /\ UNCHANGED <<owner, turningOff, pc>>

Next == Prepare \/ HandOver \/ After \/ Commit \/ Kill \/ Check \/ TurnOn

Spec == Init /\ [][Next]_vars

TypeOK == owner \in {"anna", "deleted"} /\ on \in BOOLEAN

NoLinkWithoutAnOwner == owner = "deleted" => ~on
====
