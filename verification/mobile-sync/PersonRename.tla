---------------------------- MODULE PersonRename ----------------------------
(* A person renamed on the phone, offline or not, to a name the user may      *)
(* already have for another person (#3228). Since 1.8.0 the server refuses    *)
(* that rename with 400 `unique`. The outbox also holds album renames, whose  *)
(* refusals carry codes of their own.                                         *)
(* Code: apps/mobile/src/mutations/actions.ts renamePerson (mirror write and  *)
(* outbox row in one batch), apps/mobile/src/sync/outbox/replay.ts            *)
(* drainOutbox (the toast carries the row's kind and the server's error       *)
(* code), apps/mobile/src/sync/outbox/executor.ts replayOutbox with           *)
(* apps/mobile/src/lib/refusalMessage.ts (Message below),                     *)
(* dropOutboxRow in apps/mobile/src/mutations/outbox.ts and the remote_delta  *)
(* for the people it queues, whose page ends with reapplyPersonEditsSql.      *)
(* ExplainTaken: the toast names the refusal; FALSE shows the server's raw   *)
(*               text, the code before #3228                                 *)
(* CheckKind:    refusalMessage looks at the row's kind                      *)
(* CheckCode:    refusalMessage looks at the server's code                   *)
(* Reread:       a refused person rename queues a read of the people         *)
EXTENDS Naturals, Sequences
CONSTANTS Names, Taken, Start, MaxEdits, ExplainTaken, CheckKind, CheckCode, Reread
VARIABLES server, mirror, rows, told, stale, edits
vars == <<server, mirror, rows, told, stale, edits>>
Kinds == {"person_rename", "album_rename"}
Codes == {"unique", "other"}
Row == [kind : Kinds, name : Names]
Toast == [kind : Kinds, code : Codes, said : {"taken", "raw"}]
TypeOK == /\ server \in Names /\ mirror \in Names
          /\ rows \in Seq(Row) /\ Len(rows) <= MaxEdits
          /\ told \subseteq Toast /\ stale \in BOOLEAN /\ edits \in 0..MaxEdits
Init == /\ server = Start /\ mirror = Start /\ rows = <<>>
        /\ told = {} /\ stale = FALSE /\ edits = 0
PersonRows == SelectSeq(rows, LAMBDA r : r.kind = "person_rename")
Shown == IF PersonRows = <<>> THEN server ELSE PersonRows[Len(PersonRows)].name
(* refusalMessage(toast, t) *)
Message(kind, code) ==
  IF /\ ExplainTaken
     /\ (~CheckKind \/ kind = "person_rename")
     /\ (~CheckCode \/ code = "unique")
  THEN "taken" ELSE "raw"
(* renamePerson: UPDATE person + INSERT outbox, one batch *)
Rename(n) == /\ edits < MaxEdits
             /\ rows' = Append(rows, [kind |-> "person_rename", name |-> n])
             /\ mirror' = n /\ edits' = edits + 1
             /\ UNCHANGED <<server, told, stale>>
(* renameAlbum: an album_rename row queued meanwhile *)
RenameAlbum(n) == /\ edits < MaxEdits
                  /\ rows' = Append(rows, [kind |-> "album_rename", name |-> n])
                  /\ edits' = edits + 1
                  /\ UNCHANGED <<server, mirror, told, stale>>
(* execRow person_rename answered 200, deleteOutboxRow *)
SendOk == /\ rows # <<>> /\ Head(rows).kind = "person_rename"
          /\ Head(rows).name # Taken
          /\ server' = Head(rows).name /\ rows' = Tail(rows)
          /\ UNCHANGED <<mirror, told, stale, edits>>
(* the server's answer to a refused row: `unique` for a person's taken name, *)
(* any other refusal of a person rename, and any code for an album rename   *)
RefusalCode(row, code) ==
  IF row.kind = "album_rename" THEN TRUE
  ELSE IF row.name = Taken THEN code = "unique" ELSE code = "other"
(* 4xx: dropOutboxRow, onToast with the row's kind and the code, and for a  *)
(* person a remote_delta of the people queued                               *)
SendRefused(code) ==
  /\ rows # <<>> /\ RefusalCode(Head(rows), code)
  /\ rows' = Tail(rows)
  /\ told' = told \cup {[kind |-> Head(rows).kind, code |-> code,
                         said |-> Message(Head(rows).kind, code)]}
  /\ stale' = (stale \/ (Reread /\ Head(rows).kind = "person_rename"))
  /\ UNCHANGED <<server, mirror, edits>>
(* album_rename answered 200 *)
SendAlbumOk == /\ rows # <<>> /\ Head(rows).kind = "album_rename"
               /\ rows' = Tail(rows)
               /\ UNCHANGED <<server, mirror, told, stale, edits>>
(* the people page of remote_delta: the server's names, then the names that *)
(* still wait to be sent on top (reapplyPersonEditsSql)                     *)
Pull == /\ stale
        /\ mirror' = Shown /\ stale' = FALSE
        /\ UNCHANGED <<server, rows, told, edits>>
Next == \/ \E n \in Names : Rename(n) \/ RenameAlbum(n)
        \/ SendOk \/ SendAlbumOk \/ \E c \in Codes : SendRefused(c) \/ Pull
Spec == Init /\ [][Next]_vars
RefusalWorded == \A m \in told : (m.said = "taken") <=> (m.kind = "person_rename" /\ m.code = "unique")
RefusedNameLeaves == mirror # Shown => stale
=============================================================================
