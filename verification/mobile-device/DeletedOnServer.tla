---------------------------- MODULE DeletedOnServer ----------------------------
(***************************************************************************)
(* One photo that was backed up and is then deleted on the server, while   *)
(* the phone changes its modification date (Touch: a favorite, a moved     *)
(* date), edits it (Edit), or the user deselects and selects its album.    *)
(*                                                                         *)
(*   Scan      the diff sees a new modification date and clears the hash.  *)
(*   Hash      storeAssetHash: the md5 of the bytes. A done or skipped row *)
(*             is removed when the hash is new, the mirror lacks it and it *)
(*             is not the hash that was uploaded (Remember).               *)
(*   Defer     deferAssetHash: the bytes are in iCloud, so the row is      *)
(*             removed without knowing them.                               *)
(*   Withdraw  the album is no longer selected: a waiting row is removed.  *)
(*   Enqueue   enqueueBackups: no row, not in the mirror, and not the      *)
(*             uploaded hash (Remember).                                   *)
(*   Send      processItem: fetches an iCloud original, settles the row    *)
(*             without an upload when the hash is the uploaded one         *)
(*             (Remember), skips what the server has, uploads the rest,    *)
(*             and stores the hash it sent or found (local_asset.          *)
(*             uploaded_hash); what it sent is also the hash from then on. *)
(*   Share     the user shares the photo to LibrePhotos after it was       *)
(*             deleted on the server: enqueueSharedUploads queues it and   *)
(*             forgets the uploaded hash (ShareForgets).                   *)
(*                                                                         *)
(* Remember FALSE is the code before: only the queue row and the mirror    *)
(* say what was backed up.                                                 *)
(*                                                                         *)
(* ServerFirst: the server has the photo before the phone backs it up, so  *)
(* the phone never queues it.                                              *)
(*   Pull      with RemembersServer, a photo row the mirror gains          *)
(*             (upsertRemotePhotosSql) or loses to a tombstone             *)
(*             (applyPhotosPage) stores its hash as the uploaded hash of   *)
(*             the phone's photo with that hash, so Send settles a queued  *)
(*             one without an upload. A row a new server lacks is swept,   *)
(*             not tombstoned, and marks nothing.                          *)
(*   linked    the hashes the phone could tie to the server: it sent      *)
(*             them, found them there, or had them hashed while the        *)
(*             mirror held them. A photo the server deletes before the     *)
(*             phone could tell it was there is new to the phone.          *)
(*                                                                         *)
(* Video: the photo is a video. The hash pass leaves its md5 to the upload *)
(* (runHashPass parks it as on_upload, like an iCloud original, with       *)
(* DefersVideos); without, the pass skipped it and nothing queued it.      *)
(*                                                                         *)
(*   Reinstall  the server gets a new database at the same address and     *)
(*              knows neither the photo nor that it was deleted.           *)
(*   Integrity  the integrity check reads the database's instance id from  *)
(*              /api/sync/counts/; with Recheck a new one forgets what was *)
(*              uploaded (adoptServerInstance), so the photo is asked for  *)
(*              again.                                                     *)
(***************************************************************************)
EXTENDS Integers

CONSTANTS Remember, ShareForgets, ICloud, MaxVer, MaxTouches, MaxToggles,
          Video, DefersVideos, Recheck, MaxReinstalls, ServerFirst, RemembersServer

NoHash == -1

VARIABLES ver, stamp, seenStamp, hash, deferred, queue, uploaded, server, mirror,
          removed, selected, toggles, cameBack, instance, seenInstance, linked

vars == <<ver, stamp, seenStamp, hash, deferred, queue, uploaded, server, mirror,
          removed, selected, toggles, cameBack, instance, seenInstance, linked>>

Db == <<instance, seenInstance, linked>>

Vers == 0..MaxVer

TypeOK ==
  /\ ver \in Vers /\ stamp \in 0..(MaxTouches + MaxVer) /\ seenStamp \in -1..(MaxTouches + MaxVer)
  /\ hash \in Vers \cup {NoHash} /\ uploaded \in Vers \cup {NoHash}
  /\ deferred \in BOOLEAN
  /\ queue \in {"none", "pending", "done"}
  /\ server \subseteq Vers /\ mirror \subseteq Vers /\ removed \subseteq Vers
  /\ selected \in BOOLEAN /\ toggles \in 0..MaxToggles /\ cameBack \in BOOLEAN
  /\ instance \in 0..MaxReinstalls /\ seenInstance \in 0..MaxReinstalls
  /\ linked \subseteq Vers

Init ==
  /\ ver = 0 /\ stamp = 0 /\ seenStamp = -1
  /\ hash = NoHash /\ deferred = FALSE /\ queue = "none" /\ uploaded = NoHash
  /\ server = (IF ServerFirst THEN {0} ELSE {}) /\ mirror = {} /\ removed = {}
  /\ selected = TRUE /\ toggles = 0 /\ cameBack = FALSE
  /\ instance = 0 /\ seenInstance = 0 /\ linked = {}

Touch ==
  /\ stamp - ver < MaxTouches
  /\ stamp' = stamp + 1
  /\ UNCHANGED <<ver, seenStamp, hash, deferred, queue, uploaded, server, mirror, removed, selected, toggles, cameBack>> /\ UNCHANGED Db

Edit ==
  /\ ver < MaxVer
  /\ ver' = ver + 1 /\ stamp' = stamp + 1
  /\ UNCHANGED <<seenStamp, hash, deferred, queue, uploaded, server, mirror, removed, selected, toggles, cameBack>> /\ UNCHANGED Db

Scan ==
  /\ seenStamp # stamp
  /\ seenStamp' = stamp /\ hash' = NoHash /\ deferred' = FALSE
  /\ UNCHANGED <<ver, stamp, queue, uploaded, server, mirror, removed, selected, toggles, cameBack>> /\ UNCHANGED Db

Unhashed == seenStamp >= 0 /\ hash = NoHash /\ ~deferred

Hash ==
  /\ Unhashed /\ ~ICloud /\ ~Video
  /\ hash' = ver
  /\ queue' = IF queue = "done" /\ ver \notin mirror /\ ~(Remember /\ uploaded = ver) THEN "none" ELSE queue
  /\ linked' = IF ver \in mirror THEN linked \cup {ver} ELSE linked
  /\ UNCHANGED <<ver, stamp, seenStamp, deferred, uploaded, server, mirror, removed, selected, toggles, cameBack>>
  /\ UNCHANGED <<instance, seenInstance>>

Defer ==
  /\ Unhashed /\ (ICloud \/ (Video /\ DefersVideos))
  /\ deferred' = TRUE
  /\ queue' = IF queue = "done" THEN "none" ELSE queue
  /\ UNCHANGED <<ver, stamp, seenStamp, hash, uploaded, server, mirror, removed, selected, toggles, cameBack>> /\ UNCHANGED Db

Toggle ==
  /\ toggles < MaxToggles
  /\ selected' = ~selected /\ toggles' = toggles + 1
  /\ queue' = IF selected /\ queue = "pending" THEN "none" ELSE queue
  /\ UNCHANGED <<ver, stamp, seenStamp, hash, deferred, uploaded, server, mirror, removed, cameBack>> /\ UNCHANGED Db

Enqueue ==
  /\ queue = "none" /\ selected
  /\ \/ hash # NoHash /\ hash \notin mirror /\ ~(Remember /\ uploaded = hash)
     \/ hash = NoHash /\ deferred
  /\ queue' = "pending"
  /\ UNCHANGED <<ver, stamp, seenStamp, hash, deferred, uploaded, server, mirror, removed, selected, toggles, cameBack>> /\ UNCHANGED Db

Send ==
  /\ queue = "pending" /\ (hash # NoHash \/ deferred)
  /\ LET h == IF hash = NoHash THEN ver ELSE hash
         unchanged == Remember /\ uploaded = h
         found == h \in server
         sent == IF unchanged \/ found THEN h ELSE ver
     IN /\ queue' = "done"
        /\ hash' = sent /\ deferred' = FALSE
        /\ uploaded' = IF unchanged THEN uploaded ELSE sent
        /\ server' = IF unchanged THEN server ELSE server \cup {sent}
        /\ cameBack' = (cameBack \/ (~unchanged /\ ~found /\ sent \in removed \cap linked))
        /\ linked' = linked \cup {sent}
  /\ UNCHANGED <<ver, stamp, seenStamp, mirror, removed, selected, toggles>>
  /\ UNCHANGED <<instance, seenInstance>>

\* An explicit request, so the deletion before it no longer counts.
Share ==
  /\ queue = "done" /\ server = {} /\ toggles < MaxToggles
  /\ toggles' = toggles + 1 /\ removed' = {}
  /\ queue' = "pending" /\ hash' = NoHash /\ deferred' = FALSE
  /\ uploaded' = IF ShareForgets THEN NoHash ELSE uploaded
  /\ UNCHANGED <<ver, stamp, seenStamp, server, mirror, selected, cameBack>> /\ UNCHANGED Db

\* The user deletes the photo on the server.
DeleteThere ==
  /\ server # {}
  /\ removed' = removed \cup server /\ server' = {}
  /\ UNCHANGED <<ver, stamp, seenStamp, hash, deferred, queue, uploaded, mirror, selected, toggles, cameBack>> /\ UNCHANGED Db

Reinstall ==
  /\ instance < MaxReinstalls
  /\ instance' = instance + 1 /\ server' = {} /\ removed' = {}
  /\ UNCHANGED <<ver, stamp, seenStamp, hash, deferred, queue, uploaded, mirror, selected, toggles, cameBack, seenInstance, linked>>

Integrity ==
  /\ seenInstance # instance
  /\ seenInstance' = instance
  /\ queue' = IF Recheck /\ queue = "done" THEN "none" ELSE queue
  /\ uploaded' = IF Recheck THEN NoHash ELSE uploaded
  /\ UNCHANGED <<ver, stamp, seenStamp, hash, deferred, server, mirror, removed, selected, toggles, cameBack, instance, linked>>

Pull ==
  /\ mirror # server /\ mirror' = server
  /\ LET gained == server \ mirror
         tombstoned == (mirror \ server) \cap removed
         marks == RemembersServer /\ hash \in gained \cup tombstoned
     IN /\ uploaded' = IF marks THEN hash ELSE uploaded
        /\ linked' = IF hash \in gained THEN linked \cup {hash} ELSE linked
  /\ UNCHANGED <<ver, stamp, seenStamp, hash, deferred, queue, server, removed, selected, toggles, cameBack>>
  /\ UNCHANGED <<instance, seenInstance>>

Phone == Scan \/ Hash \/ Defer \/ Enqueue \/ Send
Next == Touch \/ Edit \/ Phone \/ Toggle \/ Share \/ DeleteThere \/ Pull \/ Reinstall \/ Integrity

Spec == Init /\ [][Next]_vars /\ WF_vars(Scan) /\ WF_vars(Hash) /\ WF_vars(Defer)
        /\ WF_vars(Enqueue) /\ WF_vars(Send) /\ WF_vars(Pull) /\ WF_vars(Integrity)

\* A photo deleted on the server comes back only if it was edited or shared
\* since, or the phone could not tell it was there.
StaysDeleted == ~cameBack

\* The latest edit of a selected photo reaches the server, or had, and a
\* shared photo reaches it again.
EditsAreBackedUp == <>[]selected => <>[](ver \in server \cup removed)
===============================================================================
