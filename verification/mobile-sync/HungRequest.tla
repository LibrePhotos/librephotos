----------------------------- MODULE HungRequest -----------------------------
(* A request of a sync run that never gets an answer (a dead connection, a    *)
(* portal that swallows it).  React Native sets no time limit of its own, so  *)
(* the run would wait for good, and with it everything that waits for the run. *)
(* Code (apps/mobile/src): sync/orchestrator.ts startRun and stopSync,        *)
(* lib/requests.ts runClient, limited and expireRequests, sync/run.ts,        *)
(* plugins/withAndroidRequestDeadline.js.                                     *)
(*  Trigger  startRun: a new run, or the request joins the one in flight; it  *)
(*           comes again and again (the app opened, the next background pass) *)
(*  Send     a job sends a request                                           *)
(*  Answer   it is answered, or the connection fails; never promised          *)
(*  Grow     the request reaches its time limit                              *)
(*  SystemAges                                                            *)
(*           the pass reaches the system's own limit while the request's      *)
(*           limit cannot fire                                               *)
(*  Timer    the request's time limit fires; a JavaScript timer does so only *)
(*           while a screen is open, the native idle timeout in every process *)
(*  SystemEnds                                                            *)
(*           the system ends the pass, losing the work it was still doing     *)
(*  Serve    the run does the jobs of the trigger                            *)
(*  Stop     stopSync of a logout or a sign-in, which waits for the run; no  *)
(*           trigger is accepted from then on                                *)
(* PassSignal: the run's abort signal reaches the request, so Stop ends it;  *)
(*             FALSE: before 1.8.0, the run looked at it between jobs only    *)
(* The requests here are the ones with a limit: the API requests and the      *)
(* thumbnail downloads.  The transfer of a file and the download from iCloud  *)
(* (untilStopped in sync/upload/worker.ts) have the signal but no limit, so   *)
(* for them StopEnds holds and Served does not: on iOS a stuck one holds the  *)
(* run until a logout or a sign-in.                                           *)
(* Limit: "none" before 1.8.0; "timer" the setTimeout alone; "both" a trigger *)
(*        also ends the requests that are over their limit; "native" adds the *)
(*        native client's idle timeouts, which do not depend on a screen; a   *)
(*        request that gets no answer moves no byte, so they end it in time  *)
EXTENDS Naturals
CONSTANTS PassSignal, Limit
VARIABLES run, age, open, want, stop, lost
vars == <<run, age, open, want, stop, lost>>
TypeOK == /\ run \in {"none", "working", "requesting"} /\ age \in {"fresh", "over", "system"}
          /\ open \in BOOLEAN /\ want \in BOOLEAN /\ stop \in BOOLEAN /\ lost \in BOOLEAN
Init == run = "none" /\ age = "fresh" /\ open \in BOOLEAN /\ want = FALSE /\ stop = FALSE /\ lost = FALSE

Screen == open' = ~open /\ UNCHANGED <<run, age, want, stop, lost>>
Trigger == /\ ~stop /\ want' = TRUE
           /\ run' = IF run = "none" \/ (run = "requesting" /\ age # "fresh" /\ Limit \in {"both", "native"}) THEN "working" ELSE run
           /\ age' = IF run' = "requesting" THEN age ELSE "fresh"
           /\ UNCHANGED <<open, stop, lost>>
Send == /\ run = "working" /\ ~stop /\ run' = "requesting" /\ age' = "fresh"
        /\ UNCHANGED <<open, want, stop, lost>>
Back == run' = "working" /\ age' = "fresh" /\ UNCHANGED <<open, want, stop, lost>>
Answer == run = "requesting" /\ Back
Grow == run = "requesting" /\ age = "fresh" /\ age' = "over" /\ UNCHANGED <<run, open, want, stop, lost>>
SystemAges == /\ run = "requesting" /\ age = "over"
              /\ (Limit = "none" \/ (Limit # "native" /\ ~open))
              /\ age' = "system" /\ UNCHANGED <<run, open, want, stop, lost>>
Timer == run = "requesting" /\ age # "fresh" /\ (open \/ Limit = "native") /\ Limit # "none" /\ Back
SystemEnds == /\ run = "requesting" /\ age = "system" /\ run' = "none" /\ age' = "fresh" /\ lost' = TRUE
              /\ UNCHANGED <<open, want, stop>>
Serve == /\ run = "working" /\ want /\ ~stop /\ want' = FALSE
         /\ UNCHANGED <<run, age, open, stop, lost>>
Finish == /\ run = "working" /\ ~want /\ ~stop /\ run' = "none" /\ age' = "fresh"
          /\ UNCHANGED <<open, want, stop, lost>>
Stop == ~stop /\ stop' = TRUE /\ UNCHANGED <<run, age, open, want, lost>>
Stopped == /\ stop /\ (run = "working" \/ (run = "requesting" /\ PassSignal))
           /\ run' = "none" /\ age' = "fresh" /\ UNCHANGED <<open, want, stop, lost>>
Next == Screen \/ Trigger \/ Send \/ Answer \/ Grow \/ SystemAges \/ Timer \/ SystemEnds \/ Serve \/ Finish \/ Stop \/ Stopped
Spec == /\ Init /\ [][Next]_vars /\ WF_vars(Trigger) /\ WF_vars(Grow) /\ WF_vars(SystemAges) /\ WF_vars(Timer)
        /\ SF_vars(Serve) /\ WF_vars(Stopped)

(* the system never has to end a pass whose work a request still holds         *)
NoPassLost == ~lost
(* a logout or a sign-in never waits for a request                           *)
StopEnds == stop ~> run = "none"
(* what a trigger asked for is done, unless the account is left              *)
Served == want ~> (~want \/ stop)
=============================================================================
