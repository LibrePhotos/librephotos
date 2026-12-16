--------------------------- MODULE LocalPhotoEdit ---------------------------
(* A photo edit kept on this computer                                        *)
(* (packages/local-db/src/queries/local-photo-edits.ts, the desktop's        *)
(* src/edits/pictureEdits.ts and movedEdits.ts, src/library/indexer.ts)      *)
(* against files that change, move, are copied, go and come back, a drive    *)
(* that is unplugged, the app's own metadata writes, and a wipe and rebuild  *)
(* of the database.                                                          *)
(* A file is <<picture, revision>>. Its size and mtime are the revision      *)
(* alone, so different pictures share them all the time; its md5 is the      *)
(* pair. Any path can hold a copy of any file.                               *)
(* Spellings: two names that differ only in case, on a disk that ignores it: *)
(* at most one of them is there, and the other one opens it.                 *)
(* disk: the file at each path, also while its drive is unplugged.           *)
(* known: the size and mtime local_asset has for each path.                  *)
(* edits: local_photo_edit. uri and off (detached) as stored; at: the file   *)
(* it was saved for (its size, mtime and md5); pic: the picture the person   *)
(* edited (ghost).                                                           *)
(* editor: the path the editor is open on and the file it was opened with.   *)
(* owed: the edits nobody reverted or saved over (ghost).                    *)
(* own: the edit each photo must show: saved there, and since then touched   *)
(* only by the app and by renames the watcher reported (ghost).              *)
(* moved: a photo moved while nothing watched, and its edit, unless the      *)
(* library has yet to read a copy of it (ghost).                             *)
(* late: a rename the watcher has yet to tell, and the edit that moved.      *)
(* copied: an edit went to a file the library already knew (ghost).          *)
(* Code:                                                                     *)
(*  Open, Save, Revert  openPictureEdit, savePictureEdit, revertPictureEdit  *)
(*                      in the photo lane; saveLocalPhotoEdit replaces the   *)
(*                      edit of the same file at the path and detaches one   *)
(*                      of another file there                                *)
(*  AppWrite            keepingPictureEdit around writeMetadata and          *)
(*                      rotateFile in the index's lane, then                 *)
(*                      followLocalPhotoEdit                                 *)
(*  MoveSeen            a rename the watcher paired: editsReplacedBy and     *)
(*                      renameLocalPaths. An edit at the new name stays when *)
(*                      it was made for the file that is there now, unless   *)
(*                      the arriving one is newer (Settle)                   *)
(*  MoveLate, Told      the same, told after the person went on              *)
(*  Index               syncPaths: moveEditsWithTheirFiles, then             *)
(*                      upsertWalkedFiles                                    *)
(*  IndexGone           removeLocalPaths; a drive that is away may or may    *)
(*                      not lose its rows                                    *)
(*  Wipe                wipe_and_rebuild in localdb/migrate.rs               *)
(* Assumed (Clash): at one path, another program never puts a different      *)
(* picture with the size and mtime the edit there was saved for, unless the  *)
(* watcher reports the rename. Only the file's bytes could tell them apart.  *)
(* While a rename is on its way, no other program touches its two names, and *)
(* a write of the app to the file then leaves the edit only to be offered.   *)
(* Left out: a move to a disk with coarser times (the md5 decides, and the   *)
(* edit takes the new time), the version of an edit saved twice at once, and the offer of an *)
(* earlier edit, which changes nothing until it is saved.                    *)
EXTENDS FiniteSets, Integers
CONSTANTS Paths, Drive, Pics, None, MaxEdits, PutRevisions,
          StampShown, SaveCheck, FollowWrites, HandOver, Md5Check, RootCheck, ArrivalCheck, RenameDetaches, WipeKeeps, DropStrays,
          Spellings, CaseSeen, RespellCheck, KeepNewer, Lateness

Files == Pics \X {0, 1}
Stamp(f) == f[2]

VARIABLES disk, plugged, known, edits, editor, n, owed, own, moved, copied, late
vars == <<disk, plugged, known, edits, editor, n, owed, own, moved, copied, late>>

Alike(p, q) == p # q /\ {p, q} \subseteq Spellings
OtherCase(p) == \E q \in Paths : Alike(p, q) /\ disk[q] # None
Reachable(p) == p \in Drive => plugged
Visible(p) == disk[p] # None /\ Reachable(p)
On(p) == {e \in edits : e.uri = p /\ ~e.off}
Shown(e) == ~e.off /\ Visible(e.uri) /\ (StampShown => Stamp(disk[e.uri]) = Stamp(e.at))

TypeOK == /\ disk \in [Paths -> Files \cup {None}]
          /\ plugged \in BOOLEAN /\ copied \in BOOLEAN
          /\ known \in [Paths -> {0, 1, None}]
          /\ edits \subseteq [id : 1..MaxEdits, uri : Paths, off : BOOLEAN, at : Files, pic : Pics]
          /\ editor \in [uri : Paths \cup {None}, file : Files \cup {None}]
          /\ n \in 0..MaxEdits /\ owed \subseteq 1..MaxEdits
          /\ own \in [Paths -> 0..MaxEdits]
          /\ moved \in [uri : Paths \cup {None}, id : 0..MaxEdits]
          /\ late \in [from : Paths \cup {None}, to : Paths \cup {None}, id : 0..MaxEdits]

Nowhere == [uri |-> None, id |-> 0]
InTime == [from |-> None, to |-> None, id |-> 0]
Quiet(p) == p \notin {late.from, late.to}
NoEditor == [uri |-> None, file |-> None]
Init == /\ disk \in [Paths -> {<<pic, 0>> : pic \in Pics} \cup {None}]
        /\ \A p \in Spellings : disk[p] # None => ~OtherCase(p)
        /\ plugged = TRUE /\ known = [p \in Paths |-> None]
        /\ edits = {} /\ editor = NoEditor /\ n = 0 /\ owed = {}
        /\ own = [p \in Paths |-> 0] /\ moved = Nowhere /\ copied = FALSE /\ late = InTime

Clash(p, f) == \/ \E e \in On(p) \cup (IF p = late.to THEN On(late.from) ELSE {}) : Stamp(e.at) = Stamp(f) /\ e.at # f
               \/ editor.uri = p /\ Stamp(editor.file) = Stamp(f) /\ editor.file # f

Put(p, f) == /\ Quiet(p) /\ ~OtherCase(p) /\ Reachable(p) /\ disk[p] # f /\ ~Clash(p, f)
             /\ disk' = [disk EXCEPT ![p] = f] /\ own' = [own EXCEPT ![p] = 0] /\ moved' = Nowhere
             /\ UNCHANGED <<plugged, known, edits, editor, n, owed, copied, late>>
Erase(p) == /\ Quiet(p) /\ Visible(p)
            /\ disk' = [disk EXCEPT ![p] = None] /\ own' = [own EXCEPT ![p] = 0] /\ moved' = Nowhere
            /\ UNCHANGED <<plugged, known, edits, editor, n, owed, copied, late>>
Unplug == /\ plugged' = ~plugged /\ moved' = Nowhere
          /\ UNCHANGED <<disk, known, edits, editor, n, owed, own, copied, late>>

MoveUnseen(p, q) ==
  /\ p # q /\ Visible(p) /\ Reachable(q) /\ ~Clash(q, disk[p])
  /\ Quiet(p) /\ Quiet(q) /\ (OtherCase(q) => Alike(p, q))
  /\ disk' = [disk EXCEPT ![q] = disk[p], ![p] = None]
  /\ own' = [own EXCEPT ![p] = 0, ![q] = 0]
  /\ LET alike == {e \in edits : ~e.off /\ e.at = disk[p]}
         read == \A r \in Paths \ {p, q} : disk[r] = disk[p] => known[r] = Stamp(disk[r]) IN
     moved' = IF own[p] # 0 /\ Cardinality(alike) = 1 /\ known[q] # Stamp(disk[p]) /\ read THEN [uri |-> q, id |-> own[p]] ELSE Nowhere
  /\ UNCHANGED <<plugged, known, edits, editor, n, owed, copied, late>>

Settle(p, q, f) ==
  LET on(r) == {e \in edits : e.uri = r /\ ~e.off}
      newer(e) == \E g \in on(p) : g.at = f /\ g.id > e.id
      keeps == KeepNewer /\ \E e \in on(q) : e.at = f /\ ~newer(e) IN
  {IF e.uri = p THEN [e EXCEPT !.uri = q, !.off = @ \/ keeps]
   ELSE IF e \in on(q) /\ ~keeps /\ RenameDetaches THEN [e EXCEPT !.off = TRUE] ELSE e : e \in edits}
Holds(q, f, after, id) ==
  LET here == {e \in after : e.uri = q /\ ~e.off /\ e.at = f} IN
  IF \E e \in here : e.id > id /\ e.pic = f[1] THEN (CHOOSE e \in here : TRUE).id ELSE id
Renamed(p, q) == [known EXCEPT ![q] = IF known[p] = None THEN @ ELSE known[p], ![p] = None]

MoveSeen(p, q) ==
  /\ p # q /\ Visible(p) /\ Reachable(q)
  /\ Quiet(p) /\ Quiet(q) /\ (OtherCase(q) => Alike(p, q))
  /\ editor.uri \notin {p, q}
  /\ disk' = [disk EXCEPT ![q] = disk[p], ![p] = None]
  /\ LET told == CaseSeen \/ ~Alike(p, q) IN
     /\ known' = IF told THEN Renamed(p, q) ELSE known
     /\ edits' = IF told THEN Settle(p, q, disk[p]) ELSE edits
     /\ told \/ ~Clash(q, disk[p])
  /\ own' = [own EXCEPT ![q] = IF own[p] = 0 THEN 0 ELSE Holds(q, disk[p], edits', own[p]), ![p] = 0] /\ moved' = Nowhere
  /\ UNCHANGED <<plugged, editor, n, owed, copied, late>>

MoveLate(p, q) ==
  /\ Lateness /\ late = InTime /\ p # q /\ Visible(p) /\ Reachable(q) /\ ~Clash(q, disk[p])
  /\ (OtherCase(q) => Alike(p, q)) /\ editor.uri \notin {p, q}
  /\ disk' = [disk EXCEPT ![q] = disk[p], ![p] = None]
  /\ late' = [from |-> p, to |-> q, id |-> own[p]]
  /\ own' = [own EXCEPT ![p] = 0, ![q] = 0] /\ moved' = Nowhere
  /\ UNCHANGED <<plugged, known, edits, editor, n, owed, copied>>
Told ==
  LET p == late.from
      q == late.to IN
  /\ late # InTime /\ Visible(q)
  /\ edits' = Settle(p, q, disk[q]) /\ known' = Renamed(p, q) /\ late' = InTime
  /\ own' = [own EXCEPT ![q] = IF @ # 0 \/ late.id = 0 \/ late.id \notin owed THEN @ ELSE Holds(q, disk[q], edits', late.id)]
  /\ moved' = Nowhere
  /\ UNCHANGED <<disk, plugged, editor, n, owed, copied>>

