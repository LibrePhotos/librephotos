--------------------------- MODULE EditedPictures ---------------------------
(* The queue that renders edited pictures                                    *)
(* (apps/desktop/src-tauri/src/editing/queue.rs). Views ask for a picture by *)
(* URL; a view that moves on says so (edited_give_up) without naming which   *)
(* request it was, only the picture. One worker renders.                     *)
(* ask: what each request sees. leaving: give-ups on their way to the app.   *)
(* job: the picture's entry in State.jobs: its ticket, the requests waiting, *)
(* how many gave up, and whether its render is cancelled. running: the       *)
(* picture and ticket the worker took, and whether that render was cancelled. *)
(* Code:                                                                     *)
(*  Ask       submit: answered from the memory cache, joins the picture's    *)
(*            job, or starts one                                             *)
(*  Leave     the view drops its request and sends edited_give_up            *)
(*  GiveUp    State::give_up: the job goes when all its requests gave up     *)
(*  Start     work: takes the first picture and its ticket; full sizes go    *)
(*            in front of the others (Ask puts a picture at either end)      *)
(*  Reuse     work: a picture made meanwhile for an earlier ticket           *)
(*  Finish    work: remembers a finished picture, answers the job only when  *)
(*            its ticket is the one the worker took                          *)
(* Left out: the disk cache probe in front of the queue, and a picture that  *)
(* leaves the memory cache before a late give-up arrives.                    *)
EXTENDS Integers, Sequences, FiniteSets
CONSTANTS Asks, Pictures, None, TicketCheck, CountAll

PictureOf == [a \in Asks |-> IF a = 3 THEN CHOOSE x \in Pictures : TRUE ELSE CHOOSE x \in Pictures : x # CHOOSE y \in Pictures : TRUE]

VARIABLES ask, leaving, job, queue, running, cached, tickets
vars == <<ask, leaving, job, queue, running, cached, tickets>>

NoJob == [ticket |-> 0, waiters |-> {}, gone |-> 0]
Idle == [picture |-> None, ticket |-> 0, cancelled |-> FALSE]
States == {"new", "waiting", "left", "shown", "failed"}

TypeOK == /\ ask \in [Asks -> States]
          /\ leaving \subseteq Asks
          /\ job \in [Pictures -> [ticket : 0..Cardinality(Asks), waiters : SUBSET Asks, gone : 0..Cardinality(Asks)]]
          /\ queue \in Seq(Pictures)
          /\ running \in [picture : Pictures \cup {None}, ticket : 0..Cardinality(Asks), cancelled : BOOLEAN]
          /\ cached \subseteq Pictures
          /\ tickets \in 0..Cardinality(Asks)

Init == /\ ask = [a \in Asks |-> "new"] /\ leaving = {}
        /\ job = [p \in Pictures |-> NoJob] /\ queue = <<>>
        /\ running = Idle /\ cached = {} /\ tickets = 0

Ask(a) ==
  LET p == PictureOf[a] IN
  /\ ask[a] = "new"
  /\ IF p \in cached
     THEN ask' = [ask EXCEPT ![a] = "shown"] /\ UNCHANGED <<job, queue, tickets>>
     ELSE /\ ask' = [ask EXCEPT ![a] = "waiting"]
          /\ IF job[p].ticket # 0
             THEN job' = [job EXCEPT ![p].waiters = @ \cup {a}] /\ UNCHANGED <<queue, tickets>>
             ELSE /\ tickets' = tickets + 1
                  /\ job' = [job EXCEPT ![p] = [ticket |-> tickets + 1, waiters |-> {a}, gone |-> 0]]
                  /\ queue' \in {Append(queue, p), <<p>> \o queue}
  /\ UNCHANGED <<leaving, running, cached>>

Leave(a) == /\ ask[a] = "waiting" /\ ask' = [ask EXCEPT ![a] = "left"] /\ leaving' = leaving \cup {a}
            /\ UNCHANGED <<job, queue, running, cached, tickets>>

Told(waiters, with) == [a \in Asks |-> IF a \in waiters /\ ask[a] = "waiting" THEN with ELSE ask[a]]

GiveUp(a) ==
  LET p == PictureOf[a]
      gone == job[p].gone + 1
      last == IF CountAll THEN gone >= Cardinality(job[p].waiters) ELSE TRUE IN
  /\ a \in leaving /\ leaving' = leaving \ {a}
  /\ IF job[p].ticket = 0 THEN UNCHANGED <<ask, job, queue, running>>
     ELSE IF ~last THEN job' = [job EXCEPT ![p].gone = gone] /\ UNCHANGED <<ask, queue, running>>
     ELSE /\ ask' = Told(job[p].waiters, "failed")
          /\ job' = [job EXCEPT ![p] = NoJob]
          /\ queue' = SelectSeq(queue, LAMBDA q : q # p)
          /\ running' = IF running.picture = p /\ running.ticket = job[p].ticket
                        THEN [running EXCEPT !.cancelled = TRUE] ELSE running
  /\ UNCHANGED <<cached, tickets>>

Reuse == /\ running = Idle /\ queue # <<>> /\ Head(queue) \in cached
         /\ queue' = Tail(queue)
         /\ ask' = Told(job[Head(queue)].waiters, "shown")
         /\ job' = [job EXCEPT ![Head(queue)] = NoJob]
         /\ UNCHANGED <<leaving, running, cached, tickets>>
Start == /\ running = Idle /\ queue # <<>> /\ Head(queue) \notin cached
         /\ running' = [picture |-> Head(queue), ticket |-> job[Head(queue)].ticket, cancelled |-> FALSE]
         /\ queue' = Tail(queue)
         /\ UNCHANGED <<ask, leaving, job, cached, tickets>>

Finish ==
  LET p == running.picture IN
  /\ running # Idle /\ running' = Idle
  /\ cached' = IF running.cancelled THEN cached ELSE cached \cup {p}
  /\ IF TicketCheck /\ job[p].ticket # running.ticket THEN UNCHANGED <<ask, job>>
     ELSE /\ ask' = Told(job[p].waiters, IF running.cancelled THEN "failed" ELSE "shown")
          /\ job' = [job EXCEPT ![p] = NoJob]
  /\ UNCHANGED <<leaving, queue, tickets>>

Next == \/ \E a \in Asks : Ask(a) \/ Leave(a) \/ GiveUp(a)
        \/ Start \/ Reuse \/ Finish
Spec == Init /\ [][Next]_vars /\ WF_vars(Start \/ Reuse) /\ WF_vars(Finish)

NeverRefused == \A a \in Asks : ask[a] # "failed"
NothingUnwanted == \A i \in 1..Len(queue) : job[queue[i]].waiters # {}
Answered == \A a \in Asks : ask[a] = "waiting" ~> ask[a] \in {"shown", "left"}
=============================================================================
