------------------------------ MODULE UndoToast ------------------------------
(***************************************************************************)
(* One counted toast with an Undo button, as service/notifications/toast   *)
(* drives Mantine's notifications: changes made while it is up add up in   *)
(* it, and one Undo takes all of them back.                                *)
(*                                                                         *)
(* Change(u)  successCounted: the change succeeded. u says whether it can  *)
(*            be undone; a select-all change cannot (its answer names no   *)
(*            photos). CountAll is the old code, which counted it in the   *)
(*            toast that can undo only the others.                         *)
(* Tick       one unit of the toast's auto-close time passes. Mantine      *)
(*            restarts its timer only when the duration changes, which is  *)
(*            what Restart stands for (undoAutoClose alternates it).       *)
(* Expire     the timer runs out: the toast fades, its button still there. *)
(* Faded      the exit transition is over, the element is gone.            *)
(* Focus/Blur the Undo button gets or loses the keyboard focus (onHold).   *)
(* Click      Undo. ExitClick: the undos belong to the toast's body, not   *)
(*            to the registry that the closing toast already left.         *)
(* Answer(ok) undoInTurn: the request of the latest change left is taken   *)
(*            or fails (the QueryClient reports it). GoOn: the ones after  *)
(*            a failed one are still sent. An answer may never come.       *)
(* GiveUp     30 seconds without one: the app says that the undo is not    *)
(*            confirmed and goes on. Limit: FALSE waits for ever.          *)
(***************************************************************************)
EXTENDS Naturals, Sequences

CONSTANTS MaxChange, Stay, Restart, ExitClick, GoOn, CountAll, HoldFocus, Limit

VARIABLES st, phase, left, age, undos, count, focus, queue, short, focusLost

vars == <<st, phase, left, age, undos, count, focus, queue, short, focusLost>>
toast == <<phase, left, age, undos, count, focus>>

Init ==
  /\ st = <<>> /\ phase = "gone" /\ left = 0 /\ age = 0 /\ undos = <<>> /\ count = 0
  /\ focus = FALSE /\ queue = <<>> /\ short = FALSE /\ focusLost = FALSE

Reverse(s) == [i \in 1..Len(s) |-> s[Len(s) + 1 - i]]

Change(u) ==
  /\ Len(st) < MaxChange
  /\ st' = Append(st, "made")
  /\ IF phase = "shown" /\ (u \/ CountAll)
       THEN /\ undos' = IF u THEN Append(undos, Len(st) + 1) ELSE undos
            /\ count' = count + 1 /\ age' = 0
            /\ left' = IF Restart THEN Stay ELSE left
            /\ UNCHANGED <<phase, focus>>
       ELSE IF u
         THEN /\ phase' = "shown" /\ undos' = <<Len(st) + 1>> /\ count' = 1
              /\ left' = Stay /\ age' = 0 /\ focus' = FALSE
         ELSE UNCHANGED toast
  /\ UNCHANGED <<queue, short, focusLost>>

Tick ==
  /\ phase = "shown" /\ left > 0 /\ ~(HoldFocus /\ focus)
  /\ left' = left - 1 /\ age' = age + 1
  /\ UNCHANGED <<st, phase, undos, count, focus, queue, short, focusLost>>

Expire ==
  /\ phase = "shown" /\ left = 0 /\ ~(HoldFocus /\ focus)
  /\ phase' = "fading" /\ short' = (short \/ age < Stay) /\ focusLost' = (focusLost \/ focus)
  /\ UNCHANGED <<st, left, age, undos, count, focus, queue>>

Faded ==
  /\ phase = "fading" /\ phase' = "gone" /\ undos' = <<>> /\ count' = 0 /\ focus' = FALSE
  /\ UNCHANGED <<st, left, age, queue, short, focusLost>>

Focus ==
  /\ phase = "shown" /\ ~focus /\ focus' = TRUE
  /\ UNCHANGED <<st, phase, left, age, undos, count, queue, short, focusLost>>

\* The duration goes from false back to a number, so Mantine starts the timer afresh.
Blur ==
  /\ phase = "shown" /\ focus /\ focus' = FALSE
  /\ left' = IF HoldFocus THEN Stay ELSE left
  /\ age' = IF HoldFocus THEN 0 ELSE age
  /\ UNCHANGED <<st, phase, undos, count, queue, short, focusLost>>

Click ==
  /\ phase \in {"shown", "fading"} /\ undos # <<>>
  /\ st' = [i \in 1..Len(st) |-> IF \E k \in 1..Len(undos) : undos[k] = i THEN "clicked" ELSE st[i]]
  /\ queue' = IF phase = "fading" /\ ~ExitClick THEN queue ELSE queue \o Reverse(undos)
  /\ phase' = "fading"
  /\ undos' = <<>> /\ count' = 0 /\ focus' = FALSE
  /\ UNCHANGED <<left, age, short, focusLost>>

Answer(ok) ==
  /\ queue # <<>>
  /\ st' = [st EXCEPT ![Head(queue)] = IF ok THEN "undone" ELSE "reported"]
  /\ queue' = IF ok \/ GoOn THEN Tail(queue) ELSE <<>>
  /\ UNCHANGED <<phase, left, age, undos, count, focus, short, focusLost>>

GiveUp ==
  /\ Limit /\ queue # <<>>
  /\ st' = [st EXCEPT ![Head(queue)] = "unconfirmed"]
  /\ queue' = Tail(queue)
  /\ UNCHANGED <<phase, left, age, undos, count, focus, short, focusLost>>

Next ==
  \/ \E u \in BOOLEAN : Change(u)
  \/ \E ok \in BOOLEAN : Answer(ok)
  \/ Tick \/ Expire \/ Faded \/ Focus \/ Blur \/ Click \/ GiveUp

Spec == Init /\ [][Next]_vars /\ WF_vars(GiveUp)

TypeOK ==
  /\ phase \in {"gone", "shown", "fading"} /\ left \in 0..Stay /\ focus \in BOOLEAN
  /\ \A i \in 1..Len(st) : st[i] \in {"made", "clicked", "undone", "reported", "unconfirmed"}

\* Every change the toast adds up can still be undone for the toast's full time.
FullTime == ~short

\* The button the keyboard is on does not go away.
FocusStays == ~focusLost

\* The number on the toast is the number of changes its Undo takes back.
UndoesWhatItSays == phase = "shown" => count = Len(undos)

\* An Undo that was clicked is done, or reported as failed or not confirmed, for every change.
ClickSettles ==
  \A i \in 1..MaxChange : (i <= Len(st) /\ st[i] = "clicked") ~>
    (i <= Len(st) /\ st[i] \in {"undone", "reported", "unconfirmed"})
=============================================================================
