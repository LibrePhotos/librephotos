---- MODULE UploadComplete ----
\* Two completions of the same bytes under two upload ids, through
\* api/views/upload.py UploadPhotosChunkedComplete.on_completion: one user
\* re-uploading after a timeout or from two devices, or (SharedRoot) two
\* users whose uploads land in one folder (the same scan directory and no
\* upload folder of their own).
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS C, SQLite, MayFail, MayCrash, MaxReuploads, LockFix, StrayFix,
          LinkPublish, SharedRoot, LockByFolder, ForeignP, Publish,
          ReleaseAtCommit, NamesTaken

Paths == {"P", "Q1", "R1", "Q2", "R2"}
Terminal == {"done", "gaveup"}
NoLock == "nolock"
Keys == {"folder", "u1", "u2"}

Second == CHOOSE x \in C : TRUE
Owner(c) == IF SharedRoot /\ c = Second THEN "u2" ELSE "u1"

\* upload_copies.candidate_names: <name>, then <name>_<hash>, <name>_<hash>_1;
\* the hash is md5 + the owner's id, so the hashed names are the owner's
Names(c) == IF Owner(c) = "u1" THEN <<"P", "Q1", "R1">> ELSE <<"P", "Q2", "R2">>

\* the lock a completion takes: the upload folder's (upload_copies.hold_uploads,
\* the code), or the user's (LockByFolder FALSE). SQLite's IMMEDIATE write lock
\* is one for the whole database, whatever the code asks for.
Key(c) == IF SQLite \/ LockByFolder THEN "folder" ELSE Owner(c)

VARIABLES pc, path, copiedHere, found, hashOk, noPhoto, disk, copying,
          photos, answer, reuploads, usedFail, usedCrash, lock

vars == <<pc, path, copiedHere, found, hashOk, noPhoto, disk, copying,
          photos, answer, reuploads, usedFail, usedCrash, lock>>

\* ForeignP: P holds a file with other bytes before the uploads start;
\* NamesTaken: every name of u1 does (the folder has no free name left)
Taken0(p) == (ForeignP /\ p = "P") \/ (NamesTaken /\ p \in {"P", "Q1", "R1"})
Init ==
  /\ pc = [c \in C |-> "checkPhoto"]
  /\ path = [c \in C |-> "P"]
  /\ copiedHere = [c \in C |-> FALSE]
  /\ found = [c \in C |-> FALSE]
  /\ hashOk = [c \in C |-> FALSE]
  /\ noPhoto = [c \in C |-> FALSE]
  /\ disk = [p \in Paths |-> IF Taken0(p) THEN "foreign" ELSE "none"]
  /\ copying = {}
  /\ photos = <<>>
  /\ answer = [c \in C |-> "none"]
  /\ reuploads = [c \in C |-> 0]
  /\ usedFail = FALSE
  /\ usedCrash = FALSE
  /\ lock = [k \in Keys |-> NoLock]

HasGoodPhoto(c) ==
  \E i \in 1..Len(photos) : photos[i].hashOk /\ photos[i].owner = Owner(c)
\* any owner's committed Photo at p (upload_copies.discard_unheld)
PhotoAt(p) == \E i \in 1..Len(photos) : photos[i].path = p
\* the owner's committed Photo at p (file_handlers._photo_of_path)
PhotoOfAt(c, p) ==
  \E i \in 1..Len(photos) : photos[i].path = p /\ photos[i].owner = Owner(c)

Release(c) == lock' = [k \in Keys |-> IF lock[k] = c THEN NoLock ELSE lock[k]]

\* ReleaseAtCommit FALSE: the mutation of a lock that outlives its commit
CommitRelease(c) == IF ReleaseAtCommit THEN Release(c) ELSE UNCHANGED lock

ImportStep == IF SQLite THEN "imp" ELSE "impRead"

