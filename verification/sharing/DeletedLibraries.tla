---- MODULE DeletedLibraries ----
\* "An account can always be deleted, whatever accounts were deleted before it,
\*  its faces stay, and its photos go on showing the file they were shared with."
\* Two accounts, "a" and "b", each with one photo that shows the same file, the
\* JPEG, and a face on it. Both photos also hold a GIF of the same name, another
\* picture, as a variant. They are deleted one after the other or together, while
\* a face scan reads the photo of "a". Everything goes to the account "deleted",
\* which may hold one unknown cluster and, as long as no photo is marked to share
\* its main file, one photo per main file.
\*   Lock, Prepare  prepare_user_deletion (pre_delete) for each account: the
\*                  photos are locked, _hand_over_unknown_cluster, then
\*                  _share_main_files.
\*   Commit         Django's collector writes the owner of what is left. A
\*                  unique constraint it breaks rolls the delete back, and
\*                  DeleteUserViewSet runs it once more.
\*   Load, Find, Save  faces/photo_faces.py extract_faces: the photo and its
\*                  owner, get_unknown_cluster, the face under the lock of the
\*                  photo. A cluster or an owner that is gone: from the start.
\* db is what is committed, work what the delete sees. The scan commits each
\* step, so its rows are in both.
\* Second: what happens to a photo whose main file a photo of "deleted" has.
\*   "mark"     Photo.shares_main_file: both keep it.
\*   "give up"  it has no main file then, and its first variant is served.
\*   "keep"     nothing: the constraint refuses the second one.
EXTENDS Naturals, FiniteSets

CONSTANTS Together, Steps, Second

VARIABLES db, work, going, ready, tries, refused, scan
vars == <<db, work, going, ready, tries, refused, scan>>

Accounts == {"a", "b"}
Owners == Accounts \cup {"deleted"}
Faces == {"a", "b", "new"}
None == 0
NoFace == 99

OwnedBy(d, o) == {c \in DOMAIN d.cluster : d.cluster[c] = o}
Of(d, o) == IF OwnedBy(d, o) = {} THEN None ELSE CHOOSE c \in OwnedBy(d, o) : TRUE

Init ==
  /\ \E scanned \in SUBSET Owners :
       LET number(o) == CASE o = "a" -> 1 [] o = "b" -> 2 [] o = "deleted" -> 3
       IN db = [cluster |-> [c \in {number(o) : o \in scanned} |->
                               CHOOSE o \in Owners : number(o) = c],
                face |-> [f \in Faces |->
                            IF f \in scanned THEN number(f) ELSE NoFace],
                owner |-> [x \in Accounts |-> x],
                main |-> [x \in Accounts |-> "jpg"],
                marked |-> [x \in Accounts |-> FALSE]]
  /\ work = db
  /\ going = {} /\ ready = {} /\ tries = 0 /\ refused = FALSE
  /\ scan = [at |-> "load", owner |-> "a", cluster |-> None]

Left == {x \in Accounts : db.owner[x] = x}
Deleting == going # {}

Lock ==
  /\ ~Deleting /\ ~refused /\ Left # {}
  /\ going' \in (IF Together THEN {Left} ELSE {{x} : x \in Left})
  /\ work' = db /\ ready' = {}
  /\ UNCHANGED <<db, tries, refused, scan>>

Without(f, gone) == [c \in DOMAIN f \ gone |-> f[c]]

HandOverCluster(d, x) ==
  LET own == OwnedBy(d, x)
      held == Of(d, "deleted")
  IN IF "cluster" \notin Steps \/ own = {} THEN d
     ELSE IF held = None
     THEN [d EXCEPT !.cluster = [c \in DOMAIN @ |-> IF c \in own THEN "deleted" ELSE @[c]]]
     ELSE [d EXCEPT !.cluster = Without(@, own),
                    !.face = [f \in Faces |->
                                IF @[f] \notin own THEN @[f]
                                ELSE IF "faces" \in Steps THEN held ELSE None]]

