--------------------------- MODULE OcrModelSwitch ---------------------------
(* The admin picks another text recognition model, or turns it off, while OCR
   tasks of one photo run on several workers.

   active is the site setting OCR_MODEL ("off" for None), text the stored
   PhotoOcr row: which model read it (by) and which one it is filed under
   (label, PhotoOcr.engine).

   Start(t)     directory_watcher/processing_jobs.py _run_ocr_for_photo reads
                active_ocr_model(); a task of a job started while it was on.
   Answer(t)    service/ocr/main.py: with RequestNamesModel the request
                carries the model and the sidecar loads it; else (before
                1.8.0) it always ran the small one.  The page takes Parts
                times as long as the service reads in one request.  Asks says
                how _read_text asks for it: "resume" gets a part per request
                and names the same model each time, "active" names the one
                that is selected then, "once" wants the page in one request:
                a page with more than one part times out, which uses up one
                of the photo's attempts (OCR_MAX_FAILURES).
   Turn         with Changes # "none" the file is written while its photo
                keeps its image_hash (a rotation, metadata), any number of
                times.  A task that has parts of the page then still knows
                where the rest was on the picture before (turned).
                "checked" (the code): the service notices by the size and
                the time of the file (Unfinished.picture) and starts the page
                over, MaxRestarts times, then the call fails.  "ignored": it
                reads on.  "forever": it starts over without a limit.
   Store(t)     one transaction that holds the Photo row: with ActiveCheck
                the setting is read again under the lock and the answer of
                another model is dropped.  A switch can commit between that
                check and the store's commit; the new model's task then waits
                for the row (Busy).
   Switch       the admin saves another model.
   Requeue      needs_ocr: the photo has no text filed under the active
                model and attempts left, so the next run reads it.

   garbled: the stored text has lines cut from a turned picture at the places
   they had before.
   stray: a store began for a model that was not selected then (another one,
   or OCR off), or an answer replaced the text of the active model. *)
EXTENDS Naturals

CONSTANTS Tasks, MaxSwitch, RequestNamesModel, ActiveCheck, Parts, Asks, Changes

MaxFailures == 3
MaxRestarts == 3
Models == {"small", "medium"}
None == [by |-> "none", label |-> "none"]

VARIABLES active, switches, text, pc, model, by, left, failures, lock, stray,
          turned, mixed, restarts, garbled

files == <<turned, mixed, restarts, garbled>>
vars == <<active, switches, text, pc, model, by, left, failures, lock, stray,
          turned, mixed, restarts, garbled>>

TypeOK ==
  /\ active \in Models \cup {"off"}
  /\ switches \in 0..MaxSwitch
  /\ text.by \in Models \cup {"none", "mixed"} /\ text.label \in Models \cup {"none"}
  /\ pc \in [Tasks -> {"idle", "asked", "answered", "storing", "done"}]
  /\ left \in [Tasks -> 0..Parts] /\ restarts \in [Tasks -> 0..MaxRestarts]
  /\ turned \subseteq Tasks /\ mixed \subseteq Tasks /\ garbled \in BOOLEAN
  /\ failures \in Nat
  /\ lock \in Tasks \cup {0} /\ stray \in BOOLEAN

Init ==
  /\ active = "small" /\ switches = 0 /\ text = None
  /\ pc = [t \in Tasks |-> "idle"]
  /\ model = [t \in Tasks |-> "none"]
  /\ by = [t \in Tasks |-> "none"]
  /\ left = [t \in Tasks |-> 0] /\ failures = 0
  /\ lock = 0 /\ stray = FALSE
  /\ turned = {} /\ mixed = {} /\ garbled = FALSE
  /\ restarts = [t \in Tasks |-> 0]

Finish(t) == /\ pc' = [pc EXCEPT ![t] = "done"]
             /\ model' = [model EXCEPT ![t] = "none"]
             /\ by' = [by EXCEPT ![t] = "none"]
             /\ left' = [left EXCEPT ![t] = 0]
             /\ turned' = turned \ {t} /\ mixed' = mixed \ {t}
             /\ restarts' = [restarts EXCEPT ![t] = 0]

Start(t) ==
  /\ pc[t] = "idle"
  /\ UNCHANGED garbled
  /\ IF active = "off"
     THEN Finish(t)
     ELSE /\ model' = [model EXCEPT ![t] = active]
          /\ pc' = [pc EXCEPT ![t] = "asked"]
          /\ left' = [left EXCEPT ![t] = Parts]
          /\ UNCHANGED <<by, turned, mixed, restarts>>
  /\ UNCHANGED <<active, switches, text, failures, lock, stray>>

