---- MODULE UploadComplete ----
\* Two completions of the same bytes by one user under two upload ids
\* (a client that re-uploads after a timeout, or two devices), through
\* api/views/upload.py UploadPhotosChunkedComplete.on_completion.
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS C, SQLite, MayFail, MayCrash, MaxReuploads, LockFix, StrayFix,
          LinkPublish

Paths == {"P", "Q"}
Terminal == {"done", "gaveup"}
NoLock == "nolock"

VARIABLES pc, path, copiedHere, found, hashOk, noPhoto, disk, copying,
          photos, answer, reuploads, usedFail, usedCrash, lock

vars == <<pc, path, copiedHere, found, hashOk, noPhoto, disk, copying,
          photos, answer, reuploads, usedFail, usedCrash, lock>>

Init ==
  /\ pc = [c \in C |-> "checkPhoto"]
  /\ path = [c \in C |-> "P"]
  /\ copiedHere = [c \in C |-> FALSE]
  /\ found = [c \in C |-> FALSE]
  /\ hashOk = [c \in C |-> FALSE]
  /\ noPhoto = [c \in C |-> FALSE]
  /\ disk = [p \in Paths |-> "none"]
  /\ copying = {}
  /\ photos = <<>>
  /\ answer = [c \in C |-> "none"]
  /\ reuploads = [c \in C |-> 0]
  /\ usedFail = FALSE
  /\ usedCrash = FALSE
  /\ lock = NoLock

HasGoodPhoto == \E i \in 1..Len(photos) : photos[i].hashOk
PhotoAt(p) == \E i \in 1..Len(photos) : photos[i].path = p

Release == lock' = NoLock

\* target_path: Photo.objects.owned_by(user).holding_content(image_hash)
\* (LockFix: a per-user lock held from here to the commit; in the code,
\* UploadPhotosChunkedComplete.publish_and_import takes it with
\* upload_copies.hold_uploads, select_for_update of the User row on PostgreSQL
\* and the IMMEDIATE write lock on SQLite, then asks existing_photo)
CheckPhoto(c) ==
  /\ pc[c] = "checkPhoto"
  /\ LockFix => lock = NoLock
  /\ IF HasGoodPhoto
       THEN /\ answer' = [answer EXCEPT ![c] = "dup"]
            /\ pc' = [pc EXCEPT ![c] = "done"]
            /\ UNCHANGED lock
       ELSE /\ pc' = [pc EXCEPT ![c] = "checkPath"]
            /\ UNCHANGED answer
            /\ lock' = IF LockFix THEN c ELSE lock
  /\ UNCHANGED <<path, copiedHere, found, hashOk, noPhoto, disk, copying,
                 photos, reuploads, usedFail, usedCrash>>

\* Before the fix (LinkPublish FALSE), target_path:
\* os.path.exists(photo_path), then calculate_hash(user, photo_path):
\* answer_duplicate when the file there hashes the same; the
\* "<name>_<hash><ext>" path (Q) when it does not (a copy still being written).
CheckPathCopy(c) ==
  /\ CASE disk["P"] = "none" ->
            /\ path' = [path EXCEPT ![c] = "P"]
            /\ pc' = [pc EXCEPT ![c] = "copyCheck"]
            /\ UNCHANGED <<answer, lock, copiedHere>>
       [] disk["P"] = "full" /\ StrayFix /\ ~PhotoAt("P") ->
            \* fix: a file there that no Photo holds is imported, not "duplicated"
            /\ path' = [path EXCEPT ![c] = "P"]
            /\ copiedHere' = [copiedHere EXCEPT ![c] = FALSE]
            /\ pc' = [pc EXCEPT ![c] = IF SQLite THEN "imp" ELSE "impRead"]
            /\ UNCHANGED <<answer, lock>>
       [] disk["P"] = "full" ->
            /\ answer' = [answer EXCEPT ![c] = "dup"]
            /\ pc' = [pc EXCEPT ![c] = "done"]
            /\ Release
            /\ UNCHANGED <<path, copiedHere>>
       [] OTHER ->
            /\ path' = [path EXCEPT ![c] = "Q"]
            /\ pc' = [pc EXCEPT ![c] = "copyCheck"]
            /\ UNCHANGED <<answer, lock, copiedHere>>
  /\ UNCHANGED <<found, hashOk, noPhoto, disk, copying, photos, reuploads,
                 usedFail, usedCrash>>

