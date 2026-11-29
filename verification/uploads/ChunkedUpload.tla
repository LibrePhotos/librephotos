---- MODULE ChunkedUpload ----
\* One staged upload taking N chunks (chunked_upload/views.py
\* ChunkedUploadView.write_next_chunk, models.py claim_chunk / give_back_chunk
\* / claim_completion / reopen). Requests for any chunk may arrive at any time,
\* again and in parallel (client retries after a timeout, parallel senders);
\* a write may fail and a web process may be killed mid-request.
EXTENDS Naturals, FiniteSets

CONSTANTS N, MaxFaults, WriteFirst, ClaimInTxn

Chunks == 1..N

VARIABLES req, offset, written, status, faults, completed, holder

vars == <<req, offset, written, status, faults, completed, holder>>

NoHolder == 0

Init ==
  /\ req = [k \in Chunks |-> "idle"]
  /\ offset = 1
  /\ written = {1}
  /\ status = "uploading"
  /\ faults = 0
  /\ completed = FALSE
  /\ holder = NoHolder

\* a request for chunk k (bytes k-1..k) arrives: get_chunked_upload, check_chunk
\* read the row (offset must equal start); write_next_chunk then claims with
\* claim_chunk (conditional UPDATE offset k-1 -> k) and writes after it.
\* WriteFirst: the proposed fix, write the bytes, then claim.
Send(k) ==
  /\ req[k] = "idle" /\ k > 1
  /\ WriteFirst => (status = "uploading" /\ offset = k - 1)
  /\ req' = [req EXCEPT ![k] = IF WriteFirst THEN "write" ELSE "claim"]
  /\ UNCHANGED <<offset, written, status, faults, completed, holder>>

\* ClaimInTxn (the code since the fix): write_next_chunk runs claim_chunk and
\* write_chunk in one transaction.atomic(). The conditional UPDATE locks the
\* row (PostgreSQL) or the database (SQLite IMMEDIATE) until the commit, so
\* other claims and claim_completion wait; the new offset is seen only once
\* the bytes are written, and a failed or killed write rolls it back.
Claim(k) ==
  /\ req[k] = "claim"
  /\ holder = NoHolder
  /\ IF status = "uploading" /\ offset = k - 1
       THEN /\ offset' = IF ClaimInTxn THEN offset ELSE k
            /\ req' = [req EXCEPT ![k] = IF WriteFirst THEN "idle" ELSE "write"]
            /\ holder' = IF ClaimInTxn THEN k ELSE holder
       ELSE /\ req' = [req EXCEPT ![k] = "idle"]
            /\ UNCHANGED <<offset, holder>>
  /\ UNCHANGED <<written, status, faults, completed>>

\* write_chunk: open(path, "r+b"), seek(start), write
Write(k) ==
  /\ req[k] = "write"
  /\ written' = written \cup {k}
  /\ req' = [req EXCEPT ![k] = IF WriteFirst THEN "claim" ELSE "idle"]
  /\ offset' = IF holder = k THEN k ELSE offset
  /\ holder' = IF holder = k THEN NoHolder ELSE holder
  /\ UNCHANGED <<status, faults, completed>>

\* write_chunk raises: give_back_chunk, conditional on offset still = end
WriteFail(k) ==
  /\ req[k] = "write" /\ faults < MaxFaults
  /\ faults' = faults + 1
  /\ offset' = IF ~WriteFirst /\ ~ClaimInTxn /\ status = "uploading" /\ offset = k
                 THEN k - 1 ELSE offset
  /\ req' = [req EXCEPT ![k] = "idle"]
  /\ holder' = IF holder = k THEN NoHolder ELSE holder
  /\ UNCHANGED <<written, status, completed>>

\* the web process dies mid-request: no except block, nothing gives back
Kill(k) ==
  /\ req[k] \in {"claim", "write"} /\ faults < MaxFaults
  /\ faults' = faults + 1
  /\ req' = [req EXCEPT ![k] = "idle"]
  /\ holder' = IF holder = k THEN NoHolder ELSE holder
  /\ UNCHANGED <<offset, written, status, completed>>

\* ChunkedUploadCompleteView: claim_completion, md5_check, reopen on mismatch
Complete ==
  /\ status = "uploading" /\ ~completed
  /\ holder = NoHolder
  /\ IF written = Chunks
       THEN /\ completed' = TRUE
            /\ status' = "complete"
       ELSE UNCHANGED <<completed, status>>
  /\ UNCHANGED <<req, offset, written, faults, holder>>

Next == \/ \E k \in Chunks : Send(k) \/ Claim(k) \/ Write(k) \/ WriteFail(k) \/ Kill(k)
        \/ Complete

Spec == Init /\ [][Next]_vars

Idle == \A k \in Chunks : req[k] = "idle"

TypeOK ==
  /\ offset \in 0..N
  /\ written \subseteq Chunks
  /\ req \in [Chunks -> {"idle", "claim", "write"}]
  /\ holder \in Chunks \cup {NoHolder}

\* every byte below the offset the server answers is on disk, once no
\* request is writing: a client that follows the answered offset can finish
OffsetCoversBytes == Idle => \A k \in 1..offset : k \in written
====
