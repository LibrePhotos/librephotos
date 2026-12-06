---- MODULE UserAlbumCover ----
\* A user album's card shows as its cover only a photo the album shows: one
\* in the album, not hidden, trashed or removed. The same card goes to the
\* album's members and, through a public link, to its visitors.
\*
\*   PickCover : AlbumUserEditSerializer.update (apps/backend/api/serializers/
\*               album_user.py) stores cover_photo. With Fixed it refuses a
\*               photo the album does not show
\*               (_refuse_a_cover_the_album_does_not_show).
\*   Hide, Trash, Restore, TakeOut, PutBack : the owner hides, trashes or
\*               restores the photo, takes it out of the album or puts it back.
\*               None of them clears cover_photo.
\*   CardCover : AlbumUserListSerializer.get_cover_photo. With Fixed the cover
\*               comes through the album's vouched links to its owner's photos
\*               (with_album_user_list_relations, cover_links), so a cover the
\*               album no longer shows loads as nothing and the card falls back
\*               to its first shown photo.
\* Fixed = FALSE is the code before this fix (obj.cover_photo whenever set).
\* MembershipOnly = TRUE is a mutation: the card checks only that the cover
\* is in the album.
EXTENDS Naturals

CONSTANTS Fixed, MembershipOnly

States == {"shown", "hidden", "trashed"}

VARIABLES inAlbum, state, cover

vars == <<inAlbum, state, cover>>

TypeOK ==
  /\ inAlbum \in BOOLEAN /\ state \in States /\ cover \in BOOLEAN

Init == inAlbum = TRUE /\ state = "shown" /\ cover = FALSE

Shown == inAlbum /\ state = "shown"

PickCover ==
  /\ ~cover
  /\ (Fixed => Shown)
  /\ cover' = TRUE
  /\ UNCHANGED <<inAlbum, state>>

Hide == state = "shown" /\ state' = "hidden" /\ UNCHANGED <<inAlbum, cover>>
Trash == state = "shown" /\ state' = "trashed" /\ UNCHANGED <<inAlbum, cover>>
Restore == state # "shown" /\ state' = "shown" /\ UNCHANGED <<inAlbum, cover>>
TakeOut == inAlbum /\ inAlbum' = FALSE /\ UNCHANGED <<state, cover>>
PutBack == ~inAlbum /\ inAlbum' = TRUE /\ UNCHANGED <<state, cover>>

Next == PickCover \/ Hide \/ Trash \/ Restore \/ TakeOut \/ PutBack

Spec == Init /\ [][Next]_vars

CardCover ==
  /\ cover
  /\ (Fixed => IF MembershipOnly THEN inAlbum ELSE Shown)

CardShowsOnlyWhatTheAlbumShows == CardCover => Shown
====
