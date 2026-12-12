----------------------------- MODULE LocalAlbums -----------------------------
(* Albums on this computer (packages/local-db/src/queries/local-my-albums.ts *)
(* and the triggers of migration 0013_local_my_album) against the library    *)
(* index, which sees files come, go and move in any order, and a wipe and    *)
(* rebuild of the database.                                                   *)
(* disk: the file at each path. A file is its contents (size and mtime): a   *)
(* rename or move keeps it, a new file is another. row: local_asset, keyed   *)
(* by id (the path, or path#hex when that id is taken), with its path, file  *)
(* and whether it is in a library folder (local_album_asset). member:        *)
(* local_my_album_asset as <<album, asset id, file snapshot>>; an id with no *)
(* row in a library folder is detached; <<Gone, id, file>> stands for the   *)
(* fresh '~' || id || '#' || hex the insert trigger detaches a member to.    *)
(* With UniqueDetach = FALSE it is <<Gone, id>> ('~' || id), and the         *)
(* primary key (album, asset id) can refuse it: UPDATE OR IGNORE, then the   *)
(* DELETE drops the member.                                                  *)
(* wanted: what the person put in each album (ghost).                         *)
(* Code:                                                                     *)
(*  Add, Remove, SetCover, Delete   addToLocalMyAlbum, removeFromLocalMyAlbum *)
(*                                  (with every member of the same file),    *)
(*                                  setLocalMyAlbumCover, deleteLocalMyAlbum *)
(*  IndexNew      upsertWalkedFiles inserts a row: trigger                   *)
(*                local_my_album_asset_reused detaches members of a reused   *)
(*                id whose file differs; the row joins the library and       *)
(*                trigger local_my_album_asset_back attaches the detached    *)
(*                members of the same file, moving the cover with them       *)
(*  IndexGone     removeLocalPaths: local_album_asset goes first (trigger    *)
(*                local_my_album_asset_moved re-points members and cover to  *)
(*                another library row of the same file), then the row, or    *)
(*                the row stays outside the library while its upload waits   *)
(*  IndexBack     upsertWalkedFiles finds the kept row's file again and it    *)
(*                joins the library (local_my_album_asset_back)              *)
(*  IndexRename   renameLocalPaths for a rename the watcher paired; a row    *)
(*                at the target leaves first                                 *)
(*  Wipe          wipeAndRebuild keeps local_my_album(_asset), drops rows    *)
(*  RemoveFolder, AddFolder   removeFolderRoot and addFolderRoot             *)
(* A file replaced in place while nothing watched looks like an edit of it   *)
(* (same path, same row): the model leaves that out.                         *)
EXTENDS FiniteSets
CONSTANTS Paths, Files, Albums, None, Gone,
          Successor, Reattach, IdCheck, UniqueDetach, DropOnGone, ClearCover, CoverCheck

Ids == Paths \X {0, 1}
NoRow == [path |-> None, file |-> None, lib |-> FALSE]
Tokens == IF UniqueDetach THEN {<<Gone, i, f>> : i \in Ids, f \in Files} ELSE {<<Gone, i>> : i \in Ids}
DetachedId(m) == IF UniqueDetach THEN <<Gone, m[2], m[3]>> ELSE <<Gone, m[2]>>

VARIABLES disk, row, libOn, albums, member, cover, wanted
vars == <<disk, row, libOn, albums, member, cover, wanted>>

Live(id) == id \in Ids /\ row[id].path # None
InLib(id) == Live(id) /\ row[id].lib
Attached(m) == Live(m[2])

TypeOK == /\ disk \in [Paths -> Files \cup {None}]
          /\ row \in [Ids -> [path : Paths \cup {None}, file : Files \cup {None}, lib : BOOLEAN]]
          /\ libOn \in BOOLEAN /\ albums \subseteq Albums
          /\ member \subseteq (Albums \X (Ids \cup Tokens) \X Files)
          /\ cover \in [Albums -> Ids \cup {None}]
          /\ wanted \subseteq (Albums \X Files)

Init == /\ disk \in [Paths -> Files \cup {None}]
        /\ \A p, q \in Paths : p # q /\ disk[p] # None => disk[p] # disk[q]
        /\ row = [id \in Ids |-> NoRow] /\ libOn = TRUE
        /\ albums = {} /\ member = {} /\ cover = [al \in Albums |-> None] /\ wanted = {}

OnDisk(f) == \E p \in Paths : disk[p] = f
RowAt(p) == {id \in Ids : row[id].path = p}

Put(p, f) == /\ disk[p] = None /\ ~OnDisk(f) /\ disk' = [disk EXCEPT ![p] = f]
             /\ UNCHANGED <<row, libOn, albums, member, cover, wanted>>
Erase(p) == /\ disk[p] # None /\ disk' = [disk EXCEPT ![p] = None]
            /\ UNCHANGED <<row, libOn, albums, member, cover, wanted>>
Move(p, q) == /\ p # q /\ disk[p] # None
              /\ disk' = [disk EXCEPT ![q] = disk[p], ![p] = None]
              /\ UNCHANGED <<row, libOn, albums, member, cover, wanted>>

Create(al) == /\ al \notin albums /\ albums' = albums \cup {al}
              /\ UNCHANGED <<disk, row, libOn, member, cover, wanted>>

Add(al, id) == /\ al \in albums /\ InLib(id)
               /\ member' = member \cup {<<al, id, row[id].file>>}
               /\ wanted' = wanted \cup {<<al, row[id].file>>}
               /\ UNCHANGED <<disk, row, libOn, albums, cover>>

ClearedCover(gone) == [al \in Albums |-> IF ClearCover /\ \E m \in gone : m[1] = al /\ m[2] = cover[al]
                                         THEN None ELSE cover[al]]

Remove(al, id) ==
  /\ al \in albums /\ InLib(id) /\ \E m \in member : m[1] = al /\ m[2] = id
  /\ LET f == row[id].file
         gone == {m \in member : m[1] = al /\ m[3] = f} IN
     /\ member' = member \ gone
     /\ cover' = ClearedCover(gone)
     /\ wanted' = wanted \ {<<al, f>>}
  /\ UNCHANGED <<disk, row, libOn, albums>>

SetCover(al, id) ==
  /\ al \in albums /\ InLib(id)
  /\ CoverCheck => \E m \in member : m[1] = al /\ m[2] = id
  /\ cover' = [cover EXCEPT ![al] = id]
  /\ UNCHANGED <<disk, row, libOn, albums, member, wanted>>

Delete(al) == /\ al \in albums /\ albums' = albums \ {al}
              /\ member' = {m \in member : m[1] # al}
              /\ cover' = [cover EXCEPT ![al] = None]
              /\ wanted' = {w \in wanted : w[1] # al}
              /\ UNCHANGED <<disk, row, libOn>>

Repoint(old, new) ==
  /\ member' = {IF m[2] = old THEN <<m[1], new, m[3]>> ELSE m : m \in member}
  /\ cover' = [al \in Albums |-> IF cover[al] = old THEN new ELSE cover[al]]

LeaveLibrary(id, nextRow) ==
  LET heirs == {n \in Ids : n # id /\ InLib(n) /\ row[n].file = row[id].file}
      mine == {m \in member : m[2] = id} IN
  /\ row' = nextRow
  /\ IF Successor /\ heirs # {}
     THEN Repoint(id, CHOOSE n \in heirs : TRUE)
     ELSE IF DropOnGone
          THEN /\ member' = member \ mine
               /\ cover' = ClearedCover(mine)
          ELSE UNCHANGED <<member, cover>>

IndexGone(p, kept) ==
  /\ disk[p] = None /\ \E id \in RowAt(p) : row[id].lib
  /\ LET id == CHOOSE id \in RowAt(p) : row[id].lib IN
     LeaveLibrary(id, [row EXCEPT ![id] = IF kept THEN [@ EXCEPT !.lib = FALSE] ELSE NoRow])
  /\ UNCHANGED <<disk, libOn, albums, wanted>>

JoinLibrary(id, f, m0, c0) ==
  LET back == IF Reattach THEN {m \in m0 : m[3] = f /\ m[2] # id /\ ~InLib(m[2])} ELSE {} IN
  /\ member' = (m0 \ back) \cup {<<m[1], id, m[3]>> : m \in back}
  /\ cover' = [al \in Albums |-> IF \E m \in back : m[1] = al /\ m[2] = c0[al] THEN id ELSE c0[al]]

IndexNew(p) ==
  /\ libOn /\ disk[p] # None /\ RowAt(p) = {}
  /\ \E k \in {0, 1} : ~Live(<<p, k>>)
  /\ LET id == IF ~Live(<<p, 0>>) THEN <<p, 0>> ELSE <<p, 1>>
         f == disk[p]
         wrong == IF IdCheck THEN {m \in member : m[2] = id /\ m[3] # f} ELSE {}
         stay == member \ wrong
         moved == {m \in wrong : ~\E k \in stay : k[1] = m[1] /\ k[2] = DetachedId(m)}
         m1 == stay \cup {<<m[1], DetachedId(m), m[3]>> : m \in moved}
         c1 == [al \in Albums |-> IF \E m \in wrong : m[1] = al /\ m[2] = cover[al] THEN None ELSE cover[al]] IN
     /\ row' = [row EXCEPT ![id] = [path |-> p, file |-> f, lib |-> TRUE]]
     /\ JoinLibrary(id, f, m1, c1)
  /\ UNCHANGED <<disk, libOn, albums, wanted>>

IndexBack(p) ==
  /\ libOn /\ \E id \in RowAt(p) : ~row[id].lib /\ disk[p] = row[id].file
  /\ LET id == CHOOSE id \in RowAt(p) : ~row[id].lib IN
     /\ row' = [row EXCEPT ![id].lib = TRUE]
     /\ JoinLibrary(id, row[id].file, member, cover)
  /\ UNCHANGED <<disk, libOn, albums, wanted>>

IndexRename(p, q) ==
  /\ p # q /\ disk[p] = None /\ disk[q] # None
  /\ \E id \in RowAt(p) : row[id].lib /\ row[id].file = disk[q]
  /\ LET id == CHOOSE id \in RowAt(p) : row[id].lib /\ row[id].file = disk[q]
         renamed == [row EXCEPT ![id].path = q] IN
     IF \E t \in RowAt(q) : row[t].lib
     THEN LET t == CHOOSE t \in RowAt(q) : row[t].lib IN
          LeaveLibrary(t, [renamed EXCEPT ![t] = NoRow])
     ELSE /\ RowAt(q) = {} /\ row' = renamed /\ UNCHANGED <<member, cover>>
  /\ UNCHANGED <<disk, libOn, albums, wanted>>

Wipe == /\ row' = [id \in Ids |-> NoRow]
        /\ UNCHANGED <<disk, libOn, albums, member, cover, wanted>>

RemoveFolder ==
  /\ libOn /\ libOn' = FALSE
  /\ row' = [id \in Ids |-> IF row[id].lib THEN NoRow ELSE row[id]]
  /\ LET dropped == IF DropOnGone THEN {m \in member : InLib(m[2])} ELSE {} IN
     /\ member' = member \ dropped
     /\ cover' = ClearedCover(dropped)
  /\ UNCHANGED <<disk, albums, wanted>>

AddFolder == /\ ~libOn /\ libOn' = TRUE
             /\ UNCHANGED <<disk, row, albums, member, cover, wanted>>

Next == \/ \E p \in Paths, f \in Files : Put(p, f)
        \/ \E p \in Paths : Erase(p) \/ IndexNew(p) \/ IndexBack(p)
        \/ \E p, q \in Paths : Move(p, q) \/ IndexRename(p, q)
        \/ \E p \in Paths, kept \in BOOLEAN : IndexGone(p, kept)
        \/ Wipe \/ RemoveFolder \/ AddFolder
        \/ \E al \in Albums : Create(al) \/ Delete(al)
        \/ \E al \in Albums, id \in Ids : Add(al, id) \/ Remove(al, id) \/ SetCover(al, id)
Spec == Init /\ [][Next]_vars

Shown(al) == {m[3] : m \in {m \in member : m[1] = al /\ InLib(m[2])}}
Settled == /\ libOn
           /\ \A id \in Ids : InLib(id) => disk[row[id].path] = row[id].file
           /\ \A p \in Paths : disk[p] # None => \E id \in RowAt(p) : row[id].lib

RightPhoto == \A m \in member : Attached(m) => row[m[2]].file = m[3]
NoStranger == \A al \in Albums : \A f \in Shown(al) : <<al, f>> \in wanted
Kept == Settled => \A w \in wanted : OnDisk(w[2]) => w[2] \in Shown(w[1])
OneRowPerKey == \A m, k \in member : m[1] = k[1] /\ m[2] = k[2] => m = k
CoverIsMember == \A al \in Albums : cover[al] = None \/ \E m \in member : m[1] = al /\ m[2] = cover[al]
=============================================================================
