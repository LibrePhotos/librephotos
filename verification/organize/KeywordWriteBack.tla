---- MODULE KeywordWriteBack ----
\* Promise (photo_writer.py write_keywords): "a name the photo has as a tag
\* when the job runs is added (once), any other is removed, so jobs that run
\* out of order still leave the latest state". Stated as: once the user stops
\* editing and every keyword job and rescan is done, the file's keywords are
\* the photo's tags, and the tags are what the user left.
\*
\* A tag edit (TagViewSet add/remove/rename/delete/merge, views/tags.py)
\* commits the link, then queue_keyword_write (metadata/jobs.py) queues one
\* write_photo_keywords task per edit, for the names it touched. Each task
\* runs on any worker process (several share the queue), with its own
\* ExifTool. Per photo (photo_writer.write_keywords):
\*  Mark      keyword_pending.mark_keywords_unwritten: in one locked
\*            transaction the names join Photo.unwritten_keywords and
\*            Photo.keyword_edits goes up by one
\*  Lock      file_claim.claim_file: the photo's one file claim
\*            (Photo.file_writer, a token, with file_writer_until), one
\*            conditional UPDATE. A write that finds it taken queues
\*            retry_keyword_writes for the claim's end, which is Lock waiting
\*            for holder = 0 here.
\*  Pend      unwritten_keywords_of: the pending names and keyword_edits
\*  ReadDb    _split_by_tags: which of those names the photo has as tags now
\*  ReadFile  ExifTool reads the file or sidecar
\*  WriteFile ExifTool writes the whole file anew from what it read: the
\*            names it wants added, the others removed
\*  Remember  _remember_file_keywords: the file is read back; with
\*            WrittenOnly (the code) PhotoMetadata.keywords changes only for
\*            the names written, otherwise it becomes the file's list
\*  Record    record_keyword_write: UPDATE ... SET unwritten_keywords = NULL
\*            WHERE keyword_edits = <read> AND file_writer = <token>; when an
\*            edit came meanwhile the holder writes again (Pend)
\* No transaction is held across ExifTool.
\* Rescan (photo_reader.extract_exif_data, apply_file_values): a keyword the
\* file gives that PhotoMetadata.keywords lacks becomes a tag, and
\* PhotoMetadata.keywords becomes the file's list. For an owner who writes
\* to files it takes the same claim with a short read lease (FILE_READ_LEASE)
\* and renews it before the apply (RenewBeforeApply); without the claim it
\* imports no keyword and leaves PhotoMetadata.keywords alone (a step that
\* changes nothing here). With ShortLease its lease may end between the read
\* and the apply.
\*
\* PhotoLock = FALSE (mutation): no claim. LockAfterDb = TRUE (mutation): the
\* claim is taken after Pend and ReadDb. RenewBeforeApply = FALSE (mutation):
\* the rescan applies what it read after its lease ended. WrittenOnly = FALSE
\* (mutation, the read-back up to this PR): the read-back stores the file's
\* whole list. External: the file starts with a keyword "e" that another app
\* wrote and that is no tag yet. Not modelled: a writer's own lease end (its
\* lease covers ExifTool's write timeout plus two minutes and is renewed
\* before each write), the retry and failure counters (FileClaim).
EXTENDS Naturals, FiniteSets, Sequences

CONSTANTS Scenario, PhotoLock, LockAfterDb, MaxRescans, ShortLease,
          RenewBeforeApply, WrittenOnly, External

Edits ==
  CASE Scenario = "add_remove" -> <<<<"add", "x">>, <<"remove", "x">>>>
    [] Scenario = "add_add" -> <<<<"add", "x">>, <<"add", "y">>>>
    [] OTHER -> <<<<"add", "x">>, <<"add", "y">>, <<"remove", "x">>>>

Names == {"x", "y"}
Keywords == Names \cup {"e"}
Jobs == 1..Len(Edits)
Scan == 99

VARIABLES tags, file, remembered, next, jpc, pending, kedits, psnap, esnap,
          want, snap, holder, rescans, rpc, rsnap, ended

