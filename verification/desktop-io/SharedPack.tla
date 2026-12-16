------------------------------- MODULE SharedPack -------------------------------
(* Two model packs of the desktop app that need the same runtime pack (smart  *)
(* search and text in pictures both need onnxruntime; src-tauri/src/ml/       *)
(* download.rs Manager). ModelDownload is one pack alone; this is what the    *)
(* two do to each other.                                                      *)
(*  Install      a run starts for pack p, under the changing lock             *)
(*  Claim        run takes the runtime pack for itself (Manager::claim); with *)
(*               Claims only while no other run has it, else it waits         *)
(*  Append       fetch_file appends a piece to the runtime's .part file; two  *)
(*               runs that do it at the same time mix their bytes             *)
(*  RuntimeDone  the file is in place and the claim is given back             *)
(*  Own          the pack's own files are fetched, the run ends               *)
(*  Cancel       the user cancels, or a removal does                          *)
(*  Stop         the run sees the flag, also while it waits for the claim; a  *)
(*               claim it holds is given back (Drop for Claim) with           *)
(*               ReleaseOnStop                                                *)
(*  RemoveStart  Delete files: takes the changing lock and cancels p's run    *)
(*  RemoveDone   once that run ended: p's own files go, and the runtime too,  *)
(*               with KeepShared only when the other pack neither runs nor is *)
(*               there; a runtime that is loaded cannot be deleted (Windows): *)
(*               with MarkLoaded its folder gets the marker .remove instead   *)
(*  Load         a pass or a search of a ready pack loads the runtime, which  *)
(*               then stays loaded until the app quits                        *)
(*  Blocked      a run that finds the marker ends with "Restart the app"      *)
(*               (MarkerBlocks)                                               *)
(*  Restart      the user restarts the app: Manager::new deletes the marked   *)
(*               folder, and with ResumeAtStart the switch's start installs   *)
(*               what is turned on and not there                              *)
EXTENDS Naturals
CONSTANTS Size, MaxCancels, MaxRemoves, Claims, ReleaseOnStop, KeepShared,
          MarkLoaded, MarkerBlocks, ResumeAtStart

Packs == {1, 2}
VARIABLES job, cancel, claim, part, runtime, own, asked, changing, mixed, cancels, removes, loaded, marked
vars == <<job, cancel, claim, part, runtime, own, asked, changing, mixed, cancels, removes, loaded, marked>>
counts == <<cancels, removes>>
load == <<loaded, marked>>

Other(p) == 3 - p
Ready(p) == runtime /\ ~marked /\ own[p]

TypeOK == /\ job \in [Packs -> {"idle", "waiting", "runtime", "own"}]
          /\ cancel \in [Packs -> BOOLEAN] /\ claim \in 0..2 /\ part \in 0..Size
          /\ runtime \in BOOLEAN /\ own \in [Packs -> BOOLEAN] /\ asked \in [Packs -> BOOLEAN]
          /\ changing \in 0..2 /\ mixed \in BOOLEAN
          /\ cancels \in 0..MaxCancels /\ removes \in 0..MaxRemoves
          /\ loaded \in BOOLEAN /\ marked \in BOOLEAN

Init == /\ job = [p \in Packs |-> "idle"] /\ cancel = [p \in Packs |-> FALSE]
        /\ claim = 0 /\ part = 0 /\ runtime = FALSE /\ own = [p \in Packs |-> FALSE]
        /\ asked = [p \in Packs |-> FALSE] /\ changing = 0 /\ mixed = FALSE
        /\ cancels = 0 /\ removes = 0 /\ loaded = FALSE /\ marked = FALSE

Install(p) == /\ changing = 0 /\ job[p] = "idle" /\ ~Ready(p)
              /\ job' = [job EXCEPT ![p] = "waiting"] /\ cancel' = [cancel EXCEPT ![p] = FALSE]
              /\ asked' = [asked EXCEPT ![p] = TRUE]
              /\ UNCHANGED <<claim, part, runtime, own, changing, mixed>> /\ UNCHANGED counts /\ UNCHANGED load

Claim(p) == /\ job[p] = "waiting" /\ ~cancel[p]
            /\ Claims => claim = 0
            /\ MarkerBlocks => ~marked
            /\ job' = [job EXCEPT ![p] = "runtime"] /\ claim' = p
            /\ UNCHANGED <<cancel, part, runtime, own, asked, changing, mixed>> /\ UNCHANGED counts /\ UNCHANGED load

Append(p) == /\ job[p] = "runtime" /\ ~cancel[p] /\ ~runtime /\ part < Size
             /\ part' = part + 1
             /\ mixed' = (mixed \/ job[Other(p)] = "runtime")
             /\ UNCHANGED <<job, cancel, claim, runtime, own, asked, changing>> /\ UNCHANGED counts /\ UNCHANGED load

RuntimeDone(p) == /\ job[p] = "runtime" /\ ~cancel[p] /\ (runtime \/ part = Size)
                  /\ runtime' = TRUE /\ part' = 0
                  /\ job' = [job EXCEPT ![p] = "own"]
                  /\ claim' = IF claim = p THEN 0 ELSE claim
                  /\ UNCHANGED <<cancel, own, asked, changing, mixed>> /\ UNCHANGED counts /\ UNCHANGED load

Own(p) == /\ job[p] = "own" /\ ~cancel[p]
          /\ own' = [own EXCEPT ![p] = TRUE] /\ job' = [job EXCEPT ![p] = "idle"]
          /\ UNCHANGED <<cancel, claim, part, runtime, asked, changing, mixed>> /\ UNCHANGED counts /\ UNCHANGED load

Cancel(p) == /\ cancels < MaxCancels /\ job[p] # "idle" /\ ~cancel[p]
             /\ cancel' = [cancel EXCEPT ![p] = TRUE] /\ asked' = [asked EXCEPT ![p] = FALSE]
             /\ cancels' = cancels + 1
             /\ UNCHANGED <<job, claim, part, runtime, own, changing, mixed, removes>> /\ UNCHANGED load

Stop(p) == /\ job[p] # "idle" /\ cancel[p]
           /\ job' = [job EXCEPT ![p] = "idle"]
           /\ claim' = IF claim = p /\ ReleaseOnStop THEN 0 ELSE claim
           /\ UNCHANGED <<cancel, part, runtime, own, asked, changing, mixed>> /\ UNCHANGED counts /\ UNCHANGED load

RemoveStart(p) == /\ removes < MaxRemoves /\ changing = 0
                  /\ changing' = p /\ removes' = removes + 1
                  /\ cancel' = [cancel EXCEPT ![p] = TRUE] /\ asked' = [asked EXCEPT ![p] = FALSE]
                  /\ UNCHANGED <<job, claim, part, runtime, own, mixed, cancels>> /\ UNCHANGED load

RemoveDone(p) == /\ changing = p /\ job[p] = "idle"
                 /\ changing' = 0 /\ own' = [own EXCEPT ![p] = FALSE]
                 /\ IF KeepShared /\ (job[Other(p)] # "idle" \/ own[Other(p)])
                    THEN UNCHANGED <<part, runtime, marked>>
                    ELSE IF MarkLoaded /\ loaded
                    THEN marked' = TRUE /\ UNCHANGED <<part, runtime>>
                    ELSE part' = 0 /\ runtime' = FALSE /\ marked' = FALSE
                 /\ UNCHANGED <<job, cancel, claim, asked, mixed, loaded>> /\ UNCHANGED counts

Load(p) == /\ Ready(p) /\ ~loaded /\ loaded' = TRUE
           /\ UNCHANGED <<job, cancel, claim, part, runtime, own, asked, changing, mixed, marked>> /\ UNCHANGED counts

Blocked(p) == /\ MarkerBlocks /\ marked /\ job[p] = "waiting"
              /\ job' = [job EXCEPT ![p] = "idle"]
              /\ UNCHANGED <<cancel, claim, part, runtime, own, asked, changing, mixed>> /\ UNCHANGED counts /\ UNCHANGED load

Restart == /\ marked /\ changing = 0
           /\ marked' = FALSE /\ loaded' = FALSE /\ runtime' = FALSE /\ part' = 0 /\ claim' = 0
           /\ job' = [p \in Packs |-> IF ResumeAtStart /\ asked[p] THEN "waiting" ELSE "idle"]
           /\ cancel' = [p \in Packs |-> FALSE]
           /\ UNCHANGED <<own, asked, changing, mixed>> /\ UNCHANGED counts

Next == \E p \in Packs : \/ Install(p) \/ Claim(p) \/ Append(p) \/ RuntimeDone(p) \/ Own(p)
                         \/ Cancel(p) \/ Stop(p) \/ RemoveStart(p) \/ RemoveDone(p)
                         \/ Load(p) \/ Blocked(p)
        \/ Restart

Spec == Init /\ [][Next]_vars /\ WF_vars(Restart)
        /\ \A p \in Packs : /\ WF_vars(Claim(p)) /\ WF_vars(Append(p)) /\ WF_vars(RuntimeDone(p))
                            /\ WF_vars(Own(p)) /\ WF_vars(Stop(p)) /\ WF_vars(RemoveDone(p))
                            /\ WF_vars(Blocked(p))

OneWriter == ~mixed
LoadedStaysWhole == loaded => runtime
NothingIntoMarked == marked => \A p \in Packs : job[p] \notin {"runtime", "own"}
OtherStaysReady == [][\A p \in Packs : Ready(p) /\ ~Ready(p)' => changing = p]_vars
AskedGetsReady == \A p \in Packs : asked[p] ~> (Ready(p) \/ ~asked[p])
RemoveFinishes == [](changing # 0 => <>(changing = 0))
================================================================================
