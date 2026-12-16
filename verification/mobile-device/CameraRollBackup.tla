--------------------------- MODULE CameraRollBackup ---------------------------
(***************************************************************************)
(* Mobile camera-roll backup, from the OS library to the server.           *)
(*                                                                         *)
(* Device: assets come and go and are edited (an edit bumps the version,   *)
(* which is modificationTime and the bytes together).                      *)
(*                                                                         *)
(* Scan = syncDeviceMedia (apps/mobile/src/sync/device/media-sync.ts),   *)
(*   one pass: syncAlbum's fast path fetches assets created after the     *)
(*   album watermark and upsertLocalAssets them (media-store.ts, which    *)
(*   clears the hash when modified_at moved). With FullDiffAlways the     *)
(*   pass then runs fullDiff on every album: upsert edited assets, link   *)
(*   missing ones, unlink gone ones; without it fullDiff runs only when   *)
(*   the album count differs from our membership. sweepOrphanAssets       *)
(*   deletes the unlinked assets and their queue rows. A pass spans       *)
(*   several device_scan chunks (a diff round resumes from its cursor),   *)
(*   one job at a time; it is one step here.                              *)
(* Hash = runHashPass/storeHash (hasher.ts): md5 of the bytes the device  *)
(*   holds at that moment. With ReenqueueOnChange, the same batch removes *)
(*   a done/skipped_exists row (forgetBackupOfOldBytes) when the asset's  *)
(*   hash had been cleared and the mirror has no photo with the new hash, *)
(*   so Enqueue queues the edit.                                          *)
(* Enqueue = enqueueBackups (upload-queue.ts): only an asset with no      *)
(*   upload_queue row and whose hash the mirror (remote_photo) lacks.     *)
(* Pull = the photos delta: the mirror catches up with the server.        *)
(* RependSkipped: TRUE is the code; FALSE re-pends only done rows.        *)
(* Check = processItem (upload/worker.ts): exists(stored hash),           *)
(*   skipped_exists when the server has it.                               *)
(* Send = processItem: the transport reads and checksums the bytes on     *)
(*   disk now (expo-transport.ts), so the server stores the current       *)
(*   version, which becomes the stored hash when it differs; markDone.    *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Created1, Created2, Created3, MaxVer, MaxOs, ServerHasA1,
          FullDiffAlways, ReenqueueOnChange, RependSkipped

\* Three asset slots; CreatedN is the creation time of an asset already in
\* the library at the start, 0 for a slot the OS may fill later.
Assets == {"a1", "a2", "a3"}
Times == {1, 2, 3}
Initial == {<<"a1", Created1>>, <<"a2", Created2>>, <<"a3", Created3>>} \ (Assets \X {0})
ServerInit == IF ServerHasA1 THEN {<<"a1", 0>>} ELSE {}

NoHash == 99

VARIABLES present, born, created, ver, inMirror, mVer, hash, queue,
          watermark, server, mirror, scanDue, osSteps

vars == <<present, born, created, ver, inMirror, mVer, hash, queue,
          watermark, server, mirror, scanDue, osSteps>>

Vers == 0..MaxVer

TypeOK ==
  /\ present \in [Assets -> BOOLEAN]
  /\ born \in [Assets -> BOOLEAN]
  /\ created \in [Assets -> {0} \cup Times]
  /\ ver \in [Assets -> Vers]
  /\ inMirror \in [Assets -> BOOLEAN]
  /\ mVer \in [Assets -> Vers]
  /\ hash \in [Assets -> Vers \cup {NoHash}]
  /\ queue \in [Assets -> {"none", "pending", "uploading", "done", "skipped"}]
  /\ watermark \in {0} \cup Times
  /\ server \subseteq (Assets \X Vers)
  /\ mirror \subseteq server
  /\ scanDue \in BOOLEAN
  /\ osSteps \in 0..MaxOs

Init ==
  /\ present = [a \in Assets |-> \E c \in Times : <<a, c>> \in Initial]
  /\ born = present
  /\ created = [a \in Assets |-> IF \E c \in Times : <<a, c>> \in Initial
                                  THEN CHOOSE c \in Times : <<a, c>> \in Initial ELSE 0]
  /\ ver = [a \in Assets |-> 0]
  /\ inMirror = [a \in Assets |-> FALSE]
  /\ mVer = [a \in Assets |-> 0]
  /\ hash = [a \in Assets |-> NoHash]
  /\ queue = [a \in Assets |-> "none"]
  /\ watermark = 0
  /\ server = ServerInit
  /\ mirror = {}
  /\ scanDue = TRUE
  /\ osSteps = 0

Os == osSteps < MaxOs

\* The OS photo library: the user edits a photo (iOS keeps the id and the
\* creation date, bumps modificationTime).
OsEdit(a) ==
  /\ Os /\ present[a] /\ ver[a] < MaxVer
  /\ ver' = [ver EXCEPT ![a] = @ + 1]
  /\ scanDue' = TRUE /\ osSteps' = osSteps + 1
  /\ UNCHANGED <<mirror, present, born, created, inMirror, mVer, hash, queue, watermark, server>>

OsDelete(a) ==
  /\ Os /\ present[a]
  /\ present' = [present EXCEPT ![a] = FALSE]
  /\ scanDue' = TRUE /\ osSteps' = osSteps + 1
  /\ UNCHANGED <<mirror, born, created, ver, inMirror, mVer, hash, queue, watermark, server>>

\* A new asset. Its creation time may be older than the newest one (AirDrop
\* and some imports keep the original date; a restore from Recently Deleted).
OsAdd(a, c) ==
  /\ Os /\ ~born[a]
  /\ present' = [present EXCEPT ![a] = TRUE]
  /\ born' = [born EXCEPT ![a] = TRUE]
  /\ created' = [created EXCEPT ![a] = c]
  /\ scanDue' = TRUE /\ osSteps' = osSteps + 1
  /\ UNCHANGED <<mirror, ver, inMirror, mVer, hash, queue, watermark, server>>

PresentSet == {a \in Assets : present[a]}

MaxOf(S) == CHOOSE m \in S : \A x \in S : x <= m

\* syncDeviceMedia, one run: fast path, count check, fullDiff, orphan sweep.
Scan ==
  /\ scanDue
  /\ LET fast == {a \in Assets : present[a] /\ created[a] > watermark}
         m1 == [a \in Assets |-> inMirror[a] \/ a \in fast]
         count1 == Cardinality({a \in Assets : m1[a]})
         full == FullDiffAlways \/ count1 # Cardinality(PresentSet)
         S == IF full THEN PresentSet ELSE fast
         gone == IF full THEN {a \in Assets : m1[a] /\ ~present[a]} ELSE {}
         changed == {a \in S : ~inMirror[a] \/ mVer[a] # ver[a]}
     IN /\ mVer' = [a \in Assets |-> IF a \in S THEN ver[a] ELSE mVer[a]]
        /\ hash' = [a \in Assets |-> IF a \in gone \/ a \in changed THEN NoHash ELSE hash[a]]
        /\ inMirror' = [a \in Assets |-> (m1[a] \/ a \in S) /\ a \notin gone]
        /\ queue' = [a \in Assets |-> IF a \in gone THEN "none" ELSE queue[a]]
        /\ watermark' = IF fast = {} THEN watermark
                        ELSE MaxOf({watermark} \cup {created[a] : a \in fast})
  /\ scanDue' = FALSE
  /\ UNCHANGED <<mirror, present, born, created, ver, server, osSteps>>

RependStates == IF RependSkipped THEN {"done", "skipped"} ELSE {"done"}

HashEnabled(a) == inMirror[a] /\ hash[a] = NoHash /\ present[a]

\* runHashPass + storeHash: md5 of the bytes on the device now.
Hash(a) ==
  /\ HashEnabled(a)
  /\ hash' = [hash EXCEPT ![a] = ver[a]]
  /\ queue' = IF ReenqueueOnChange /\ queue[a] \in RependStates
                 /\ <<a, ver[a]>> \notin mirror
              THEN [queue EXCEPT ![a] = "none"] ELSE queue
  /\ UNCHANGED <<mirror, present, born, created, ver, inMirror, mVer, watermark, server, scanDue, osSteps>>

EnqueueEnabled(a) ==
  /\ inMirror[a] /\ hash[a] # NoHash /\ queue[a] = "none"
  /\ <<a, hash[a]>> \notin mirror

\* enqueueBackups.
Enqueue(a) ==
  /\ EnqueueEnabled(a)
  /\ queue' = [queue EXCEPT ![a] = "pending"]
  /\ UNCHANGED <<mirror, present, born, created, ver, inMirror, mVer, hash, watermark, server, scanDue, osSteps>>

\* processItem step 1: GET /api/exists/{hash}.
Check(a) ==
  /\ queue[a] = "pending" /\ inMirror[a] /\ hash[a] # NoHash
  /\ queue' = [queue EXCEPT ![a] = IF <<a, hash[a]>> \in server THEN "skipped" ELSE "uploading"]
  /\ UNCHANGED <<mirror, present, born, created, ver, inMirror, mVer, hash, watermark, server, scanDue, osSteps>>

\* processItem steps 2-3: upload the bytes on disk now, complete, markDone.
Send(a) ==
  /\ queue[a] = "uploading"
  /\ IF present[a]
     THEN /\ server' = server \cup {<<a, ver[a]>>}
          /\ queue' = [queue EXCEPT ![a] = "done"]
          /\ hash' = [hash EXCEPT ![a] = ver[a]]
     ELSE /\ queue' = [queue EXCEPT ![a] = "pending"]
          /\ UNCHANGED <<server, hash>>
  /\ UNCHANGED <<mirror, present, born, created, ver, inMirror, mVer, watermark, scanDue, osSteps>>

\* The photos delta pull: the mirror (remote_photo) catches up with the
\* server.
Pull ==
  /\ mirror # server
  /\ mirror' = server
  /\ UNCHANGED <<present, born, created, ver, inMirror, mVer, hash, queue, watermark, server, scanDue, osSteps>>

Next ==
  \/ \E a \in Assets : OsEdit(a) \/ OsDelete(a) \/ Hash(a) \/ Enqueue(a) \/ Check(a) \/ Send(a)
  \/ \E a \in Assets, c \in Times : OsAdd(a, c)
  \/ Scan
  \/ Pull

Spec == Init /\ [][Next]_vars

Quiet ==
  /\ ~scanDue
  /\ \A a \in Assets : ~HashEnabled(a) /\ ~EnqueueEnabled(a) /\ queue[a] \notin {"pending", "uploading"}

\* Once a scan has run after the last change, the mirror is the library.
MirrorIsLibrary ==
  ~scanDue => \A a \in Assets :
                /\ (present[a] <=> inMirror[a])
                /\ present[a] => mVer[a] = ver[a]

\* Once every worker is idle, the server has the current bytes of every photo.
BackedUpLatest ==
  Quiet => \A a \in Assets : present[a] => <<a, ver[a]>> \in server
===============================================================================
