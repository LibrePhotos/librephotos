---------------------------- MODULE BackupPause ----------------------------
(* Pause uploads (server_set_paused -> server://status -> readPaused -> setUploadsPaused,
   apps/desktop/src/server/backup.ts) against runUpload sending one file in Chunks
   chunks and then completeUpload.
   Abort: setUploadsPaused(true) aborts the AbortController of every running job; the
   request in flight is cancelled (http_fetch_abort) and the job ends, the row back to
   pending with the offset the app last recorded (setUploadProgress).
   CheckEachRequest: every request of the job goes through stoppable(), which refuses
   once the job's controller is aborted (signal.throwIfAborted()).
   Promise (docs user-guide/desktop/server.md): "Pause uploads stops uploading": once the
   app has seen the pause, the server takes no further chunk and no completeUpload.  *)
EXTENDS Naturals

CONSTANTS Chunks, Abort, CheckEachRequest

VARIABLES paused, seen, phase, sent, inflight, stopped, sentPaused

vars == <<paused, seen, phase, sent, inflight, stopped, sentPaused>>

Init ==
  /\ paused = FALSE /\ seen = FALSE
  /\ phase = "idle" /\ sent = 0 /\ inflight = FALSE /\ stopped = FALSE /\ sentPaused = 0

Toggle == paused' = ~paused /\ UNCHANGED <<seen, phase, sent, inflight, stopped, sentPaused>>

\* readPaused() on the server://status event -> setUploadsPaused.
Observe ==
  /\ seen # paused
  /\ seen' = paused
  /\ IF Abort /\ paused /\ phase = "chunks"
       THEN IF inflight
              THEN phase' = "idle" /\ inflight' = FALSE /\ stopped' = FALSE
              ELSE stopped' = TRUE /\ UNCHANGED <<phase, inflight>>
       ELSE UNCHANGED <<phase, inflight, stopped>>
  /\ UNCHANGED <<paused, sent, sentPaused>>

\* uploadLoop checks `paused` before claimNextUpload; a resumed job starts from the saved offset.
Claim ==
  /\ phase = "idle" /\ ~seen /\ sent < Chunks
  /\ phase' = "chunks" /\ stopped' = FALSE
  /\ UNCHANGED <<paused, seen, sent, inflight, sentPaused>>

\* stoppable() refuses the next request of an aborted job; the job ends.
Refuse ==
  /\ CheckEachRequest /\ phase = "chunks" /\ stopped /\ ~inflight
  /\ phase' = "idle" /\ stopped' = FALSE
  /\ UNCHANGED <<paused, seen, sent, inflight, sentPaused>>

Ready == ~inflight /\ (CheckEachRequest => ~stopped)

\* One uploadChunk request leaves.
Send ==
  /\ phase = "chunks" /\ sent < Chunks /\ Ready
  /\ inflight' = TRUE
  /\ UNCHANGED <<paused, seen, phase, sent, stopped, sentPaused>>

\* The server takes the chunk; setUploadProgress saves the offset.
Taken ==
  /\ phase = "chunks" /\ inflight
  /\ inflight' = FALSE
  /\ sent' = sent + 1
  /\ sentPaused' = IF seen THEN sentPaused + 1 ELSE sentPaused
  /\ UNCHANGED <<paused, seen, phase, stopped>>

Complete ==
  /\ phase = "chunks" /\ sent = Chunks /\ Ready
  /\ phase' = "done"
  /\ sentPaused' = IF seen THEN sentPaused + 1 ELSE sentPaused
  /\ UNCHANGED <<paused, seen, sent, inflight, stopped>>

Next == Toggle \/ Observe \/ Claim \/ Refuse \/ Send \/ Taken \/ Complete

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ paused \in BOOLEAN /\ seen \in BOOLEAN /\ inflight \in BOOLEAN /\ stopped \in BOOLEAN
  /\ sent \in 0..Chunks /\ phase \in {"idle", "chunks", "done"}

NoChunkAfterPauseSeen == sentPaused = 0
=============================================================================