\* LinkPublish (the code since the fix): the staged file was copied to a hidden
\* temporary file before the lock (api/photos/upload_copies.py stage_beside);
\* publish links it to P, which fails on an existing name instead of replacing
\* it, so P is never partial. A complete file at P that hashes the same is
\* imported in place, whether or not a Photo holds it (create_new_image then
\* hands back that Photo).
CheckPathLink(c) ==
  /\ path' = [path EXCEPT ![c] = "P"]
  /\ CASE disk["P"] = "none" ->
            /\ disk' = [disk EXCEPT !["P"] = "full"]
            /\ copiedHere' = [copiedHere EXCEPT ![c] = TRUE]
            /\ pc' = [pc EXCEPT ![c] = IF SQLite THEN "imp" ELSE "impRead"]
            /\ UNCHANGED <<answer, lock>>
       [] StrayFix ->
            /\ copiedHere' = [copiedHere EXCEPT ![c] = FALSE]
            /\ pc' = [pc EXCEPT ![c] = IF SQLite THEN "imp" ELSE "impRead"]
            /\ UNCHANGED <<disk, answer, lock>>
       [] OTHER ->
            /\ answer' = [answer EXCEPT ![c] = "dup"]
            /\ pc' = [pc EXCEPT ![c] = "done"]
            /\ Release
            /\ UNCHANGED <<disk, copiedHere>>
  /\ UNCHANGED <<found, hashOk, noPhoto, copying, photos, reuploads,
                 usedFail, usedCrash>>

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
  /\ pc' = [pc EXCEPT ![c] = IF SQLite THEN "imp" ELSE "impRead"]
  /\ UNCHANGED <<path, copiedHere, found, hashOk, noPhoto, photos, answer,
                 reuploads, usedFail, usedCrash, lock>>

\* import_photo -> create_new_image: is_valid_media + calculate_hash on the
\* library path, _photo_of_path (READ COMMITTED: what is committed now)
ImpRead(c) ==
  /\ pc[c] = "impRead"
  /\ hashOk' = [hashOk EXCEPT ![c] = (disk[path[c]] = "full")]
  /\ found' = [found EXCEPT ![c] = PhotoAt(path[c])]
  /\ noPhoto' = [noPhoto EXCEPT ![c] = (disk[path[c]] = "none")]
  /\ pc' = [pc EXCEPT ![c] = "impCommit"]
  /\ UNCHANGED <<path, copiedHere, disk, copying, photos, answer, reuploads,
                 usedFail, usedCrash, lock>>

AddPhoto(c, f, h, n) ==
  photos' = IF f \/ n THEN photos
            ELSE Append(photos, [path |-> path[c], hashOk |-> h])

\* transaction.atomic() commits Photo + attach_upload + enqueue_task
ImpCommit(c) ==
  /\ pc[c] = "impCommit"
  /\ AddPhoto(c, found[c], hashOk[c], noPhoto[c])
  /\ pc' = [pc EXCEPT ![c] = "delete"]
  /\ Release
  /\ UNCHANGED <<path, copiedHere, found, hashOk, noPhoto, disk, copying,
                 answer, reuploads, usedFail, usedCrash>>

\* SQLite: transaction_mode IMMEDIATE, the read and the commit are one step
Imp(c) ==
  /\ pc[c] = "imp"
  /\ AddPhoto(c, PhotoAt(path[c]), disk[path[c]] = "full", disk[path[c]] = "none")
  /\ pc' = [pc EXCEPT ![c] = "delete"]
  /\ Release
  /\ UNCHANGED <<path, copiedHere, found, hashOk, noPhoto, disk, copying,
                 answer, reuploads, usedFail, usedCrash>>

