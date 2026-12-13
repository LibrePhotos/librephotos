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
(*               there                                                        *)
EXTENDS Naturals
CONSTANTS Size, MaxCancels, MaxRemoves, Claims, ReleaseOnStop, KeepShared

Packs == {1, 2}
VARIABLES job, cancel, claim, part, runtime, own, asked, changing, mixed, cancels, removes
vars == <<job, cancel, claim, part, runtime, own, asked, changing, mixed, cancels, removes>>
counts == <<cancels, removes>>

Other(p) == 3 - p
Ready(p) == runtime /\ own[p]

TypeOK == /\ job \in [Packs -> {"idle", "waiting", "runtime", "own"}]
          /\ cancel \in [Packs -> BOOLEAN] /\ claim \in 0..2 /\ part \in 0..Size
          /\ runtime \in BOOLEAN /\ own \in [Packs -> BOOLEAN] /\ asked \in [Packs -> BOOLEAN]
          /\ changing \in 0..2 /\ mixed \in BOOLEAN
          /\ cancels \in 0..MaxCancels /\ removes \in 0..MaxRemoves

Init == /\ job = [p \in Packs |-> "idle"] /\ cancel = [p \in Packs |-> FALSE]
        /\ claim = 0 /\ part = 0 /\ runtime = FALSE /\ own = [p \in Packs |-> FALSE]
        /\ asked = [p \in Packs |-> FALSE] /\ changing = 0 /\ mixed = FALSE
        /\ cancels = 0 /\ removes = 0

Install(p) == /\ changing = 0 /\ job[p] = "idle" /\ ~Ready(p)
              /\ job' = [job EXCEPT ![p] = "waiting"] /\ cancel' = [cancel EXCEPT ![p] = FALSE]
              /\ asked' = [asked EXCEPT ![p] = TRUE]
              /\ UNCHANGED <<claim, part, runtime, own, changing, mixed>> /\ UNCHANGED counts

Claim(p) == /\ job[p] = "waiting" /\ ~cancel[p]
            /\ Claims => claim = 0
            /\ job' = [job EXCEPT ![p] = "runtime"] /\ claim' = p
            /\ UNCHANGED <<cancel, part, runtime, own, asked, changing, mixed>> /\ UNCHANGED counts

Append(p) == /\ job[p] = "runtime" /\ ~cancel[p] /\ ~runtime /\ part < Size
             /\ part' = part + 1
             /\ mixed' = (mixed \/ job[Other(p)] = "runtime")
             /\ UNCHANGED <<job, cancel, claim, runtime, own, asked, changing>> /\ UNCHANGED counts

RuntimeDone(p) == /\ job[p] = "runtime" /\ ~cancel[p] /\ (runtime \/ part = Size)
                  /\ runtime' = TRUE /\ part' = 0
                  /\ job' = [job EXCEPT ![p] = "own"]
                  /\ claim' = IF claim = p THEN 0 ELSE claim
                  /\ UNCHANGED <<cancel, own, asked, changing, mixed>> /\ UNCHANGED counts

Own(p) == /\ job[p] = "own" /\ ~cancel[p]
          /\ own' = [own EXCEPT ![p] = TRUE] /\ job' = [job EXCEPT ![p] = "idle"]
          /\ UNCHANGED <<cancel, claim, part, runtime, asked, changing, mixed>> /\ UNCHANGED counts

Cancel(p) == /\ cancels < MaxCancels /\ job[p] # "idle" /\ ~cancel[p]
             /\ cancel' = [cancel EXCEPT ![p] = TRUE] /\ asked' = [asked EXCEPT ![p] = FALSE]
             /\ cancels' = cancels + 1
             /\ UNCHANGED <<job, claim, part, runtime, own, changing, mixed, removes>>

Stop(p) == /\ job[p] # "idle" /\ cancel[p]
           /\ job' = [job EXCEPT ![p] = "idle"]
           /\ claim' = IF claim = p /\ ReleaseOnStop THEN 0 ELSE claim
           /\ UNCHANGED <<cancel, part, runtime, own, asked, changing, mixed>> /\ UNCHANGED counts

RemoveStart(p) == /\ removes < MaxRemoves /\ changing = 0
                  /\ changing' = p /\ removes' = removes + 1
                  /\ cancel' = [cancel EXCEPT ![p] = TRUE] /\ asked' = [asked EXCEPT ![p] = FALSE]
                  /\ UNCHANGED <<job, claim, part, runtime, own, mixed, cancels>>

RemoveDone(p) == /\ changing = p /\ job[p] = "idle"
                 /\ changing' = 0 /\ own' = [own EXCEPT ![p] = FALSE]
                 /\ IF KeepShared /\ (job[Other(p)] # "idle" \/ own[Other(p)])
                    THEN UNCHANGED <<part, runtime>>
                    ELSE part' = 0 /\ runtime' = FALSE
                 /\ UNCHANGED <<job, cancel, claim, asked, mixed>> /\ UNCHANGED counts

Next == \E p \in Packs : \/ Install(p) \/ Claim(p) \/ Append(p) \/ RuntimeDone(p) \/ Own(p)
                         \/ Cancel(p) \/ Stop(p) \/ RemoveStart(p) \/ RemoveDone(p)

Spec == Init /\ [][Next]_vars
        /\ \A p \in Packs : /\ WF_vars(Claim(p)) /\ WF_vars(Append(p)) /\ WF_vars(RuntimeDone(p))
                            /\ WF_vars(Own(p)) /\ WF_vars(Stop(p)) /\ WF_vars(RemoveDone(p))

OneWriter == ~mixed
OtherStaysReady == [][\A p \in Packs : Ready(p) /\ ~Ready(p)' => changing = p]_vars
AskedGetsReady == \A p \in Packs : asked[p] ~> (Ready(p) \/ ~asked[p])
RemoveFinishes == [](changing # 0 => <>(changing = 0))
================================================================================
