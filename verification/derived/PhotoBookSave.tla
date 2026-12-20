---------------------------- MODULE PhotoBookSave ----------------------------
(* PUT /api/photo-books/<id>/ (api/photo_books/store.py save_book) from two
   editors of one photo book, each saving with the version it last got.

   Load(c)     GET /api/photo-books/<id>/, or the answer of a save: the
               editor's base is the stored version.
   Send(c)     the editor's autosave sends the document with base_version.
   Save(c)     with Locked, one transaction: the row under select_for_update,
               base_version compared with the stored version, the photos
               checked, the document written and version + 1. A stale base
               answers 409 photo_book_moved_on with the stored version.
   Check(c)    only without Locked (a mutation): the row read and compared
               outside the lock ...
   Write(c)    ... and written later from that read: version = read + 1.
   Reload(c)   after a 409 the editor loads the book again. *)
EXTENDS Naturals, Sequences

CONSTANTS Clients, MaxVersion, Locked

VARIABLES version, log, base, pc, readVersion, conflict

vars == <<version, log, base, pc, readVersion, conflict>>

TypeOK ==
  /\ version \in 1..MaxVersion
  /\ log \in Seq([by : Clients, from : Nat, to : Nat])
  /\ base \in [Clients -> Nat]
  /\ pc \in [Clients -> {"idle", "sent", "checked", "moved_on"}]
  /\ readVersion \in [Clients -> Nat]
  /\ conflict \in [Clients -> Nat]

Init ==
  /\ version = 1 /\ log = <<>>
  /\ base = [c \in Clients |-> 1]
  /\ pc = [c \in Clients |-> "idle"]
  /\ readVersion = [c \in Clients |-> 0]
  /\ conflict = [c \in Clients |-> 0]

Written(c, from) ==
  /\ version' = from + 1
  /\ log' = Append(log, [by |-> c, from |-> version, to |-> from + 1])
  /\ base' = [base EXCEPT ![c] = from + 1]
  /\ pc' = [pc EXCEPT ![c] = "idle"]

Load(c) ==
  /\ pc[c] = "idle"
  /\ base' = [base EXCEPT ![c] = version]
  /\ UNCHANGED <<version, log, pc, readVersion, conflict>>

Send(c) ==
  /\ pc[c] = "idle" /\ version < MaxVersion
  /\ pc' = [pc EXCEPT ![c] = "sent"]
  /\ UNCHANGED <<version, log, base, readVersion, conflict>>

Save(c) ==
  /\ Locked /\ pc[c] = "sent"
  /\ IF base[c] = version
       THEN /\ Written(c, version)
            /\ UNCHANGED <<readVersion, conflict>>
       ELSE /\ pc' = [pc EXCEPT ![c] = "moved_on"]
            /\ conflict' = [conflict EXCEPT ![c] = version]
            /\ UNCHANGED <<version, log, base, readVersion>>

Check(c) ==
  /\ ~Locked /\ pc[c] = "sent"
  /\ IF base[c] = version
       THEN /\ pc' = [pc EXCEPT ![c] = "checked"]
            /\ readVersion' = [readVersion EXCEPT ![c] = version]
            /\ UNCHANGED conflict
       ELSE /\ pc' = [pc EXCEPT ![c] = "moved_on"]
            /\ conflict' = [conflict EXCEPT ![c] = version]
            /\ UNCHANGED readVersion
  /\ UNCHANGED <<version, log, base>>

Write(c) ==
  /\ pc[c] = "checked"
  /\ Written(c, readVersion[c])
  /\ UNCHANGED <<readVersion, conflict>>

Reload(c) ==
  /\ pc[c] = "moved_on"
  /\ base' = [base EXCEPT ![c] = version]
  /\ pc' = [pc EXCEPT ![c] = "idle"]
  /\ UNCHANGED <<version, log, readVersion, conflict>>

Next == \E c \in Clients :
  Load(c) \/ Send(c) \/ Save(c) \/ Check(c) \/ Write(c) \/ Reload(c)

Spec == Init /\ [][Next]_vars

\* Every save replaces the version it was made from: no save is lost under another.
NoLostUpdate == \A i \in 1..Len(log) : log[i].from + 1 = log[i].to
\* Each save gets a version of its own, one more than the last.
VersionsGoUp == \A i \in 1..Len(log) : log[i].to = i + 1
\* The version stored is the last save's.
StoredIsLast == Len(log) > 0 => version = log[Len(log)].to
\* A 409 names a version that is newer than the editor's and was stored.
MovedOnNamesStored ==
  \A c \in Clients : pc[c] = "moved_on" => base[c] < conflict[c] /\ conflict[c] <= version
=============================================================================
