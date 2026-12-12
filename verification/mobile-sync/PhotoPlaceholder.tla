--------------------------- MODULE PhotoPlaceholder ---------------------------
EXTENDS Naturals

CONSTANTS RereadOnUpgrade, PageWritesHash, StampAfterHash
VARIABLES hash, stamp, pending, column, phone, cursor, page
vars == <<hash, stamp, pending, column, phone, cursor, page>>

None == 0
Hashes == 0..2
MaxStamp == 4
NoPage == [hash |-> None, stamp |-> 0]
Resting == [kind |-> "none", hash |-> None]

Init ==
  /\ hash = None
  /\ stamp = 1
  /\ pending = Resting
  /\ column = FALSE
  /\ phone = None
  /\ cursor = 0
  /\ page = NoPage

SampleFirst ==
  /\ pending = Resting
  /\ stamp < MaxStamp
  /\ \E h \in Hashes \ {hash}:
       IF StampAfterHash
         THEN hash' = h /\ pending' = [kind |-> "stamp", hash |-> h] /\ UNCHANGED stamp
         ELSE stamp' = stamp + 1 /\ pending' = [kind |-> "hash", hash |-> h] /\ UNCHANGED hash
  /\ UNCHANGED <<column, phone, cursor, page>>

SampleSecond ==
  /\ pending # Resting
  /\ IF pending.kind = "stamp"
       THEN stamp' = stamp + 1 /\ UNCHANGED hash
       ELSE hash' = pending.hash /\ UNCHANGED stamp
  /\ pending' = Resting
  /\ UNCHANGED <<column, phone, cursor, page>>

Upgrade ==
  /\ ~column
  /\ column' = TRUE
  /\ page' = NoPage
  /\ cursor' = IF RereadOnUpgrade THEN 0 ELSE cursor
  /\ UNCHANGED <<hash, stamp, pending, phone>>

Fetch ==
  /\ page = NoPage
  /\ stamp > cursor
  /\ page' = [hash |-> hash, stamp |-> stamp]
  /\ UNCHANGED <<hash, stamp, pending, column, phone, cursor>>

Apply ==
  /\ page # NoPage
  /\ phone' = IF column /\ (PageWritesHash \/ phone = None) THEN page.hash ELSE phone
  /\ cursor' = page.stamp
  /\ page' = NoPage
  /\ UNCHANGED <<hash, stamp, pending, column>>

Next == SampleFirst \/ SampleSecond \/ Upgrade \/ Fetch \/ Apply
Spec == Init /\ [][Next]_vars

CaughtUp == column /\ pending = Resting /\ page = NoPage /\ cursor = stamp
PlaceholderFollows == CaughtUp => phone = hash
=============================================================================
