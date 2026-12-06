----------------------------- MODULE BackupParts -----------------------------
(* One file through the desktop backup (runUpload, apps/desktop/src/server/backup.ts):
   parts of at most Chunk bytes through a reverse proxy that refuses requests over Limit,
   with the app quitting at any await, answers lost on the way back and uploads that
   expire on the server.
   Begin: prepare() resumes from the stored upload id and offset (the file is unchanged).
   Send: POST /api/upload/ with one part. 413: with GiveUpOnRefusal refuseUpload
   (failed, no attempts left), otherwise markFailed like any 4xx. 404/410: a new upload.
   "Offsets do not match": continue from the server's offset. A lost answer is a network
   error: the row goes back to pending without an attempt.
   Save: setUploadProgress after each acknowledged part.
   Finish: /api/upload/complete/; an answer that says the server's upload is gone or wrong
   (404, 410, md5 mismatch, already complete) forgets the stored upload (uploadIsStale,
   forgetUploadProgress), so an upload that expired after its last part starts again.
   Other: the completion is refused for a reason of the server's own (400 no scan directory,
   403, 408, 429); the server keeps the upload and so does the app.
   ForgetOn is "stale" in the code; "any" forgets on every 4xx, "none" never forgets.
   Chunk = Size with GiveUpOnRefusal FALSE and ForgetOn "none" is the code before this fix
   (CHUNK_BYTES = 8 MiB against the 1 MB default of nginx, Limit 1).  *)
EXTENDS Naturals

CONSTANTS Size, Chunk, Limit, MaxKills, MaxLosses, MaxExpiries, MaxOthers, MaxAttempts, GiveUpOnRefusal, ForgetOn

ASSUME ForgetOn \in {"none", "stale", "any"}

MaxIds == 1 + MaxKills + MaxLosses + MaxExpiries + MaxOthers + MaxAttempts
Ids == 1..MaxIds

VARIABLES sid, off, exp, rid, roff, pc, cid, coff, attempts, refusals, kills, losses, expiries, others, wasted

vars == <<sid, off, exp, rid, roff, pc, cid, coff, attempts, refusals, kills, losses, expiries, others, wasted>>

TypeOK ==
  /\ sid \in 0..MaxIds
  /\ off \in [Ids -> 0..Size]
  /\ exp \in [Ids -> BOOLEAN]
  /\ rid \in 0..MaxIds /\ roff \in 0..Size
  /\ pc \in {"idle", "send", "save", "done", "failed"}
  /\ cid \in 0..MaxIds /\ coff \in 0..Size
  /\ attempts \in 0..MaxAttempts
  /\ refusals \in Nat
  /\ others \in 0..MaxOthers /\ wasted \in BOOLEAN

Init ==
  /\ sid = 0 /\ off = [i \in Ids |-> 0] /\ exp = [i \in Ids |-> FALSE]
  /\ rid = 0 /\ roff = 0
  /\ pc = "idle" /\ cid = 0 /\ coff = 0
  /\ attempts = 0 /\ refusals = 0 /\ kills = 0 /\ losses = 0 /\ expiries = 0
  /\ others = 0 /\ wasted = FALSE

Min(a, b) == IF a < b THEN a ELSE b

Fail ==
  /\ attempts' = attempts + 1
  /\ pc' = IF attempts + 1 >= MaxAttempts THEN "failed" ELSE "idle"

Begin ==
  /\ pc = "idle"
  /\ pc' = "send" /\ cid' = rid /\ coff' = IF rid = 0 THEN 0 ELSE roff
  /\ UNCHANGED <<sid, off, exp, rid, roff, attempts, refusals, kills, losses, expiries, others, wasted>>

Refused ==
  /\ refusals' = refusals + 1
  /\ IF GiveUpOnRefusal
       THEN pc' = "failed" /\ attempts' = MaxAttempts /\ rid' = 0 /\ roff' = 0
       ELSE Fail /\ UNCHANGED <<rid, roff>>
  /\ UNCHANGED <<sid, off, exp, cid, coff, kills, losses, expiries, others, wasted>>

