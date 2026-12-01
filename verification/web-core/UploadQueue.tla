------------------------------ MODULE UploadQueue ------------------------------
(***************************************************************************)
(* The web upload queue (apps/frontend/src/components/upload/              *)
(* useUploadQueue.ts with the reducer uploadQueueState.ts:reduceQueue).    *)
(*                                                                         *)
(* One worker (drain -> next -> processOne) takes the oldest pending file: *)
(* hashing (calculateMD5, which asks isCancelled between slices), then     *)
(* uploadExists, then the chunks one by one (uploadFile, throwIfCancelled  *)
(* before each), then completeUpload (into the album; an album refusal     *)
(* completes again into the library alone). Each await is a step; what    *)
(* runs between two awaits is one step, since a click is a macrotask and   *)
(* cannot cut into microtasks. The user can add files, retry a failed or   *)
(* cancelled file and cancel at any time. A chunk request can fail, the    *)
(* completion's answer can be lost after the server made the photo, and an *)
(* album can be locked meanwhile.                                          *)
(*                                                                         *)
(* CheckExists: FALSE is a mutation -- the retry skips uploadExists.       *)
(* CheckCancelBeforeLibraryComplete: the code since 1.8.0 -- completeUpload *)
(* checks isCancelled before the second completion.                        *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Items, AlbumItems, Chunks, MaxRetries, MaxFaults,
          CheckExists, CheckCancelBeforeLibraryComplete

None == "none"

VARIABLES status, run, wpc, cur, sent, photo, retries, faults,
          reuploaded, requestAfterCancel

vars == <<status, run, wpc, cur, sent, photo, retries, faults,
          reuploaded, requestAfterCancel>>

Statuses == {"absent", "pending", "hashing", "uploading", "done", "duplicate", "error", "cancelled"}
Terminal == {"done", "duplicate", "error", "cancelled"}

TypeOK ==
  /\ status \in [Items -> Statuses]
  /\ run \in {"idle", "uploading", "cancelling"}
  /\ wpc \in {"off", "hash", "exists", "chunk", "complete", "complete2", "filing"}
  /\ cur \in Items \cup {None}
  /\ sent \in 0..Chunks
  /\ photo \in [Items -> BOOLEAN]
  /\ retries \in 0..MaxRetries
  /\ faults \in 0..MaxFaults
  /\ reuploaded \in BOOLEAN
  /\ requestAfterCancel \in BOOLEAN

Init ==
  /\ status = [i \in Items |-> "absent"]
  /\ run = "idle"
  /\ wpc = "off"
  /\ cur = None
  /\ sent = 0
  /\ photo = [i \in Items |-> FALSE]
  /\ retries = 0
  /\ faults = 0
  /\ reuploaded = FALSE
  /\ requestAfterCancel = FALSE

Pending(st) == {i \in Items : st[i] = "pending"}

(* next(): nextPending, processOne's dispatch "hashing" and the call of    *)
(* calculateMD5 -- or, with nothing pending, on to fileExisting.           *)
(* st and rn are the state after the step that ended the last file.        *)
PickNext(st, rn) ==
  IF Pending(st) = {}
  THEN /\ status' = st /\ run' = rn /\ wpc' = "filing" /\ cur' = None /\ sent' = 0
  ELSE \E i \in Pending(st) :
         /\ status' = [st EXCEPT ![i] = "hashing"]
         /\ run' = rn /\ wpc' = "hash" /\ cur' = i /\ sent' = 0

(* processOne returns, dispatch "fileEnded" (cancelling -> uploading), next(). *)
EndFile(result) ==
  LET st == [status EXCEPT ![cur] = result]
      rn == IF run = "cancelling" THEN "uploading" ELSE run
  IN PickNext(st, rn)

(* processOne's catch: "stopped", cancelled while the run is cancelling. *)
StopFile == EndFile(IF run = "cancelling" THEN "cancelled" ELSE "error")

(* drain(): idle with a file pending -> runStarted, next(). *)
Drain(st) ==
  IF run = "idle" /\ Pending(st) # {}
  THEN PickNext(st, "uploading")
  ELSE /\ status' = st /\ UNCHANGED <<run, wpc, cur, sent>>

(* uploadFile: throwIfCancelled, then uploadMutation.mutateAsync. *)
SendChunk ==
  IF run = "cancelling" THEN StopFile
  ELSE /\ wpc' = "chunk" /\ sent' = sent + 1
       /\ UNCHANGED <<status, run, cur>>

Unchanged == UNCHANGED <<photo, retries, faults, reuploaded, requestAfterCancel>>

(* calculateMD5 resolves (or rejects with UploadCancelledError between slices), *)
(* then uploadExists is sent.                                                  *)
CalculateMD5_done ==
  /\ wpc = "hash"
  /\ IF run = "cancelling" THEN StopFile
     ELSE /\ wpc' = "exists" /\ UNCHANGED <<status, run, cur, sent>>
  /\ Unchanged

(* uploadExists answers: known -> "finished" duplicate; else "uploading"   *)
(* and the first chunk.                                                    *)
UploadExists_answer ==
  /\ wpc = "exists"
  /\ IF CheckExists /\ photo[cur]
     THEN /\ EndFile("duplicate") /\ UNCHANGED reuploaded
     ELSE /\ reuploaded' = (reuploaded \/ (photo[cur] /\ run # "cancelling"))
          /\ IF run = "cancelling"
             THEN EndFile("cancelled")
             ELSE /\ status' = [status EXCEPT ![cur] = "uploading"]
                  /\ wpc' = "chunk" /\ sent' = 1 /\ UNCHANGED <<run, cur>>
  /\ UNCHANGED <<photo, retries, faults, requestAfterCancel>>

(* A chunk answers: the next chunk, or (after the last) throwIfCancelled   *)
(* and completeUpload's first request (useUploadQueue.ts:168-169).         *)
UploadChunk_answer ==
  /\ wpc = "chunk"
  /\ IF sent < Chunks
     THEN SendChunk
     ELSE IF run = "cancelling" THEN StopFile
     ELSE /\ wpc' = IF cur \in AlbumItems THEN "complete" ELSE "complete2"
          /\ UNCHANGED <<status, run, cur, sent>>
  /\ Unchanged

(* A chunk request fails (5xx, timeout). *)
UploadChunk_fails ==
  /\ wpc = "chunk" /\ faults < MaxFaults
  /\ faults' = faults + 1
  /\ StopFile
  /\ UNCHANGED <<photo, retries, reuploaded, requestAfterCancel>>

(* /upload/complete/ with album_id: the album refuses (locked or deleted) *)
(* and completeUpload sends the same completion without the album at once *)
(* (useUploadQueue.ts:183-191), with no cancel check in between.          *)
CompleteUpload_albumRefused ==
  /\ wpc = "complete"
  /\ IF CheckCancelBeforeLibraryComplete /\ run = "cancelling"
     THEN /\ StopFile /\ UNCHANGED requestAfterCancel
     ELSE /\ wpc' = "complete2"
          /\ requestAfterCancel' = (requestAfterCancel \/ run = "cancelling")
          /\ UNCHANGED <<status, run, cur, sent>>
  /\ UNCHANGED <<photo, retries, faults, reuploaded>>

(* The completion is taken: the photo exists; the answer arrives ("finished" done). *)
CompleteUpload_done ==
  /\ wpc \in {"complete", "complete2"}
  /\ photo' = [photo EXCEPT ![cur] = TRUE]
  /\ EndFile("done")
  /\ UNCHANGED <<retries, faults, reuploaded, requestAfterCancel>>

(* The server made the photo but the answer is lost (proxy timeout). *)
CompleteUpload_answerLost ==
  /\ wpc \in {"complete", "complete2"} /\ faults < MaxFaults
  /\ faults' = faults + 1
  /\ photo' = [photo EXCEPT ![cur] = TRUE]
  /\ StopFile
  /\ UNCHANGED <<retries, reuploaded, requestAfterCancel>>

(* fileExisting resolves, then the finally: "runEnded", void drain(). *)
FileExisting_done ==
  /\ wpc = "filing"
  /\ IF Pending(status) = {}
     THEN /\ run' = "idle" /\ wpc' = "off" /\ UNCHANGED <<status, cur, sent>>
     ELSE PickNext(status, "uploading")
  /\ Unchanged

(* useUploadQueue.ts:260-266 start: "added", void drain(). *)
Start(i) ==
  /\ status[i] = "absent"
  /\ Drain([status EXCEPT ![i] = "pending"])
  /\ Unchanged

(* useUploadQueue.ts:268-271 retry: "retried" (error or cancelled only), void drain(). *)
Retry(i) ==
  /\ status[i] \in {"error", "cancelled"} /\ retries < MaxRetries
  /\ retries' = retries + 1
  /\ Drain([status EXCEPT ![i] = "pending"])
  /\ UNCHANGED <<photo, faults, reuploaded, requestAfterCancel>>

(* useUploadQueue.ts:273 cancel: uploading -> cancelling, pending -> cancelled. *)
Cancel ==
  /\ run = "uploading"
  /\ run' = "cancelling"
  /\ status' = [i \in Items |-> IF status[i] = "pending" THEN "cancelled" ELSE status[i]]
  /\ UNCHANGED <<wpc, cur, sent>>
  /\ Unchanged

Worker ==
  \/ CalculateMD5_done \/ UploadExists_answer \/ UploadChunk_answer
  \/ CompleteUpload_albumRefused \/ CompleteUpload_done \/ FileExisting_done

Next ==
  \/ Worker \/ UploadChunk_fails \/ CompleteUpload_answerLost \/ Cancel
  \/ \E i \in Items : Start(i) \/ Retry(i)

Spec == Init /\ [][Next]_vars /\ WF_vars(Worker)

(* The card's run and the worker agree. *)
RunMatchesWorker == (run = "idle") <=> (wpc = "off")

(* No queued file is left waiting with no worker to take it. *)
NoStuckPending == wpc = "off" => Pending(status) = {}

(* No file is hashing or uploading without the worker on it. *)
InFlightIsCurrent == \A i \in Items : status[i] \in {"hashing", "uploading"} => (cur = i /\ wpc \notin {"off", "filing"})

(* A retry never sends the bytes of a file the server already made a photo of. *)
NeverUploadedTwice == ~reuploaded

(* After Cancel, no new request is started for the file in flight. *)
CancelStopsRequests == ~requestAfterCancel

(* The queue drains: the worker stops for good. *)
EventuallyIdle == <>[](wpc = "off")
=============================================================================
