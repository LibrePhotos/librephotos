----------------------------- MODULE PhotoEditRebuild -----------------------------
EXTENDS Naturals, Sequences

CONSTANTS Overlay, BaseOnInsert
VARIABLES server, loaded, shown, base, queue
vars == <<server, loaded, shown, base, queue>>

Values == 0..2
Absent == 3
Last(edits) == edits[Len(edits)]
Visible(edits, fallback) == IF Len(edits) > 0 THEN Last(edits) ELSE fallback

Init ==
  /\ server = 0
  /\ loaded = 0
  /\ shown = 0
  /\ base = Absent
  /\ queue = <<>>

Edit ==
  /\ shown # Absent
  /\ Len(queue) < 2
  /\ \E value \in Values:
       /\ queue' = Append(queue, value)
       /\ shown' = value
  /\ base' = IF base = Absent THEN shown ELSE base
  /\ UNCHANGED <<server, loaded>>

Clear ==
  /\ shown # Absent
  /\ shown' = Absent
  /\ UNCHANGED <<server, loaded, base, queue>>

Tombstone ==
  /\ shown # Absent
  /\ shown' = Absent
  /\ base' = Absent
  /\ UNCHANGED <<server, loaded, queue>>

ServerChange ==
  /\ \E value \in Values: server' = value
  /\ UNCHANGED <<loaded, shown, base, queue>>

LoadPage ==
  /\ loaded' = server
  /\ shown' = IF Overlay \/ shown # Absent THEN Visible(queue, server) ELSE server
  /\ base' = IF base # Absent \/ (BaseOnInsert /\ Len(queue) > 0) THEN server ELSE Absent
  /\ UNCHANGED <<server, queue>>

Reject ==
  /\ Len(queue) > 0
  /\ queue' = Tail(queue)
  /\ shown' = IF shown = Absent \/ base = Absent THEN shown ELSE Visible(queue', base)
  /\ base' = IF Len(queue') = 0 THEN Absent ELSE base
  /\ UNCHANGED <<server, loaded>>

Spec == Init /\ [][Edit \/ Clear \/ Tombstone \/ ServerChange \/ LoadPage \/ Reject]_vars
WaitingEditShown == shown = Absent \/ shown = Visible(queue, loaded)
=============================================================================
