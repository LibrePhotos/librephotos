---------------------------- MODULE ChunkedUpload ----------------------------
(***************************************************************************)
(* The bytes of one photo through the mobile transport: parts of at most   *)
(* Chunk bytes through a reverse proxy that refuses requests over Limit,   *)
(* with the app killed at any await, answers lost, uploads expiring on the *)
(* server and the file edited on the phone.                                *)
(*                                                                         *)
(* processItem (sync/upload/worker.ts) reads the stored resume point       *)
(* (uploadResumeOf), and uploadFile (sync/upload/expo-transport.ts):       *)
(*   Begin    starts an attempt from the stored upload id and offset,      *)
(*            hashing the bytes before it.                                 *)
(*   Send     POST /api/upload/ with one part. A 413 from the proxy        *)
(*            refuses the upload (refuseUpload: failed, no more attempts); *)
(*            a 404/410 starts a new upload; "Offsets do not match"        *)
(*            continues from the server's offset; a lost answer fails the  *)
(*            attempt (markFailed).                                        *)
(*   Save     setUploadProgress stores the upload id and offset.           *)
(*   Finish   the file must be unchanged since Begin, then                 *)
(*            /api/upload/complete/ checks the md5 of what the server      *)
(*            holds; a 4xx answer forgets the resume point                 *)
(*            (forgetUploadProgress).                                      *)
(*                                                                         *)
(* GiveUpOnRefusal, AdoptServerOffset, ForgetOnRejected and CheckUnchanged *)
(* are TRUE in the code. Chunk = Size with GiveUpOnRefusal FALSE is the    *)
(* transport before this fix: the whole file as one part, a 413 retried    *)
(* like any other failure.                                                 *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Size, Chunk, Limit, MaxKills, MaxLosses, MaxChanges, MaxExpiries, MaxAttempts,
          GiveUpOnRefusal, AdoptServerOffset, ForgetOnRejected, CheckUnchanged

MaxIds == 1 + MaxKills + MaxLosses + MaxChanges + MaxExpiries + MaxAttempts
Ids == 1..MaxIds
Versions == 0..MaxChanges

VARIABLES ver, sid, off, vers, exp, rid, roff, pc, cid, coff, cv, sent,
          attempts, refusals, kills, losses, changes, expiries, photo

vars == <<ver, sid, off, vers, exp, rid, roff, pc, cid, coff, cv, sent,
          attempts, refusals, kills, losses, changes, expiries, photo>>

TypeOK ==
  /\ ver \in Versions
  /\ sid \in 0..MaxIds
  /\ off \in [Ids -> 0..Size]
  /\ vers \in [Ids -> SUBSET Versions]
  /\ exp \in [Ids -> BOOLEAN]
  /\ rid \in 0..MaxIds /\ roff \in 0..Size
  /\ pc \in {"idle", "send", "save", "done", "failed"}
  /\ cid \in 0..MaxIds /\ coff \in 0..Size
  /\ cv \in Versions /\ sent \subseteq Versions
  /\ attempts \in 0..MaxAttempts
  /\ refusals \in Nat
  /\ photo \in {"none", "ok", "mixed"}

Init ==
  /\ ver = 0 /\ sid = 0
  /\ off = [i \in Ids |-> 0] /\ vers = [i \in Ids |-> {}] /\ exp = [i \in Ids |-> FALSE]
  /\ rid = 0 /\ roff = 0
  /\ pc = "idle" /\ cid = 0 /\ coff = 0 /\ cv = 0 /\ sent = {}
  /\ attempts = 0 /\ refusals = 0
  /\ kills = 0 /\ losses = 0 /\ changes = 0 /\ expiries = 0
  /\ photo = "none"

Min(a, b) == IF a < b THEN a ELSE b

Fail ==
  /\ attempts' = attempts + 1
  /\ pc' = IF attempts + 1 >= MaxAttempts THEN "failed" ELSE "idle"

Begin ==
  /\ pc = "idle"
  /\ pc' = "send"
  /\ cid' = rid
  /\ coff' = IF rid = 0 THEN 0 ELSE roff
  /\ cv' = ver
  /\ sent' = {}
  /\ UNCHANGED <<ver, sid, off, vers, exp, rid, roff, attempts, refusals, kills, losses, changes, expiries, photo>>

Refused ==
  /\ refusals' = refusals + 1
  /\ IF GiveUpOnRefusal
       THEN /\ pc' = "failed" /\ attempts' = MaxAttempts
            /\ rid' = 0 /\ roff' = 0
       ELSE /\ Fail /\ UNCHANGED <<rid, roff>>
  /\ UNCHANGED <<ver, sid, off, vers, exp, cid, coff, cv, sent, kills, losses, changes, expiries, photo>>

Restart ==
  /\ cid' = 0 /\ coff' = 0
  /\ UNCHANGED <<ver, sid, off, vers, exp, rid, roff, pc, cv, sent, attempts, refusals, kills, losses, changes, expiries, photo>>

Mismatch ==
  /\ IF AdoptServerOffset
       THEN /\ coff' = off[cid] /\ UNCHANGED <<pc, attempts>>
       ELSE /\ Fail /\ UNCHANGED coff
  /\ UNCHANGED <<ver, sid, off, vers, exp, rid, roff, cid, cv, sent, refusals, kills, losses, changes, expiries, photo>>

Apply(len) ==
  LET id == IF cid = 0 THEN sid + 1 ELSE cid
  IN /\ id <= MaxIds
     /\ sid' = IF cid = 0 THEN id ELSE sid
     /\ off' = [off EXCEPT ![id] = coff + len]
     /\ vers' = [vers EXCEPT ![id] = (IF cid = 0 THEN {} ELSE vers[id]) \cup {ver}]
     /\ sent' = sent \cup {ver}
     /\ \/ /\ cid' = id /\ coff' = coff + len /\ pc' = "save"
           /\ UNCHANGED <<attempts, losses>>
        \/ /\ losses < MaxLosses /\ losses' = losses + 1
           /\ Fail /\ UNCHANGED <<cid, coff>>
     /\ UNCHANGED <<ver, exp, rid, roff, cv, refusals, kills, changes, expiries, photo>>

Send ==
  /\ pc = "send" /\ coff < Size
  /\ LET len == Min(Chunk, Size - coff)
     IN CASE len > Limit -> Refused
          [] cid # 0 /\ exp[cid] -> Restart
          [] cid # 0 /\ off[cid] # coff -> Mismatch
          [] OTHER -> Apply(len)

Save ==
  /\ pc = "save"
  /\ rid' = cid /\ roff' = coff /\ pc' = "send"
  /\ UNCHANGED <<ver, sid, off, vers, exp, cid, coff, cv, sent, attempts, refusals, kills, losses, changes, expiries, photo>>

Accepted == ~exp[cid] /\ off[cid] = Size /\ vers[cid] = {cv} \cup sent

Finish ==
  /\ pc = "send" /\ coff = Size
  /\ IF CheckUnchanged /\ ver # cv
       THEN /\ Fail /\ UNCHANGED <<rid, roff, photo>>
       ELSE IF Accepted
              THEN /\ pc' = "done" /\ rid' = 0 /\ roff' = 0
                   /\ photo' = IF vers[cid] = {cv} THEN "ok" ELSE "mixed"
                   /\ UNCHANGED attempts
              ELSE /\ Fail /\ UNCHANGED photo
                   /\ IF ForgetOnRejected THEN rid' = 0 /\ roff' = 0 ELSE UNCHANGED <<rid, roff>>
  /\ UNCHANGED <<ver, sid, off, vers, exp, cid, coff, cv, sent, refusals, kills, losses, changes, expiries>>

Kill ==
  /\ pc \in {"send", "save"} /\ kills < MaxKills
  /\ kills' = kills + 1 /\ pc' = "idle"
  /\ UNCHANGED <<ver, sid, off, vers, exp, rid, roff, cid, coff, cv, sent, attempts, refusals, losses, changes, expiries, photo>>

Change ==
  /\ pc \notin {"done", "failed"} /\ changes < MaxChanges
  /\ changes' = changes + 1 /\ ver' = ver + 1
  /\ UNCHANGED <<sid, off, vers, exp, rid, roff, pc, cid, coff, cv, sent, attempts, refusals, kills, losses, expiries, photo>>

Expire ==
  /\ expiries < MaxExpiries
  /\ \E i \in 1..sid :
       /\ ~exp[i]
       /\ exp' = [exp EXCEPT ![i] = TRUE]
  /\ expiries' = expiries + 1
  /\ UNCHANGED <<ver, sid, off, vers, rid, roff, pc, cid, coff, cv, sent, attempts, refusals, kills, losses, changes, photo>>

Next == Begin \/ Send \/ Save \/ Finish \/ Kill \/ Change \/ Expire

Spec == Init /\ [][Next]_vars
        /\ WF_vars(Begin) /\ WF_vars(Send) /\ WF_vars(Save) /\ WF_vars(Finish)

\* A server photo is made of one version of the file.
NoMixedPhoto == photo # "mixed"

\* A part the proxy refused is not sent again by itself.
RefusedOnce == refusals <= 1

\* The photo reaches the server.
Uploaded == <>(pc = "done")
===============================================================================
