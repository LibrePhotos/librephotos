------------------------------ MODULE ModelDownload ------------------------------
(* The desktop app's model packs (src-tauri/src/ml/download.rs, Manager and   *)
(* fetch_file; src/smart/packs.ts): a pack's files are downloaded one after   *)
(* another into <name>.part, appended to on resume, checked against the       *)
(* sha256 pinned in model-packs.json and renamed into place. A pack is ready  *)
(* when every file is there with its size and the folder has no .remove       *)
(* marker.                                                                    *)
(*  Install     the user turns the switch on or presses Resume: a download    *)
(*              thread starts, unless the folder still carries the marker     *)
(*              (the run refuses). With Serial it waits for a removal and for *)
(*              a cancelled run to end (the changing lock); without it, it    *)
(*              clears the cancel flag of the run that is still there         *)
(*  Chunk       a piece of the body is appended to the part file; the network *)
(*              can hand over wrong bytes (at most MaxFaults times)           *)
(*  Complete    the part has the file's size: with Verify its hash is checked *)
(*              and a wrong one deletes the part and ends the run with an     *)
(*              error; else it is renamed into place. The cancel flag is read *)
(*              before, so a cancel can land just before the rename           *)
(*  Cancel      the user cancels; with PauseSaved that is saved               *)
(*  Stop        the thread sees the cancel flag (a waiting read polls it) and *)
(*              ends; the part stays for the next run (resume)                *)
(*  RemoveStart Delete files: the switch is off; with StopOnRemove it sets    *)
(*              the cancel flag; with IntentSaved the wish is saved first     *)
(*  RemoveDone  with StopOnRemove only once the thread has ended; deletes the *)
(*              folder, or, while the runtime is loaded from it (a Windows    *)
(*              DLL cannot be deleted), writes the marker                     *)
(*  Load        a session loads the runtime of a ready pack                   *)
(*  Batch       smart_embed works with the model files; with BatchWaited none *)
(*              starts while a removal waits or runs (Gate::stop), and the    *)
(*              removal waits for the one under way                           *)
(*  Quit        the app quits or crashes; the part stays                      *)
(*  Start       the app starts: nothing is loaded, a marked folder is purged, *)
(*              a saved deletion goes on, else a download goes on if the      *)
(*              switch is on and no cancel was saved                          *)
EXTENDS Naturals, FiniteSets
CONSTANTS Files, Size, MaxFaults, MaxQuits,
          Verify, StopOnRemove, MarkerBlocksReady, Serial, PauseSaved, IntentSaved,
          BatchWaited

VARIABLES part, bad, final, job, cancel, removing, removed, marker, loaded, faults, up, quits, on, asked, gone, batch
vars == <<part, bad, final, job, cancel, removing, removed, marker, loaded, faults, up, quits, on, asked, gone, batch>>
disk == <<part, bad, final, marker>>
app == <<up, quits, faults>>
wish == <<on, asked, gone>>

TypeOK == /\ part \in [Files -> 0..Size] /\ bad \in [Files -> BOOLEAN]
          /\ final \in [Files -> {"none", "good", "bad"}]
          /\ job \in {"idle", "running"} /\ cancel \in BOOLEAN
          /\ removing \in BOOLEAN /\ removed \in BOOLEAN
          /\ marker \in BOOLEAN /\ loaded \in BOOLEAN /\ faults \in 0..MaxFaults
          /\ up \in BOOLEAN /\ quits \in 0..MaxQuits
          /\ on \in BOOLEAN /\ asked \in BOOLEAN /\ gone \in BOOLEAN /\ batch \in BOOLEAN

Init == /\ part = [f \in Files |-> 0] /\ bad = [f \in Files |-> FALSE]
        /\ final = [f \in Files |-> "none"]
        /\ job = "idle" /\ cancel = FALSE /\ removing = FALSE /\ removed = FALSE
        /\ marker = FALSE /\ loaded = FALSE /\ faults = 0
        /\ up = TRUE /\ quits = 0 /\ on = FALSE /\ asked = FALSE /\ gone = FALSE /\ batch = FALSE

Missing == {f \in Files : final[f] = "none"}
Current == IF Missing = {} THEN 0 ELSE CHOOSE f \in Missing : \A g \in Missing : f <= g
Ready == (~marker \/ ~MarkerBlocksReady) /\ Missing = {}

Install == /\ up /\ ~marker
           /\ IF Serial THEN job = "idle" /\ ~removing ELSE job = "idle" \/ cancel
           /\ job' = "running" /\ cancel' = FALSE /\ removed' = FALSE
           /\ on' = TRUE /\ asked' = TRUE /\ gone' = (gone /\ removing)
           /\ UNCHANGED <<removing, loaded, batch>> /\ UNCHANGED disk /\ UNCHANGED app

Chunk(wrong) == /\ job = "running" /\ ~cancel /\ Current # 0 /\ part[Current] < Size
                /\ wrong => faults < MaxFaults
                /\ part' = [part EXCEPT ![Current] = @ + 1]
                /\ bad' = [bad EXCEPT ![Current] = @ \/ wrong]
                /\ faults' = IF wrong THEN faults + 1 ELSE faults
                /\ UNCHANGED <<final, job, cancel, removing, removed, marker, loaded, up, quits, batch>> /\ UNCHANGED wish

Complete == /\ job = "running" /\ Current # 0 /\ part[Current] = Size
            /\ IF Verify /\ bad[Current]
               THEN /\ job' = "idle" /\ UNCHANGED final
               ELSE /\ final' = [final EXCEPT ![Current] = IF bad[Current] THEN "bad" ELSE "good"]
                    /\ UNCHANGED job
            /\ part' = [part EXCEPT ![Current] = 0]
            /\ bad' = [bad EXCEPT ![Current] = FALSE]
            /\ UNCHANGED <<cancel, removing, removed, marker, loaded, batch>> /\ UNCHANGED app /\ UNCHANGED wish

Finished == /\ job = "running" /\ Current = 0
            /\ job' = "idle"
            /\ UNCHANGED <<cancel, removing, removed, loaded, batch>> /\ UNCHANGED disk /\ UNCHANGED app /\ UNCHANGED wish

Stop == /\ job = "running" /\ cancel
        /\ job' = "idle"
        /\ UNCHANGED <<cancel, removing, removed, loaded, batch>> /\ UNCHANGED disk /\ UNCHANGED app /\ UNCHANGED wish

Cancel == /\ up /\ job = "running" /\ ~cancel
          /\ cancel' = TRUE /\ asked' = FALSE
          /\ UNCHANGED <<job, removing, removed, loaded, on, gone, batch>> /\ UNCHANGED disk /\ UNCHANGED app

RemoveStart == /\ up /\ ~removing
               /\ removing' = TRUE /\ cancel' = (cancel \/ StopOnRemove)
               /\ on' = FALSE /\ asked' = FALSE /\ gone' = TRUE
               /\ UNCHANGED <<job, removed, loaded, batch>> /\ UNCHANGED disk /\ UNCHANGED app

RemoveDone == /\ removing /\ (job = "idle" \/ ~StopOnRemove)
              /\ BatchWaited => ~batch
              /\ IF loaded
                 THEN /\ marker' = TRUE /\ UNCHANGED <<part, bad, final>>
                 ELSE /\ part' = [f \in Files |-> 0] /\ bad' = [f \in Files |-> FALSE]
                      /\ final' = [f \in Files |-> "none"] /\ UNCHANGED marker
              /\ removing' = FALSE /\ removed' = TRUE /\ gone' = FALSE
              /\ UNCHANGED <<job, cancel, loaded, on, asked, batch>> /\ UNCHANGED app

Load == /\ up /\ Ready /\ ~loaded /\ on
        /\ loaded' = TRUE
        /\ UNCHANGED <<job, cancel, removing, removed, batch>> /\ UNCHANGED disk /\ UNCHANGED app /\ UNCHANGED wish

Batch == /\ up /\ loaded /\ Ready /\ on /\ ~batch /\ (BatchWaited => ~removing)
         /\ batch' = TRUE
         /\ UNCHANGED <<job, cancel, removing, removed, loaded>> /\ UNCHANGED disk /\ UNCHANGED app /\ UNCHANGED wish

BatchEnd == /\ batch /\ batch' = FALSE
            /\ UNCHANGED <<job, cancel, removing, removed, loaded>> /\ UNCHANGED disk /\ UNCHANGED app /\ UNCHANGED wish

Quit == /\ up /\ quits < MaxQuits
        /\ up' = FALSE /\ quits' = quits + 1
        /\ job' = "idle" /\ loaded' = FALSE /\ removing' = FALSE /\ batch' = FALSE
        /\ UNCHANGED <<cancel, removed, faults>> /\ UNCHANGED disk /\ UNCHANGED wish

Start == /\ ~up
         /\ up' = TRUE /\ cancel' = FALSE
         /\ removing' = (IntentSaved /\ gone)
         /\ job' = IF ~(IntentSaved /\ gone) /\ on /\ (asked \/ ~PauseSaved) THEN "running" ELSE "idle"
         /\ IF marker
            THEN /\ part' = [f \in Files |-> 0] /\ bad' = [f \in Files |-> FALSE]
                 /\ final' = [f \in Files |-> "none"] /\ marker' = FALSE
            ELSE UNCHANGED disk
         /\ removed' = (removed /\ job' = "idle")
         /\ UNCHANGED <<loaded, faults, quits, batch>> /\ UNCHANGED wish

Next == \/ Install \/ Chunk(FALSE) \/ Chunk(TRUE) \/ Complete \/ Finished \/ Stop
        \/ Cancel \/ RemoveStart \/ RemoveDone \/ Load \/ Batch \/ BatchEnd \/ Quit \/ Start

Spec == Init /\ [][Next]_vars /\ WF_vars(Stop) /\ WF_vars(RemoveDone) /\ WF_vars(Start) /\ WF_vars(BatchEnd)

ReadyIsVerified == Ready => \A f \in Files : final[f] = "good"
RemovedStaysRemoved == removed => ~Ready
NothingWorksAfterRemoval == removed => ~batch
RunsOnlyWhenAsked == job = "running" /\ ~cancel /\ ~removing => asked
CancelStops == [](cancel => <>(job = "idle"))
RemoveFinishes == [](gone => <>(~gone))
================================================================================
