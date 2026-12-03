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
(*             uploaded_hash).                                             *)
(*   Share     the user shares the photo to LibrePhotos after it was       *)
(*             deleted on the server: enqueueSharedUploads queues it and   *)
(*             forgets the uploaded hash (ShareForgets).                   *)
(*                                                                         *)
(* Remember FALSE is the code before: only the queue row and the mirror    *)
(* say what was backed up.                                                 *)
(***************************************************************************)
EXTENDS Integers

CONSTANTS Remember, ShareForgets, ICloud, MaxVer, MaxTouches, MaxToggles

NoHash == -1

VARIABLES ver, stamp, seenStamp, hash, deferred, queue, uploaded, server, mirror,
          removed, selected, toggles, cameBack

vars == <<ver, stamp, seenStamp, hash, deferred, queue, uploaded, server, mirror,
          removed, selected, toggles, cameBack>>

Vers == 0..MaxVer

TypeOK ==
  /\ ver \in Vers /\ stamp \in 0..(MaxTouches + MaxVer) /\ seenStamp \in -1..(MaxTouches + MaxVer)
  /\ hash \in Vers \cup {NoHash} /\ uploaded \in Vers \cup {NoHash}
  /\ deferred \in BOOLEAN
  /\ queue \in {"none", "pending", "done"}
  /\ server \subseteq Vers /\ mirror \subseteq Vers /\ removed \subseteq Vers
  /\ selected \in BOOLEAN /\ toggles \in 0..MaxToggles /\ cameBack \in BOOLEAN

Init ==
  /\ ver = 0 /\ stamp = 0 /\ seenStamp = -1
  /\ hash = NoHash /\ deferred = FALSE /\ queue = "none" /\ uploaded = NoHash
  /\ server = {} /\ mirror = {} /\ removed = {}
  /\ selected = TRUE /\ toggles = 0 /\ cameBack = FALSE

Touch ==
  /\ stamp - ver < MaxTouches
  /\ stamp' = stamp + 1
  /\ UNCHANGED <<ver, seenStamp, hash, deferred, queue, uploaded, server, mirror, removed, selected, toggles, cameBack>>

Edit ==
  /\ ver < MaxVer
  /\ ver' = ver + 1 /\ stamp' = stamp + 1
  /\ UNCHANGED <<seenStamp, hash, deferred, queue, uploaded, server, mirror, removed, selected, toggles, cameBack>>

Scan ==
  /\ seenStamp # stamp
  /\ seenStamp' = stamp /\ hash' = NoHash /\ deferred' = FALSE
  /\ UNCHANGED <<ver, stamp, queue, uploaded, server, mirror, removed, selected, toggles, cameBack>>

Unhashed == seenStamp >= 0 /\ hash = NoHash /\ ~deferred

Hash ==
  /\ Unhashed /\ ~ICloud
  /\ hash' = ver
  /\ queue' = IF queue = "done" /\ ver \notin mirror /\ ~(Remember /\ uploaded = ver) THEN "none" ELSE queue
  /\ UNCHANGED <<ver, stamp, seenStamp, deferred, uploaded, server, mirror, removed, selected, toggles, cameBack>>

Defer ==
  /\ Unhashed /\ ICloud
  /\ deferred' = TRUE
  /\ queue' = IF queue = "done" THEN "none" ELSE queue
  /\ UNCHANGED <<ver, stamp, seenStamp, hash, uploaded, server, mirror, removed, selected, toggles, cameBack>>

Toggle ==
  /\ toggles < MaxToggles
  /\ selected' = ~selected /\ toggles' = toggles + 1
  /\ queue' = IF selected /\ queue = "pending" THEN "none" ELSE queue
  /\ UNCHANGED <<ver, stamp, seenStamp, hash, deferred, uploaded, server, mirror, removed, cameBack>>

Enqueue ==
  /\ queue = "none" /\ selected
  /\ \/ hash # NoHash /\ hash \notin mirror /\ ~(Remember /\ uploaded = hash)
     \/ hash = NoHash /\ deferred
  /\ queue' = "pending"
  /\ UNCHANGED <<ver, stamp, seenStamp, hash, deferred, uploaded, server, mirror, removed, selected, toggles, cameBack>>

Send ==
  /\ queue = "pending" /\ (hash # NoHash \/ deferred)
  /\ LET h == IF hash = NoHash THEN ver ELSE hash
         unchanged == Remember /\ uploaded = h
         found == h \in server
         sent == IF unchanged \/ found THEN h ELSE ver
     IN /\ queue' = "done"
        /\ hash' = h /\ deferred' = FALSE
        /\ uploaded' = IF unchanged THEN uploaded ELSE sent
        /\ server' = IF unchanged THEN server ELSE server \cup {sent}
        /\ cameBack' = (cameBack \/ (~unchanged /\ ~found /\ sent \in removed))
  /\ UNCHANGED <<ver, stamp, seenStamp, mirror, removed, selected, toggles>>

\* An explicit request, so the deletion before it no longer counts.
Share ==
  /\ queue = "done" /\ server = {} /\ toggles < MaxToggles
  /\ toggles' = toggles + 1 /\ removed' = {}
  /\ queue' = "pending" /\ hash' = NoHash /\ deferred' = FALSE
  /\ uploaded' = IF ShareForgets THEN NoHash ELSE uploaded
  /\ UNCHANGED <<ver, stamp, seenStamp, server, mirror, selected, cameBack>>

\* The user deletes the photo on the server.
DeleteThere ==
  /\ server # {}
  /\ removed' = removed \cup server /\ server' = {}
  /\ UNCHANGED <<ver, stamp, seenStamp, hash, deferred, queue, uploaded, mirror, selected, toggles, cameBack>>

Pull ==
  /\ mirror # server /\ mirror' = server
  /\ UNCHANGED <<ver, stamp, seenStamp, hash, deferred, queue, uploaded, server, removed, selected, toggles, cameBack>>

Phone == Scan \/ Hash \/ Defer \/ Enqueue \/ Send
Next == Touch \/ Edit \/ Phone \/ Toggle \/ Share \/ DeleteThere \/ Pull

Spec == Init /\ [][Next]_vars /\ WF_vars(Scan) /\ WF_vars(Hash) /\ WF_vars(Defer)
        /\ WF_vars(Enqueue) /\ WF_vars(Send) /\ WF_vars(Pull)

\* A photo deleted on the server comes back only if it was edited or shared
\* since.
StaysDeleted == ~cameBack

\* The latest edit of a selected photo reaches the server, or had, and a
\* shared photo reaches it again.
EditsAreBackedUp == <>[]selected => <>[](ver \in server \cup removed)
===============================================================================