Open(p) == /\ editor = NoEditor /\ Visible(p) /\ n < MaxEdits
           /\ editor' = [uri |-> p, file |-> disk[p]]
           /\ UNCHANGED <<disk, plugged, known, edits, n, owed, own, moved, copied, late>>
Close == /\ editor # NoEditor /\ editor' = NoEditor
         /\ UNCHANGED <<disk, plugged, known, edits, n, owed, own, moved, copied, late>>

Save ==
  LET p == editor.uri
      f == disk[p]
      over == {e \in On(p) : Stamp(e.at) = Stamp(f)}
      strays == {e \in edits : DropStrays /\ e.uri # p /\ e.at = f /\ ~Visible(e.uri)}
      rest == {IF e \in On(p) THEN [e EXCEPT !.off = TRUE] ELSE e : e \in edits \ (over \cup strays)} IN
  /\ editor # NoEditor /\ Visible(p) /\ (SaveCheck => Stamp(f) = Stamp(editor.file))
  /\ n' = n + 1 /\ editor' = NoEditor
  /\ edits' = rest \cup {[id |-> n + 1, uri |-> p, off |-> FALSE, at |-> f, pic |-> editor.file[1]]}
  /\ owed' = (owed \ {e.id : e \in over}) \cup {n + 1}
  /\ own' = [own EXCEPT ![p] = n + 1] /\ moved' = Nowhere
  /\ UNCHANGED <<disk, plugged, known, copied, late>>

Revert(p) ==
  LET here == {e \in edits : e.uri = p} IN
  /\ editor = NoEditor /\ Visible(p) /\ \E e \in here : Shown(e)
  /\ edits' = edits \ here /\ owed' = owed \ {e.id : e \in here}
  /\ own' = [own EXCEPT ![p] = 0] /\ moved' = Nowhere
  /\ UNCHANGED <<disk, plugged, known, editor, n, copied, late>>

AppWrite(p) ==
  LET f == disk[p]
      g == <<f[1], 1>> IN
  /\ Visible(p) /\ f[2] = 0 /\ ~Clash(p, g)
  /\ disk' = [disk EXCEPT ![p] = g] /\ known' = [known EXCEPT ![p] = IF @ = None THEN None ELSE 1]
  /\ edits' = {IF FollowWrites /\ e \in On(p) /\ Stamp(e.at) = Stamp(f) THEN [e EXCEPT !.at = g] ELSE e : e \in edits}
  /\ moved' = Nowhere /\ late' = [late EXCEPT !.id = IF p = late.to THEN 0 ELSE @]
  /\ UNCHANGED <<plugged, editor, n, owed, own, copied>>

Gone(p) == IF RootCheck THEN disk[p] = None /\ ~OtherCase(p) /\ Reachable(p) ELSE ~Visible(p) /\ ~OtherCase(p)
Index(p) ==
  LET f == disk[p]
      alike == {e \in edits : ~e.off /\ Stamp(e.at) = Stamp(f)}
      gone == {e \in alike : (Md5Check => e.at = f) /\ (Gone(e.uri) \/ (RespellCheck /\ Alike(e.uri, p)))}
      taken == HandOver /\ {e \in alike : e.uri = p} = {} /\ Cardinality(gone) = 1 /\ (ArrivalCheck => known[p] # Stamp(f)) IN
  /\ Visible(p)
  /\ edits' = IF taken
              THEN {IF e \in gone THEN [e EXCEPT !.uri = p] ELSE IF e \in On(p) THEN [e EXCEPT !.off = TRUE] ELSE e : e \in edits}
              ELSE edits
  /\ copied' = (copied \/ (taken /\ known[p] = Stamp(f)))
  /\ known' = [known EXCEPT ![p] = Stamp(f)]
  /\ UNCHANGED <<disk, plugged, editor, n, owed, own, moved, late>>
IndexGone(p) == /\ ~Visible(p) /\ known[p] # None
                /\ known' = [known EXCEPT ![p] = None]
                /\ UNCHANGED <<disk, plugged, edits, editor, n, owed, own, moved, copied, late>>

Wipe == /\ known' = [p \in Paths |-> None]
        /\ edits' = IF WipeKeeps THEN edits ELSE {}
        /\ moved' = Nowhere
        /\ UNCHANGED <<disk, plugged, editor, n, owed, own, copied, late>>

Next == \/ \E p \in Paths, f \in Pics \X PutRevisions : Put(p, f)
        \/ \E p \in Paths : Erase(p) \/ Open(p) \/ Revert(p) \/ AppWrite(p) \/ Index(p) \/ IndexGone(p)
        \/ \E p, q \in Paths : MoveUnseen(p, q) \/ MoveSeen(p, q) \/ MoveLate(p, q)
        \/ Told \/ Save \/ Close \/ Unplug \/ Wipe
Spec == Init /\ [][Next]_vars

OneEditPerPhoto == \A e, g \in edits : e.uri = g.uri /\ ~e.off /\ ~g.off => e = g
RightPicture == \A e \in edits : Shown(e) => disk[e.uri][1] = e.pic
NeverLost == owed \subseteq {e.id : e \in edits}
StaysShown == \A p \in Paths : own[p] # 0 /\ Visible(p) => \E e \in On(p) : e.id = own[p] /\ Stamp(e.at) = Stamp(disk[p])
FollowsMove == moved # Nowhere /\ known[moved.uri] = Stamp(disk[moved.uri]) => \E e \in On(moved.uri) : e.id = moved.id /\ Shown(e)
CopiesLeftAlone == ~copied
=============================================================================
