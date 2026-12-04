----------------------------- MODULE PhotoEditRebuild -----------------------------
EXTENDS Naturals, Sequences

CONSTANT Overlay
VARIABLES server, shown, base, queue
vars == <<server, shown, base, queue>>

Values == 0..2
Absent == 3
Last(edits) == edits[Len(edits)]
Visible(edits, fallback) == IF Len(edits) > 0 THEN Last(edits) ELSE fallback

Init ==
  /\ server = 0
  /\ shown = 0
  /\ base = 0
  /\ queue = <<>>

Edit ==
  /\ shown # Absent
  /\ Len(queue) < 2
  /\ \E value \in Values:
       /\ queue' = Append(queue, value)
       /\ shown' = value
  /\ UNCHANGED <<server, base>>

Clear ==
  /\ shown # Absent
  /\ shown' = Absent
  /\ UNCHANGED <<server, base, queue>>

ServerChange ==
  /\ \E value \in Values: server' = value
  /\ UNCHANGED <<shown, base, queue>>

LoadPage ==
  /\ base' = server
  /\ shown' = IF Overlay \/ shown # Absent THEN Visible(queue, server) ELSE server
  /\ UNCHANGED <<server, queue>>

Reject ==
  /\ Len(queue) > 0
  /\ queue' = Tail(queue)
  /\ shown' = IF shown = Absent THEN Absent ELSE Visible(queue', base)
  /\ UNCHANGED <<server, base>>

Spec == Init /\ [][Edit \/ Clear \/ ServerChange \/ LoadPage \/ Reject]_vars
WaitingEditShown == shown = Absent \/ shown = Visible(queue, base)
=============================================================================