\* import_photo raises (database error, attach_upload IntegrityError, ...):
\* the transaction rolls back, copy_and_import removes "the copy it made"
\* (LinkPublish: only a file it linked there and no Photo holds,
\* upload_copies.discard_unheld, still under the lock),
\* ChunkedUploadCompleteView reopens the upload, the client sees an error.
ImpFail(c) ==
  /\ MayFail /\ ~usedFail
  /\ pc[c] \in {"impCommit", "imp"}
  /\ usedFail' = TRUE
  /\ disk' = IF /\ copiedHere[c] /\ disk[path[c]] # "none"
                  /\ LinkPublish => ~PhotoAt(path[c])
               THEN [disk EXCEPT ![path[c]] = "none"] ELSE disk
  /\ answer' = [answer EXCEPT ![c] = "error"]
  /\ pc' = [pc EXCEPT ![c] = "retry"]
  /\ Release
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
\* stays COMPLETE (every retry of it answers 400) and the copy stays on disk
Crash(c) ==
  /\ MayCrash /\ ~usedCrash
  /\ pc[c] \notin Terminal \cup {"retry", "checkPhoto"}
  /\ usedCrash' = TRUE
  /\ copying' = copying \ {c}
  /\ answer' = [answer EXCEPT ![c] = "error"]
  /\ pc' = [pc EXCEPT ![c] = "retry"]
  /\ lock' = IF lock = c THEN NoLock ELSE lock
  /\ UNCHANGED <<path, copiedHere, found, hashOk, noPhoto, disk, photos,
                 reuploads, usedFail>>

\* the client (mobile worker.ts processItem) starts over: GET /api/exists,
\* then a new chunked upload and completion
Retry(c) ==
  /\ pc[c] = "retry"
  /\ IF reuploads[c] >= MaxReuploads
       THEN /\ pc' = [pc EXCEPT ![c] = "gaveup"]
            /\ UNCHANGED <<answer, reuploads>>
       ELSE IF HasGoodPhoto
         THEN /\ pc' = [pc EXCEPT ![c] = "done"]
              /\ answer' = [answer EXCEPT ![c] = "skip"]
              /\ UNCHANGED reuploads
         ELSE /\ pc' = [pc EXCEPT ![c] = "checkPhoto"]
              /\ reuploads' = [reuploads EXCEPT ![c] = @ + 1]
              /\ UNCHANGED answer
  /\ UNCHANGED <<path, copiedHere, found, hashOk, noPhoto, disk, copying,
                 photos, usedFail, usedCrash, lock>>

Next == \E c \in C :
  \/ CheckPhoto(c) \/ CheckPath(c) \/ CopyCheck(c) \/ CopyStart(c)
  \/ CopyEnd(c) \/ ImpRead(c) \/ ImpCommit(c) \/ Imp(c) \/ ImpFail(c)
  \/ Delete(c) \/ Crash(c) \/ Retry(c)

Spec == Init /\ [][Next]_vars

Quiescent == \A c \in C : pc[c] \in Terminal

TypeOK ==
  /\ pc \in [C -> {"checkPhoto", "checkPath", "copyCheck", "copyStart",
                   "copyEnd", "impRead", "impCommit", "imp", "delete",
                   "retry", "done", "gaveup"}]
  /\ disk \in [Paths -> {"none", "partial", "full"}]
  /\ copying \subseteq C
  /\ answer \in [C -> {"none", "ok", "dup", "skip", "error"}]

\* "Photo duplicated. No new import performed.": one photo per content
OnePhotoPerContent == Len(photos) <= 1

\* every photo's file is on disk, complete, once the requests are over
PhotoFileOnDisk == Quiescent =>
  \A i \in 1..Len(photos) : disk[photos[i].path] = "full"

\* every photo was hashed from the whole file
PhotoHashRight == \A i \in 1..Len(photos) : photos[i].hashOk

\* a client told 200 (imported, duplicated or skipped) has the photo
NoFalseSuccess == Quiescent =>
  ((\E c \in C : answer[c] \in {"ok", "dup", "skip"}) =>
     \E i \in 1..Len(photos) : photos[i].hashOk /\ disk[photos[i].path] = "full")
====
