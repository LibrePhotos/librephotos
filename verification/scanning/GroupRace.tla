---- MODULE GroupRace ----
\* Promise: a file on disk maps to at most one Photo, and once every task for
\* it has finished, the Photo holding it has it as its main file (so it gets
\* thumbnails and metadata and shows up).
\*
\* Two scan tasks (handle_file_group, api/directory_watcher/file_handlers.py)
\* each process a file group whose file is an exact copy of the other one
\* (e.g. IMG_1.jpg and "IMG_1 (1).jpg" in one folder: two groups, queued
\* next to each other, picked by two workers). get_or_create_file hands both
\* the same File row (pk = content hash, FileCopy for the second path), so both
\* then run group_files_into_photo on the same main_file.
\*
\* group_files_into_photo runs in autocommit (the task pool opens no
\* transaction): the three lookups, Photo.save(), photo.files.add() and the
\* main_file save are separate statements. A worker can be hard-killed between
\* any two of them; the task is then delivered again from the start.
\*
\* Locked = TRUE is the code since the fix (_photo_for_group): lookup, insert
\* with the main file set and files.add in one transaction that first locks the
\* File row (select_for_update(no_key=True); on SQLite the IMMEDIATE transaction
\* serializes it), so a crash rolls back. FALSE is the code before it.
\* FixAdopt = TRUE: _adopt_files_into_photo also sets the main file of a Photo
\* that has none (one a killed task left before the fix).
\* Orphan = TRUE starts with such a Photo: the one a kill between the insert and
\* the main-file save left behind before the fix, found by its image hash.
EXTENDS Naturals, FiniteSets

CONSTANTS Workers, MaxPhotos, MaxCrashes, Locked, FixAdopt, Orphan

VARIABLES pc, found, mine, photos, hasMain, hasFile, crashes

vars == <<pc, found, mine, photos, hasMain, hasFile, crashes>>

PhotoIds == 1..MaxPhotos
Pcs == {"start", "filed", "insert", "adopt", "addfiles", "setmain", "done"}

TypeOK ==
  /\ pc \in [Workers -> Pcs]
  /\ found \in [Workers -> 0..MaxPhotos]
  /\ mine \in [Workers -> 0..MaxPhotos]
  /\ photos \subseteq PhotoIds
  /\ hasMain \in [PhotoIds -> BOOLEAN]
  /\ hasFile \in [PhotoIds -> BOOLEAN]
  /\ crashes \in 0..MaxCrashes

Init ==
  /\ pc = [w \in Workers |-> "start"]
  /\ found = [w \in Workers |-> 0]
  /\ mine = [w \in Workers |-> 0]
  /\ photos = IF Orphan THEN {1} ELSE {}
  /\ hasMain = [p \in PhotoIds |-> FALSE]
  /\ hasFile = [p \in PhotoIds |-> FALSE]
  /\ crashes = 0

Min(S) == CHOOSE x \in S : \A y \in S : x <= y

\* _group_photo (before the fix inline in group_files_into_photo): owned.filter(main_file=main_file),
\* then main_file__in / files__in, then image_hash=image_hash, removed=False.
\* Every Photo made from this content carries that image hash from its first
\* save (the code before the fix), so a Photo with no file yet is found by the third one.
LookupResult ==
  LET byMain == {p \in photos : hasMain[p]}
      byFile == {p \in photos : hasFile[p]}
  IN IF byMain # {} THEN Min(byMain)
     ELSE IF byFile # {} THEN Min(byFile)
     ELSE IF photos # {} THEN Min(photos)
     ELSE 0

\* create_file_record -> get_or_create_file (media_files.py:35): one File row
\* for both copies; File.create's unique constraints settle an insert race.
CreateFile(w) ==
  /\ pc[w] = "start"
  /\ pc' = [pc EXCEPT ![w] = "filed"]
  /\ UNCHANGED <<found, mine, photos, hasMain, hasFile, crashes>>

\* The three lookups (one step here, which only removes interleavings).
Lookup(w) ==
  /\ ~Locked
  /\ pc[w] = "filed"
  /\ found' = [found EXCEPT ![w] = LookupResult]
  /\ pc' = [pc EXCEPT ![w] = IF LookupResult = 0 THEN "insert" ELSE "adopt"]
  /\ UNCHANGED <<mine, photos, hasMain, hasFile, crashes>>