\* target_path: Photo.objects.owned_by(user).holding_content(image_hash)
\* (LockFix: a lock held from here to the commit; in the code,
\* UploadPhotosChunkedComplete.publish_and_import takes hold_uploads(folder),
\* a PostgreSQL session advisory lock keyed by the folder, before its
\* transaction, then asks existing_photo)
CheckPhoto(c) ==
  /\ pc[c] = "checkPhoto"
  /\ LockFix => lock[Key(c)] = NoLock
  /\ IF HasGoodPhoto(c)
       THEN /\ answer' = [answer EXCEPT ![c] = "dup"]
            /\ pc' = [pc EXCEPT ![c] = "done"]
            /\ UNCHANGED lock
       ELSE /\ pc' = [pc EXCEPT ![c] = "checkPath"]
            /\ UNCHANGED answer
            /\ lock' = IF LockFix THEN [lock EXCEPT ![Key(c)] = c] ELSE lock
  /\ UNCHANGED <<path, copiedHere, found, hashOk, noPhoto, disk, copying,
                 photos, reuploads, usedFail, usedCrash>>

\* Before the fix (LinkPublish FALSE), target_path:
\* os.path.exists(photo_path), then calculate_hash(user, photo_path):
\* answer_duplicate when the file there hashes the same; the
\* "<name>_<hash><ext>" path (Q) when it does not (other bytes, or a copy
\* still being written).
CheckPathCopy(c) ==
  /\ CASE disk["P"] = "none" ->
            /\ path' = [path EXCEPT ![c] = "P"]
            /\ pc' = [pc EXCEPT ![c] = "copyCheck"]
            /\ UNCHANGED <<answer, lock, copiedHere>>
       [] disk["P"] = "full" /\ StrayFix /\ ~PhotoAt("P") ->
            \* fix: a file there that no Photo holds is imported, not "duplicated"
            /\ path' = [path EXCEPT ![c] = "P"]
            /\ copiedHere' = [copiedHere EXCEPT ![c] = FALSE]
            /\ pc' = [pc EXCEPT ![c] = ImportStep]
            /\ UNCHANGED <<answer, lock>>
       [] disk["P"] = "full" ->
            /\ answer' = [answer EXCEPT ![c] = "dup"]
            /\ pc' = [pc EXCEPT ![c] = "done"]
            /\ Release(c)
            /\ UNCHANGED <<path, copiedHere>>
       [] OTHER ->
            /\ path' = [path EXCEPT ![c] = Names(c)[2]]
            /\ pc' = [pc EXCEPT ![c] = "copyCheck"]
            /\ UNCHANGED <<answer, lock, copiedHere>>
  /\ UNCHANGED <<found, hashOk, noPhoto, disk, copying, photos, reuploads,
                 usedFail, usedCrash>>

\* LinkPublish (the code since the fix): the staged file was copied to a hidden
\* temporary file before the lock (upload_copies.stage_beside). publish walks
\* the names <name>, <name>_<hash>, <name>_<hash>_1 (Names(c)): a free name
\* takes the copy; a name holding the same bytes is imported in place
\* (StrayFix; create_new_image hands back a Photo already there); a name
\* holding anything else (other bytes, an empty reserved file) is passed by.
Free(p) == disk[p] = "none"
Usable(p) == disk[p] \in {"none", "full"}
FirstUsable(c) == Names(c)[CHOOSE k \in 1..3 : Usable(Names(c)[k]) /\
                       \A j \in 1..(k - 1) : ~Usable(Names(c)[j])]

\* Publish: "link" os.link (the code); "rename" (the code where there are no
\* hard links) reserves the name with open(path, "xb"), then os.replace from
\* the temporary file; "stream" (the first fallback, a mutation) copies into
\* the "xb" file, a truncated file at the name until the copy ends.
\* no name is usable: NoFreeNameError, a 409 that deletes the staged upload;
\* the client may upload the file again (Retry)
NoFreeName(c) ==
  /\ \A k \in 1..3 : ~Usable(Names(c)[k])
  /\ answer' = [answer EXCEPT ![c] = "error"]
  /\ pc' = [pc EXCEPT ![c] = "retry"]
  /\ Release(c)
  /\ UNCHANGED <<path, copiedHere, disk, found, hashOk, noPhoto, copying,
                 photos, reuploads, usedFail, usedCrash>>

