------------------------------ MODULE ReadGuard ------------------------------
(* A file whose details cannot be read without ending the app (a parser that  *)
(* runs out of memory cannot be caught), and how the library gives up on it   *)
(* instead of ending at every start.                                          *)
(* Code: apps/desktop/src/library/readGuard.ts, used by library/indexer.ts;   *)
(* the marker is app_meta desktop_meta_reading.                               *)
(*  Start   startLibrary -> readGuard.start: a marker left behind means the   *)
(*          app ended while it read. A file that was read alone as a suspect  *)
(*          is given up ('failed'); every other file of the marker is a       *)
(*          suspect. With GiveUpBatch all files of the marker are given up;   *)
(*          without Suspects they are read together again                     *)
(*  Claim   metadataPass: readGuard.next takes one suspect alone, else the    *)
(*          whole batch; with Marker readGuard.reading writes the marker       *)
(*          before read_metadata runs                                         *)
(*  Finish  applyFileMetadata, readGuard.read                                 *)
(*  Die     the read of a bad file ends the app                               *)
(*  Quit    the user closes the app at any moment                             *)
(*  Idle    nothing is pending: readGuard.idle empties the marker             *)
EXTENDS Naturals, FiniteSets
CONSTANTS Files, Bad, MaxQuits, Marker, GiveUpBatch, Suspects

VARIABLES pending, failed, marker, suspects, batch, up, deaths, quits
vars == <<pending, failed, marker, suspects, batch, up, deaths, quits>>

Empty == [paths |-> {}, alone |-> FALSE, suspects |-> {}]
MostDeaths == Cardinality(Bad) + 1

TypeOK == /\ pending \subseteq Files /\ failed \subseteq Files /\ suspects \subseteq Files
          /\ batch \subseteq Files /\ up \in BOOLEAN
          /\ marker \in [paths : SUBSET Files, alone : BOOLEAN, suspects : SUBSET Files]
          /\ deaths \in 0..(MostDeaths + 1) /\ quits \in 0..MaxQuits

Init == /\ pending = Files /\ failed = {} /\ marker = Empty /\ suspects = {}
        /\ batch = {} /\ up = FALSE /\ deaths = 0 /\ quits = 0

Culprits == IF GiveUpBatch \/ marker.alone THEN marker.paths ELSE {}
Start == /\ ~up /\ up' = TRUE
         /\ failed' = failed \cup Culprits
         /\ pending' = pending \ Culprits
         /\ suspects' = IF Suspects THEN (marker.paths \cup marker.suspects) \ Culprits ELSE {}
         /\ UNCHANGED <<marker, batch, deaths, quits>>

Next1 == IF pending \cap suspects = {} THEN {pending} ELSE {{f} : f \in pending \cap suspects}
Claim == /\ up /\ batch = {} /\ pending # {}
         /\ \E b \in Next1 :
              /\ batch' = b
              /\ marker' = IF Marker THEN [paths |-> b, alone |-> Cardinality(b) = 1 /\ b \subseteq suspects,
                                           suspects |-> suspects]
                           ELSE marker
         /\ UNCHANGED <<pending, failed, suspects, up, deaths, quits>>
Finish == /\ batch # {} /\ batch \cap Bad = {}
          /\ pending' = pending \ batch /\ suspects' = suspects \ batch /\ batch' = {}
          /\ UNCHANGED <<failed, marker, up, deaths, quits>>
End == /\ up' = FALSE /\ batch' = {} /\ suspects' = {}
       /\ UNCHANGED <<pending, failed, marker>>
Die == /\ batch \cap Bad # {} /\ deaths <= MostDeaths /\ deaths' = deaths + 1 /\ End /\ UNCHANGED quits
Quit == /\ up /\ quits < MaxQuits /\ quits' = quits + 1 /\ End /\ UNCHANGED deaths
Idle == /\ up /\ batch = {} /\ pending = {} /\ marker # Empty
        /\ marker' = Empty /\ suspects' = {}
        /\ UNCHANGED <<pending, failed, batch, up, deaths, quits>>

Next == Start \/ Claim \/ Finish \/ Die \/ Quit \/ Idle
Spec == Init /\ [][Next]_vars
        /\ WF_vars(Start) /\ WF_vars(Claim) /\ WF_vars(Finish) /\ WF_vars(Die) /\ WF_vars(Idle)

FewDeaths == deaths <= MostDeaths
(* A good file is given up only when the user closes the app in the moment it *)
(* is read alone, after a start that ended while reading.                     *)
OnlyBadGivenUp == Cardinality(failed \ Bad) <= quits
AllRead == <>[](up /\ pending = {} /\ marker = Empty)
================================================================================