\* _adopt_files_into_photo (file_handlers.py:508): files.add, then
\* `if not photo.main_file: return` (before the fix; FixAdopt sets it).
Adopt(w) ==
  /\ pc[w] = "adopt"
  /\ hasFile' = [hasFile EXCEPT ![found[w]] = TRUE]
  /\ hasMain' = IF FixAdopt THEN [hasMain EXCEPT ![found[w]] = TRUE] ELSE hasMain
  /\ pc' = [pc EXCEPT ![w] = "done"]
  /\ UNCHANGED <<found, mine, photos, crashes>>

\* Before the fix: photo.save() without a main file: the INSERT, visible to other workers at once.
Insert(w) ==
  /\ pc[w] = "insert"
  /\ Cardinality(photos) < MaxPhotos
  /\ LET n == Cardinality(photos) + 1 IN
       /\ photos' = photos \cup {n}
       /\ mine' = [mine EXCEPT ![w] = n]
  /\ pc' = [pc EXCEPT ![w] = "addfiles"]
  /\ UNCHANGED <<found, hasMain, hasFile, crashes>>

\* photo.files.add(f) (before the fix, a statement of its own).
AddFiles(w) ==
  /\ pc[w] = "addfiles"
  /\ hasFile' = [hasFile EXCEPT ![mine[w]] = TRUE]
  /\ pc' = [pc EXCEPT ![w] = "setmain"]
  /\ UNCHANGED <<found, mine, photos, hasMain, crashes>>

\* photo.main_file = main_file; photo.save(update_fields=[...]) (before the fix).
SetMain(w) ==
  /\ pc[w] = "setmain"
  /\ hasMain' = [hasMain EXCEPT ![mine[w]] = TRUE]
  /\ pc' = [pc EXCEPT ![w] = "done"]
  /\ UNCHANGED <<found, mine, photos, hasFile, crashes>>

\* Since the fix (_photo_for_group, and _photo_for_file for create_new_image): one transaction holding a lock on the File row.
LockedGroup(w) ==
  /\ Locked
  /\ pc[w] = "filed"
  /\ LET r == LookupResult IN
       IF r = 0
       THEN /\ Cardinality(photos) < MaxPhotos
            /\ LET n == Cardinality(photos) + 1 IN
                 /\ photos' = photos \cup {n}
                 /\ hasFile' = [hasFile EXCEPT ![n] = TRUE]
                 /\ hasMain' = [hasMain EXCEPT ![n] = TRUE]
                 /\ mine' = [mine EXCEPT ![w] = n]
       ELSE /\ hasFile' = [hasFile EXCEPT ![r] = TRUE]
            /\ hasMain' = IF FixAdopt THEN [hasMain EXCEPT ![r] = TRUE] ELSE hasMain
            /\ UNCHANGED <<photos, mine>>
  /\ pc' = [pc EXCEPT ![w] = "done"]
  /\ UNCHANGED <<found, crashes>>

\* A hard kill (OOM, restart) between two statements; the task lease hands
\* the task out again and it starts over. In Locked mode the only
\* intermediate step is before the transaction, so nothing is half written.
Crash(w) ==
  /\ crashes < MaxCrashes
  /\ pc[w] \notin {"start", "done"}
  /\ pc' = [pc EXCEPT ![w] = "start"]
  /\ crashes' = crashes + 1
  /\ UNCHANGED <<found, mine, photos, hasMain, hasFile>>

AllDone == \A w \in Workers : pc[w] = "done"

Finished == AllDone /\ UNCHANGED vars

Next ==
  \/ \E w \in Workers :
       \/ CreateFile(w) \/ Lookup(w) \/ Adopt(w) \/ Insert(w)
       \/ AddFiles(w) \/ SetMain(w) \/ LockedGroup(w) \/ Crash(w)
  \/ Finished

Spec == Init /\ [][Next]_vars

\* At most one Photo holds the file (as main file or variant).
OnePhotoPerFile == Cardinality({p \in photos : hasMain[p] \/ hasFile[p]}) <= 1

\* Once every task is done, a Photo holding the file has a main file.
NoStuckPhoto == AllDone => \A p \in photos : hasFile[p] => hasMain[p]
====