Restart ==
  /\ cid' = 0 /\ coff' = 0
  /\ UNCHANGED <<sid, off, exp, rid, roff, pc, attempts, refusals, kills, losses, expiries, others, wasted>>

Adopt ==
  /\ coff' = off[cid]
  /\ UNCHANGED <<sid, off, exp, rid, roff, pc, cid, attempts, refusals, kills, losses, expiries, others, wasted>>

Apply(len) ==
  LET id == IF cid = 0 THEN sid + 1 ELSE cid
  IN /\ id <= MaxIds
     /\ sid' = IF cid = 0 THEN id ELSE sid
     /\ off' = [off EXCEPT ![id] = coff + len]
     /\ \/ cid' = id /\ coff' = coff + len /\ pc' = "save" /\ UNCHANGED losses
        \/ losses < MaxLosses /\ losses' = losses + 1 /\ pc' = "idle" /\ UNCHANGED <<cid, coff>>
     /\ UNCHANGED <<exp, rid, roff, attempts, refusals, kills, expiries, others, wasted>>

Send ==
  /\ pc = "send" /\ coff < Size
  /\ LET len == Min(Chunk, Size - coff)
     IN CASE len > Limit -> Refused
          [] cid # 0 /\ exp[cid] -> Restart
          [] cid # 0 /\ off[cid] # coff -> Adopt
          [] OTHER -> Apply(len)

Save ==
  /\ pc = "save"
  /\ rid' = cid /\ roff' = coff /\ pc' = "send"
  /\ UNCHANGED <<sid, off, exp, cid, coff, attempts, refusals, kills, losses, expiries, others, wasted>>

Finish ==
  /\ pc = "send" /\ coff = Size
  /\ IF ~exp[cid] /\ off[cid] = Size
       THEN pc' = "done" /\ rid' = 0 /\ roff' = 0 /\ UNCHANGED attempts
       ELSE /\ Fail
            /\ IF ForgetOn # "none" THEN rid' = 0 /\ roff' = 0 ELSE UNCHANGED <<rid, roff>>
  /\ UNCHANGED <<sid, off, exp, cid, coff, refusals, kills, losses, expiries, others, wasted>>

Other ==
  /\ pc = "send" /\ coff = Size /\ others < MaxOthers
  /\ others' = others + 1
  /\ Fail
  /\ IF ForgetOn = "any"
       THEN /\ rid' = 0 /\ roff' = 0
            /\ wasted' = (wasted \/ (~exp[cid] /\ off[cid] = Size))
       ELSE UNCHANGED <<rid, roff, wasted>>
  /\ UNCHANGED <<sid, off, exp, cid, coff, refusals, kills, losses, expiries>>

Kill ==
  /\ pc \in {"send", "save"} /\ kills < MaxKills
  /\ kills' = kills + 1 /\ pc' = "idle"
  /\ UNCHANGED <<sid, off, exp, rid, roff, cid, coff, attempts, refusals, losses, expiries, others, wasted>>

Expire ==
  /\ expiries < MaxExpiries
  /\ \E i \in 1..sid : ~exp[i] /\ exp' = [exp EXCEPT ![i] = TRUE]
  /\ expiries' = expiries + 1
  /\ UNCHANGED <<sid, off, rid, roff, pc, cid, coff, attempts, refusals, kills, losses, others, wasted>>

Next == Begin \/ Send \/ Save \/ Finish \/ Other \/ Kill \/ Expire

Spec == Init /\ [][Next]_vars
        /\ WF_vars(Begin) /\ WF_vars(Send) /\ WF_vars(Save) /\ WF_vars(Finish)

\* A part the proxy refused is not sent again by itself.
RefusedOnce == refusals <= 1

\* A whole, valid upload on the server is not thrown away.
NoWastedUpload == ~wasted

\* The file reaches the server.
Uploaded == <>(pc = "done")
===============================================================================