Reader(t) == IF ~RequestNamesModel THEN "small"
             ELSE IF Asks = "active" /\ active # "off" THEN active
             ELSE model[t]

Over(t) == t \in turned /\ Changes \in {"checked", "forever"}
GivenUp(t) == \/ Asks = "once" /\ Parts > 1
              \/ Over(t) /\ Changes = "checked" /\ restarts[t] = MaxRestarts

StartOver(t) ==
  /\ turned' = turned \ {t}
  /\ by' = [by EXCEPT ![t] = Reader(t)]
  /\ left' = [left EXCEPT ![t] = Parts - 1]
  /\ restarts' = [restarts EXCEPT ![t] = IF Changes = "checked" THEN @ + 1 ELSE @]
  /\ pc' = [pc EXCEPT ![t] = IF Parts = 1 THEN "answered" ELSE "asked"]
  /\ UNCHANGED <<model, failures, mixed>>

Answer(t) ==
  /\ pc[t] = "asked"
  /\ UNCHANGED garbled
  /\ IF GivenUp(t)
     THEN /\ Finish(t)
          /\ failures' = failures + 1
     ELSE IF Over(t) THEN StartOver(t)
     ELSE /\ mixed' = IF t \in turned THEN mixed \cup {t} ELSE mixed
          /\ UNCHANGED <<turned, restarts>>
          /\ by' = [by EXCEPT ![t] = IF @ \in {"none", Reader(t)}
                                    THEN Reader(t) ELSE "mixed"]
          /\ left' = [left EXCEPT ![t] = @ - 1]
          /\ pc' = [pc EXCEPT ![t] = IF left[t] = 1 THEN "answered" ELSE "asked"]
          /\ UNCHANGED <<model, failures>>
  /\ UNCHANGED <<active, switches, text, lock, stray>>

StoreCheck(t) ==
  /\ pc[t] = "answered" /\ lock = 0
  /\ IF ActiveCheck /\ active # model[t]
     THEN /\ Finish(t)
          /\ UNCHANGED lock
     ELSE /\ lock' = t
          /\ pc' = [pc EXCEPT ![t] = "storing"]
          /\ UNCHANGED <<model, by, left, turned, mixed, restarts>>
  /\ stray' = (stray \/ (~ActiveCheck /\ active # model[t]))
  /\ UNCHANGED <<active, switches, text, failures, garbled>>

StoreCommit(t) ==
  /\ pc[t] = "storing"
  /\ text' = [by |-> by[t], label |-> model[t]]
  /\ stray' = (stray \/ (text.label = active /\ model[t] # active))
  /\ garbled' = (t \in mixed)
  /\ lock' = 0 /\ failures' = 0
  /\ Finish(t)
  /\ UNCHANGED <<active, switches>>

Switch ==
  /\ switches < MaxSwitch
  /\ \E m \in (Models \cup {"off"}) \ {active} : active' = m
  /\ switches' = switches + 1
  /\ UNCHANGED <<text, pc, model, by, left, failures, lock, stray, files>>

Turn ==
  /\ Changes # "none"
  /\ turned' = turned \cup {t \in Tasks : pc[t] = "asked" /\ left[t] < Parts}
  /\ UNCHANGED <<active, switches, text, pc, model, by, left, failures, lock,
                 stray, mixed, restarts, garbled>>

Requeue ==
  /\ active # "off" /\ text.label # active /\ failures < MaxFailures
  /\ \E t \in Tasks : /\ pc[t] = "done"
                      /\ pc' = [pc EXCEPT ![t] = "idle"]
  /\ UNCHANGED <<active, switches, text, model, by, left, failures, lock, stray,
                 files>>

Step(t) == Start(t) \/ Answer(t) \/ StoreCheck(t) \/ StoreCommit(t)

Next == Switch \/ Turn \/ Requeue \/ (\E t \in Tasks : Step(t))
        \/ ((\A t \in Tasks : pc[t] = "done") /\ UNCHANGED vars)

Spec == /\ Init /\ [][Next]_vars /\ WF_vars(Requeue)
        /\ \A t \in Tasks : WF_vars(Step(t))

LabelIsTheReader == text.by = text.label
ActiveTextKept == ~stray
OnePicture == ~garbled
PageEnds == []<>(\A t \in Tasks : pc[t] # "asked")
EventuallyActive == <>[](active = "off" \/ text.label = active)
=============================================================================