CheckPathName(c) ==
  /\ \E k \in 1..3 : Usable(Names(c)[k])
  /\ LET t == FirstUsable(c) IN
     /\ path' = [path EXCEPT ![c] = t]
     /\ CASE Free(t) ->
               /\ disk' = [disk EXCEPT ![t] =
                     CASE Publish = "link" -> "full"
                       [] Publish = "rename" -> "empty"
                       [] OTHER -> "partial"]
               /\ copiedHere' = [copiedHere EXCEPT ![c] = TRUE]
               /\ pc' = [pc EXCEPT ![c] =
                     IF Publish = "link" THEN ImportStep ELSE "fill"]
               /\ UNCHANGED <<answer, lock>>
          [] StrayFix ->
               /\ copiedHere' = [copiedHere EXCEPT ![c] = FALSE]
               /\ pc' = [pc EXCEPT ![c] = ImportStep]
               /\ UNCHANGED <<disk, answer, lock>>
          [] OTHER ->
               /\ answer' = [answer EXCEPT ![c] = "dup"]
               /\ pc' = [pc EXCEPT ![c] = "done"]
               /\ Release(c)
               /\ UNCHANGED <<disk, copiedHere>>
  /\ UNCHANGED <<found, hashOk, noPhoto, copying, photos, reuploads,
                 usedFail, usedCrash>>

CheckPathLink(c) ==
  \/ NoFreeName(c)
  \/ CheckPathName(c)

\* the second step of "rename" (os.replace) or "stream" (the copy ends)
Fill(c) ==
  /\ pc[c] = "fill"
  /\ disk' = [disk EXCEPT ![path[c]] = "full"]
  /\ pc' = [pc EXCEPT ![c] = ImportStep]
  /\ UNCHANGED <<path, copiedHere, found, hashOk, noPhoto, copying, photos,
                 answer, reuploads, usedFail, usedCrash, lock>>

CheckPath(c) ==
  /\ pc[c] = "checkPath"
  /\ IF LinkPublish THEN CheckPathLink(c) ELSE CheckPathCopy(c)

\* copy_and_import: copied_here = not os.path.exists(photo_path)
CopyCheck(c) ==
  /\ pc[c] = "copyCheck"
  /\ copiedHere' = [copiedHere EXCEPT ![c] = (disk[path[c]] = "none")]
  /\ pc' = [pc EXCEPT ![c] = "copyStart"]
  /\ UNCHANGED <<path, found, hashOk, noPhoto, disk, copying, photos, answer,
                 reuploads, usedFail, usedCrash, lock>>

\* shutil.copyfile opens the target with "wb": it truncates whatever is there
CopyStart(c) ==
  /\ pc[c] = "copyStart"
  /\ disk' = [disk EXCEPT ![path[c]] = "partial"]
  /\ copying' = copying \cup {c}
  /\ pc' = [pc EXCEPT ![c] = "copyEnd"]
  /\ UNCHANGED <<path, copiedHere, found, hashOk, noPhoto, photos, answer,
                 reuploads, usedFail, usedCrash, lock>>

CopyEnd(c) ==
  /\ pc[c] = "copyEnd"
  /\ copying' = copying \ {c}
  /\ disk' = [disk EXCEPT ![path[c]] =
                IF disk[path[c]] = "none" THEN "none"
                ELSE IF \E d \in copying' : path[d] = path[c] THEN "partial"
                ELSE "full"]
  /\ pc' = [pc EXCEPT ![c] = ImportStep]
  /\ UNCHANGED <<path, copiedHere, found, hashOk, noPhoto, photos, answer,
                 reuploads, usedFail, usedCrash, lock>>

