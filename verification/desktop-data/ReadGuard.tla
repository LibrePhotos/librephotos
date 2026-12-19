------------------------------ MODULE ReadGuard ------------------------------
(* A file whose details cannot be read without ending the app (a parser that  *)
(* runs out of memory cannot be caught), and how the library gives up on it   *)
(* instead of ending at every start, without giving up on good files when the *)
(* app ends for another reason.                                               *)
(* Code: apps/desktop/src/library/readGuard.ts, used by library/indexer.ts;   *)
(* LocalDb::end_reading at RunEvent::Exit; the marker is app_meta             *)
(* desktop_meta_reading.                                                      *)
(*  Start   startLibrary -> readGuard.start: paths left in the marker mean    *)
(*          the app ended while it read them. They become suspects, and one   *)
(*          that was read alone has ended one read more; the marker is saved  *)
(*          without paths, so an end counts once. A file with Strikes ends is *)
(*          given up (giveUpMetadata), with OnlyPending only while its row is *)
(*          pending. With GiveUpBatch all paths are given up; without         *)
(*          Suspects they are read together again                             *)
(*  Claim   metadataPass: readGuard.next takes one suspect alone, else a      *)
(*          batch; with Marker readGuard.reading writes the marker before     *)
(*          read_metadata runs                                                *)
(*  Finish  applyFileMetadata, readGuard.read                                 *)
(*  Die     the read of a bad file ends the app                               *)
(*  Quit    the user closes the app at any moment: end_reading takes the      *)
(*          paths out of the marker (QuitClears) and keeps the rest           *)
(*  Kill    the app ends from outside at any moment: a forced shutdown, or a  *)
(*          crash in another part of it                                       *)
(*  Idle    nothing is pending: readGuard.idle empties the marker             *)
EXTENDS Naturals, FiniteSets
CONSTANTS Files, Bad, MaxQuits, MaxKills, Strikes,
          Marker, GiveUpBatch, Suspects, QuitClears, OnlyPending

VARIABLES pending, done, failed, marker, suspects, ends, batch, up, deaths, quits, kills
vars == <<pending, done, failed, marker, suspects, ends, batch, up, deaths, quits, kills>>
rows == <<pending, done, failed>>

NoEnds == [f \in Files |-> 0]
Empty == [paths |-> {}, alone |-> FALSE, suspects |-> {}, ends |-> NoEnds]
(* Each bad file ends the app once in a batch and Strikes times alone.        *)
MostDeaths == Cardinality(Bad) * (Strikes + 1)

TypeOK == /\ pending \subseteq Files /\ done \subseteq Files /\ failed \subseteq Files
          /\ suspects \subseteq Files /\ batch \subseteq Files /\ up \in BOOLEAN
          /\ ends \in [Files -> 0..Strikes]
          /\ marker \in [paths : SUBSET Files, alone : BOOLEAN, suspects : SUBSET Files, ends : [Files -> 0..Strikes]]
          /\ deaths \in 0..(MostDeaths + 1) /\ quits \in 0..MaxQuits /\ kills \in 0..MaxKills

Init == /\ pending = Files /\ done = {} /\ failed = {} /\ marker = Empty /\ suspects = {}
        /\ ends = NoEnds /\ batch = {} /\ up = FALSE /\ deaths = 0 /\ quits = 0 /\ kills = 0

Counted == [f \in Files |-> IF marker.alone /\ f \in marker.paths /\ marker.ends[f] < Strikes
                            THEN marker.ends[f] + 1 ELSE marker.ends[f]]
Culprits == {f \in Files : Counted[f] = Strikes} \cup (IF GiveUpBatch THEN marker.paths ELSE {})
GivenUp == IF OnlyPending THEN Culprits \cap pending ELSE Culprits
Start == /\ ~up /\ up' = TRUE
         /\ failed' = failed \cup GivenUp
         /\ pending' = pending \ GivenUp
         /\ suspects' = IF Suspects THEN (marker.paths \cup marker.suspects) \ Culprits ELSE {}
         /\ ends' = [f \in Files |-> IF f \in Culprits THEN 0 ELSE Counted[f]]
         /\ marker' = IF marker = Empty THEN Empty
                      ELSE [paths |-> {}, alone |-> FALSE, ends |-> Counted,
                            suspects |-> IF Suspects THEN marker.paths \cup marker.suspects ELSE {}]
         /\ UNCHANGED <<done, batch, deaths, quits, kills>>

Next1 == IF pending \cap suspects = {} THEN (SUBSET pending) \ {{}} ELSE {{f} : f \in pending \cap suspects}
Claim == /\ up /\ batch = {} /\ pending # {}
         /\ \E b \in Next1 :
              /\ batch' = b
              /\ marker' = IF Marker THEN [paths |-> b, alone |-> Cardinality(b) = 1 /\ b \subseteq suspects,
                                           suspects |-> suspects, ends |-> ends]
                           ELSE marker
         /\ UNCHANGED <<rows, suspects, ends, up, deaths, quits, kills>>
Finish == /\ batch # {} /\ batch \cap Bad = {}
          /\ pending' = pending \ batch /\ done' = done \cup batch
          /\ suspects' = suspects \ batch /\ batch' = {}
          /\ ends' = [f \in Files |-> IF f \in batch THEN 0 ELSE ends[f]]
          /\ UNCHANGED <<failed, marker, up, deaths, quits, kills>>
End == /\ up' = FALSE /\ batch' = {} /\ suspects' = {} /\ ends' = NoEnds
       /\ UNCHANGED rows
Die == /\ batch \cap Bad # {} /\ deaths <= MostDeaths /\ deaths' = deaths + 1
       /\ End /\ UNCHANGED <<marker, quits, kills>>
Quit == /\ up /\ quits < MaxQuits /\ quits' = quits + 1
        /\ marker' = IF QuitClears THEN [marker EXCEPT !.paths = {}] ELSE marker
        /\ End /\ UNCHANGED <<deaths, kills>>
Kill == /\ up /\ kills < MaxKills /\ kills' = kills + 1
        /\ End /\ UNCHANGED <<marker, deaths, quits>>
Idle == /\ up /\ batch = {} /\ pending = {} /\ marker # Empty
        /\ marker' = Empty /\ suspects' = {} /\ ends' = NoEnds
        /\ UNCHANGED <<rows, batch, up, deaths, quits, kills>>

Next == Start \/ Claim \/ Finish \/ Die \/ Quit \/ Kill \/ Idle
Spec == Init /\ [][Next]_vars
        /\ WF_vars(Start) /\ WF_vars(Claim) /\ WF_vars(Finish) /\ WF_vars(Die) /\ WF_vars(Idle)

FewDeaths == deaths <= MostDeaths
(* Closing the app never counts against a file: a good file is given up only  *)
(* after the app was ended from outside twice while that file was read alone. *)
OnlyBadGivenUp == 2 * Cardinality(failed \ Bad) <= kills
ReadStaysRead == done \cap failed = {}
AllRead == <>[](up /\ pending = {} /\ marker = Empty)
================================================================================
