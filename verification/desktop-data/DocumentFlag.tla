------------------------------ MODULE DocumentFlag ------------------------------
(* Which photos of the desktop library are documents (local-db                *)
(* queries/documents.ts; library/indexer.ts documentPass in a worker()). The  *)
(* flag follows from two facts of one photo, its text and its Things, which   *)
(* two passes write on their own. document_due counts the changes that were   *)
(* not looked at yet. A fact is modelled as what it says alone: 1 makes the   *)
(* photo a document.                                                          *)
(*  Write     applyTexts or applyEmbeddings stores a fact and raises          *)
(*            document_due in the same transaction                            *)
(*  Forget    clearTexts or clearEmbeddings empties a table, not photo by     *)
(*            photo; recheckDocuments then raises document_due of the photos  *)
(*            that are flagged and, with DueToo, of those still due           *)
(*  Read      classifyDocuments reads the facts and document_due of a due     *)
(*            photo; with none due the worker sleeps                          *)
(*  Store     the flag is written and document_due set to 0, with DueGuard    *)
(*            only while document_due is what was read                         *)
(*  Wake      the change hub saw a write to local_asset_smart                 *)
EXTENDS Naturals
CONSTANTS MaxWrites, MaxForgets, DueGuard, DueToo

Facts == {"text", "things"}
VARIABLES fact, due, flag, seen, writes, forgets, rechecking
vars == <<fact, due, flag, seen, writes, forgets, rechecking>>

Nothing == [due |-> 0, value |-> 0]
Value == IF \E f \in Facts : fact[f] = 1 THEN 1 ELSE 0

TypeOK == /\ fact \in [Facts -> 0..1] /\ due \in 0..(MaxWrites + MaxForgets) /\ flag \in 0..1
          /\ seen \in [due : 0..(MaxWrites + MaxForgets), value : 0..1]
          /\ writes \in 0..MaxWrites /\ forgets \in 0..MaxForgets /\ rechecking \in BOOLEAN

Init == /\ fact = [f \in Facts |-> 0] /\ due = 0 /\ flag = 0 /\ seen = Nothing
        /\ writes = 0 /\ forgets = 0 /\ rechecking = FALSE

Write(f, v) == /\ writes < MaxWrites
               /\ writes' = writes + 1 /\ fact' = [fact EXCEPT ![f] = v] /\ due' = due + 1
               /\ UNCHANGED <<flag, seen, forgets, rechecking>>

Forget(f) == /\ forgets < MaxForgets /\ ~rechecking
             /\ forgets' = forgets + 1 /\ fact' = [fact EXCEPT ![f] = 0] /\ rechecking' = TRUE
             /\ UNCHANGED <<due, flag, seen, writes>>

Recheck == /\ rechecking
           /\ rechecking' = FALSE
           /\ due' = IF flag = 1 \/ (DueToo /\ due > 0) THEN due + 1 ELSE due
           /\ UNCHANGED <<fact, flag, seen, writes, forgets>>

Read == /\ seen = Nothing /\ due > 0
        /\ seen' = [due |-> due, value |-> Value]
        /\ UNCHANGED <<fact, due, flag, writes, forgets, rechecking>>

Store == /\ seen # Nothing
         /\ seen' = Nothing
         /\ IF DueGuard /\ due # seen.due THEN UNCHANGED <<due, flag>>
            ELSE due' = 0 /\ flag' = seen.value
         /\ UNCHANGED <<fact, writes, forgets, rechecking>>

Next == \/ \E f \in Facts : Forget(f) \/ \E v \in 0..1 : Write(f, v)
        \/ Recheck \/ Read \/ Store

Spec == Init /\ [][Next]_vars /\ WF_vars(Recheck) /\ WF_vars(Read) /\ WF_vars(Store)

RightWhenNothingIsDue == due = 0 /\ seen = Nothing /\ ~rechecking => flag = Value
EndsRight == <>[](flag = Value)
================================================================================
