---- MODULE PublicLinkRevoke ----
\* "Revoking has to actually revoke" (#76): a slug a committed revoke dropped
\* never opens the link again.
\* One photo link (PhotoShare) or album link (AlbumUserShare). The owner sends
\* a revoke and saves of the same link (a new expiry, new switches, a retried
\* "enable"):
\*   Load(r) : SetPhotoShare.post (apps/backend/api/views/public_photos.py):
\*             PhotoShare.objects.filter(photo=photo).first() or get_or_create;
\*             SetUserAlbumPublic.post (api/views/public_albums.py):
\*             AlbumUserShare.objects.get_or_create(album=album).
\*   Save(r) : share.save() with every column as loaded: a revoke writes
\*             enabled=False, slug=None; a save writes enabled=True and keeps
\*             the loaded slug, minting one only when the loaded row had none.
\*   Kill(r) : the web process dies between the two.
\*   Visit   : active_photo_share(slug) / PublicAlbumBySlug: enabled and slug.
\* Mode = "locked" is the code: Load and Save run in one transaction.atomic()
\* that first locks the photo or album row (select_for_update(no_key=True)) on
\* PostgreSQL, and that begins IMMEDIATE on SQLite, so they are one step.
\* Mode = "code" is the code before this fix: Load and Save are two
\* autocommitted statements on both databases.
\* Mode = "lockedKeepSlug" is a mutation: the lock, with a revoke that keeps
\* its slug.
EXTENDS Naturals

CONSTANTS Mode, R

Revoke(r) == r = "r1"

VARIABLES enabled, slug, minted, revoked, pc, seenSlug, opened
vars == <<enabled, slug, minted, revoked, pc, seenSlug, opened>>

Slugs == {"none", "S", "N1", "N2", "N3"}

Init ==
  /\ enabled = TRUE
  /\ slug = "S"
  /\ minted = 0
  /\ revoked = {}
  /\ pc = [r \in R |-> "idle"]
  /\ seenSlug = [r \in R |-> "none"]
  /\ opened = {}

NewSlug == IF minted = 0 THEN "N1" ELSE IF minted = 1 THEN "N2" ELSE "N3"

Write(r, loaded) ==
  IF Revoke(r)
    THEN /\ enabled' = FALSE
         /\ slug' = IF Mode = "lockedKeepSlug" THEN loaded ELSE "none"
         /\ revoked' = IF slug = "none" THEN revoked ELSE revoked \cup {slug}
         /\ UNCHANGED minted
    ELSE /\ enabled' = TRUE
         /\ IF loaded = "none"
              THEN /\ slug' = NewSlug /\ minted' = minted + 1
              ELSE /\ slug' = loaded /\ UNCHANGED minted
         /\ UNCHANGED revoked

Load(r) ==
  /\ pc[r] = "idle"
  /\ IF Mode = "code"
       THEN /\ seenSlug' = [seenSlug EXCEPT ![r] = slug]
            /\ pc' = [pc EXCEPT ![r] = "loaded"]
            /\ UNCHANGED <<enabled, slug, minted, revoked>>
       ELSE /\ Write(r, slug)
            /\ pc' = [pc EXCEPT ![r] = "done"]
            /\ UNCHANGED seenSlug
  /\ UNCHANGED opened

Save(r) ==
  /\ pc[r] = "loaded"
  /\ Write(r, seenSlug[r])
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED <<seenSlug, opened>>

Kill(r) ==
  /\ pc[r] = "loaded"
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED <<enabled, slug, minted, revoked, seenSlug, opened>>

Visit ==
  /\ enabled /\ slug # "none" /\ slug \notin opened
  /\ opened' = opened \cup {slug}
  /\ UNCHANGED <<enabled, slug, minted, revoked, pc, seenSlug>>

Next == Visit \/ \E r \in R : Load(r) \/ Save(r) \/ Kill(r)

Spec == Init /\ [][Next]_vars

TypeOK == slug \in Slugs /\ pc \in [R -> {"idle", "loaded", "done"}]

RevokedStaysRevoked == \A s \in revoked : ~(enabled /\ slug = s)
====