vars == <<tags, file, remembered, next, jpc, pending, kedits, psnap, esnap,
          want, snap, holder, rescans, rpc, rsnap, ended>>

TypeOK ==
  /\ tags \subseteq Keywords /\ file \subseteq Keywords /\ remembered \subseteq Keywords
  /\ next \in 1..(Len(Edits) + 1)
  /\ jpc \in [Jobs -> {"idle", "mark", "lock", "pend", "db", "read", "write", "remember", "record", "done"}]
  /\ pending \subseteq Names
  /\ holder \in Jobs \cup {0, Scan}
  /\ rescans \in 0..MaxRescans
  /\ rpc \in {"idle", "read", "apply"}

Init ==
  /\ tags = {} /\ remembered = {}
  /\ file = IF External THEN {"e"} ELSE {}
  /\ next = 1
  /\ jpc = [j \in Jobs |-> "idle"]
  /\ pending = {} /\ kedits = 0
  /\ psnap = [j \in Jobs |-> {}] /\ esnap = [j \in Jobs |-> 0]
  /\ want = [j \in Jobs |-> {}] /\ snap = [j \in Jobs |-> {}]
  /\ holder = 0
  /\ rescans = 0 /\ rpc = "idle" /\ rsnap = {} /\ ended = FALSE

NameOf(j) == Edits[j][2]
Release(j) == holder' = IF holder = j THEN 0 ELSE holder

UserEdit ==
  /\ next <= Len(Edits)
  /\ tags' = IF Edits[next][1] = "add" THEN tags \cup {NameOf(next)}
             ELSE tags \ {NameOf(next)}
  /\ jpc' = [jpc EXCEPT ![next] = "mark"]
  /\ next' = next + 1
  /\ UNCHANGED <<file, remembered, pending, kedits, psnap, esnap, want, snap, holder, rescans, rpc, rsnap, ended>>

Mark(j) ==
  /\ jpc[j] = "mark"
  /\ pending' = pending \cup {NameOf(j)} /\ kedits' = kedits + 1
  /\ jpc' = [jpc EXCEPT ![j] = IF PhotoLock /\ ~LockAfterDb THEN "lock" ELSE "pend"]
  /\ UNCHANGED <<tags, file, remembered, next, psnap, esnap, want, snap, holder, rescans, rpc, rsnap, ended>>

Lock(j) ==
  /\ jpc[j] = "lock" /\ holder = 0
  /\ holder' = j
  /\ jpc' = [jpc EXCEPT ![j] = IF LockAfterDb THEN "read" ELSE "pend"]
  /\ UNCHANGED <<tags, file, remembered, next, pending, kedits, psnap, esnap, want, snap, rescans, rpc, rsnap, ended>>

Pend(j) ==
  /\ jpc[j] = "pend"
  /\ psnap' = [psnap EXCEPT ![j] = pending] /\ esnap' = [esnap EXCEPT ![j] = kedits]
  /\ IF pending = {}
       THEN jpc' = [jpc EXCEPT ![j] = "done"] /\ Release(j)
       ELSE jpc' = [jpc EXCEPT ![j] = "db"] /\ UNCHANGED holder
  /\ UNCHANGED <<tags, file, remembered, next, pending, kedits, want, snap, rescans, rpc, rsnap, ended>>

ReadDb(j) ==
  /\ jpc[j] = "db"
  /\ want' = [want EXCEPT ![j] = tags \cap psnap[j]]
  /\ jpc' = [jpc EXCEPT ![j] = IF PhotoLock /\ LockAfterDb /\ holder # j THEN "lock" ELSE "read"]
  /\ UNCHANGED <<tags, file, remembered, next, pending, kedits, psnap, esnap, snap, holder, rescans, rpc, rsnap, ended>>

ReadFile(j) ==
  /\ jpc[j] = "read"
  /\ snap' = [snap EXCEPT ![j] = file]
  /\ jpc' = [jpc EXCEPT ![j] = "write"]
  /\ UNCHANGED <<tags, file, remembered, next, pending, kedits, psnap, esnap, want, holder, rescans, rpc, rsnap, ended>>

