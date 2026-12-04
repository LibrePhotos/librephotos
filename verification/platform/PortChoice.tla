----------------------------- MODULE PortChoice -----------------------------
(* Which port the standalone app serves on, and who learns it.               *)
(* librephotos/web_port.py claim_free and claim_given, standalone.py         *)
(* run_server, _wait_for_other_instance and _already_running,                *)
(* instance_lock.py publish and holder_url, updater.py anyone_ready.         *)
(* Other programs take and free ports at any time. A claim binds its sockets *)
(* and keeps them for the whole start, so nobody gets between the check and  *)
(* the server. The check of a holder and the browser's request are one step: *)
(* a program that takes the port of an app that quits within that moment is  *)
(* outside this model.                                                       *)
(* Given = None: no --port. Design = "auto" is the code; "usual" is the code *)
(* before 1.8.0, which knew only port 8000.                                  *)
(* CheckIdentity = FALSE: any 200 counted as LibrePhotos (before 1.8.0).     *)
(* ReadOften = FALSE: a second start read the address once, and used its own *)
(* when none was there yet. FinisherFollows = FALSE: the update's finisher   *)
(* only asked the address of the release it replaced.                        *)
EXTENDS FiniteSets
CONSTANTS Ports, Usual, None, Given, Design, CheckIdentity, ReadOften, FinisherFollows
VARIABLES others, app, port, also, record, address, second, secondAt, fin, finAt, opened
vars == <<others, app, port, also, record, address, second, secondAt, fin, finAt, opened>>

Mine == IF port = None THEN {} ELSE {port} \cup also
Free(p) == p \notin others
TypeOK == /\ others \subseteq Ports /\ app \in {"off", "locked", "claimed", "up", "failed"}
          /\ port \in Ports \cup {None} /\ also \subseteq Ports
          /\ record \in Ports \cup {None} /\ address \in Ports \cup {None}
          /\ second \in {"idle", "waiting", "done"} /\ secondAt \in Ports \cup {None}
          /\ fin \in {"idle", "waiting", "done"} /\ finAt \in Ports \cup {None}
          /\ opened \in {"none", "librephotos", "other"}

Init == /\ others \in SUBSET Ports /\ app = "off" /\ port = None /\ also = {}
        /\ record = None /\ address = None /\ second = "idle" /\ secondAt = None
        /\ fin = "idle" /\ finAt = None /\ opened = "none"

OtherTakes(p) == /\ Free(p) /\ p \notin Mine /\ others' = others \cup {p}
                 /\ UNCHANGED <<app, port, also, record, address, second, secondAt, fin, finAt, opened>>
OtherFrees(p) == /\ p \in others /\ others' = others \ {p}
                 /\ UNCHANGED <<app, port, also, record, address, second, secondAt, fin, finAt, opened>>

Start == /\ app = "off" /\ app' = "locked" /\ address' = None
         /\ UNCHANGED <<others, port, also, record, second, secondAt, fin, finAt, opened>>

Take(p) == /\ port' = p /\ app' = "claimed"
           /\ also' = IF Given = None /\ Design = "auto" /\ p = Usual /\ record # None
                         /\ Free(record)
                      THEN {record} ELSE {}
           /\ record' = IF Given = None /\ p # Usual THEN p ELSE record
Wanted == IF Given # None THEN {Given}
          ELSE IF Design = "usual" \/ Free(Usual) THEN {Usual}
          ELSE IF record # None /\ Free(record) THEN {record}
          ELSE Ports \ {Usual}
Claim == /\ app = "locked"
         /\ \/ \E p \in Wanted : Free(p) /\ Take(p)
            \/ /\ \A p \in Wanted : ~Free(p)
               /\ app' = "failed" /\ UNCHANGED <<port, also, record>>
         /\ UNCHANGED <<others, address, second, secondAt, fin, finAt, opened>>
Publish == /\ app = "claimed" /\ app' = "up" /\ address' = port /\ opened' = "librephotos"
           /\ UNCHANGED <<others, port, also, record, second, secondAt, fin, finAt>>
Quit == /\ app \in {"up", "failed"} /\ app' = "off" /\ port' = None /\ also' = {}
        /\ UNCHANGED <<others, record, address, second, secondAt, fin, finAt, opened>>

Known == IF address # None THEN address ELSE IF ReadOften THEN None ELSE Usual
SecondStart == /\ second = "idle" /\ app \in {"locked", "claimed", "up"}
               /\ second' = "waiting" /\ secondAt' = Known
               /\ UNCHANGED <<others, app, port, also, record, address, fin, finAt, opened>>
SecondAsks == LET at == IF ReadOften THEN address ELSE secondAt
                  us == at \in Mine /\ app = "up"
              IN /\ second = "waiting" /\ at # None
                 /\ us \/ (~CheckIdentity /\ at \in others)
                 /\ second' = "done"
                 /\ opened' = IF us THEN "librephotos" ELSE "other"
                 /\ UNCHANGED <<others, app, port, also, record, address, secondAt, fin, finAt>>
SecondTakesOver == /\ second = "waiting" /\ app \in {"off", "failed"} /\ second' = "done"
                   /\ app' = "locked" /\ address' = None
                   /\ UNCHANGED <<others, port, also, record, secondAt, fin, finAt, opened>>

Update == /\ fin = "idle" /\ app = "up" /\ fin' = "waiting" /\ finAt' = port
          /\ app' = "off" /\ port' = None /\ also' = {}
          /\ UNCHANGED <<others, record, address, second, secondAt, opened>>
FinisherAsks == /\ fin = "waiting" /\ app = "up"
                /\ \/ finAt \in Mine
                   \/ FinisherFollows /\ address \in Mine
                /\ fin' = "done"
                /\ UNCHANGED <<others, app, port, also, record, address, second, secondAt, finAt, opened>>

Others == \E p \in Ports : OtherTakes(p) \/ OtherFrees(p)
Next == Others \/ Start \/ Claim \/ Publish \/ Quit \/ SecondStart \/ SecondAsks
        \/ SecondTakesOver \/ Update \/ FinisherAsks
Spec == Init /\ [][Next]_vars
        /\ WF_vars(Start) /\ WF_vars(Claim) /\ WF_vars(Publish)
        /\ SF_vars(SecondAsks) /\ SF_vars(SecondTakesOver) /\ SF_vars(FinisherAsks)

OpensLibrePhotos == opened # "other"
GivenPortKept == (Given # None /\ port # None) => port = Given /\ also = {}
FailsOnlyWithoutPort == [][Given = None /\ app = "locked" /\ app' = "failed"
                           => others = Ports]_vars
BothAddresses == [][Given = None /\ app = "locked" /\ app' = "claimed" /\ record # None
                    /\ record \notin others => record \in {port'} \cup also']_vars
NobodyPushedAside == Mine \cap others = {}
StaysUp == <>[](app = "up")
SecondEnds == StaysUp => [](second = "waiting" => <>(second = "done"))
FinisherEnds == StaysUp => [](fin = "waiting" => <>(fin = "done"))
=============================================================================