\* import_photo -> create_new_image: is_valid_media + calculate_hash on the
\* library path, _photo_of_path (READ COMMITTED: what is committed now)
ImpRead(c) ==
  /\ pc[c] = "impRead"
  /\ hashOk' = [hashOk EXCEPT ![c] = (disk[path[c]] = "full")]
  /\ found' = [found EXCEPT ![c] = PhotoOfAt(c, path[c])]
  /\ noPhoto' = [noPhoto EXCEPT ![c] = (disk[path[c]] = "none")]
  /\ pc' = [pc EXCEPT ![c] = "impCommit"]
  /\ UNCHANGED <<path, copiedHere, disk, copying, photos, answer, reuploads,
                 usedFail, usedCrash, lock>>

AddPhoto(c, f, h, n) ==
  photos' = IF f \/ n THEN photos
            ELSE Append(photos, [path |-> path[c], hashOk |-> h,
                                 owner |-> Owner(c)])

\* transaction.atomic() commits Photo + attach_upload + enqueue_task; the
\* lock goes with the commit
ImpCommit(c) ==
  /\ pc[c] = "impCommit"
  /\ AddPhoto(c, found[c], hashOk[c], noPhoto[c])
  /\ pc' = [pc EXCEPT ![c] = "delete"]
  /\ CommitRelease(c)
  /\ UNCHANGED <<path, copiedHere, found, hashOk, noPhoto, disk, copying,
                 answer, reuploads, usedFail, usedCrash>>

\* SQLite: transaction_mode IMMEDIATE, the read and the commit are one step
Imp(c) ==
  /\ pc[c] = "imp"
  /\ AddPhoto(c, PhotoOfAt(c, path[c]), disk[path[c]] = "full",
              disk[path[c]] = "none")
  /\ pc' = [pc EXCEPT ![c] = "delete"]
  /\ CommitRelease(c)
  /\ UNCHANGED <<path, copiedHere, found, hashOk, noPhoto, disk, copying,
                 answer, reuploads, usedFail, usedCrash>>

\* import_photo raises (database error, attach_upload IntegrityError, ...):
\* the transaction rolls back, copy_and_import removes "the copy it made"
\* (LinkPublish: only a file it put there that no committed Photo of any
\* owner holds, upload_copies.discard_unheld, still under the lock),
\* ChunkedUploadCompleteView reopens the upload, the client sees an error.
ImpFail(c) ==
  /\ MayFail /\ ~usedFail
  /\ pc[c] \in {"impCommit", "imp"}
  /\ usedFail' = TRUE
  /\ disk' = IF /\ copiedHere[c]
                /\ disk[path[c]] # "none"
                /\ LinkPublish => ~PhotoAt(path[c])
               THEN [disk EXCEPT ![path[c]] = "none"] ELSE disk
  /\ answer' = [answer EXCEPT ![c] = "error"]
  /\ pc' = [pc EXCEPT ![c] = "retry"]
  /\ Release(c)
  /\ UNCHANGED <<path, copiedHere, found, hashOk, noPhoto, copying, photos,
                 reuploads, usedCrash>>

\* delete_chunked_upload, then the 200 answer
Delete(c) ==
  /\ pc[c] = "delete"
  /\ answer' = [answer EXCEPT ![c] = "ok"]
  /\ pc' = [pc EXCEPT ![c] = "done"]
  /\ UNCHANGED <<path, copiedHere, found, hashOk, noPhoto, disk, copying,
                 photos, reuploads, usedFail, usedCrash, lock>>