ShareFile(d, x) ==
  LET others == {"deleted"} \cup (IF "together" \in Steps THEN going \ {x} ELSE {})
      held == \E y \in Accounts \ {x} :
                 d.owner[y] \in others /\ d.main[y] = "jpg" /\ ~d.marked[y]
  IN CASE ~held \/ Second = "keep" -> d
       [] held /\ Second = "mark" -> [d EXCEPT !.marked[x] = TRUE]
       [] held /\ Second = "give up" -> [d EXCEPT !.main[x] = "none"]

Prepare(x) ==
  /\ x \in going \ ready
  /\ work' = ShareFile(HandOverCluster(work, x), x)
  /\ ready' = ready \cup {x}
  /\ UNCHANGED <<db, going, tries, refused, scan>>

HandedOver ==
  [work EXCEPT !.owner = [x \in Accounts |-> IF x \in going THEN "deleted" ELSE @[x]],
               !.cluster = [c \in DOMAIN @ |-> IF @[c] \in going THEN "deleted" ELSE @[c]]]

Unique(d) ==
  /\ \A o \in Owners : Cardinality(OwnedBy(d, o)) <= 1
  /\ \A x, y \in Accounts :
       x # y /\ d.owner[x] = d.owner[y] /\ d.main[x] = d.main[y] /\ d.main[x] # "none"
         => d.marked[x] \/ d.marked[y]

Commit ==
  /\ Deleting /\ ready = going
  /\ IF Unique(HandedOver)
     THEN db' = HandedOver /\ tries' = 0 /\ UNCHANGED refused
     ELSE UNCHANGED db /\ tries' = tries + 1 /\ refused' = (tries = 1)
  /\ work' = db'
  /\ going' = {} /\ ready' = {}
  /\ UNCHANGED scan

Load ==
  /\ scan.at = "load"
  /\ scan' = [scan EXCEPT !.at = "find", !.owner = db.owner["a"]]
  /\ UNCHANGED <<db, work, going, ready, tries, refused>>

Again == scan' = [scan EXCEPT !.at = "load"] /\ UNCHANGED <<db, work>>

Find ==
  /\ scan.at = "find"
  /\ IF Of(db, scan.owner) # None
     THEN /\ scan' = [scan EXCEPT !.at = "save", !.cluster = Of(db, scan.owner)]
          /\ UNCHANGED <<db, work>>
     ELSE IF scan.owner # "deleted" /\ db.owner[scan.owner] # scan.owner
     THEN Again
     ELSE /\ Of(work, scan.owner) = None
          /\ LET made(d) == [d EXCEPT !.cluster =
                               [c \in DOMAIN @ \cup {4} |-> IF c = 4 THEN scan.owner ELSE @[c]]]
             IN db' = made(db) /\ work' = made(work)
          /\ scan' = [scan EXCEPT !.at = "save", !.cluster = 4]
  /\ UNCHANGED <<going, ready, tries, refused>>

Save ==
  /\ scan.at = "save" /\ "a" \notin going
  /\ IF scan.cluster \in DOMAIN db.cluster
     THEN /\ db' = [db EXCEPT !.face["new"] = scan.cluster]
          /\ work' = [work EXCEPT !.face["new"] = scan.cluster]
          /\ scan' = [scan EXCEPT !.at = "done"]
     ELSE Again
  /\ UNCHANGED <<going, ready, tries, refused>>

Finished == Left = {} /\ scan.at = "done" /\ UNCHANGED vars

Next == Lock \/ (\E x \in Accounts : Prepare(x)) \/ Commit \/ Load \/ Find \/ Save
        \/ Finished

Spec == Init /\ [][Next]_vars

NoDeletionIsRefused == ~refused
EveryFaceHasItsCluster ==
  /\ \A f \in Faces : db.face[f] \in DOMAIN db.cluster \cup {NoFace}
  /\ scan.at = "done" => db.face["new"] # NoFace
Served(x) == IF db.main[x] # "none" THEN db.main[x] ELSE "gif"
ThePhotosShowWhatWasShared == \A x \in Accounts : Served(x) = "jpg"
====
