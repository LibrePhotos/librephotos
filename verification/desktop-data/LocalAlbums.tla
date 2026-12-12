----------------------------- MODULE LocalAlbums -----------------------------
(* Albums on this computer (packages/local-db/src/queries/local-my-albums.ts) *)
(* against the library index removing files and folders.                    *)
(* local_my_album holds an album and its cover, local_my_album_asset its     *)
(* photos (asset ids). The UI acts on what it showed last: a selection in a  *)
(* grid (sel) and an album page (shown), both possibly stale.                *)
(* Code:                                                                     *)
(*  Create      createLocalMyAlbum (INSERT ... ON CONFLICT(title_key))       *)
(*  Select      the library or album grid: the person picks shown photos     *)
(*  ShowAlbum   the album page reads localMyAlbumPhotos                      *)
(*  Add         addToLocalMyAlbum / createLocalMyAlbum: one INSERT ...       *)
(*              SELECT FROM local_asset ... WHERE in a library folder        *)
(*  Remove      removeFromLocalMyAlbum: DELETE; the trigger                  *)
(*              local_my_album_cover_gone clears a cover that left           *)
(*  SetCover    setLocalMyAlbumCover: UPDATE ... WHERE it is a member        *)
(*  Delete      deleteLocalMyAlbum: members and album in one batch           *)
(*  FileGone    "deleted": removeLocalPaths or removeFolderRoot delete the   *)
(*              row (explicit DELETE and trigger local_my_album_asset_gone); *)
(*              "kept": the row stays while its upload waits (the explicit   *)
(*              DELETE FROM local_my_album_asset only); "replaced":          *)
(*              renameLocalPaths renames another file onto its path and     *)
(*              deletes its row (the trigger only)                           *)
(*  FileBack    the file is walked again (upsertWalkedFiles)                 *)
EXTENDS FiniteSets
CONSTANTS Assets, Albums, None, CheckLibrary, Trigger, ExplicitDrop, ClearCover, CoverCheck

VARIABLES lib, albums, member, cover, sel, shown
vars == <<lib, albums, member, cover, sel, shown>>

TypeOK == /\ lib \subseteq Assets /\ albums \subseteq Albums
          /\ member \subseteq (Albums \X Assets)
          /\ cover \in [Albums -> Assets \cup {None}]
          /\ sel \subseteq Assets /\ shown \in [Albums -> SUBSET Assets]

Init == /\ lib = Assets /\ albums = {} /\ member = {} /\ cover = [al \in Albums |-> None]
        /\ sel = {} /\ shown = [al \in Albums |-> {}]

PhotosOf(al) == {x \in Assets : <<al, x>> \in member}

Create(al) == /\ al \notin albums /\ albums' = albums \cup {al}
              /\ UNCHANGED <<lib, member, cover, sel, shown>>

Select(s) == /\ s \subseteq lib /\ sel' = s
             /\ UNCHANGED <<lib, albums, member, cover, shown>>

ShowAlbum(al) == /\ al \in albums /\ shown' = [shown EXCEPT ![al] = PhotosOf(al)]
                 /\ UNCHANGED <<lib, albums, member, cover, sel>>

Add(al) == /\ al \in albums /\ sel # {}
           /\ LET ok == IF CheckLibrary THEN sel \cap lib ELSE sel IN
              member' = member \cup {<<al, x>> : x \in ok}
           /\ UNCHANGED <<lib, albums, cover, sel, shown>>

DropCover(gone) == [al \in Albums |-> IF ClearCover /\ <<al, cover[al]>> \in gone THEN None ELSE cover[al]]

Remove(al, x) == /\ al \in albums /\ x \in shown[al]
                 /\ member' = member \ {<<al, x>>}
                 /\ cover' = DropCover({<<al, x>>} \cap member)
                 /\ UNCHANGED <<lib, albums, sel, shown>>

SetCover(al, x) == /\ al \in albums /\ x \in shown[al]
                   /\ IF ~CoverCheck \/ <<al, x>> \in member
                      THEN cover' = [cover EXCEPT ![al] = x]
                      ELSE UNCHANGED cover
                   /\ UNCHANGED <<lib, albums, member, sel, shown>>

Delete(al) == /\ al \in albums /\ albums' = albums \ {al}
              /\ member' = {m \in member : m[1] # al}
              /\ cover' = [cover EXCEPT ![al] = None]
              /\ UNCHANGED <<lib, sel, shown>>

FileGone(x, how) ==
  /\ x \in lib /\ lib' = lib \ {x}
  /\ LET drops == CASE how = "deleted" -> Trigger \/ ExplicitDrop
                     [] how = "kept" -> ExplicitDrop
                     [] how = "replaced" -> Trigger
         dropped == IF drops THEN {m \in member : m[2] = x} ELSE {} IN
     /\ member' = member \ dropped
     /\ cover' = DropCover(dropped)
  /\ UNCHANGED <<albums, sel, shown>>

FileBack(x) == /\ x \notin lib /\ lib' = lib \cup {x}
               /\ UNCHANGED <<albums, member, cover, sel, shown>>

Next == \/ \E al \in Albums : Create(al) \/ ShowAlbum(al) \/ Add(al) \/ Delete(al)
        \/ \E s \in SUBSET Assets : Select(s)
        \/ \E al \in Albums, x \in Assets : Remove(al, x) \/ SetCover(al, x)
        \/ \E x \in Assets, how \in {"deleted", "kept", "replaced"} : FileGone(x, how)
        \/ \E x \in Assets : FileBack(x)
Spec == Init /\ [][Next]_vars

MembersInLibrary == \A m \in member : m[1] \in albums /\ m[2] \in lib
CoverIsMember == \A al \in Albums : cover[al] = None \/ <<al, cover[al]>> \in member
=============================================================================
