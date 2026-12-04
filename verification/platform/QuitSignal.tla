----------------------------- MODULE QuitSignal -----------------------------
(* SIGTERM while somebody clicks the Mac app that runs.                      *)
(* librephotos/macos_app.py quit_on_signal, relay_signals,                   *)
(* install_app_handlers; standalone.py Startup.open, Startup.quit.           *)
(* main: AppKit's thread. "idle", or in the click handler: "before" the      *)
(* lock, "holds" it, "nested": the Python signal handler, which runs on this *)
(* thread at any point of its Python code, waits for the lock.               *)
(* relay: the thread that reads the wakeup pipe and quits.                   *)
(* tripped: the Python handler still has to run on the main thread.          *)
(* HandlerQuits: the Python handler quits as well (before this fix).         *)
EXTENDS Naturals
CONSTANT HandlerQuits
VARIABLES main, relay, lock, tripped, sent, clicked, quitting, again
vars == <<main, relay, lock, tripped, sent, clicked, quitting, again>>

TypeOK == /\ main \in {"idle", "before", "holds", "nested"}
          /\ relay \in {"reading", "before", "holds", "done"}
          /\ lock \in {"free", "main", "relay"}
          /\ tripped \in BOOLEAN /\ sent \in BOOLEAN /\ clicked \in BOOLEAN
          /\ quitting \in BOOLEAN /\ again \in BOOLEAN
Init == /\ main = "idle" /\ relay = "reading" /\ lock = "free" /\ tripped = FALSE
        /\ sent = FALSE /\ clicked = FALSE /\ quitting = FALSE /\ again = FALSE

Signal == /\ ~sent /\ sent' = TRUE /\ tripped' = TRUE /\ relay' = "before"
          /\ UNCHANGED <<main, lock, clicked, quitting, again>>
RelayLocks == /\ relay = "before" /\ lock = "free" /\ relay' = "holds" /\ lock' = "relay"
              /\ UNCHANGED <<main, tripped, sent, clicked, quitting, again>>
RelayQuits == /\ relay = "holds" /\ relay' = "done" /\ lock' = "free" /\ quitting' = TRUE
              /\ UNCHANGED <<main, tripped, sent, clicked, again>>

Click == /\ ~clicked /\ main = "idle" /\ clicked' = TRUE /\ main' = "before"
         /\ UNCHANGED <<relay, lock, tripped, sent, quitting, again>>
ClickLocks == /\ main = "before" /\ lock = "free" /\ main' = "holds" /\ lock' = "main"
              /\ UNCHANGED <<relay, tripped, sent, clicked, quitting, again>>
ClickEnds == /\ main = "holds" /\ main' = "idle" /\ lock' = "free" /\ again' = quitting
             /\ UNCHANGED <<relay, tripped, sent, clicked, quitting>>
Handler == /\ tripped /\ main \in {"before", "holds"} /\ tripped' = FALSE
           /\ IF ~HandlerQuits
              THEN UNCHANGED <<main, quitting>>
              ELSE IF lock = "main"
                   THEN main' = "nested" /\ UNCHANGED quitting
                   ELSE lock = "free" /\ quitting' = TRUE /\ UNCHANGED main
           /\ UNCHANGED <<relay, lock, sent, clicked, again>>

Next == Signal \/ RelayLocks \/ RelayQuits \/ Click \/ ClickLocks \/ ClickEnds \/ Handler
Spec == Init /\ [][Next]_vars
        /\ WF_vars(RelayLocks) /\ WF_vars(RelayQuits)
        /\ WF_vars(ClickLocks) /\ WF_vars(ClickEnds)

QuitHappens == sent ~> quitting
MenuBarAnswers == (main # "idle") ~> (main = "idle")
NotStuck == main # "nested"
=============================================================================