\* the web process is killed mid-request: no except block runs; the upload
\* stays COMPLETE (every retry of it answers 400) and the copy stays on disk;
\* the database ends the session, which frees its locks
Crash(c) ==
  /\ MayCrash /\ ~usedCrash
  /\ pc[c] \notin Terminal \cup {"retry", "checkPhoto"}
  /\ usedCrash' = TRUE
  /\ copying' = copying \ {c}
  /\ answer' = [answer EXCEPT ![c] = "error"]
  /\ pc' = [pc EXCEPT ![c] = "retry"]
  /\ Release(c)
  /\ UNCHANGED <<path, copiedHere, found, hashOk, noPhoto, disk, photos,
                 reuploads, usedFail>>

\* the client (mobile worker.ts processItem) starts over: GET /api/exists,
\* then a new chunked upload and completion
Retry(c) ==
  /\ pc[c] = "retry"
  /\ IF reuploads[c] >= MaxReuploads
       THEN /\ pc' = [pc EXCEPT ![c] = "gaveup"]
            /\ UNCHANGED <<answer, reuploads>>
       ELSE IF HasGoodPhoto(c)
         THEN /\ pc' = [pc EXCEPT ![c] = "done"]
              /\ answer' = [answer EXCEPT ![c] = "skip"]
              /\ UNCHANGED reuploads
         ELSE /\ pc' = [pc EXCEPT ![c] = "checkPhoto"]
              /\ reuploads' = [reuploads EXCEPT ![c] = @ + 1]
              /\ UNCHANGED answer
  /\ UNCHANGED <<path, copiedHere, found, hashOk, noPhoto, disk, copying,
                 photos, usedFail, usedCrash, lock>>

Step == \E c \in C :
  \/ CheckPhoto(c) \/ CheckPath(c) \/ Fill(c) \/ CopyCheck(c) \/ CopyStart(c)
  \/ CopyEnd(c) \/ ImpRead(c) \/ ImpCommit(c) \/ Imp(c) \/ ImpFail(c)
  \/ Delete(c) \/ Crash(c) \/ Retry(c)

Quiescent == \A c \in C : pc[c] \in Terminal

\* every request ends: once all are over the system stutters, and any other
\* state without a next step is a deadlock (CHECK_DEADLOCK TRUE), such as a
\* completion waiting on a lock nobody will release
Done == Quiescent /\ UNCHANGED vars

Next == Step \/ Done

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ pc \in [C -> {"checkPhoto", "checkPath", "fill", "copyCheck",
                   "copyStart", "copyEnd", "impRead", "impCommit", "imp",
                   "delete", "retry", "done", "gaveup"}]
  /\ disk \in [Paths -> {"none", "partial", "full", "foreign", "empty"}]
  /\ copying \subseteq C
  /\ answer \in [C -> {"none", "ok", "dup", "skip", "error"}]
  /\ lock \in [Keys -> C \cup {NoLock}]

\* "Photo duplicated. No new import performed.": one photo per owner
OnePhotoPerContent ==
  \A u \in {"u1", "u2"} :
    Cardinality({i \in 1..Len(photos) : photos[i].owner = u}) <= 1

\* every photo's file is on disk, complete, once the requests are over
PhotoFileOnDisk == Quiescent =>
  \A i \in 1..Len(photos) : disk[photos[i].path] = "full"

\* every photo was hashed from the whole file
PhotoHashRight == \A i \in 1..Len(photos) : photos[i].hashOk

\* a client told 200 (imported, duplicated or skipped) has its photo
NoFalseSuccess == Quiescent =>
  \A c \in C : answer[c] \in {"ok", "dup", "skip"} =>
    \E i \in 1..Len(photos) :
      photos[i].owner = Owner(c) /\ photos[i].hashOk /\
      disk[photos[i].path] = "full"

\* no name in the library ever holds a truncated copy a scan could read
NoTruncatedFile == \A p \in Paths : disk[p] # "partial"

\* a file with other bytes is never replaced
ForeignKept == \A p \in Paths : Taken0(p) => disk[p] = "foreign"
====