WriteFile(j) ==
  /\ jpc[j] = "write"
  /\ file' = (snap[j] \ psnap[j]) \cup want[j]
  /\ jpc' = [jpc EXCEPT ![j] = "remember"]
  /\ UNCHANGED <<tags, remembered, next, pending, kedits, psnap, esnap, want, snap, holder, rescans, rpc, rsnap, ended>>

Remember(j) ==
  /\ jpc[j] = "remember"
  /\ remembered' = IF WrittenOnly THEN (remembered \ psnap[j]) \cup (file \cap psnap[j]) ELSE file
  /\ jpc' = [jpc EXCEPT ![j] = "record"]
  /\ UNCHANGED <<tags, file, next, pending, kedits, psnap, esnap, want, snap, holder, rescans, rpc, rsnap, ended>>

Record(j) ==
  /\ jpc[j] = "record"
  /\ IF kedits = esnap[j]
       THEN /\ pending' = {} /\ jpc' = [jpc EXCEPT ![j] = "done"] /\ Release(j)
       ELSE /\ jpc' = [jpc EXCEPT ![j] = "pend"] /\ UNCHANGED <<pending, holder>>
  /\ UNCHANGED <<tags, file, remembered, next, kedits, psnap, esnap, want, snap, rescans, rpc, rsnap, ended>>

ScanClaim ==
  /\ rpc = "idle" /\ rescans < MaxRescans
  /\ IF ~PhotoLock
       THEN rpc' = "read" /\ UNCHANGED <<holder, rescans>>
       ELSE IF holder = 0
              THEN rpc' = "read" /\ holder' = Scan /\ UNCHANGED rescans
              ELSE rescans' = rescans + 1 /\ UNCHANGED <<rpc, holder>>
  /\ UNCHANGED <<tags, file, remembered, next, jpc, pending, kedits, psnap, esnap, want, snap, rsnap, ended>>

ScanRead ==
  /\ rpc = "read"
  /\ rsnap' = file /\ rpc' = "apply"
  /\ UNCHANGED <<tags, file, remembered, next, jpc, pending, kedits, psnap, esnap, want, snap, holder, rescans, ended>>

LeaseEnd ==
  /\ ShortLease /\ ~ended /\ rpc = "apply" /\ holder = Scan
  /\ holder' = 0 /\ ended' = TRUE
  /\ UNCHANGED <<tags, file, remembered, next, jpc, pending, kedits, psnap, esnap, want, snap, rescans, rpc, rsnap>>

ScanApply ==
  /\ rpc = "apply"
  /\ IF ~PhotoLock \/ holder = Scan \/ ~RenewBeforeApply
       THEN /\ tags' = tags \cup (rsnap \ remembered)
            /\ remembered' = rsnap
       ELSE UNCHANGED <<tags, remembered>>
  /\ holder' = IF holder = Scan THEN 0 ELSE holder
  /\ rescans' = rescans + 1 /\ rpc' = "idle"
  /\ UNCHANGED <<file, next, jpc, pending, kedits, psnap, esnap, want, snap, rsnap, ended>>

Next ==
  \/ UserEdit \/ ScanClaim \/ ScanRead \/ LeaseEnd \/ ScanApply
  \/ \E j \in Jobs : Mark(j) \/ Lock(j) \/ Pend(j) \/ ReadDb(j) \/ ReadFile(j)
                     \/ WriteFile(j) \/ Remember(j) \/ Record(j)

Spec == Init /\ [][Next]_vars

UserLeft ==
  {n \in Names : \E j \in Jobs : NameOf(j) = n /\ Edits[j][1] = "add" /\
                   \A k \in Jobs : k > j => NameOf(k) # n}

Quiet == next > Len(Edits) /\ rpc = "idle" /\ \A j \in Jobs : jpc[j] = "done"

FileFollowsTags == Quiet => file \cap Names = tags \cap Names
TagsAsUserLeft == Quiet => tags \cap Names = UserLeft

\* A keyword another app wrote is a tag already, or the next rescan still
\* sees it as new.
ExternalNotHidden == ("e" \in file /\ "e" \notin tags) => "e" \notin remembered
====
