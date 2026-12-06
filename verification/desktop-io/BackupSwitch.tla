---------------------------- MODULE BackupSwitch ----------------------------
(* Desktop backup (apps/desktop/src/server/backup.ts runCheck, runUpload) against an
   account switch (indexer.ts setLibraryAccount -> local-db switchFolderAccount).
   One local file X. Server a already has X, server b does not. Workers checkers and
   uploaders run at once (the code runs 4 and 2).
   Guard picks how an answer is written back (local-db upload-queue.ts rowOf):
     "none"  : by asset id only (the code before);
     "state" : only while the row is still in the state it was claimed in;
     "full"  : the claimed row (state and enqueued_at) and the account that asked is
               still signed in; with the account gone the row goes back to pending.
   Promise: X's queue row says "on the server" (skipped / done) only if the server
   of the current library account has it.                                     *)
EXTENDS Naturals

CONSTANTS Accounts, A, B, Guard, MaxSwitch, Checks, Workers

None == "none"
States == {"pending", "checking", "absent", "uploading", "done", "skipped"}

VARIABLES account, lib, row, chk, up, uploaded, switches

vars == <<account, lib, row, chk, up, uploaded, switches>>

Has(acc) == acc = A \/ acc \in uploaded

Idle == [busy |-> FALSE, acct |-> None, gen |-> 0, st |-> None]

Slots == 1..Workers

Init ==
  /\ account = A
  /\ lib = A
  /\ row = [present |-> TRUE, state |-> "pending", gen |-> 0]
  /\ chk = [i \in Slots |-> Idle]
  /\ up = [i \in Slots |-> Idle]
  /\ uploaded = {}
  /\ switches = 0

\* claimExistenceChecks then uploadExists in flight (runCheck).
ClaimCheck(i) ==
  /\ Checks /\ account # None /\ ~chk[i].busy
  /\ row.present /\ row.state = "pending"
  /\ row' = [row EXCEPT !.state = "checking"]
  /\ chk' = [chk EXCEPT ![i] = [busy |-> TRUE, acct |-> account, gen |-> row.gen, st |-> "checking"]]
  /\ UNCHANGED <<account, lib, up, uploaded, switches>>

SameRow(job) ==
  /\ row.present
  /\ (Guard \in {"state", "full"} => row.state = job.st)
  /\ (Guard = "full" => row.gen = job.gen)

Applies(job) == SameRow(job) /\ (Guard = "full" => account = job.acct)

Released(job) == IF Guard = "full" /\ SameRow(job) /\ account # job.acct
                   THEN [row EXCEPT !.state = "pending"] ELSE row

\* The answer arrives: markSkipped or markAbsent (markAbsent also only from 'checking').
AnswerCheck(i) ==
  /\ chk[i].busy
  /\ row' = IF Has(chk[i].acct)
              THEN IF Applies(chk[i]) THEN [row EXCEPT !.state = "skipped"] ELSE Released(chk[i])
              ELSE IF Applies(chk[i]) /\ row.state = "checking" THEN [row EXCEPT !.state = "absent"] ELSE Released(chk[i])
  /\ chk' = [chk EXCEPT ![i] = Idle]
  /\ UNCHANGED <<account, lib, up, uploaded, switches>>

\* claimNextUpload then upload(): uploadExists, chunks, completeUpload.
ClaimUpload(i) ==
  /\ account # None /\ ~up[i].busy
  /\ row.present /\ row.state \in {"pending", "absent"}
  /\ row' = [row EXCEPT !.state = "uploading"]
  /\ up' = [up EXCEPT ![i] = [busy |-> TRUE, acct |-> account, gen |-> row.gen, st |-> "uploading"]]
  /\ UNCHANGED <<account, lib, chk, uploaded, switches>>

\* completeUpload answers for the account whose token sent it, then markDone.
FinishUpload(i) ==
  /\ up[i].busy
  /\ uploaded' = uploaded \cup {up[i].acct}
  /\ row' = IF Applies(up[i]) THEN [row EXCEPT !.state = "done"] ELSE Released(up[i])
  /\ up' = [up EXCEPT ![i] = Idle]
  /\ UNCHANGED <<account, lib, chk, switches>>

\* With "full" the switch aborts the old account's upload (stopJobsOfOtherAccounts) before it completes.
AbortUpload(i) ==
  /\ Guard = "full" /\ up[i].busy /\ account # up[i].acct
  /\ row' = Released(up[i])
  /\ up' = [up EXCEPT ![i] = Idle]
  /\ UNCHANGED <<account, lib, chk, uploaded, switches>>

\* signOut: forget() then setLibraryAccount(null), lib unchanged.
SignOut ==
  /\ account # None
  /\ account' = None
  /\ UNCHANGED <<lib, row, chk, up, uploaded, switches>>

\* signIn -> setLibraryAccount -> switchFolderAccount: rehash + DELETE FROM upload_queue.
SignIn(acc) ==
  /\ account = None /\ switches < MaxSwitch
  /\ account' = acc
  /\ IF acc # lib
       THEN /\ lib' = acc
            /\ row' = [row EXCEPT !.present = FALSE]
            /\ switches' = switches + 1
       ELSE UNCHANGED <<lib, row, switches>>
  /\ UNCHANGED <<chk, up, uploaded>>

\* hashPass -> enqueueBackups: a new row, a new enqueued_at.
Enqueue ==
  /\ ~row.present /\ account # None
  /\ row' = [present |-> TRUE, state |-> "pending", gen |-> row.gen + 1]
  /\ UNCHANGED <<account, lib, chk, up, uploaded, switches>>

\* App killed: in-flight work is gone; startBackup -> resetInFlightUploads.
Crash ==
  /\ chk' = [i \in Slots |-> Idle] /\ up' = [i \in Slots |-> Idle]
  /\ row' = IF row.present /\ row.state \in {"checking", "uploading"} THEN [row EXCEPT !.state = "pending"] ELSE row
  /\ UNCHANGED <<account, lib, uploaded, switches>>

Next ==
  \/ \E i \in Slots : ClaimCheck(i) \/ AnswerCheck(i) \/ ClaimUpload(i) \/ FinishUpload(i) \/ AbortUpload(i)
  \/ SignOut \/ \E acc \in Accounts : SignIn(acc) \/ Enqueue \/ Crash

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ account \in Accounts \cup {None} /\ lib \in Accounts
  /\ row.state \in States /\ row.present \in BOOLEAN /\ row.gen \in 0..MaxSwitch
  /\ uploaded \subseteq Accounts

OnServerOnlyIfThere ==
  (row.present /\ row.state \in {"skipped", "done"}) => Has(lib)
=============================================================================
