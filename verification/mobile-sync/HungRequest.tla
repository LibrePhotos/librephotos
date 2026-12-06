----------------------------- MODULE HungRequest -----------------------------
(* A request of a sync run that never gets an answer (a dead connection, a    *)
(* portal that swallows it).  React Native sets no time limit of its own, so  *)
(* the run would wait for good, and with it everything that waits for the run. *)
(* Code (apps/mobile/src): sync/orchestrator.ts startRun and stopSync,        *)
(* lib/requests.ts runClient, limited and expireRequests, sync/run.ts.        *)
(*  Trigger  startRun: a new run, or the request joins the one in flight; it  *)
(*           comes again and again (the app opened, the next background pass) *)
(*  Send     a job sends a request                                           *)
(*  Answer   it is answered, or the connection fails; never promised          *)
(*  Grow     the request is older than its limit                             *)
(*  Timer    its setTimeout fires, which it does only while a screen is open *)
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
(*        also ends the requests that are over their limit                   *)
EXTENDS Naturals
CONSTANTS PassSignal, Limit
VARIABLES run, old, open, want, stop
vars == <<run, old, open, want, stop>>
TypeOK == /\ run \in {"none", "working", "requesting"} /\ old \in BOOLEAN
          /\ open \in BOOLEAN /\ want \in BOOLEAN /\ stop \in BOOLEAN
Init == run = "none" /\ old = FALSE /\ open \in BOOLEAN /\ want = FALSE /\ stop = FALSE

Screen == open' = ~open /\ UNCHANGED <<run, old, want, stop>>
Trigger == /\ ~stop /\ want' = TRUE
           /\ run' = IF run = "none" \/ (run = "requesting" /\ old /\ Limit = "both") THEN "working" ELSE run
           /\ old' = IF run' = "requesting" THEN old ELSE FALSE
           /\ UNCHANGED <<open, stop>>
Send == /\ run = "working" /\ ~stop /\ run' = "requesting" /\ old' = FALSE
        /\ UNCHANGED <<open, want, stop>>
Back == run' = "working" /\ old' = FALSE /\ UNCHANGED <<open, want, stop>>
Answer == run = "requesting" /\ Back
Grow == run = "requesting" /\ ~old /\ old' = TRUE /\ UNCHANGED <<run, open, want, stop>>
Timer == run = "requesting" /\ old /\ open /\ Limit # "none" /\ Back
Serve == /\ run = "working" /\ want /\ ~stop /\ want' = FALSE
         /\ UNCHANGED <<run, old, open, stop>>
Finish == /\ run = "working" /\ ~want /\ ~stop /\ run' = "none"
          /\ UNCHANGED <<old, open, want, stop>>
Stop == ~stop /\ stop' = TRUE /\ UNCHANGED <<run, old, open, want>>
Stopped == /\ stop /\ (run = "working" \/ (run = "requesting" /\ PassSignal))
           /\ run' = "none" /\ old' = FALSE /\ UNCHANGED <<open, want, stop>>
Next == Screen \/ Trigger \/ Send \/ Answer \/ Grow \/ Timer \/ Serve \/ Finish \/ Stop \/ Stopped
Spec == /\ Init /\ [][Next]_vars /\ WF_vars(Trigger) /\ WF_vars(Grow) /\ WF_vars(Timer)
        /\ SF_vars(Serve) /\ WF_vars(Stopped)

(* a logout or a sign-in never waits for a request                           *)
StopEnds == stop ~> run = "none"
(* what a trigger asked for is done, unless the account is left              *)
Served == want ~> (~want \/ stop)
=============================================================================
